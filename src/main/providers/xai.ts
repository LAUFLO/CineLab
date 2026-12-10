import { AppError } from '@shared/errors'
import type { ModelDef } from '@shared/provider-schema'
import { httpFetch } from './http'
import { applyModelRequestBody } from './model-body'
import { mergeHeaders } from './headers'
import type {
  AdapterContext,
  ProviderOutput,
  ProviderRuntime
} from './openai-compat'
import type { LoadedRef } from './media'
import { sleep } from './retry'

function normalizeBaseUrl(baseUrl: string): string {
  return baseUrl.trim().replace(/\/+$/, '')
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function base64Of(ref: LoadedRef): string {
  if (ref.base64) return ref.base64
  const match = /^data:[^;]+;base64,(.+)$/s.exec(ref.dataUrl)
  return match?.[1] ?? ''
}

function dataUrlOf(ref: LoadedRef): string {
  if (ref.dataUrl.startsWith('data:')) return ref.dataUrl
  return `data:${ref.mime ?? 'image/png'};base64,${base64Of(ref)}`
}

async function download(
  url: string,
  mime: string,
  ctx: AdapterContext
): Promise<ProviderOutput> {
  ctx.onProgress(92, '下载结果')
  const response = await httpFetch(url, { signal: ctx.signal })
  if (!response.ok) {
    const detail = await response.text().catch(() => '')
    throw new AppError(
      'provider.downloadFailed',
      { status: response.status, message: detail.slice(0, 400) },
      `下载失败 HTTP ${response.status}`
    )
  }
  return {
    data: Buffer.from(await response.arrayBuffer()),
    mime: response.headers.get('content-type')?.split(';')[0] ?? mime
  }
}

export function buildGrokImageBody(
  model: ModelDef,
  prompt: string,
  params: Record<string, unknown>
): Record<string, unknown> {
  return {
    model: model.remoteModel,
    prompt,
    n: Math.max(1, Math.min(10, Number(params.n ?? 1))),
    aspect_ratio: String(params.aspect_ratio ?? params.ratio ?? 'auto'),
    resolution: String(params.resolution ?? '1k'),
    quality: String(params.quality ?? 'auto'),
    response_format: 'b64_json'
  }
}

/** Grok Imagine Image 2.0：OpenAI 风格 /images/generations，直接取 b64_json。 */
export async function generateImageGrok(
  model: ModelDef,
  provider: ProviderRuntime,
  prompt: string,
  params: Record<string, unknown>,
  _refs: LoadedRef[],
  ctx: AdapterContext
): Promise<ProviderOutput[]> {
  const base = normalizeBaseUrl(provider.baseUrl)
  const body = buildGrokImageBody(model, prompt, params)
  applyModelRequestBody(body, model, { prompt, params })

  ctx.onProgress(10, '提交图像生成请求')
  const response = await httpFetch(`${base}/images/generations`, {
    method: 'POST',
    headers: mergeHeaders(
      {
        Authorization: `Bearer ${provider.apiKey}`,
        'Content-Type': 'application/json'
      },
      provider.headers
    ),
    body: JSON.stringify(body),
    signal: ctx.signal
  })

  if (!response.ok) {
    const detail = await response.text().catch(() => '')
    throw new AppError(
      'provider.httpError',
      { status: response.status, message: detail.slice(0, 1000) },
      `HTTP ${response.status}: ${detail.slice(0, 1000)}`
    )
  }

  const json = (await response.json()) as unknown
  const items =
    isRecord(json) && Array.isArray(json.data) ? json.data : []
  const outputs: ProviderOutput[] = []

  for (const item of items) {
    if (!isRecord(item)) continue
    if (typeof item.b64_json === 'string' && item.b64_json) {
      outputs.push({
        data: Buffer.from(item.b64_json, 'base64'),
        mime: 'image/png'
      })
    } else if (typeof item.url === 'string' && item.url) {
      outputs.push(await download(item.url, 'image/png', ctx))
    }
  }

  if (outputs.length === 0) {
    throw new AppError(
      'provider.imageMissing',
      undefined,
      '接口没有返回图片'
    )
  }
  return outputs
}

export function buildGrokVideoBody(
  model: ModelDef,
  prompt: string,
  params: Record<string, unknown>,
  refs: LoadedRef[]
): Record<string, unknown> {
  const first = refs.find((ref) => ref.role === 'firstFrame')
  const last = refs.find((ref) => ref.role === 'lastFrame')
  const references = refs.filter((ref) => ref.role === 'reference')
  const body: Record<string, unknown> = {
    model: model.remoteModel,
    prompt,
    duration: Math.max(1, Math.min(15, Number(params.duration ?? 8))),
    resolution: String(params.resolution ?? '720p'),
    ...(params.generate_audio !== undefined
      ? { generate_audio: params.generate_audio !== false }
      : {})
  }

  if (first) {
    body.image = { url: dataUrlOf(first) }
  } else if (first === undefined) {
    body.aspect_ratio = String(params.ratio ?? '16:9')
  }
  if (last) body.last_frame = { url: dataUrlOf(last) }
  if (references.length > 0) {
    body.reference_images = references.map((ref) => ({
      url: dataUrlOf(ref)
    }))
  }

  return body
}

/** Grok Imagine Video 1.5：/videos/generations + request_id 轮询。 */
export async function generateVideoGrok(
  model: ModelDef,
  provider: ProviderRuntime,
  prompt: string,
  params: Record<string, unknown>,
  refs: LoadedRef[],
  ctx: AdapterContext
): Promise<ProviderOutput[]> {
  const base = normalizeBaseUrl(provider.baseUrl)
  const headers = mergeHeaders(
    {
      Authorization: `Bearer ${provider.apiKey}`,
      'Content-Type': 'application/json'
    },
    provider.headers
  )
  const body = buildGrokVideoBody(model, prompt, params, refs)
  applyModelRequestBody(body, model, { prompt, params, refs })

  ctx.onProgress(5, '提交视频任务')
  const submit = await httpFetch(`${base}/videos/generations`, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
    signal: ctx.signal
  })

  if (!submit.ok) {
    const detail = await submit.text().catch(() => '')
    throw new AppError(
      'provider.httpError',
      { status: submit.status, message: detail.slice(0, 1000) },
      `HTTP ${submit.status}: ${detail.slice(0, 1000)}`
    )
  }

  const created = (await submit.json()) as unknown
  const requestId = isRecord(created) ? String(created.request_id ?? '') : ''
  if (!requestId) {
    throw new AppError(
      'provider.missingTaskId',
      undefined,
      '接口没有返回 request_id'
    )
  }

  ctx.onProgress(10, '任务已创建，等待生成')
  for (let attempt = 0; attempt < 120; attempt += 1) {
    await sleep(5000, ctx.signal)
    const response = await httpFetch(
      `${base}/videos/${encodeURIComponent(requestId)}`,
      { headers, signal: ctx.signal }
    )
    if (!response.ok) {
      const detail = await response.text().catch(() => '')
      throw new AppError(
        'provider.queryHttpError',
        { status: response.status, message: detail.slice(0, 1000) },
        `查询任务失败 HTTP ${response.status}`
      )
    }
    const status = (await response.json()) as unknown
    const payload = isRecord(status) ? status : {}

    if (payload.status === 'failed') {
      throw new AppError(
        'provider.videoTaskFailed',
        undefined,
        '视频生成失败'
      )
    }
    if (payload.status === 'done') {
      const video = isRecord(payload.video) ? payload.video : {}
      const url = String(video.url ?? '')
      if (!url) {
        throw new AppError(
          'provider.videoUrlMissing',
          undefined,
          '任务成功但没有返回视频地址'
        )
      }
      return [await download(url, 'video/mp4', ctx)]
    }

    ctx.onProgress(
      Math.min(10 + Math.round((attempt / 40) * 70), 85),
      '生成中'
    )
  }

  throw new AppError('provider.videoTaskTimeout', undefined, '视频任务超时')
}
