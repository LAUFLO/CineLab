import { AppError } from '@shared/errors'
import type { ModelDef } from '@shared/provider-schema'
import { httpFetch } from './http'
import { applyModelRequestBody, applyModelRequestForm } from './model-body'
import { mergeHeaders } from './headers'
import type {
  AdapterContext,
  ProviderOutput,
  ProviderRuntime
} from './openai-compat'
import type { LoadedRef } from './media'
import { sleep } from './retry'

export interface ElevenLabsVideoInput {
  dataUrl: string
  mime: string
  absolutePath?: string
}

function normalizeBaseUrl(baseUrl: string): string {
  return baseUrl.trim().replace(/\/+$/, '')
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function mimeOfFormat(format: string): string {
  if (format.startsWith('mp3')) return 'audio/mpeg'
  if (format.startsWith('wav')) return 'audio/wav'
  if (format.startsWith('pcm')) return 'audio/wav'
  if (format.startsWith('opus')) return 'audio/ogg'
  if (format.startsWith('flac')) return 'audio/flac'
  return 'audio/mpeg'
}

function parseDataUrl(dataUrl: string): { blob: Blob; filename: string } | null {
  const match = /^data:([^;]+);base64,(.+)$/s.exec(dataUrl)
  if (!match) return null
  const mime = match[1]
  const ext = mime.includes('mp4')
    ? 'mp4'
    : mime.includes('wav')
      ? 'wav'
      : mime.includes('mpeg')
        ? 'mp3'
        : 'bin'
  return {
    blob: new Blob([Buffer.from(match[2], 'base64')], { type: mime }),
    filename: `source.${ext}`
  }
}

async function downloadAudio(
  url: string,
  fallbackMime: string,
  ctx: AdapterContext
): Promise<ProviderOutput> {
  ctx.onProgress(92, '下载音频')
  const response = await httpFetch(url, { signal: ctx.signal })
  if (!response.ok) {
    const detail = await response.text().catch(() => '')
    throw new AppError(
      'provider.downloadAudioFailed',
      { status: response.status, message: detail.slice(0, 400) },
      `下载音频失败 HTTP ${response.status}`
    )
  }
  return {
    data: Buffer.from(await response.arrayBuffer()),
    mime: response.headers.get('content-type')?.split(';')[0] ?? fallbackMime
  }
}

function createHeaders(provider: ProviderRuntime): Record<string, string> {
  return mergeHeaders({ 'xi-api-key': provider.apiKey }, provider.headers)
}

export function buildElevenLabsTtsBody(
  model: ModelDef,
  text: string,
  params: Record<string, unknown>
): Record<string, unknown> {
  const modelId = String(params.model_id ?? model.remoteModel)
  const speed = Number(params.speed ?? 1)
  return {
    text,
    model_id: modelId,
    voice_settings: {
      stability: Number(params.stability ?? 0.5),
      similarity_boost: Number(params.similarity_boost ?? 0.75),
      ...(modelId === 'eleven_v4' || modelId === 'eleven_v4_turbo'
        ? {}
        : { speed })
    },
    ...(params.language ? { language_code: String(params.language) } : {})
  }
}

export async function generateSpeechElevenLabs(
  model: ModelDef,
  provider: ProviderRuntime,
  text: string,
  params: Record<string, unknown>,
  ctx: AdapterContext
): Promise<ProviderOutput[]> {
  const base = normalizeBaseUrl(provider.baseUrl)
  const voiceId = String(params.voice_id ?? 'JBFqnCBsd6RMkjVDRZzb')
  const format = String(params.output_format ?? 'mp3_44100_128')
  const body = buildElevenLabsTtsBody(model, text, params)
  applyModelRequestBody(body, model, { prompt: text, params })

  ctx.onProgress(10, '提交语音合成请求')
  const response = await httpFetch(
    `${base}/text-to-speech/${encodeURIComponent(voiceId)}?output_format=${encodeURIComponent(format)}`,
    {
      method: 'POST',
      headers: mergeHeaders(
        { ...createHeaders(provider), 'Content-Type': 'application/json' },
        {}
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

  return [
    {
      data: Buffer.from(await response.arrayBuffer()),
      mime: mimeOfFormat(format)
    }
  ]
}

export function buildElevenLabsMusicBody(
  prompt: string,
  params: Record<string, unknown>
): Record<string, unknown> {
  const seconds = Math.max(3, Math.min(600, Number(params.duration ?? 60)))
  return {
    prompt,
    model_id: String(params.model_id ?? 'music_v2_5'),
    music_length_ms: Math.round(seconds * 1000),
    force_instrumental: params.instrumental === true
  }
}

export async function generateMusicElevenLabs(
  model: ModelDef,
  provider: ProviderRuntime,
  prompt: string,
  params: Record<string, unknown>,
  ctx: AdapterContext
): Promise<ProviderOutput[]> {
  const base = normalizeBaseUrl(provider.baseUrl)
  const format = String(params.output_format ?? 'mp3_44100_128')
  const body = buildElevenLabsMusicBody(prompt, params)
  applyModelRequestBody(body, model, { prompt, params })

  ctx.onProgress(10, '提交音乐生成请求')
  const response = await httpFetch(
    `${base}/music?output_format=${encodeURIComponent(format)}`,
    {
      method: 'POST',
      headers: mergeHeaders(
        { ...createHeaders(provider), 'Content-Type': 'application/json' },
        {}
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

  return [
    {
      data: Buffer.from(await response.arrayBuffer()),
      mime: mimeOfFormat(format)
    }
  ]
}

export function buildElevenLabsSfxBody(
  prompt: string,
  params: Record<string, unknown>
): Record<string, unknown> {
  const duration = Number(params.duration ?? 5)
  const body: Record<string, unknown> = {
    text: prompt,
    model_id: String(params.model_id ?? 'eleven_text_to_sound_v3'),
    prompt_influence: Number(params.prompt_influence ?? 0.3)
  }
  if (Number.isFinite(duration) && duration > 0) {
    body.duration_seconds = Math.max(0.5, Math.min(30, duration))
  }
  return body
}

export async function generateSfxElevenLabs(
  model: ModelDef,
  provider: ProviderRuntime,
  prompt: string,
  params: Record<string, unknown>,
  ctx: AdapterContext
): Promise<ProviderOutput[]> {
  const base = normalizeBaseUrl(provider.baseUrl)
  const format = String(params.output_format ?? 'mp3_44100_128')
  const body = buildElevenLabsSfxBody(prompt, params)
  applyModelRequestBody(body, model, { prompt, params })

  ctx.onProgress(10, '提交音效生成请求')
  const response = await httpFetch(
    `${base}/sound-generation?output_format=${encodeURIComponent(format)}`,
    {
      method: 'POST',
      headers: mergeHeaders(
        { ...createHeaders(provider), 'Content-Type': 'application/json' },
        {}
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

  return [
    {
      data: Buffer.from(await response.arrayBuffer()),
      mime: mimeOfFormat(format)
    }
  ]
}

/** ElevenLabs Dubbing v2：项目 → 目标语言 → 下载 FLAC。 */
export async function generateDubbingElevenLabs(
  model: ModelDef,
  provider: ProviderRuntime,
  params: Record<string, unknown>,
  ctx: AdapterContext,
  video?: ElevenLabsVideoInput,
  refs: LoadedRef[] = []
): Promise<ProviderOutput[]> {
  const base = normalizeBaseUrl(provider.baseUrl)
  const source = video?.dataUrl ?? refs.find((ref) => ref.media === 'audio')?.dataUrl
  if (!source) {
    throw new AppError(
      'provider.dubbingNeedsSource',
      undefined,
      '视频翻配需要源视频或音频'
    )
  }
  const parsed = parseDataUrl(source)
  if (!parsed) {
    throw new AppError('provider.dubbingSourceInvalid', undefined, '源文件解析失败')
  }

  const form = new FormData()
  form.append('file', parsed.blob, parsed.filename)
  form.append('model_id', 'dubbing_v2')
  form.append('target_language', String(params.target_language ?? 'es'))
  if (params.source_language) {
    form.append('source_language', String(params.source_language))
  }
  applyModelRequestForm(form, model, { params })

  ctx.onProgress(5, '创建翻配项目')
  const create = await httpFetch(`${base}/dubbing/project`, {
    method: 'POST',
    headers: createHeaders(provider),
    body: form,
    signal: ctx.signal
  })
  if (!create.ok) {
    const detail = await create.text().catch(() => '')
    throw new AppError(
      'provider.httpError',
      { status: create.status, message: detail.slice(0, 1000) },
      `HTTP ${create.status}: ${detail.slice(0, 1000)}`
    )
  }

  const created = (await create.json()) as unknown
  const project = isRecord(created) ? created : {}
  const projectId = String(project.project_id ?? '')
  if (!projectId) {
    throw new AppError('provider.missingTaskId', undefined, '接口没有返回 project_id')
  }

  let languageId = Array.isArray(project.language_ids)
    ? String(project.language_ids[0] ?? '')
    : ''

  ctx.onProgress(10, '等待源视频转写')
  for (let attempt = 0; attempt < (ctx.runtime?.pollMaxAttempts ?? 120); attempt += 1) {
    await sleep(ctx.runtime?.pollIntervalMs ?? 5000, ctx.signal)
    const response = await httpFetch(
      `${base}/dubbing/project/${encodeURIComponent(projectId)}`,
      { headers: createHeaders(provider), signal: ctx.signal }
    )
    if (!response.ok) {
      const detail = await response.text().catch(() => '')
      throw new AppError(
        'provider.queryHttpError',
        { status: response.status, message: detail.slice(0, 1000) },
        `查询翻配项目失败 HTTP ${response.status}`
      )
    }
    const status = (await response.json()) as unknown
    const payload = isRecord(status) ? status : {}
    if (payload.status === 'failed') {
      throw new AppError('provider.upstreamError', undefined, '翻配项目准备失败')
    }
    if (payload.status === 'ready') {
      if (!languageId) {
        const language = Array.isArray(payload.language_ids)
          ? String(payload.language_ids[0] ?? '')
          : ''
        languageId = language
      }
      break
    }
  }

  if (!languageId) {
    ctx.onProgress(30, '创建目标语言')
    const languageResponse = await httpFetch(
      `${base}/dubbing/project/${encodeURIComponent(projectId)}/language`,
      {
        method: 'POST',
        headers: mergeHeaders(
          { ...createHeaders(provider), 'Content-Type': 'application/json' },
          {}
        ),
        body: JSON.stringify({
          target_language: String(params.target_language ?? 'es')
        }),
        signal: ctx.signal
      }
    )
    if (!languageResponse.ok) {
      const detail = await languageResponse.text().catch(() => '')
      throw new AppError(
        'provider.httpError',
        { status: languageResponse.status, message: detail.slice(0, 1000) },
        `创建目标语言失败 HTTP ${languageResponse.status}`
      )
    }
    const language = (await languageResponse.json()) as unknown
    languageId = isRecord(language) ? String(language.language_id ?? '') : ''
  }
  if (!languageId) {
    throw new AppError(
      'provider.missingTaskId',
      undefined,
      '接口没有返回 language_id'
    )
  }

  ctx.onProgress(40, '生成翻配音轨')
  for (let attempt = 0; attempt < (ctx.runtime?.pollMaxAttempts ?? 120); attempt += 1) {
    await sleep(ctx.runtime?.pollIntervalMs ?? 5000, ctx.signal)
    const response = await httpFetch(
      `${base}/dubbing/project/${encodeURIComponent(projectId)}/language/${encodeURIComponent(languageId)}`,
      { headers: createHeaders(provider), signal: ctx.signal }
    )
    if (!response.ok) {
      const detail = await response.text().catch(() => '')
      throw new AppError(
        'provider.queryHttpError',
        { status: response.status, message: detail.slice(0, 1000) },
        `查询翻配语言失败 HTTP ${response.status}`
      )
    }
    const status = (await response.json()) as unknown
    const payload = isRecord(status) ? status : {}
    if (payload.status === 'failed') {
      throw new AppError('provider.upstreamError', undefined, '翻配音轨生成失败')
    }
    if (payload.status === 'completed') {
      const outputs = isRecord(payload.outputs) ? payload.outputs : {}
      const url = String(outputs.lossless_audio ?? outputs.audio ?? '')
      if (!url) {
        throw new AppError(
          'provider.audioMissing',
          undefined,
          '翻配完成但没有返回音频地址'
        )
      }
      return [await downloadAudio(url, 'audio/flac', ctx)]
    }
    ctx.onProgress(
      Math.min(40 + Math.round((attempt / 40) * 50), 90),
      '翻配中'
    )
  }

  throw new AppError('provider.dubbingTimeout', undefined, '翻配任务超时')
}

export async function generateAudioElevenLabs(
  model: ModelDef,
  provider: ProviderRuntime,
  prompt: string,
  params: Record<string, unknown>,
  refs: LoadedRef[],
  ctx: AdapterContext,
  video?: ElevenLabsVideoInput
): Promise<ProviderOutput[]> {
  const kind = String(params.kind ?? 'tts')
  if (kind === 'music') {
    return generateMusicElevenLabs(model, provider, prompt, params, ctx)
  }
  if (kind === 'sfx') {
    return generateSfxElevenLabs(model, provider, prompt, params, ctx)
  }
  if (kind === 'dubbing') {
    return generateDubbingElevenLabs(
      model,
      provider,
      params,
      ctx,
      video,
      refs
    )
  }
  return generateSpeechElevenLabs(model, provider, prompt, params, ctx)
}
