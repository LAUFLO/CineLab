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

const TTS_MIME: Record<string, string> = {
  mp3: 'audio/mpeg',
  ogg_opus: 'audio/ogg',
  pcm: 'audio/wav'
}

const DEFAULT_VOICE = 'multi_female_tuanzi_v3_uranus_bigtts'

interface TtsEvent {
  event?: string
  audio?: string
  error?: { code?: string; message?: string }
}

export function buildSeedTtsBody(
  model: ModelDef,
  text: string,
  params: Record<string, unknown>
): Record<string, unknown> {
  const format = String(params.format ?? 'mp3')
  return {
    text,
    model_id: model.remoteModel,
    output_format: {
      format: TTS_MIME[format] ? format : 'mp3',
      sample_rate: Number(params.sample_rate ?? 24000)
    },
    voice_settings: {
      speed: Number(params.speed ?? 1),
      ...(params.pitch !== undefined ? { pitch: Number(params.pitch) } : {}),
      ...(params.volume !== undefined ? { volume: Number(params.volume) } : {})
    },
    ...(params.language ? { language_code: String(params.language) } : {}),
    ...(params.watermark === true ? { aigc_watermark: true } : {})
  }
}

/**
 * Seed TTS 3.0：一次性提交完整文本，服务端以 JSONL 事件流返回 base64 音频。
 * 独立域名与独立 API Key，不能复用方舟 Bearer Key。
 */
export async function generateSpeechSeedTts(
  model: ModelDef,
  provider: ProviderRuntime,
  text: string,
  params: Record<string, unknown>,
  ctx: AdapterContext
): Promise<ProviderOutput[]> {
  if (!text.trim()) throw new AppError('generation.promptEmpty')

  const baseUrl = provider.baseUrl.trim().replace(/\/+$/, '')
  const voiceId = String(params.voice ?? DEFAULT_VOICE).trim() || DEFAULT_VOICE
  const format = String(params.format ?? 'mp3')
  const mime = TTS_MIME[format] ?? 'audio/mpeg'
  const body = buildSeedTtsBody(model, text, params)
  applyModelRequestBody(body, model, { prompt: text, params })

  ctx.onProgress(10, '提交语音合成任务')
  const response = await httpFetch(
    `${baseUrl}/api/v3/text-to-speech/${encodeURIComponent(voiceId)}/streaming`,
    {
      method: 'POST',
      headers: mergeHeaders(
        {
          'X-Api-Key': provider.apiKey,
          'Content-Type': 'application/json'
        },
        provider.headers
      ),
      body: JSON.stringify(body),
      signal: ctx.signal
    }
  )

  if (!response.ok) {
    const detail = await response.text().catch(() => '')
    throw new AppError(
      'provider.httpError',
      { status: response.status, message: detail.slice(0, 1000) },
      `HTTP ${response.status}: ${detail.slice(0, 1000)}`
    )
  }

  const raw = await response.text()
  const chunks: Buffer[] = []
  let failure: string | undefined
  let sawFinal = false

  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim()
    if (!trimmed) continue
    let event: TtsEvent
    try {
      event = JSON.parse(trimmed) as TtsEvent
    } catch {
      continue
    }
    if (event.event === 'audio' && event.audio) {
      chunks.push(Buffer.from(event.audio, 'base64'))
    } else if (event.event === 'error') {
      failure = event.error?.message ?? event.error?.code ?? '语音合成失败'
    } else if (event.event === 'final') {
      sawFinal = true
    }
  }

  if (chunks.length === 0) {
    throw new AppError(
      failure ? 'provider.upstreamError' : 'provider.audioMissing',
      failure ? { message: failure } : undefined,
      failure ?? '接口没有返回音频数据'
    )
  }
  if (!sawFinal) {
    // 非 JSONL 的兼容响应可能直接返回二进制；有音频就继续，不必因缺少 final 失败
    ctx.onProgress(90, '音频已接收（缺少结束事件）')
  }

  ctx.onProgress(95, '写入音频')
  return [{ data: Buffer.concat(chunks), mime }]
}
