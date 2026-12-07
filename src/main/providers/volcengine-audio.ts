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

export interface ArkAudioVideoInput {
  dataUrl: string
  mime: string
  /** 公网 URL；Seed Audio 的视频输入只接受 URL 或 TOS URI */
  url?: string
}

const AUDIO_MIME: Record<string, string> = {
  wav: 'audio/wav',
  mp3: 'audio/mpeg',
  pcm: 'audio/wav',
  ogg_opus: 'audio/ogg'
}

function normalizeBaseUrl(baseUrl: string): string {
  return baseUrl.trim().replace(/\/+$/, '')
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function formatOf(params: Record<string, unknown>): string {
  const format = String(params.format ?? 'wav')
  return AUDIO_MIME[format] ? format : 'wav'
}

async function download(url: string, ctx: AdapterContext): Promise<Buffer> {
  if (url.startsWith('data:')) {
    const match = /^data:[^;]+;base64,(.+)$/s.exec(url)
    if (!match) throw new AppError('provider.audioDataInvalid', undefined, '音频 data URL 解析失败')
    return Buffer.from(match[1], 'base64')
  }

  const response = await httpFetch(url, { signal: ctx.signal })
  if (!response.ok) {
    const text = await response.text().catch(() => '')
    throw new AppError(
      'provider.downloadAudioFailed',
      { status: response.status, message: text.slice(0, 400) },
      `下载音频失败 HTTP ${response.status}`
    )
  }
  return Buffer.from(await response.arrayBuffer())
}

function mediaContent(
  ref: LoadedRef,
  role: string
): Record<string, unknown> | null {
  if (ref.media === 'audio') {
    return {
      type: 'audio_url',
      audio_url: { url: ref.dataUrl },
      role
    }
  }
  if (ref.media === 'image') {
    return {
      type: 'image_url',
      image_url: { url: ref.dataUrl },
      role: 'reference_image'
    }
  }
  return null
}

export function buildArkAudioBody(
  model: ModelDef,
  prompt: string,
  params: Record<string, unknown>,
  refs: LoadedRef[],
  video?: ArkAudioVideoInput
): Record<string, unknown> {
  const task = String(params.task ?? 'scene')
  const outputFormat = formatOf(params)
  const audioRefs = refs.filter((ref) => ref.media === 'audio')
  const imageRefs = refs.filter((ref) => ref.media === 'image')
  const content: Record<string, unknown>[] = []

  if (task === 'dubbing') {
    if (!video?.url) {
      throw new AppError(
        'provider.audioDubbingRequiresUrl',
        undefined,
        '视频翻配需要公网视频 URL，请先在设置中配置云端存储'
      )
    }
    content.push({
      type: 'video_url',
      video_url: { url: video.url },
      role: 'dubbing_video'
    })
  } else {
    if (!prompt.trim()) {
      throw new AppError('generation.promptEmpty')
    }
    content.push({ type: 'text', text: prompt })

    if (task === 'separate') {
      const source = audioRefs[0]
      if (!source) {
        throw new AppError(
          'provider.audioSeparateNeedsAudio',
          undefined,
          '音频分轨需要一段参考音频'
        )
      }
      const media = mediaContent(source, 'separate_audio')
      if (media) content.push(media)
    } else {
      for (const ref of audioRefs) {
        const media = mediaContent(ref, 'reference_audio')
        if (media) content.push(media)
      }
      // 官方限制：图片不能与音频或视频同时传入
      if (audioRefs.length === 0 && !video) {
        const image = imageRefs[0]
        const media = image ? mediaContent(image, 'reference_image') : null
        if (media) content.push(media)
      }
      if (video) {
        if (!video.url) {
          throw new AppError(
            'provider.audioVideoRequiresUrl',
            undefined,
            '参考视频需要公网视频 URL，请先在设置中配置云端存储'
          )
        }
        content.push({
          type: 'video_url',
          video_url: { url: video.url },
          role: 'reference_video'
        })
      }
    }
  }

  const body: Record<string, unknown> = {
    model: model.remoteModel,
    content,
    output_format: outputFormat,
    audio_config: {
      sample_rate: Number(params.sample_rate ?? 44100),
      ...(task === 'scene'
        ? {
            speech_rate: Number(params.speech_rate ?? 0),
            loudness_rate: Number(params.loudness_rate ?? 0),
            pitch_rate: Number(params.pitch_rate ?? 0)
          }
        : {})
    },
    watermark: params.watermark === true
  }

  if (task === 'dubbing') {
    body.dubbing_config = {
      target_language: String(params.target_language ?? 'en')
    }
  }

  return body
}

/**
 * Seed Audio 1.5：同步 Content Generation API。
 * 四类任务靠 content[].role 区分：
 * - 文生音频：只有 text
 * - 参考生音频：reference_audio / reference_image / reference_video
 * - 音频分轨：separate_audio
 * - 视频翻配：dubbing_video + dubbing_config.target_language
 */
export async function generateAudioArk(
  model: ModelDef,
  provider: ProviderRuntime,
  prompt: string,
  params: Record<string, unknown>,
  refs: LoadedRef[],
  ctx: AdapterContext,
  video?: ArkAudioVideoInput
): Promise<ProviderOutput[]> {
  const baseUrl = normalizeBaseUrl(provider.baseUrl)
  const body = buildArkAudioBody(model, prompt, params, refs, video)
  applyModelRequestBody(body, model, { prompt, params, refs })

  ctx.onProgress(10, '提交音频生成任务')
  const response = await httpFetch(`${baseUrl}/contents/generations`, {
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
    const text = await response.text().catch(() => '')
    throw new AppError(
      'provider.httpError',
      { status: response.status, message: text.slice(0, 1000) },
      `HTTP ${response.status}: ${text.slice(0, 1000)}`
    )
  }

  const json = (await response.json()) as unknown
  const payload = isRecord(json) ? json : {}
  const audios =
    isRecord(payload.content) && Array.isArray(payload.content.audios)
      ? payload.content.audios
      : []

  if (audios.length === 0) {
    throw new AppError(
      'provider.audioMissing',
      undefined,
      '接口没有返回音频地址'
    )
  }

  const outputs: ProviderOutput[] = []
  for (let index = 0; index < audios.length; index += 1) {
    const item = audios[index]
    if (!isRecord(item) || typeof item.url !== 'string' || !item.url) continue
    ctx.onProgress(30 + Math.round(((index + 1) / audios.length) * 60), '下载音频')
    outputs.push({
      data: await download(item.url, ctx),
      mime:
        AUDIO_MIME[String(payload.output_format ?? formatOf(params))] ??
        'audio/wav'
    })
  }

  if (outputs.length === 0) {
    throw new AppError('provider.audioMissing', undefined, '音频地址无效')
  }
  return outputs
}
