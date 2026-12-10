import { AppError } from '@shared/errors'
import type { ModelDef } from '@shared/provider-schema'
import { httpFetch } from './http'
import { applyModelRequestForm } from './model-body'
import { mergeHeaders } from './headers'
import type {
  AdapterContext,
  ProviderOutput,
  ProviderRuntime
} from './openai-compat'
import { sleep } from './retry'

function normalizeBaseUrl(baseUrl: string): string {
  return baseUrl.trim().replace(/\/+$/, '')
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function buildStableAudioForm(
  prompt: string,
  params: Record<string, unknown>
): FormData {
  const form = new FormData()
  const duration = Math.max(1, Math.min(380, Number(params.duration ?? 60)))
  form.append('prompt', prompt)
  form.append('model', 'stable-audio-3')
  form.append('duration', String(duration))
  form.append('steps', String(Math.max(4, Math.min(8, Number(params.steps ?? 8)))))
  form.append(
    'cfg_scale',
    String(Math.max(1, Math.min(25, Number(params.cfg_scale ?? 1))))
  )
  form.append(
    'output_format',
    String(params.output_format ?? 'mp3') === 'wav' ? 'wav' : 'mp3'
  )
  if (params.seed !== undefined && Number(params.seed) > 0) {
    form.append('seed', String(Number(params.seed)))
  }
  return form
}

/** Stable Audio 3：异步提交，轮询 results/{id} 直到返回音频。 */
export async function generateMusicStability(
  model: ModelDef,
  provider: ProviderRuntime,
  prompt: string,
  params: Record<string, unknown>,
  ctx: AdapterContext
): Promise<ProviderOutput[]> {
  const base = normalizeBaseUrl(provider.baseUrl)
  const headers = mergeHeaders(
    {
      Authorization: `Bearer ${provider.apiKey}`,
      Accept: 'audio/*'
    },
    provider.headers
  )
  const form = buildStableAudioForm(prompt, params)
  applyModelRequestForm(form, model, { prompt, params })

  ctx.onProgress(10, '提交音乐生成请求')
  const submit = await httpFetch(
    `${base}/v2beta/audio/stable-audio/text-to-audio`,
    {
      method: 'POST',
      headers,
      body: form,
      signal: ctx.signal
    }
  )

  if (submit.status !== 202) {
    const detail = await submit.text().catch(() => '')
    throw new AppError(
      'provider.httpError',
      { status: submit.status, message: detail.slice(0, 1000) },
      `HTTP ${submit.status}: ${detail.slice(0, 1000)}`
    )
  }

  const created = (await submit.json()) as unknown
  const id = isRecord(created) ? String(created.id ?? '') : ''
  if (!id) {
    throw new AppError('provider.missingTaskId', undefined, '接口没有返回 generation id')
  }

  ctx.onProgress(20, '任务已创建，等待生成')
  for (let attempt = 0; attempt < 120; attempt += 1) {
    await sleep(5000, ctx.signal)
    const response = await httpFetch(
      `${base}/v2beta/audio/results/${encodeURIComponent(id)}`,
      { headers, signal: ctx.signal }
    )
    if (response.status === 202) {
      ctx.onProgress(
        Math.min(20 + Math.round((attempt / 40) * 65), 85),
        '生成中'
      )
      continue
    }
    if (response.status !== 200) {
      const detail = await response.text().catch(() => '')
      throw new AppError(
        'provider.queryHttpError',
        { status: response.status, message: detail.slice(0, 1000) },
        `获取音频失败 HTTP ${response.status}`
      )
    }
    return [
      {
        data: Buffer.from(await response.arrayBuffer()),
        mime:
          response.headers.get('content-type')?.split(';')[0] ??
          (String(params.output_format ?? 'mp3') === 'wav'
            ? 'audio/wav'
            : 'audio/mpeg')
      }
    ]
  }

  throw new AppError('provider.audioTimeout', undefined, '音乐任务超时')
}
