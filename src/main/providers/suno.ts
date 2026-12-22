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
import { sleep } from './retry'

function normalizeBaseUrl(baseUrl: string): string {
  return baseUrl.trim().replace(/\/+$/, '')
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function buildSunoBody(
  prompt: string,
  params: Record<string, unknown>
): Record<string, unknown> {
  const duration = Number(params.duration ?? 120)
  return {
    custom: true,
    instrumental: params.instrumental === true,
    mv: String(params.mv ?? 'chirp-v6'),
    title: String(params.title ?? 'CineLab Track'),
    tags: String(params.style ?? params.tags ?? 'cinematic'),
    prompt,
    duration: Math.max(10, Math.min(360, duration)),
    audio_format:
      String(params.audio_format ?? 'mp3') === 'wav'
        ? 'wav'
        : String(params.audio_format ?? 'mp3') === 'm4a'
          ? 'm4a'
          : 'mp3',
    ...(params.negative_tags
      ? { negative_tags: String(params.negative_tags) }
      : {}),
    ...(params.vocal_gender ? { vocal_gender: String(params.vocal_gender) } : {}),
    ...(params.auto_lyrics !== undefined
      ? { auto_lyrics: params.auto_lyrics === true }
      : {})
  }
}

function mimeOf(format: string): string {
  if (format === 'wav') return 'audio/wav'
  if (format === 'm4a') return 'audio/mp4'
  return 'audio/mpeg'
}

async function download(
  url: string,
  mime: string,
  ctx: AdapterContext
): Promise<ProviderOutput> {
  ctx.onProgress(92, '下载音频')
  const response = await httpFetch(url, { signal: ctx.signal })
  if (!response.ok) {
    throw new AppError('provider.downloadAudioFailed', {
      status: response.status
    })
  }
  return {
    data: Buffer.from(await response.arrayBuffer()),
    mime: response.headers.get('content-type')?.split(';')[0] ?? mime
  }
}

/**
 * Suno 第三方实验适配器（TTAPI 契约）。
 *
 * 这不是 Suno 官方 API：官方只有 partner beta，没有公开 schema。
 * 字段、模型名和价格都以第三方文档为准，置信度 low。
 */
export async function generateMusicSuno(
  model: ModelDef,
  provider: ProviderRuntime,
  prompt: string,
  params: Record<string, unknown>,
  ctx: AdapterContext
): Promise<ProviderOutput[]> {
  const base = normalizeBaseUrl(provider.baseUrl)
  const headers = mergeHeaders(
    {
      'TT-API-KEY': provider.apiKey,
      'Content-Type': 'application/json'
    },
    provider.headers
  )
  const body = buildSunoBody(prompt, params)
  applyModelRequestBody(body, model, { prompt, params })

  ctx.onProgress(10, '提交 Suno 任务（第三方）')
  const submit = await httpFetch(`${base}/suno/v1/music`, {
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
  const createdData = isRecord(created) && isRecord(created.data) ? created.data : {}
  const jobId = String(createdData.jobId ?? '')
  if (!jobId) {
    throw new AppError('provider.missingTaskId', undefined, '接口没有返回 jobId')
  }

  ctx.onProgress(20, '任务已创建，等待生成')
  for (let attempt = 0; attempt < (ctx.runtime?.pollMaxAttempts ?? 180); attempt += 1) {
    await sleep(ctx.runtime?.pollIntervalMs ?? 5000, ctx.signal)
    const response = await httpFetch(
      `${base}/suno/v2/fetch?jobId=${encodeURIComponent(jobId)}`,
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
    if (payload.status === 'FAILED') {
      throw new AppError(
        'provider.upstreamError',
        { message: String(payload.message ?? 'Suno 任务失败') },
        String(payload.message ?? 'Suno 任务失败')
      )
    }
    if (payload.status === 'SUCCESS') {
      const data = isRecord(payload.data) ? payload.data : {}
      const musics = Array.isArray(data.musics) ? data.musics : []
      const urls = musics
        .map((item) => (isRecord(item) ? String(item.audioUrl ?? '') : ''))
        .filter(Boolean)
      if (urls.length === 0) {
        throw new AppError('provider.audioMissing', undefined, '任务成功但没有返回音频')
      }
      const mime = mimeOf(String(body.audio_format ?? 'mp3'))
      const outputs: ProviderOutput[] = []
      for (const url of urls) outputs.push(await download(url, mime, ctx))
      return outputs
    }
    ctx.onProgress(
      Math.min(20 + Math.round((attempt / 40) * 65), 85),
      '生成中'
    )
  }

  throw new AppError('provider.audioTimeout', undefined, 'Suno 任务超时')
}
