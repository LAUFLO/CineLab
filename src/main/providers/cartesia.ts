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

function normalizeBaseUrl(baseUrl: string): string {
  return baseUrl.trim().replace(/\/+$/, '')
}

export function buildCartesiaBody(
  model: ModelDef,
  text: string,
  params: Record<string, unknown>
): Record<string, unknown> {
  const container = String(params.container ?? 'mp3') === 'wav' ? 'wav' : 'mp3'
  const sampleRate = Number(params.sample_rate ?? 44100)
  return {
    model_id: String(params.model_id ?? model.remoteModel),
    transcript: text,
    voice: String(params.voice_id ?? 'db6b0ed5-d5d3-463d-ae85-518a07d3c2b4'),
    output_format:
      container === 'wav'
        ? { container: 'wav', encoding: 'pcm_s16le', sample_rate: sampleRate }
        : {
            container: 'mp3',
            sample_rate: sampleRate,
            bit_rate: Number(params.bit_rate ?? 128000)
          },
    ...(params.language ? { language: String(params.language) } : {}),
    generation_config: {
      volume: Number(params.volume ?? 1),
      speed: Number(params.speed ?? 1)
    }
  }
}

/** Cartesia Sonic 3.6：/tts/bytes 直接返回音频字节。 */
export async function generateSpeechCartesia(
  model: ModelDef,
  provider: ProviderRuntime,
  text: string,
  params: Record<string, unknown>,
  ctx: AdapterContext
): Promise<ProviderOutput[]> {
  const base = normalizeBaseUrl(provider.baseUrl)
  const body = buildCartesiaBody(model, text, params)
  applyModelRequestBody(body, model, { prompt: text, params })
  const container = String(params.container ?? 'mp3') === 'wav' ? 'wav' : 'mp3'

  ctx.onProgress(10, '提交语音合成请求')
  const response = await httpFetch(`${base}/tts/bytes`, {
    method: 'POST',
    headers: mergeHeaders(
      {
        Authorization: `Bearer ${provider.apiKey}`,
        'Cartesia-Version': '2026-08-14',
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

  return [
    {
      data: Buffer.from(await response.arrayBuffer()),
      mime: container === 'wav' ? 'audio/wav' : 'audio/mpeg'
    }
  ]
}
