import { createHash, createHmac } from 'node:crypto'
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

const HOST = 'open.volcengineapi.com'
const VERSION = '2024-08-12'
const REGION = 'cn-beijing'
const SERVICE = 'imagination'
const BASE_URL = `https://${HOST}/`

const AUDIO_MIME: Record<string, string> = {
  wav: 'audio/wav',
  mp3: 'audio/mpeg'
}

function sha256Hex(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex')
}

function hmac(key: Buffer | string, value: string): Buffer {
  return createHmac('sha256', key).update(value, 'utf8').digest()
}

function encodeQuery(query: Record<string, string>): string {
  return Object.keys(query)
    .sort()
    .map(
      (key) =>
        `${encodeURIComponent(key)}=${encodeURIComponent(query[key]).replace(
          /[!'()*]/g,
          (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`
        )}`
    )
    .join('&')
}

export function signVolcRequest(
  ak: string,
  sk: string,
  bodyText: string,
  query: Record<string, string>,
  now = new Date()
): Record<string, string> {
  const xDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '')
  const shortDate = xDate.slice(0, 8)
  const contentSha = sha256Hex(bodyText)
  const signed = 'content-type;host;x-content-sha256;x-date'

  const canonicalHeaders = [
    'content-type:application/json',
    `host:${HOST}`,
    `x-content-sha256:${contentSha}`,
    `x-date:${xDate}`
  ].join('\n')

  const canonicalRequest = [
    'POST',
    '/',
    encodeQuery(query),
    canonicalHeaders,
    signed,
    contentSha
  ].join('\n')

  const scope = `${shortDate}/${REGION}/${SERVICE}/request`
  const stringToSign = [
    'HMAC-SHA256',
    xDate,
    scope,
    sha256Hex(canonicalRequest)
  ].join('\n')

  const kDate = hmac(sk, shortDate)
  const kRegion = hmac(kDate, REGION)
  const kService = hmac(kRegion, SERVICE)
  const kSigning = hmac(kService, 'request')
  const signature = createHmac('sha256', kSigning)
    .update(stringToSign, 'utf8')
    .digest('hex')

  return {
    Host: HOST,
    'Content-Type': 'application/json',
    'X-Date': xDate,
    'X-Content-Sha256': contentSha,
    Authorization: `HMAC-SHA256 Credential=${ak}/${scope}, SignedHeaders=${signed}, Signature=${signature}`
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

async function call(
  provider: ProviderRuntime,
  action: string,
  body: Record<string, unknown>,
  ctx: AdapterContext
): Promise<Record<string, unknown>> {
  const bodyText = JSON.stringify(body)
  const query = { Action: action, Version: VERSION }
  const headers = mergeHeaders(
    signVolcRequest(provider.apiKey, provider.secretKey ?? '', bodyText, query),
    provider.headers
  )
  const response = await httpFetch(`${BASE_URL}?${encodeQuery(query)}`, {
    method: 'POST',
    headers,
    body: bodyText,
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
  if (!isRecord(json)) {
    throw new AppError('provider.invalidResponse', undefined, '音乐接口返回格式异常')
  }
  if (Number(json.Code ?? 0) !== 0) {
    const message = String(json.Message ?? '音乐任务失败')
    throw new AppError('provider.upstreamError', { message }, message)
  }
  return json
}

async function download(url: string, format: string, ctx: AdapterContext): Promise<ProviderOutput> {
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
  const header = response.headers.get('content-type')?.split(';')[0]
  return {
    data: Buffer.from(await response.arrayBuffer()),
    mime: header && header.startsWith('audio/') ? header : (AUDIO_MIME[format] ?? 'audio/wav')
  }
}

export function buildVolcMusicBody(
  mode: string,
  prompt: string,
  params: Record<string, unknown>
): Record<string, unknown> {
  const format = String(params.format ?? 'wav') === 'mp3' ? 'mp3' : 'wav'
  const duration = Number(params.duration ?? (mode === 'bgm' ? 60 : 120))
  return mode === 'bgm'
    ? {
        Text: prompt,
        Duration: duration,
        Version: 'v5.0',
        EnableInputRewrite: params.prompt_extend === true
      }
    : {
        ...(params.lyrics ? { Lyrics: String(params.lyrics) } : { Prompt: prompt }),
        ModelVersion: 'v5.0',
        Duration: duration,
        VodFormat: format,
        ...(params.language ? { Lang: String(params.language) } : {}),
        ...(params.watermark === true ? { AigcWatermark: true } : {})
      }
}

/**
 * 豆包音乐：GenSong（人声歌曲）/ GenBGM（纯音乐）。
 * 使用火山 OpenAPI AK/SK 签名，不是 Ark Bearer；提交后轮询 QuerySong。
 */
export async function generateMusicVolcengine(
  model: ModelDef,
  provider: ProviderRuntime,
  prompt: string,
  params: Record<string, unknown>,
  ctx: AdapterContext
): Promise<ProviderOutput[]> {
  if (!provider.secretKey) {
    throw new AppError(
      'provider.musicNeedsSecret',
      undefined,
      '豆包音乐需要 AK/SK，请在设置中填写 Secret Key'
    )
  }

  const mode = String(params.mode ?? (model.remoteModel.includes('bgm') ? 'bgm' : 'song'))
  const format = String(params.format ?? 'wav') === 'mp3' ? 'mp3' : 'wav'
  const action = mode === 'bgm' ? 'GenBGM' : 'GenSongV4'
  const body = buildVolcMusicBody(mode, prompt, params)
  applyModelRequestBody(body, model, { prompt, params })

  ctx.onProgress(10, '提交音乐生成任务')
  const submitted = await call(provider, action, body, ctx)
  const result = isRecord(submitted.Result) ? submitted.Result : {}
  const taskId = String(result.TaskID ?? '')
  if (!taskId) {
    throw new AppError('provider.missingTaskId', undefined, '接口没有返回 TaskID')
  }

  ctx.onProgress(15, '任务已创建，等待生成')
  for (let attempt = 0; attempt < 120; attempt += 1) {
    await sleep(5000, ctx.signal)
    const queried = await call(provider, 'QuerySong', { TaskID: taskId }, ctx)
    const detail = isRecord(queried.Result) ? queried.Result : {}
    const status = Number(detail.Status)
    if (status === 3) {
      const reason = isRecord(detail.FailureReason)
        ? String(detail.FailureReason.Msg ?? '音乐任务失败')
        : '音乐任务失败'
      throw new AppError('provider.upstreamError', { message: reason }, reason)
    }
    if (status === 2) {
      const song = isRecord(detail.SongDetail) ? detail.SongDetail : {}
      const url = String(song.AudioUrl ?? '')
      if (!url) {
        throw new AppError('provider.audioMissing', undefined, '任务成功但没有返回音频地址')
      }
      return [await download(url, format, ctx)]
    }
    const progress = Number(detail.Progress)
    ctx.onProgress(
      Math.min(15 + Math.round((attempt / 40) * 70), 85),
      `生成中${Number.isFinite(progress) ? ` ${progress}%` : ''}`
    )
  }

  throw new AppError('provider.musicTimeout', undefined, '音乐生成任务超时')
}
