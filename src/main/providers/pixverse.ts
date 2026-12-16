import { AppError } from '@shared/errors'
import { httpFetch } from './http'
import type { ModelDef } from '@shared/provider-schema'
import type {
  AdapterContext,
  ProviderOutput,
  ProviderRuntime
} from './openai-compat'
import { mergeHeaders } from './headers'
import { sleep } from './retry'
import type { LoadedRef } from './media'
import {
  applyDeclaredParams,
  findParamByRole,
  resolveParamWirePath,
  setParamPath
} from '@shared/param-path'

interface PixVerseEnvelope<T> {
  ErrCode?: number
  ErrMsg?: string
  Resp?: T
}

interface PixVerseUploadResp {
  img_id?: number | string
}

interface PixVerseSubmitResp {
  video_id?: number | string
}

interface PixVerseResultResp {
  id?: number | string
  status?: number | string
  url?: string
}

function normalizeBaseUrl(baseUrl: string): string {
  return baseUrl.trim().replace(/\/+$/, '')
}

function requestHeaders(provider: ProviderRuntime): Record<string, string> {
  return mergeHeaders(
    {
      'API-KEY': provider.apiKey,
      'Ai-trace-id': crypto.randomUUID()
    },
    provider.headers
  )
}

function assertPixVerseOk<T>(
  envelope: PixVerseEnvelope<T>,
  fallback: string
): T {
  if (envelope.ErrCode !== 0 && envelope.ErrCode !== undefined) {
    const message = envelope.ErrMsg || fallback
    throw new AppError('provider.upstreamError', { message }, message)
  }
  if (!envelope.Resp) {
    throw new AppError('provider.upstreamError', { message: fallback }, fallback)
  }
  return envelope.Resp
}

export function buildPixVerseBody(
  model: ModelDef,
  prompt: string,
  params: Record<string, unknown>,
  imgId?: number | string
): Record<string, unknown> {
  const duration = findParamByRole(model, params, 'duration')
  const quality = findParamByRole(model, params, 'resolution')
  const ratio = findParamByRole(model, params, 'ratio')

  const body: Record<string, unknown> = {
    model: model.remoteModel,
    prompt
  }
  if (imgId !== undefined) body.img_id = imgId

  setParamPath(
    body,
    duration ? resolveParamWirePath(duration.def) : 'duration',
    Number(duration?.value ?? params.duration ?? 5)
  )
  setParamPath(
    body,
    quality ? resolveParamWirePath(quality.def) : 'quality',
    String(quality?.value ?? params.quality ?? '720p')
  )
  // V7 image-to-video follows the source image aspect ratio; only text-to-video sends it
  if (imgId === undefined) {
    setParamPath(
      body,
      ratio ? resolveParamWirePath(ratio.def) : 'aspect_ratio',
      String(ratio?.value ?? params.aspect_ratio ?? params.ratio ?? '16:9')
    )
  }

  const generateAudio = params.generate_audio
  if (typeof generateAudio === 'boolean') {
    body.generate_audio_switch = generateAudio
  }

  const consumed = [
    'duration',
    'quality',
    'aspect_ratio',
    'ratio',
    'generate_audio',
    duration?.key,
    quality?.key,
    ratio?.key
  ].filter((key): key is string => Boolean(key))

  applyDeclaredParams(body, model, params, {
    consumed,
    protect: [
      'model',
      'prompt',
      'img_id',
      'duration',
      'quality',
      'aspect_ratio',
      'generate_audio_switch'
    ]
  })

  return body
}

function uploadExtension(mime: string): string {
  if (mime.includes('jpeg')) return 'jpg'
  if (mime.includes('webp')) return 'webp'
  return 'png'
}

async function uploadPixVerseImage(
  baseUrl: string,
  provider: ProviderRuntime,
  ref: LoadedRef,
  ctx: AdapterContext
): Promise<number | string> {
  const form = new FormData()
  const bytes = Buffer.from(ref.base64, 'base64')
  form.append(
    'image',
    new Blob([bytes], { type: ref.mime }),
    `image.${uploadExtension(ref.mime)}`
  )
  const response = await httpFetch(`${baseUrl}/openapi/v2/image/upload`, {
    method: 'POST',
    headers: requestHeaders(provider),
    body: form,
    signal: ctx.signal
  })
  if (!response.ok) {
    const text = await response.text().catch(() => '')
    throw new AppError(
      'provider.httpError',
      { status: response.status, message: text.slice(0, 400) },
      `HTTP ${response.status}: ${text.slice(0, 400)}`
    )
  }
  const envelope = (await response.json()) as PixVerseEnvelope<PixVerseUploadResp>
  const resp = assertPixVerseOk(envelope, 'PixVerse image upload failed')
  if (resp.img_id === undefined) {
    throw new AppError(
      'provider.upstreamError',
      { message: 'PixVerse upload missing img_id' },
      'PixVerse upload missing img_id'
    )
  }
  return resp.img_id
}

export async function generateVideoPixVerse(
  model: ModelDef,
  provider: ProviderRuntime,
  prompt: string,
  params: Record<string, unknown>,
  refs: LoadedRef[],
  ctx: AdapterContext
): Promise<ProviderOutput[]> {
  const baseUrl = normalizeBaseUrl(provider.baseUrl)
  const imageRef =
    refs.find((ref) => ref.role === 'firstFrame') ??
    refs.find((ref) => ref.media === 'image')

  let imgId: number | string | undefined
  if (imageRef) {
    ctx.onProgress(5, '上传参考图')
    imgId = await uploadPixVerseImage(baseUrl, provider, imageRef, ctx)
  }

  const body = buildPixVerseBody(model, prompt, params, imgId)
  const submitPath =
    imgId !== undefined
      ? '/openapi/v2/video/img/generate'
      : '/openapi/v2/video/text/generate'

  ctx.onProgress(8, '提交视频任务')
  const submit = await httpFetch(`${baseUrl}${submitPath}`, {
    method: 'POST',
    headers: {
      ...requestHeaders(provider),
      'Content-Type': 'application/json'
    },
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

  const created = assertPixVerseOk(
    (await submit.json()) as PixVerseEnvelope<PixVerseSubmitResp>,
    'PixVerse submit missing video_id'
  )
  const videoId = created.video_id
  if (videoId === undefined) {
    throw new AppError(
      'provider.missingVideoId',
      undefined,
      '接口没有返回 video_id'
    )
  }

  const maxAttempts = 180
  let consecutiveErrors = 0

  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    await sleep(3000, ctx.signal)
    let resp: PixVerseResultResp
    try {
      const response = await httpFetch(
        `${baseUrl}/openapi/v2/video/result/${videoId}`,
        { headers: requestHeaders(provider), signal: ctx.signal }
      )
      if (!response.ok) {
        const text = await response.text().catch(() => '')
        throw new AppError(
          'provider.queryHttpError',
          { status: response.status, message: text.slice(0, 200) },
          `查询任务失败 HTTP ${response.status}: ${text.slice(0, 200)}`
        )
      }
      resp = assertPixVerseOk(
        (await response.json()) as PixVerseEnvelope<PixVerseResultResp>,
        'PixVerse query failed'
      )
      consecutiveErrors = 0
    } catch (error) {
      consecutiveErrors += 1
      if (consecutiveErrors >= 5) throw error
      ctx.onProgress(10, `查询失败重试中 ${consecutiveErrors}/5`)
      continue
    }

    const status = String(resp.status ?? '')
    if (status === '7' || status === '8') {
      const message = `PixVerse generation failed (status ${status})`
      throw new AppError('provider.upstreamError', { message }, message)
    }

    if (status === '1') {
      if (!resp.url) {
        throw new AppError(
          'provider.videoUrlMissingAfterDone',
          undefined,
          '接口没有返回视频地址'
        )
      }
      ctx.onProgress(92, '下载视频')
      let download: Response | null = null
      for (let retry = 0; retry < 3; retry += 1) {
        try {
          const response = await httpFetch(resp.url, { signal: ctx.signal })
          if (response.ok) {
            download = response
            break
          }
        } catch {
          // retry below
        }
        await sleep(1500, ctx.signal)
      }
      if (!download) {
        throw new AppError(
          'provider.downloadVideoFailedRetry',
          undefined,
          '视频下载失败，请重试'
        )
      }
      const mime =
        download.headers.get('content-type')?.split(';')[0] ?? 'video/mp4'
      return [{ data: Buffer.from(await download.arrayBuffer()), mime }]
    }

    const percent = Math.min(10 + Math.round((attempt / 60) * 80), 90)
    ctx.onProgress(percent, '生成中')
  }

  throw new AppError('provider.videoTaskTimeout', undefined, '视频任务超时')
}
