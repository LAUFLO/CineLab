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
import { sleep } from './retry'

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function normalizeBaseUrl(baseUrl: string): string {
  return baseUrl.trim().replace(/\/+$/, '')
}

function apiBase(baseUrl: string): string {
  return /\/v1beta$/i.test(baseUrl) ? baseUrl : `${baseUrl}/v1beta`
}

function base64Of(ref: LoadedRef): string {
  if (ref.base64) return ref.base64
  const match = /^data:[^;]+;base64,(.+)$/s.exec(ref.dataUrl)
  return match?.[1] ?? ''
}

function mimeOf(ref: LoadedRef): string {
  return ref.mime ?? /^data:([^;]+)/.exec(ref.dataUrl)?.[1] ?? 'image/png'
}

function imageParts(refs: LoadedRef[]): Record<string, unknown>[] {
  return refs
    .filter((ref) => ref.media === 'image')
    .map((ref) => ({
      inlineData: {
        mimeType: mimeOf(ref),
        data: base64Of(ref)
      }
    }))
}

function vertexImage(ref: LoadedRef | undefined): Record<string, unknown> | undefined {
  if (!ref) return undefined
  return {
    bytesBase64Encoded: base64Of(ref),
    mimeType: mimeOf(ref)
  }
}

async function download(url: string, headers: Record<string, string>, ctx: AdapterContext): Promise<ProviderOutput> {
  ctx.onProgress(92, '下载视频')
  const response = await httpFetch(url, { headers, signal: ctx.signal })
  if (!response.ok) {
    const detail = await response.text().catch(() => '')
    throw new AppError(
      'provider.downloadVideoFailed',
      { status: response.status, message: detail.slice(0, 400) },
      `下载视频失败 HTTP ${response.status}`
    )
  }
  const mime = response.headers.get('content-type')?.split(';')[0] ?? 'video/mp4'
  return { data: Buffer.from(await response.arrayBuffer()), mime }
}

function decodeBase64Video(value: unknown): ProviderOutput | null {
  if (typeof value !== 'string' || !value) return null
  if (value.startsWith('data:')) {
    const match = /^data:([^;]+);base64,(.+)$/s.exec(value)
    if (!match) return null
    return { data: Buffer.from(match[2], 'base64'), mime: match[1] }
  }
  return { data: Buffer.from(value, 'base64'), mime: 'video/mp4' }
}

export function buildOmniBody(
  model: ModelDef,
  prompt: string,
  params: Record<string, unknown>,
  refs: LoadedRef[]
): Record<string, unknown> {
  const first = refs.find((ref) => ref.role === 'firstFrame')
  const references = refs.filter((ref) => ref.role === 'reference')
  const duration = Math.max(3, Math.min(15, Number(params.duration ?? 10)))
  const task = String(
    params.task ??
      (first ? 'image_to_video' : references.length > 0 ? 'reference_to_video' : 'text_to_video')
  )

  const input: Record<string, unknown>[] = [{ type: 'text', text: prompt }]
  if (first) {
    input.push({
      type: 'image',
      data: base64Of(first),
      mime_type: mimeOf(first)
    })
  }
  for (const ref of references.slice(0, 6)) {
    input.push({
      type: 'image',
      data: base64Of(ref),
      mime_type: mimeOf(ref)
    })
  }

  return {
    model: model.remoteModel,
    store: true,
    input,
    response_format: [
      {
        type: 'video',
        delivery: 'inline',
        aspect_ratio: String(params.ratio ?? '16:9'),
        resolution: String(params.resolution ?? '720p'),
        duration: `${duration}s`
      }
    ],
    generation_config: {
      video_config: { task }
    }
  }
}

function omniVideoFromPayload(
  payload: Record<string, unknown>
): { data?: string; uri?: string; mime?: string } | null {
  const steps = Array.isArray(payload.steps) ? payload.steps : []
  for (const step of steps) {
    if (!isRecord(step) || step.type !== 'model_output') continue
    const content = Array.isArray(step.content) ? step.content : []
    for (const item of content) {
      if (!isRecord(item) || item.type !== 'video') continue
      return {
        ...(typeof item.data === 'string' ? { data: item.data } : {}),
        ...(typeof item.uri === 'string' ? { uri: item.uri } : {}),
        mime: typeof item.mime_type === 'string' ? item.mime_type : 'video/mp4'
      }
    }
  }
  return null
}

/**
 * Gemini Omni 1.2 Flash：Interactions API。
 * - Gemini API：/v1beta/interactions
 * - Vertex：/v1beta1/projects/{project}/locations/global/interactions
 */
export async function generateVideoGeminiOmni(
  model: ModelDef,
  provider: ProviderRuntime,
  prompt: string,
  params: Record<string, unknown>,
  refs: LoadedRef[],
  ctx: AdapterContext
): Promise<ProviderOutput[]> {
  const base = normalizeBaseUrl(provider.baseUrl)
  const isVertex = /aiplatform\.googleapis\.com|\/projects\//i.test(base)
  const interactionsUrl = isVertex
    ? `${base}/interactions`
    : `${apiBase(base)}/interactions`
  const headers = isVertex
    ? mergeHeaders(
        {
          Authorization: `Bearer ${provider.apiKey}`,
          'Content-Type': 'application/json'
        },
        provider.headers
      )
    : mergeHeaders(
        {
          'x-goog-api-key': provider.apiKey,
          'Content-Type': 'application/json'
        },
        provider.headers
      )

  const body = buildOmniBody(model, prompt, params, refs)
  applyModelRequestBody(body, model, { prompt, params, refs })
  ctx.onProgress(5, '提交视频任务')
  const submit = await httpFetch(interactionsUrl, {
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

  let payload = (await submit.json()) as unknown
  let interaction = isRecord(payload) ? payload : {}
  const id = String(interaction.id ?? '')

  for (let attempt = 0; attempt < 180; attempt += 1) {
    if (interaction.status === 'failed') {
      throw new AppError('provider.videoTaskFailed', undefined, '视频生成失败')
    }
    if (interaction.status === 'completed') {
      const video = omniVideoFromPayload(interaction)
      if (!video) {
        throw new AppError(
          'provider.videoUrlMissing',
          undefined,
          '任务完成但没有返回视频'
        )
      }
      if (video.data) {
        return [
          {
            data: Buffer.from(video.data, 'base64'),
            mime: video.mime ?? 'video/mp4'
          }
        ]
      }
      if (video.uri) {
        return [await download(video.uri, headers, ctx)]
      }
    }

    if (!id) {
      throw new AppError('provider.missingTaskId', undefined, '接口没有返回 interaction id')
    }
    await sleep(5000, ctx.signal)
    const response = await httpFetch(
      `${interactionsUrl}/${encodeURIComponent(id)}`,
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
    payload = await response.json()
    interaction = isRecord(payload) ? payload : {}
    ctx.onProgress(
      Math.min(10 + Math.round((attempt / 40) * 75), 85),
      '生成中'
    )
  }

  throw new AppError('provider.videoTaskTimeout', undefined, '视频任务超时')
}

export function buildGeminiTtsBody(
  text: string,
  params: Record<string, unknown>
): Record<string, unknown> {
  const voice = String(params.voice ?? 'Kore')
  return {
    contents: [
      {
        role: 'user',
        parts: [
          {
            text,
            ...(params.style ? { speechMetadata: { style: String(params.style) } } : {})
          }
        ]
      }
    ],
    generationConfig: {
      responseModalities: ['AUDIO'],
      speechConfig: {
        voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } },
        ...(params.language ? { languageCode: String(params.language) } : {})
      }
    }
  }
}

/** Gemini 3.8 Flash TTS：generateContent，返回完整 WAV。 */
export async function generateSpeechGemini(
  model: ModelDef,
  provider: ProviderRuntime,
  text: string,
  params: Record<string, unknown>,
  ctx: AdapterContext
): Promise<ProviderOutput[]> {
  const base = apiBase(normalizeBaseUrl(provider.baseUrl))
  const body = buildGeminiTtsBody(text, params)
  applyModelRequestBody(body, model, { prompt: text, params })

  ctx.onProgress(10, '提交语音合成请求')
  const response = await httpFetch(
    `${base}/models/${encodeURIComponent(model.remoteModel)}:generateContent`,
    {
      method: 'POST',
      headers: mergeHeaders(
        {
          'x-goog-api-key': provider.apiKey,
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

  const json = (await response.json()) as unknown
  const payload = isRecord(json) ? json : {}
  const candidates = Array.isArray(payload.candidates) ? payload.candidates : []
  for (const candidate of candidates) {
    if (!isRecord(candidate) || !isRecord(candidate.content)) continue
    const parts = Array.isArray(candidate.content.parts)
      ? candidate.content.parts
      : []
    for (const part of parts) {
      if (!isRecord(part) || !isRecord(part.inlineData)) continue
      const data = String(part.inlineData.data ?? '')
      if (!data) continue
      return [
        {
          data: Buffer.from(data, 'base64'),
          mime: String(part.inlineData.mimeType ?? 'audio/wav')
        }
      ]
    }
  }

  throw new AppError('provider.audioMissing', undefined, '接口没有返回音频')
}

export function buildLyriaBody(
  model: ModelDef,
  prompt: string,
  params: Record<string, unknown>,
  isVertex: boolean
): Record<string, unknown> {
  const textPart = { type: 'text', text: prompt }
  return {
    model: model.remoteModel,
    ...(isVertex
      ? { input: [{ type: 'user_input', content: [textPart] }] }
      : { input: prompt }),
    response_modalities: ['audio'],
    ...(params.lyrics ? { lyrics: String(params.lyrics) } : {})
  }
}

function lyriaAudioFromPayload(
  payload: Record<string, unknown>
): { data?: string; uri?: string; mime?: string } | null {
  const steps = Array.isArray(payload.steps) ? payload.steps : []
  for (const step of steps) {
    if (!isRecord(step) || step.type !== 'model_output') continue
    const content = Array.isArray(step.content) ? step.content : []
    for (const item of content) {
      if (!isRecord(item) || item.type !== 'audio') continue
      return {
        ...(typeof item.data === 'string' ? { data: item.data } : {}),
        ...(typeof item.uri === 'string' ? { uri: item.uri } : {}),
        mime: typeof item.mime_type === 'string' ? item.mime_type : 'audio/mpeg'
      }
    }
  }
  return null
}

/** Lyria 3：Interactions API，30s clip 或完整歌曲，返回 MP3。 */
export async function generateMusicLyria(
  model: ModelDef,
  provider: ProviderRuntime,
  prompt: string,
  params: Record<string, unknown>,
  ctx: AdapterContext
): Promise<ProviderOutput[]> {
  const base = normalizeBaseUrl(provider.baseUrl)
  const isVertex = /aiplatform\.googleapis\.com|\/projects\//i.test(base)
  const interactionsUrl = isVertex
    ? `${base}/interactions`
    : `${apiBase(base)}/interactions`
  const headers = isVertex
    ? mergeHeaders(
        {
          Authorization: `Bearer ${provider.apiKey}`,
          'Content-Type': 'application/json'
        },
        provider.headers
      )
    : mergeHeaders(
        {
          'x-goog-api-key': provider.apiKey,
          'Content-Type': 'application/json'
        },
        provider.headers
      )

  const body = buildLyriaBody(model, prompt, params, isVertex)
  applyModelRequestBody(body, model, { prompt, params })
  ctx.onProgress(10, '提交音乐生成请求')
  const submit = await httpFetch(interactionsUrl, {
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

  let payload = (await submit.json()) as unknown
  let interaction = isRecord(payload) ? payload : {}
  const id = String(interaction.id ?? '')

  for (let attempt = 0; attempt < 120; attempt += 1) {
    if (interaction.status === 'failed') {
      throw new AppError('provider.upstreamError', undefined, '音乐生成失败')
    }
    if (interaction.status === 'completed') {
      const audio = lyriaAudioFromPayload(interaction)
      if (!audio) {
        throw new AppError('provider.audioMissing', undefined, '接口没有返回音频')
      }
      if (audio.data) {
        return [
          {
            data: Buffer.from(audio.data, 'base64'),
            mime: audio.mime ?? 'audio/mpeg'
          }
        ]
      }
      if (audio.uri) {
        return [
          await download(audio.uri, headers, ctx).then((output) => ({
            ...output,
            mime: audio.mime ?? output.mime
          }))
        ]
      }
    }
    if (!id) {
      throw new AppError('provider.missingTaskId', undefined, '接口没有返回 interaction id')
    }
    await sleep(5000, ctx.signal)
    const response = await httpFetch(
      `${interactionsUrl}/${encodeURIComponent(id)}`,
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
    payload = await response.json()
    interaction = isRecord(payload) ? payload : {}
    ctx.onProgress(
      Math.min(10 + Math.round((attempt / 30) * 75), 85),
      '生成中'
    )
  }

  throw new AppError('provider.videoTaskTimeout', undefined, '音乐任务超时')
}

export function buildGeminiImageBody(
  prompt: string,
  params: Record<string, unknown>,
  refs: LoadedRef[]
): Record<string, unknown> {
  const config = isRecord(params.image_config) ? params.image_config : {}
  const aspectRatio = String(
    params.aspect_ratio ?? config.aspect_ratio ?? '1:1'
  )
  const imageSize = String(params.image_size ?? config.image_size ?? '1K')
  return {
    contents: [
      {
        role: 'user',
        parts: [...imageParts(refs), { text: prompt }]
      }
    ],
    generationConfig: {
      responseModalities: ['IMAGE'],
      imageConfig: {
        aspectRatio,
        imageSize
      }
    }
  }
}

/**
 * Nano Banana 2.1：Gemini 原生 generateContent。
 * 参考图放在 contents[].parts[].inlineData，比例/档位放在 generationConfig.imageConfig。
 */
export async function generateImageGemini(
  model: ModelDef,
  provider: ProviderRuntime,
  prompt: string,
  params: Record<string, unknown>,
  refs: LoadedRef[],
  ctx: AdapterContext
): Promise<ProviderOutput[]> {
  const base = apiBase(normalizeBaseUrl(provider.baseUrl))
  const body = buildGeminiImageBody(prompt, params, refs)
  applyModelRequestBody(body, model, { prompt, params, refs })

  ctx.onProgress(10, '提交图像生成请求')
  const response = await httpFetch(
    `${base}/models/${encodeURIComponent(model.remoteModel)}:generateContent`,
    {
      method: 'POST',
      headers: mergeHeaders(
        {
          'x-goog-api-key': provider.apiKey,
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

  const json = (await response.json()) as unknown
  const payload = isRecord(json) ? json : {}
  const candidates = Array.isArray(payload.candidates) ? payload.candidates : []
  const outputs: ProviderOutput[] = []

  for (const candidate of candidates) {
    if (!isRecord(candidate) || !isRecord(candidate.content)) continue
    const parts = Array.isArray(candidate.content.parts)
      ? candidate.content.parts
      : []
    for (const part of parts) {
      if (!isRecord(part) || part.thought === true) continue
      if (!isRecord(part.inlineData)) continue
      const data = String(part.inlineData.data ?? '')
      if (!data) continue
      outputs.push({
        data: Buffer.from(data, 'base64'),
        mime: String(part.inlineData.mimeType ?? 'image/png')
      })
    }
  }

  if (outputs.length === 0) {
    const feedback = isRecord(payload.promptFeedback)
      ? payload.promptFeedback.blockReason
      : undefined
    const finish = candidates
      .map((item) => (isRecord(item) ? item.finishReason : undefined))
      .find(Boolean)
    throw new AppError(
      'provider.imageMissing',
      { reason: String(feedback ?? finish ?? 'no image') },
      `接口没有返回图片${feedback ? `：${String(feedback)}` : finish ? `：${String(finish)}` : ''}`
    )
  }

  return outputs
}

export function buildVeoRequest(
  prompt: string,
  params: Record<string, unknown>,
  refs: LoadedRef[],
  _isVertex: boolean
): {
  instances: Record<string, unknown>[]
  parameters: Record<string, unknown>
} {
  const first = refs.find((ref) => ref.role === 'firstFrame')
  const last = refs.find((ref) => ref.role === 'lastFrame')
  const references = refs.filter((ref) => ref.role === 'reference')
  const negativePrompt =
    typeof params.negative_prompt === 'string' && params.negative_prompt.trim()
      ? params.negative_prompt.trim()
      : undefined

  return {
    instances: [
      {
        prompt,
        ...(first ? { image: vertexImage(first) } : {}),
        ...(last ? { lastFrame: vertexImage(last) } : {}),
        ...(references.length > 0
          ? { referenceImages: references.map((ref) => vertexImage(ref)) }
          : {})
      }
    ],
    parameters: {
      durationSeconds: Number(params.duration ?? 8),
      ...(String(params.ratio) === '16:9' || String(params.ratio) === '9:16'
        ? { aspectRatio: String(params.ratio) }
        : {}),
      resolution: String(params.resolution ?? '1080p'),
      generateAudio: params.generate_audio !== false,
      sampleCount: 1,
      ...(negativePrompt ? { negativePrompt } : {})
    }
  }
}

/**
 * Veo 3.1：同时支持 Gemini API（preview/兼容中转）和 Vertex GA。
 * - generativelanguage.googleapis.com：x-goog-api-key + instances/parameters
 * - aiplatform.googleapis.com：Authorization Bearer + :fetchPredictOperation
 */
export async function generateVideoVeo(
  model: ModelDef,
  provider: ProviderRuntime,
  prompt: string,
  params: Record<string, unknown>,
  refs: LoadedRef[],
  ctx: AdapterContext
): Promise<ProviderOutput[]> {
  const base = normalizeBaseUrl(provider.baseUrl)
  const isVertex = /aiplatform\.googleapis\.com|\/projects\//i.test(base)
  const { instances, parameters } = buildVeoRequest(
    prompt,
    params,
    refs,
    isVertex
  )
  applyModelRequestBody(parameters, model, { prompt, params, refs })

  const headers = isVertex
    ? mergeHeaders(
        {
          Authorization: `Bearer ${provider.apiKey}`,
          'Content-Type': 'application/json'
        },
        provider.headers
      )
    : mergeHeaders(
        {
          'x-goog-api-key': provider.apiKey,
          'Content-Type': 'application/json'
        },
        provider.headers
      )

  const submitUrl = isVertex
    ? `${base}/publishers/google/models/${encodeURIComponent(model.remoteModel)}:predictLongRunning`
    : `${apiBase(base)}/models/${encodeURIComponent(model.remoteModel)}:predictLongRunning`

  ctx.onProgress(5, '提交视频任务')
  const submit = await httpFetch(submitUrl, {
    method: 'POST',
    headers,
    body: JSON.stringify({ instances, parameters }),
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
  const operation = isRecord(created) ? String(created.name ?? '') : ''
  if (!operation) {
    throw new AppError('provider.missingTaskId', undefined, '接口没有返回 operation name')
  }

  ctx.onProgress(10, '任务已创建，等待生成')
  for (let attempt = 0; attempt < 120; attempt += 1) {
    await sleep(5000, ctx.signal)
    let status: Record<string, unknown>

    if (isVertex) {
      const response = await httpFetch(
        `${base}/publishers/google/models/${encodeURIComponent(model.remoteModel)}:fetchPredictOperation`,
        {
          method: 'POST',
          headers,
          body: JSON.stringify({ operationName: operation }),
          signal: ctx.signal
        }
      )
      if (!response.ok) {
        const detail = await response.text().catch(() => '')
        throw new AppError(
          'provider.queryHttpError',
          { status: response.status, message: detail.slice(0, 1000) },
          `查询任务失败 HTTP ${response.status}`
        )
      }
      const json = (await response.json()) as unknown
      status = isRecord(json) ? json : {}
    } else {
      const response = await httpFetch(
        `${apiBase(base)}/${operation.replace(/^\/+/, '')}`,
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
      const json = (await response.json()) as unknown
      status = isRecord(json) ? json : {}
    }

    if (isRecord(status.error)) {
      const message = String(status.error.message ?? '视频生成失败')
      throw new AppError('provider.upstreamError', { message }, message)
    }

    if (status.done === true) {
      const responsePayload = isRecord(status.response) ? status.response : {}

      if (isVertex) {
        const videos = Array.isArray(responsePayload.videos)
          ? responsePayload.videos
          : []
        const firstVideo = videos[0]
        if (isRecord(firstVideo)) {
          const bytes = decodeBase64Video(firstVideo.bytesBase64Encoded)
          if (bytes) return [bytes]
          if (typeof firstVideo.gcsUri === 'string' && firstVideo.gcsUri) {
            throw new AppError(
              'provider.veoNeedsInlineBytes',
              undefined,
              'Veo 返回了 gs:// 地址；请移除 storageUri 以直接返回视频字节'
            )
          }
        }
      } else {
        const generated =
          isRecord(responsePayload.generateVideoResponse) &&
          Array.isArray(
            responsePayload.generateVideoResponse.generatedSamples
          )
            ? responsePayload.generateVideoResponse.generatedSamples
            : []
        const sample = generated[0]
        if (isRecord(sample) && isRecord(sample.video)) {
          if (typeof sample.video.uri === 'string' && sample.video.uri) {
            return [
              await download(sample.video.uri, headers, ctx)
            ]
          }
          const bytes = decodeBase64Video(sample.video.bytesBase64Encoded)
          if (bytes) return [bytes]
        }
        const videos = Array.isArray(responsePayload.videos)
          ? responsePayload.videos
          : []
        const firstVideo = videos[0]
        if (isRecord(firstVideo)) {
          if (typeof firstVideo.uri === 'string' && firstVideo.uri) {
            return [await download(firstVideo.uri, headers, ctx)]
          }
          const bytes = decodeBase64Video(firstVideo.bytesBase64Encoded)
          if (bytes) return [bytes]
        }
      }

      throw new AppError(
        'provider.videoUrlMissing',
        undefined,
        '任务成功但没有返回视频数据'
      )
    }

    const progress = Math.min(10 + Math.round((attempt / 40) * 70), 85)
    ctx.onProgress(progress, '生成中')
  }

  throw new AppError('provider.videoTaskTimeout', undefined, '视频任务超时')
}
