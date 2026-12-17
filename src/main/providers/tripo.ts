import { AppError } from '@shared/errors'
import { httpFetch } from './http'
import type { ModelDef } from '@shared/provider-schema'
import { mergeHeaders } from './headers'
import { sleep } from './retry'
import type { AdapterContext, ProviderOutput, ProviderRuntime } from './openai-compat'
import type { ImageRef } from './volcengine'
import {
  releaseCloudUpload,
  retainCloudUpload,
  uploadDataUrlToCloudStorage,
  uploadToCloudStorage
} from '../storage/s3'

const DEFAULT_BASE = 'https://openapi.tripo3d.ai/v3'
const MULTIVIEW_ORDER = ['front', 'left', 'back', 'right'] as const

function normalizeBaseUrl(baseUrl: string): string {
  const trimmed = baseUrl.trim().replace(/\/+$/, '')
  return trimmed || DEFAULT_BASE
}

function extOfUrl(url: string): string {
  const clean = url.split('?')[0]
  const ext = clean.split('.').pop()?.toLowerCase() ?? ''
  return /^[a-z0-9]{2,5}$/.test(ext) ? ext : 'glb'
}

interface TripoTaskData {
  task_id?: string
  status?: string
  progress?: number
  output?: { model_url?: string }
  error_message?: string
}

interface TripoResponse {
  code?: number
  message?: string
  data?: TripoTaskData
}

function baseOptions(
  model: ModelDef,
  params: Record<string, unknown>
): Record<string, unknown> {
  const body: Record<string, unknown> = {
    model: model.remoteModel,
    texture: params.texture !== false,
    pbr: params.pbr !== false
  }
  if (typeof params.texture_quality === 'string' && params.texture_quality) {
    body.texture_quality = params.texture_quality
  }
  if (typeof params.face_limit === 'number' && params.face_limit > 0) {
    body.face_limit = Math.round(params.face_limit)
  }
  if (typeof params.negative_prompt === 'string' && params.negative_prompt.trim()) {
    body.negative_prompt = params.negative_prompt.trim()
  }
  if (params.quad === true) body.quad = true
  if (params.smart_low_poly === true) body.smart_low_poly = true
  return body
}

/** 给多视图参考图分配视角：显式 viewRole 原样保留，缺省按 front→left→back→right 补位；不限制数量，全部提交由上游校验。 */
function assignMultiview(refs: ImageRef[]): Array<{ view: string; ref: ImageRef }> {
  const seen = new Set<string>()
  return refs.map((ref, index) => {
    let view = ref.viewRole ?? ''
    if (!view) {
      view =
        MULTIVIEW_ORDER.find((candidate) => !seen.has(candidate)) ??
        MULTIVIEW_ORDER[index % MULTIVIEW_ORDER.length]!
    }
    seen.add(view)
    return { view, ref }
  })
}

async function runTripoTask(
  baseUrl: string,
  headers: Record<string, string>,
  endpoint: string,
  body: Record<string, unknown>,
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
  let created: TripoResponse
  try {
    created = JSON.parse(submitText) as TripoResponse
  } catch {
    throw new AppError(
      'provider.upstreamError',
      { message: submitText.slice(0, 400) },
      'Tripo 返回无法解析'
    )
  }
  if (created.code !== 0 || !created.data?.task_id) {
    const message = created.message ?? 'Tripo 创建任务失败'
    throw new AppError('provider.upstreamError', { message }, message)
  }
  const taskId = created.data.task_id
  ctx.onProgress(10, '任务已创建，等待生成')

  for (let attempt = 0; attempt < 180; attempt += 1) {
    await sleep(4000, ctx.signal)
    const response = await httpFetch(baseUrl + '/tasks/' + taskId, {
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
    let parsed: TripoResponse
    try {
      parsed = JSON.parse(text) as TripoResponse
    } catch {
      continue
    }
    const data = parsed.data
    if (!data) continue
    if (data.status === 'failed' || data.status === 'cancelled') {
      const message = data.error_message ?? '任务状态：' + data.status
      throw new AppError('provider.upstreamError', { message }, message)
    }
    if (data.status === 'success') {
      const url = data.output?.model_url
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
      const ext = extOfUrl(url)
      const mime =
        ext === 'glb'
          ? 'model/gltf-binary'
          : ext === 'fbx'
            ? 'model/fbx'
            : ext === 'obj'
              ? 'model/obj'
              : 'model/gltf-binary'
      return [
        {
          data: Buffer.from(await download.arrayBuffer()),
          mime,
          filename: 'model.' + ext
        }
      ]
    }
    const progress = typeof data.progress === 'number' ? data.progress : attempt * 2
    ctx.onProgress(
      Math.min(10 + Math.round(progress * 0.8), 90),
      '生成中（' + (data.status ?? 'running') + '）'
    )
  }
  throw new AppError('provider.modelTaskTimeout', undefined, '3D 生成任务超时')
}

export async function generateTripo3d(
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

  const retainedKeys: string[] = []
  try {
    if (refs.length >= 2) {
      const assigned = assignMultiview(refs)
      const inputs: Array<Record<string, string>> = []
      for (const { view, ref } of assigned) {
        const uploaded = await uploadDataUrlToCloudStorage(ref.dataUrl)
        retainCloudUpload(uploaded.key)
        retainedKeys.push(uploaded.key)
        inputs.push({ [view]: uploaded.url })
      }
      const body = { ...baseOptions(model, params), inputs }
      return await runTripoTask(
        baseUrl,
        headers,
        '/generation/multiview-to-model',
        body,
        ctx
      )
    }
    if (refs.length === 1) {
      const uploaded = await uploadDataUrlToCloudStorage(refs[0]!.dataUrl)
      retainCloudUpload(uploaded.key)
      retainedKeys.push(uploaded.key)
      const body = { ...baseOptions(model, params), input: uploaded.url }
      return await runTripoTask(baseUrl, headers, '/generation/image-to-model', body, ctx)
    }
    const body = { ...baseOptions(model, params), prompt }
    return await runTripoTask(baseUrl, headers, '/generation/text-to-model', body, ctx)
  } finally {
    for (const key of retainedKeys) {
      await releaseCloudUpload(key).catch(() => undefined)
    }
  }
}

export async function retextureTripo3d(
  model: ModelDef,
  provider: ProviderRuntime,
  prompt: string,
  params: Record<string, unknown>,
  modelPath: string,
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
  let retainedKey: string | undefined
  try {
    const uploaded = await uploadToCloudStorage(modelPath, 'model/gltf-binary')
    retainedKey = uploaded.key
    retainCloudUpload(uploaded.key)
    const textureModel = /^v3\.5/i.test(model.remoteModel)
      ? 'v3.5-20260815'
      : 'v3.0-20250812'
    const body: Record<string, unknown> = {
      input: uploaded.url,
      model: textureModel
    }
    if (prompt.trim()) body.texture_prompt = { text: prompt.trim().slice(0, 800) }
    if (params.pbr !== false) body.pbr = true
    if (typeof params.texture_quality === 'string' && params.texture_quality) {
      body.texture_quality = params.texture_quality
    }
    return await runTripoTask(baseUrl, headers, '/models/texture', body, ctx)
  } finally {
    if (retainedKey) await releaseCloudUpload(retainedKey).catch(() => undefined)
  }
}
