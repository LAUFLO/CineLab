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

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function buildRecraftBody(
  model: ModelDef,
  prompt: string,
  params: Record<string, unknown>
): Record<string, unknown> {
  const vector = /_vector$/i.test(model.remoteModel)
  return {
    prompt,
    model: model.remoteModel,
    size: String(params.ratio ?? params.size ?? '1:1'),
    n: Math.max(1, Math.min(6, Number(params.n ?? 1))),
    response_format: 'b64_json',
    ...(vector ? {} : { image_format: String(params.image_format ?? 'png') })
  }
}

/** Recraft V4.1：同步 /images/generations，b64_json 返回。 */
export async function generateImageRecraft(
  model: ModelDef,
  provider: ProviderRuntime,
  prompt: string,
  params: Record<string, unknown>,
  ctx: AdapterContext
): Promise<ProviderOutput[]> {
  const base = normalizeBaseUrl(provider.baseUrl)
  const body = buildRecraftBody(model, prompt, params)
  applyModelRequestBody(body, model, { prompt, params })
  const vector = /_vector$/i.test(model.remoteModel)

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
  const items = isRecord(json) && Array.isArray(json.data) ? json.data : []
  const outputs: ProviderOutput[] = []

  for (const item of items) {
    if (!isRecord(item)) continue
    if (typeof item.b64_json === 'string' && item.b64_json) {
      outputs.push({
        data: Buffer.from(item.b64_json, 'base64'),
        mime: vector ? 'image/svg+xml' : 'image/png'
      })
    } else if (typeof item.url === 'string' && item.url) {
      const download = await httpFetch(item.url, { signal: ctx.signal })
      if (!download.ok) continue
      outputs.push({
        data: Buffer.from(await download.arrayBuffer()),
        mime:
          download.headers.get('content-type')?.split(';')[0] ??
          (vector ? 'image/svg+xml' : 'image/png')
      })
    }
  }

  if (outputs.length === 0) {
    throw new AppError('provider.imageMissing', undefined, '接口没有返回图片')
  }
  return outputs
}
