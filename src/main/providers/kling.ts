import { AppError } from '@shared/errors'
import { httpFetch } from './http'
import { applyModelRequestBody } from './model-body'
import type { ModelDef } from '@shared/provider-schema'
import { klingAuthorization } from './auth'
import { mergeHeaders } from './headers'
import type {
  AdapterContext,
  ProviderOutput,
  ProviderRuntime
} from './openai-compat'
import { sleep } from './retry'
import type { LoadedRef } from './media'
import { contractFor } from '@shared/capabilities'
import type { VideoOperationOptions } from '@shared/generation'

interface KlingTask {
  code?: number
  message?: string
  data?: {
    task_id?: string
    id?: string
    task_status?: string
    status?: string
    task_status_msg?: string
    task_result?: {
      videos?: Array<{ url?: string; duration?: string }>
    }
  }
}

interface KlingImageTask {
  code?: number
  message?: string
  data?: {
    id?: string
    status?: string
    message?: string
    outputs?: Array<{ type?: string; url?: string }>
  }
}

export interface KlingVideoInput {
  dataUrl: string
  mime: string
  absolutePath?: string
  /** 公网可访问 URL；官方视频编辑接口只接受 URL */
  url?: string
}

function omniPrompt(prompt: string): string {
  return prompt
    .replace(/\{\{video\}\}/g, '<<<video_1>>>')
    .replace(/\{\{image:(\d+)\}\}/g, '<<<image_$1>>>')
}

function normalizeBaseUrl(baseUrl: string): string {
  return baseUrl
    .trim()
    .replace(/\/+$/, '')
    .replace(/\/v1$/i, '')
}

async function downloadVideo(
  url: string,
  ctx: AdapterContext
): Promise<ProviderOutput[]> {
  ctx.onProgress(92, '下载视频')

  let response: Response | null = null
  for (let retry = 0; retry < 3; retry += 1) {
    try {
      const current = await httpFetch(url, { signal: ctx.signal })
      if (current.ok) {
        response = current
        break
      }
    } catch {
      // 网络抖动时重试下载
    }
    await sleep(1500, ctx.signal)
  }

  if (!response)
    throw new AppError('provider.downloadVideoFailed', undefined, '下载视频失败')

  const mime = response.headers.get('content-type')?.split(';')[0] ?? 'video/mp4'
  return [{ data: Buffer.from(await response.arrayBuffer()), mime }]
}

export function buildKlingBody(
  model: ModelDef,
  prompt: string,
  params: Record<string, unknown>,
  refs: LoadedRef[]
): Record<string, unknown> {
  const first = refs.find((ref) => ref.role === 'firstFrame')
  const last = refs.find((ref) => ref.role === 'lastFrame')
  const contract = contractFor(model)
  const firstFrameField = contract?.fields.firstFrame ?? 'image'
  const lastFrameField = contract?.fields.lastFrame ?? 'image_tail'
  const isV4 = /^kling-4/i.test(model.remoteModel)
  const isV26 = /^kling-v2-6/i.test(model.remoteModel)

  const body: Record<string, unknown> = isV4
    ? {
        model_name: model.remoteModel,
        prompt,
        settings: {
          resolution: String(params.resolution ?? '1080p'),
          aspect_ratio: String(params.ratio ?? '16:9'),
          duration: Number(params.duration ?? 5),
          ...(params.generate_audio !== undefined
            ? { audio: params.generate_audio !== false }
            : {})
        }
      }
    : {
        model_name: model.remoteModel,
        prompt,
        mode: String(params.mode ?? 'std'),
        duration: String(params.duration ?? '5'),
        aspect_ratio: String(params.ratio ?? '16:9'),
        cfg_scale: Number(params.cfg_scale ?? 0.5),
        ...(isV26 && params.generate_audio !== undefined
          ? { sound: params.generate_audio ? 'on' : 'off' }
          : {})
      }

  const negativePrompt = params.negative_prompt
  if (typeof negativePrompt === 'string' && negativePrompt.trim()) {
    body.negative_prompt = negativePrompt.trim()
  }

  if (first) body[firstFrameField] = first.base64
  if (last) body[lastFrameField] = last.base64

  return body
}

export async function generateVideoKlingOmni(
  model: ModelDef,
  provider: ProviderRuntime,
  prompt: string,
  params: Record<string, unknown>,
  refs: LoadedRef[],
  ctx: AdapterContext,
  video: KlingVideoInput,
  _videoOptions?: VideoOperationOptions
): Promise<ProviderOutput[]> {
  if (!video.url || video.url.startsWith('data:')) {
    throw new AppError(
      'provider.klingOmniRequiresUrl',
      undefined,
      'Kling Omni 视频编辑需要公网视频 URL，请先在设置中配置云端存储'
    )
  }

  const baseUrl = normalizeBaseUrl(provider.baseUrl)
  const headers = mergeHeaders(
    {
      Authorization: klingAuthorization(provider.apiKey, provider.secretKey),
      'Content-Type': 'application/json'
    },
    provider.headers
  )

  const imageList = refs
    .filter((ref) => ref.role === 'reference' || ref.role === 'subject')
    .map((ref) => ({ image_url: ref.base64 }))

  const body: Record<string, unknown> = {
    model_name: model.remoteModel,
    prompt: omniPrompt(prompt),
    video_list: [
      {
        video_url: video.url,
        refer_type: 'base',
        keep_original_sound:
          params.keep_original_sound === false ? 'no' : 'yes'
      }
    ],
    mode: String(params.mode ?? 'pro'),
    watermark_info: { enabled: false }
  }
  if (imageList.length) body.image_list = imageList
  applyModelRequestBody(body, model, { prompt, params, refs })

  ctx.onProgress(5, '提交视频编辑任务')

  const submit = await httpFetch(`${baseUrl}/v1/videos/omni-video`, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
    signal: ctx.signal
  })

  if (!submit.ok) {
    const text = await submit.text().catch(() => '')
    throw new AppError(
      'provider.httpError',
      { status: submit.status, message: text.slice(0, 400) },
      `HTTP ${submit.status}: ${text.slice(0, 400)}`
    )
  }

  const created = (await submit.json()) as KlingTask
  if (created.code !== undefined && created.code !== 0) {
    throw new AppError(
      created.message ? 'provider.upstreamError' : 'provider.submitFailedCode',
      created.message ? { message: created.message } : { code: created.code },
      created.message ?? `提交任务失败：${created.code}`
    )
  }

  const taskId = created.data?.task_id ?? created.data?.id
  if (!taskId)
    throw new AppError('provider.missingTaskId', undefined, '接口没有返回 task_id')

  ctx.onProgress(10, '任务已创建，等待生成')

  for (let attempt = 0; attempt < (ctx.runtime?.pollMaxAttempts ?? 180); attempt += 1) {
    await sleep(ctx.runtime?.pollIntervalMs ?? 3000, ctx.signal)

    const response = await httpFetch(
      `${baseUrl}/v1/videos/omni-video/${encodeURIComponent(taskId)}`,
      { headers, signal: ctx.signal }
    )

    if (!response.ok) {
      const text = await response.text().catch(() => '')
      throw new AppError(
        'provider.queryHttpError',
        { status: response.status, message: text.slice(0, 1000) },
        `查询任务失败 HTTP ${response.status}: ${text.slice(0, 1000)}`
      )
    }

    const task = (await response.json()) as KlingTask
    if (task.code !== undefined && task.code !== 0) {
      throw new AppError(
        task.message ? 'provider.upstreamError' : 'provider.queryFailedCode',
        task.message ? { message: task.message } : { code: task.code },
        task.message ?? `查询任务失败：${task.code}`
      )
    }

    const status = task.data?.task_status ?? task.data?.status ?? ''
    if (status === 'failed') {
      const message = task.data?.task_status_msg ?? '视频编辑任务失败'
      throw task.data?.task_status_msg
        ? new AppError('provider.upstreamError', { message }, message)
        : new AppError('provider.videoEditFailed', undefined, message)
    }

    if (status === 'succeed' || status === 'succeeded') {
      const url = task.data?.task_result?.videos?.[0]?.url
      if (!url)
        throw new AppError(
          'provider.videoUrlMissing',
          undefined,
          '任务成功但没有返回视频地址'
        )
      return downloadVideo(url, ctx)
    }

    const percent = Math.min(10 + Math.round((attempt / 60) * 70), 80)
    ctx.onProgress(percent, `生成中（${status || 'processing'}）`)
  }

  throw new AppError('provider.videoEditTimeout', undefined, '视频编辑任务超时')
}

export async function generateVideoKling(
  model: ModelDef,
  provider: ProviderRuntime,
  prompt: string,
  params: Record<string, unknown>,
  refs: LoadedRef[],
  ctx: AdapterContext,
  video?: KlingVideoInput,
  videoOptions?: VideoOperationOptions
): Promise<ProviderOutput[]> {
  if (video) {
    return generateVideoKlingOmni(
      model,
      provider,
      prompt,
      params,
      refs,
      ctx,
      video,
      videoOptions
    )
  }

  const baseUrl = normalizeBaseUrl(provider.baseUrl)
  const first = refs.find((ref) => ref.role === 'firstFrame')
  const last = refs.find((ref) => ref.role === 'lastFrame')
  const isImageMode = Boolean(first || last)
  const path = isImageMode ? 'image2video' : 'text2video'

  const headers = mergeHeaders(
    {
      Authorization: klingAuthorization(provider.apiKey, provider.secretKey),
      'Content-Type': 'application/json'
    },
    provider.headers
  )

  const body = buildKlingBody(model, prompt, params, refs)
  applyModelRequestBody(body, model, { prompt, params, refs })

  ctx.onProgress(5, '提交视频任务')

  const submit = await httpFetch(`${baseUrl}/v1/videos/${path}`, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
    signal: ctx.signal
  })

  if (!submit.ok) {
    const text = await submit.text().catch(() => '')
    throw new AppError(
      'provider.httpError',
      { status: submit.status, message: text.slice(0, 400) },
      `HTTP ${submit.status}: ${text.slice(0, 400)}`
    )
  }

  const created = (await submit.json()) as KlingTask
  if (created.code !== undefined && created.code !== 0) {
    throw new AppError(
      created.message ? 'provider.upstreamError' : 'provider.submitFailedCode',
      created.message ? { message: created.message } : { code: created.code },
      created.message ?? `提交任务失败：${created.code}`
    )
  }

  const taskId = created.data?.task_id
  if (!taskId)
    throw new AppError('provider.missingTaskId', undefined, '接口没有返回 task_id')

  ctx.onProgress(10, '任务已创建，等待生成')

  for (let attempt = 0; attempt < (ctx.runtime?.pollMaxAttempts ?? 180); attempt += 1) {
    await sleep(ctx.runtime?.pollIntervalMs ?? 3000, ctx.signal)

    const response = await httpFetch(
      `${baseUrl}/v1/videos/${path}/${encodeURIComponent(taskId)}`,
      { headers, signal: ctx.signal }
    )

    if (!response.ok) {
      const text = await response.text().catch(() => '')
      throw new AppError(
        'provider.queryHttpError',
        { status: response.status, message: text.slice(0, 1000) },
        `查询任务失败 HTTP ${response.status}: ${text.slice(0, 1000)}`
      )
    }

    const task = (await response.json()) as KlingTask
    if (task.code !== undefined && task.code !== 0) {
      throw new AppError(
        task.message ? 'provider.upstreamError' : 'provider.queryFailedCode',
        task.message ? { message: task.message } : { code: task.code },
        task.message ?? `查询任务失败：${task.code}`
      )
    }

    const status = task.data?.task_status ?? ''
    if (status === 'failed') {
      const message = task.data?.task_status_msg ?? '视频任务失败'
      throw task.data?.task_status_msg
        ? new AppError('provider.upstreamError', { message }, message)
        : new AppError('provider.videoTaskFailed', undefined, message)
    }

    if (status === 'succeed' || status === 'succeeded') {
      const url = task.data?.task_result?.videos?.[0]?.url
      if (!url)
        throw new AppError(
          'provider.videoUrlMissing',
          undefined,
          '任务成功但没有返回视频地址'
        )
      return downloadVideo(url, ctx)
    }

    const percent = Math.min(10 + Math.round((attempt / 60) * 70), 80)
    ctx.onProgress(percent, `生成中（${status || 'processing'}）`)
  }

  throw new AppError('provider.videoTaskTimeout', undefined, '视频任务超时')
}

async function downloadImage(
  url: string,
  ctx: AdapterContext
): Promise<ProviderOutput[]> {
  ctx.onProgress(92, '下载图像')

  let response: Response | null = null
  for (let retry = 0; retry < 3; retry += 1) {
    try {
      const current = await httpFetch(url, { signal: ctx.signal })
      if (current.ok) {
        response = current
        break
      }
    } catch {
      // 网络抖动时重试下载
    }
    await sleep(1500, ctx.signal)
  }

  if (!response)
    throw new AppError('provider.downloadFailed', undefined, '下载图像失败')

  const mime = response.headers.get('content-type')?.split(';')[0] ?? 'image/png'
  return [{ data: Buffer.from(await response.arrayBuffer()), mime }]
}

export function buildKlingImageBody(
  prompt: string,
  params: Record<string, unknown>,
  refs: LoadedRef[]
): Record<string, unknown> {
  const contents: Record<string, unknown>[] = [
    { type: 'prompt', text: prompt }
  ]
  refs
    .filter((ref) => ref.media === 'image' && ref.role !== 'mask')
    .slice(0, 10)
    .forEach((ref, index) => {
      contents.push({
        type: 'refer_image',
        url: ref.base64 ?? ref.dataUrl,
        id: `image_${index + 1}`
      })
    })

  return {
    contents,
    settings: {
      result_type: 'single',
      n: Number(params.n ?? 1),
      resolution: String(params.resolution ?? '2k').toLowerCase(),
      aspect_ratio: String(params.aspect_ratio ?? params.ratio ?? '1:1')
    }
  }
}

interface KlingTaskQuery {
  code?: number
  message?: string
  data?: Array<{
    id?: string
    status?: string
    message?: string
    outputs?: Array<{ type?: string; url?: string }>
  }>
}

/** 可灵图像 4.0：提交 image-generation/kling-4.0，轮询 /tasks。 */
export async function generateImageKling(
  model: ModelDef,
  provider: ProviderRuntime,
  prompt: string,
  params: Record<string, unknown>,
  refs: LoadedRef[],
  ctx: AdapterContext
): Promise<ProviderOutput[]> {
  const baseUrl = normalizeBaseUrl(provider.baseUrl)
  const headers = mergeHeaders(
    {
      Authorization: klingAuthorization(provider.apiKey, provider.secretKey),
      'Content-Type': 'application/json'
    },
    provider.headers
  )
  const body = buildKlingImageBody(prompt, params, refs)
  applyModelRequestBody(body, model, { prompt, params, refs })

  ctx.onProgress(5, '提交图像任务')
  const submit = await httpFetch(`${baseUrl}/image-generation/kling-4.0`, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
    signal: ctx.signal
  })

  if (!submit.ok) {
    const text = await submit.text().catch(() => '')
    throw new AppError(
      'provider.httpError',
      { status: submit.status, message: text.slice(0, 400) },
      `HTTP ${submit.status}: ${text.slice(0, 400)}`
    )
  }

  const created = (await submit.json()) as KlingImageTask
  if (created.code !== undefined && created.code !== 0) {
    throw new AppError(
      created.message ? 'provider.upstreamError' : 'provider.submitFailedCode',
      created.message ? { message: created.message } : { code: created.code },
      created.message ?? `提交任务失败：${created.code}`
    )
  }

  const taskId = created.data?.id
  if (!taskId)
    throw new AppError('provider.missingTaskId', undefined, '接口没有返回任务 ID')

  ctx.onProgress(10, '任务已创建，等待生成')

  for (let attempt = 0; attempt < (ctx.runtime?.pollMaxAttempts ?? 120); attempt += 1) {
    await sleep(ctx.runtime?.pollIntervalMs ?? 3000, ctx.signal)

    const response = await httpFetch(
      `${baseUrl}/tasks?task_ids=${encodeURIComponent(taskId)}`,
      { headers, signal: ctx.signal }
    )

    if (!response.ok) {
      const text = await response.text().catch(() => '')
      throw new AppError(
        'provider.queryHttpError',
        { status: response.status, message: text.slice(0, 1000) },
        `查询任务失败 HTTP ${response.status}: ${text.slice(0, 1000)}`
      )
    }

    const task = (await response.json()) as KlingTaskQuery
    if (task.code !== undefined && task.code !== 0) {
      throw new AppError(
        task.message ? 'provider.upstreamError' : 'provider.queryFailedCode',
        task.message ? { message: task.message } : { code: task.code },
        task.message ?? `查询任务失败：${task.code}`
      )
    }

    const status = task.data?.[0]?.status ?? ''
    if (status === 'failed') {
      const message = task.data?.[0]?.message ?? '图像任务失败'
      throw new AppError('provider.upstreamError', { message }, message)
    }

    if (status === 'succeeded' || status === 'succeed') {
      const urls = (task.data?.[0]?.outputs ?? [])
        .filter((output) => output.type === 'image' && output.url)
        .map((output) => output.url as string)
      if (urls.length === 0)
        throw new AppError(
          'provider.imageMissing',
          undefined,
          '任务成功但没有返回图片地址'
        )
      const outputs: ProviderOutput[] = []
      for (const url of urls) outputs.push(...(await downloadImage(url, ctx)))
      return outputs
    }

    const percent = Math.min(10 + Math.round((attempt / 60) * 70), 80)
    ctx.onProgress(percent, `生成中（${status || 'processing'}）`)
  }

  throw new AppError('provider.videoTaskTimeout', undefined, '图像任务超时')
}
