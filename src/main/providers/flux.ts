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

function imageOf(ref: LoadedRef): string {
  return ref.dataUrl
}

export function buildFluxImageBody(
  model: ModelDef,
  prompt: string,
  params: Record<string, unknown>,
  refs: LoadedRef[]
): Record<string, unknown> {
  const images = refs
    .filter((ref) => ref.media === 'image' && ref.role !== 'mask')
    .slice(0, 10)
    .map(imageOf)
  if (/^flux-2/i.test(model.remoteModel)) {
    return {
      prompt,
      ...(images.length > 0 ? { images } : {}),
      width: Number(params.width ?? 1024),
      height: Number(params.height ?? 1024),
      ...(params.seed !== undefined ? { seed: Number(params.seed) } : {}),
      output_format: String(params.output_format ?? 'jpeg'),
      safety_tolerance: Number(params.safety_tolerance ?? 2)
    }
  }
  if (/^flux-3-image/i.test(model.remoteModel)) {
    return {
      prompt,
      ...(images.length > 0 ? { images } : {}),
      aspect_ratio: String(params.aspect_ratio ?? 'auto'),
      resolution: String(params.resolution ?? '1k'),
      ...(params.width && params.height
        ? { width: Number(params.width), height: Number(params.height) }
        : {}),
      output_format: String(params.output_format ?? 'jpeg'),
      safety_tolerance: Number(params.safety_tolerance ?? 2),
      grounding: params.grounding !== false
    }
  }
  return {
    prompt,
    ...(images.length > 0 ? { images } : {}),
    ...(params.width && params.height
      ? { width: Number(params.width), height: Number(params.height) }
      : {
          aspect_ratio: String(params.ratio ?? params.aspect_ratio ?? 'auto'),
          resolution: String(params.resolution ?? 'auto')
        }),
    mode: String(params.mode ?? 'quality'),
    output_format: String(params.output_format ?? 'jpeg'),
    safety_tolerance: Number(params.safety_tolerance ?? 2),
    grounding: String(params.grounding ?? 'auto')
  }
}

/** FLUX 3.1 Image：BFL 异步任务，polling_url 轮询到 Ready。 */
export async function generateImageFlux(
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
      'x-key': provider.apiKey,
      'Content-Type': 'application/json'
    },
    provider.headers
  )
  const body = buildFluxImageBody(model, prompt, params, refs)
  applyModelRequestBody(body, model, { prompt, params, refs })

  ctx.onProgress(5, '提交图像任务')
  const submit = await httpFetch(`${base}/v1/${model.remoteModel}`, {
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
  if (!isRecord(created)) {
    throw new AppError('provider.invalidResponse', undefined, 'BFL 返回格式异常')
  }
  const taskId = String(created.id ?? '')
  const pollingUrl =
    typeof created.polling_url === 'string' && created.polling_url
      ? created.polling_url
      : `${base}/v1/get_result?id=${encodeURIComponent(taskId)}`
  if (!taskId && !created.polling_url) {
    throw new AppError('provider.missingTaskId', undefined, '接口没有返回任务 ID')
  }

  ctx.onProgress(10, '任务已创建，等待生成')
  for (let attempt = 0; attempt < 120; attempt += 1) {
    await sleep(2000, ctx.signal)
    const response = await httpFetch(pollingUrl, { headers, signal: ctx.signal })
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

    if (payload.status === 'Ready') {
      const result = isRecord(payload.result) ? payload.result : {}
      const url = String(result.sample ?? '')
      if (!url) {
        throw new AppError(
          'provider.imageMissing',
          undefined,
          '任务成功但没有返回图片地址'
        )
      }
      ctx.onProgress(92, '下载图像')
      const download = await httpFetch(url, { signal: ctx.signal })
      if (!download.ok) {
        throw new AppError('provider.downloadFailed', { status: download.status })
      }
      const mime =
        download.headers.get('content-type')?.split(';')[0] ?? 'image/jpeg'
      return [
        {
          data: Buffer.from(await download.arrayBuffer()),
          mime
        }
      ]
    }

    if (
      payload.status === 'Error' ||
      payload.status === 'Failed' ||
      payload.status === 'Request Moderated' ||
      payload.status === 'Content Moderated'
    ) {
      throw new AppError(
        'provider.upstreamError',
        { message: String(payload.status) },
        `图像生成失败：${String(payload.status)}`
      )
    }

    ctx.onProgress(
      Math.min(10 + Math.round((attempt / 30) * 75), 85),
      '生成中'
    )
  }

  throw new AppError('provider.videoTaskTimeout', undefined, '图像任务超时')
}

export function buildFluxVideoBody(
  prompt: string,
  params: Record<string, unknown>,
  refs: LoadedRef[]
): Record<string, unknown> {
  const first = refs.find((ref) => ref.role === 'firstFrame')
  const last = refs.find((ref) => ref.role === 'lastFrame')
  const duration = Math.max(5, Math.min(20, Number(params.duration ?? 10)))
  const mode = first || last ? 'i2v' : 't2v'
  const keyframes: unknown[] = []

  if (first) keyframes.push(first.dataUrl)
  if (last) {
    keyframes.length = 0
    keyframes.push([0, first?.dataUrl ?? refs[0]?.dataUrl ?? last.dataUrl])
    keyframes.push([duration, last.dataUrl])
  }

  return {
    mode,
    prompt,
    ...(keyframes.length > 0 ? { keyframes } : {}),
    duration,
    aspect_ratio: String(params.ratio ?? params.aspect_ratio ?? 'auto'),
    resolution: String(params.resolution ?? 'hd'),
    generate_audio: params.generate_audio !== false,
    safety_tolerance: Number(params.safety_tolerance ?? 2)
  }
}

/** FLUX 3 Video：/v1/flux-3-video 异步任务；i2v 用 keyframes 表达首尾帧。 */
export async function generateVideoFlux(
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
      'x-key': provider.apiKey,
      'Content-Type': 'application/json'
    },
    provider.headers
  )
  const body = buildFluxVideoBody(prompt, params, refs)
  applyModelRequestBody(body, model, { prompt, params, refs })

  ctx.onProgress(5, '提交视频任务')
  const submit = await httpFetch(`${base}/v1/flux-3-video`, {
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
  if (!isRecord(created)) {
    throw new AppError('provider.invalidResponse', undefined, 'BFL 返回格式异常')
  }
  const taskId = String(created.id ?? '')
  const pollingUrl =
    typeof created.polling_url === 'string' && created.polling_url
      ? created.polling_url
      : `${base}/v1/get_result?id=${encodeURIComponent(taskId)}`
  if (!taskId && !created.polling_url) {
    throw new AppError('provider.missingTaskId', undefined, '接口没有返回任务 ID')
  }

  ctx.onProgress(10, '任务已创建，等待生成')
  for (let attempt = 0; attempt < 180; attempt += 1) {
    await sleep(3000, ctx.signal)
    const response = await httpFetch(pollingUrl, { headers, signal: ctx.signal })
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

    if (payload.status === 'Ready') {
      const result = isRecord(payload.result) ? payload.result : {}
      const url = String(result.sample ?? '')
      if (!url) {
        throw new AppError(
          'provider.videoUrlMissing',
          undefined,
          '任务成功但没有返回视频地址'
        )
      }
      ctx.onProgress(92, '下载视频')
      const download = await httpFetch(url, { signal: ctx.signal })
      if (!download.ok) {
        throw new AppError('provider.downloadVideoFailed', {
          status: download.status
        })
      }
      return [
        {
          data: Buffer.from(await download.arrayBuffer()),
          mime:
            download.headers.get('content-type')?.split(';')[0] ?? 'video/mp4'
        }
      ]
    }

    if (
      payload.status === 'Error' ||
      payload.status === 'Failed' ||
      payload.status === 'Request Moderated' ||
      payload.status === 'Content Moderated'
    ) {
      throw new AppError(
        'provider.upstreamError',
        { message: String(payload.status) },
        `视频生成失败：${String(payload.status)}`
      )
    }

    ctx.onProgress(
      Math.min(10 + Math.round((attempt / 40) * 75), 85),
      '生成中'
    )
  }

  throw new AppError('provider.videoTaskTimeout', undefined, '视频任务超时')
}
