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

export function buildFishBody(
  text: string,
  params: Record<string, unknown>
): Record<string, unknown> {
  return {
    text,
    format: String(params.format ?? 'mp3') === 'wav' ? 'wav' : 'mp3',
    sample_rate: Number(params.sample_rate ?? 44100),
    mp3_bitrate: Number(params.mp3_bitrate ?? 128),
    latency: String(params.latency ?? 'normal'),
    prosody: {
      speed: Number(params.speed ?? 1),
      volume: Number(params.volume ?? 0)
    },
    ...(params.reference_id
      ? { reference_id: String(params.reference_id) }
      : {})
  }
}

/** Fish Audio S3 Pro：POST /v1/tts，model 走请求头。 */
export async function generateSpeechFish(
  model: ModelDef,
  provider: ProviderRuntime,
  text: string,
  params: Record<string, unknown>,
  ctx: AdapterContext
): Promise<ProviderOutput[]> {
  const base = normalizeBaseUrl(provider.baseUrl)
  const body = buildFishBody(text, params)
  applyModelRequestBody(body, model, { prompt: text, params })
  const format = String(params.format ?? 'mp3') === 'wav' ? 'wav' : 'mp3'

  ctx.onProgress(10, '提交语音合成请求')
  const response = await httpFetch(`${base}/v1/tts`, {
    method: 'POST',
    headers: mergeHeaders(
      {
        Authorization: `Bearer ${provider.apiKey}`,
        'Content-Type': 'application/json',
        model: String(params.model_id ?? model.remoteModel)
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
      mime: format === 'wav' ? 'audio/wav' : 'audio/mpeg'
    }
  ]
}
