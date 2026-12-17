import { AppError } from '@shared/errors'
import { httpFetch } from './http'
import type { ModelDef } from '@shared/provider-schema'
import { mergeHeaders } from './headers'
import { sleep } from './retry'
import type { AdapterContext, ProviderOutput, ProviderRuntime } from './openai-compat'
import type { ImageRef } from './volcengine'
import { releaseCloudUpload, retainCloudUpload, uploadToCloudStorage } from '../storage/s3'

const DEFAULT_BASE = 'https://api.meshy.ai'

function normalizeBaseUrl(baseUrl: string): string {
  const trimmed = baseUrl.trim().replace(/\/+$/, '')
  return trimmed || DEFAULT_BASE
}

function precheckFailed(reason: string): AppError {
  return new AppError('provider.modelPrecheckFailed', { message: reason }, reason)
}

interface MeshyTask {
  id?: string
  result?: string
  status?: string
  output?: { model_urls?: Record<string, string> }
  error?: { message?: string }
  message?: string
  data?: MeshyTask
}

function taskIdOf(payload: MeshyTask): string | undefined {
  return payload.id ?? payload.result ?? payload.data?.id ?? payload.data?.result
}

/** Meshy 多图生 3D：全部参考图原样提交；有 front 时仍排首位，其余按输入顺序，数量由上游校验。 */
function orderMultiImages(refs: ImageRef[]): string[] {
  const front = refs.find((ref) => ref.viewRole === 'front')
  if (!front) return refs.map((ref) => ref.dataUrl)
  return [front.dataUrl, ...refs.filter((ref) => ref !== front).map((ref) => ref.dataUrl)]
}

function meshyOptions(
  model: ModelDef,
  params: Record<string, unknown>,
  format: string
): Record<string, unknown> {
  const shouldTexture = params.should_texture !== false
  const body: Record<string, unknown> = {
    ai_model: model.remoteModel,
    should_texture: shouldTexture,
    target_formats: [format]
  }
  if (shouldTexture) body.texture_model = 'meshy-7'
  if (typeof params.enable_pbr === 'boolean') body.enable_pbr = params.enable_pbr
  if (
    typeof params.geometry_resolution === 'string' &&
    params.geometry_resolution &&
    params.geometry_resolution !== 'standard'
  ) {
    body.geometry_resolution = params.geometry_resolution
  }
  if (params.add_low_poly === true) body.add_low_poly = true
  return body
}

async function runMeshyTask(
  baseUrl: string,
  headers: Record<string, string>,
  endpoint: string,
  body: Record<string, unknown>,
  format: string,
  ctx: AdapterContext
): Promise<ProviderOutput[]> {
  ctx.onProgress(5, '提交任务')
  const submit = await httpFetch(baseUrl + endpoint, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
    signal: ctx.signal
  })
  const submitText = await submit.text().catch(() => '')
  if (!submit.ok) {
    throw new AppError(
      'provider.httpError',
      { status: submit.status, message: submitText.slice(0, 400) },
      'HTTP ' + submit.status + ': ' + submitText.slice(0, 400)
    )
  }
  let created: MeshyTask
  try {
    created = JSON.parse(submitText) as MeshyTask
  } catch {
    throw new AppError(
      'provider.upstreamError',
      { message: submitText.slice(0, 400) },
      'Meshy 返回无法解析'
    )
  }
  const taskId = taskIdOf(created)
  if (!taskId) {
    const message = created.message ?? 'Meshy 创建任务失败'
    throw new AppError('provider.upstreamError', { message }, message)
  }
  ctx.onProgress(10, '任务已创建，等待生成')

  for (let attempt = 0; attempt < 180; attempt += 1) {
    await sleep(5000, ctx.signal)
    const response = await httpFetch(baseUrl + '/openapi/v2/tasks/' + taskId, {
      headers,
      signal: ctx.signal
    })
    const text = await response.text().catch(() => '')
    if (!response.ok) {
      throw new AppError(
        'provider.queryHttpError',
        { status: response.status, message: text.slice(0, 1000) },
        '查询任务失败 HTTP ' + response.status + ': ' + text.slice(0, 1000)
      )
    }
    let parsed: MeshyTask
    try {
      parsed = JSON.parse(text) as MeshyTask
    } catch {
      continue
    }
    const task = parsed.data ?? parsed
    const status = (task.status ?? '').toUpperCase()
    if (status === 'FAILED' || status === 'CANCELLED') {
      const message = task.error?.message ?? task.message ?? '任务状态：' + status
      throw new AppError('provider.upstreamError', { message }, message)
    }
    if (status === 'SUCCEEDED') {
      const urls = task.output?.model_urls ?? {}
      const url = urls[format] ?? urls.glb ?? Object.values(urls)[0]
      if (!url) {
        throw new AppError('provider.modelFileMissing', undefined, '任务成功但没有返回模型地址')
      }
      ctx.onProgress(92, '下载模型')
      const download = await httpFetch(url, { signal: ctx.signal })
      if (!download.ok) {
        throw new AppError(
          'provider.downloadModelHttpError',
          { status: download.status },
          '下载模型失败：HTTP ' + download.status
        )
      }
      const clean = url.split('?')[0]
      const ext = clean.split('.').pop()?.toLowerCase() || format
      const mime =
        ext === 'glb'
          ? 'model/gltf-binary'
          : ext === 'fbx'
            ? 'model/fbx'
            : ext === 'obj'
              ? 'model/obj'
              : ext === 'usdz'
                ? 'model/usdz'
                : 'model/gltf-binary'
      return [
        {
          data: Buffer.from(await download.arrayBuffer()),
          mime,
          filename: 'model.' + ext
        }
      ]
    }
    ctx.onProgress(Math.min(10 + attempt * 2, 90), '生成中（' + (task.status ?? 'running') + '）')
  }
  throw new AppError('provider.modelTaskTimeout', undefined, '3D 生成任务超时')
}

export async function generateMeshy3d(
  model: ModelDef,
  provider: ProviderRuntime,
  prompt: string,
  params: Record<string, unknown>,
  refs: ImageRef[],
  ctx: AdapterContext
): Promise<ProviderOutput[]> {
  const baseUrl = normalizeBaseUrl(provider.baseUrl)
  const headers = mergeHeaders(
    {
      Authorization: 'Bearer ' + provider.apiKey,
      'Content-Type': 'application/json'
    },
    provider.headers
  )
  const format =
    typeof params.target_format === 'string' && params.target_format
      ? params.target_format
      : 'glb'
  const body = meshyOptions(model, params, format)

  if (refs.length >= 2) {
    body.image_urls = orderMultiImages(refs)
    return runMeshyTask(baseUrl, headers, '/openapi/v2/multi-image-to-3d', body, format, ctx)
  }
  if (refs.length === 1) {
    body.image_url = refs[0]!.dataUrl
    return runMeshyTask(baseUrl, headers, '/openapi/v2/image-to-3d', body, format, ctx)
  }
  body.prompt = prompt
  return runMeshyTask(baseUrl, headers, '/openapi/v2/text-to-3d', body, format, ctx)
}

export async function retextureMeshy3d(
  model: ModelDef,
  provider: ProviderRuntime,
  prompt: string,
  params: Record<string, unknown>,
  modelPath: string,
  ctx: AdapterContext
): Promise<ProviderOutput[]> {
  if (!prompt.trim()) throw precheckFailed('Meshy 重贴图需要填写纹理提示词')
  const baseUrl = normalizeBaseUrl(provider.baseUrl)
  const headers = mergeHeaders(
    {
      Authorization: 'Bearer ' + provider.apiKey,
      'Content-Type': 'application/json'
    },
    provider.headers
  )
  let retainedKey: string | undefined
  try {
    const uploaded = await uploadToCloudStorage(modelPath, 'model/gltf-binary')
    retainedKey = uploaded.key
    retainCloudUpload(uploaded.key)
    const body: Record<string, unknown> = {
      model_url: uploaded.url,
      texture_prompt: prompt.trim().slice(0, 800),
      texture_model: 'meshy-7',
      target_formats: ['glb']
    }
    if (typeof params.enable_pbr === 'boolean') body.enable_pbr = params.enable_pbr
    return await runMeshyTask(baseUrl, headers, '/openapi/v2/retexture', body, 'glb', ctx)
  } finally {
    if (retainedKey) await releaseCloudUpload(retainedKey).catch(() => undefined)
  }
}
