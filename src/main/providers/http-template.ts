import { AppError } from '@shared/errors'
import { randomUUID } from 'node:crypto'
import { httpFetch } from './http'
import type {
  HttpTemplate,
  HttpTemplateCondition,
  HttpTemplateConditionalField,
  HttpTemplateMode,
  HttpTemplateMultipart,
  HttpTemplatePoll
} from '@shared/http-template'
import type { ModelDef } from '@shared/provider-schema'
import type { VideoOperationOptions } from '@shared/generation'
import type {
  AdapterContext,
  ProviderOutput,
  ProviderRuntime
} from './openai-compat'
import { appendQueryParams, hmacSha256, resolveProviderAuth } from './auth'
import { getPathValue } from '@shared/value-path'
import { sleep } from './retry'
import { mergeHeaders } from './headers'
import { replaceTemplateVariables } from '@shared/template-vars'
import { dataUrlToBase64 } from './media'

export interface ImageRef {
  dataUrl: string
  role: string
  /** 统一载荷中的纯 base64；省略时从 dataUrl 兼容提取 */
  base64?: string
  /** 统一载荷中的 MIME */
  mime?: string
  /** 省略时按图片处理，兼容旧调用 */
  media?: 'image' | 'audio'
}

interface VideoRef {
  dataUrl: string
  mime: string
  /** 公网可访问 URL；需要云端存储的接口使用 */
  url?: string
}

interface TemplateContext {
  prompt: string
  model: ModelDef
  params: Record<string, unknown>
  refs: ImageRef[]
  provider: ProviderRuntime
  video?: VideoRef
  videoOptions?: VideoOperationOptions
  mode: HttpTemplateMode
  baseUrl: string
  taskId?: string
  /** PNG data URL，透明区域表示需要编辑 */
  mask?: string
  /** $map 当前项 */
  item?: ImageRef
  /** 签名上下文 */
  method?: string
  path?: string
  timestamp?: string
  bodyText?: string
  /** 同一次任务重试期间保持不变的幂等键值；模板中用 {{uuid}} 引用 */
  uuid: string
}

/** 模板执行器的运行选项（不写入模板） */
export interface HttpTemplateRunOptions {
  /** 同一次任务内重试保持一致的幂等键值；省略时本次调用生成一个 */
  uuid?: string
  /** 结果缺少 MIME 信息时的兜底类型，按任务类型传入 */
  defaultMime?: string
}

function normalizeBaseUrl(baseUrl: string): string {
  return baseUrl.trim().replace(/\/+$/, '')
}

function originOf(baseUrl: string): string {
  try {
    return new URL(baseUrl).origin
  } catch {
    return baseUrl
  }
}

function joinUrl(baseUrl: string, path: string): string {
  if (/^https?:\/\//i.test(path)) return path
  return `${baseUrl}${path.startsWith('/') ? '' : '/'}${path}`
}

function refsOfMode(refs: ImageRef[], video?: VideoRef): HttpTemplateMode {
  if (video) return 'video'
  if (
    refs.some((ref) => ref.role === 'firstFrame' || ref.role === 'lastFrame')
  ) {
    return 'keyframe'
  }
  if (refs.some((ref) => ref.role === 'reference')) return 'reference'
  if (refs.length > 0) return 'image'
  return 'text'
}

function frameRef(
  role: 'firstFrame' | 'lastFrame',
  refs: ImageRef[]
): ImageRef | undefined {
  return refs.find((ref) => ref.role === role)
}

function refBase64(ref: ImageRef | undefined): string | undefined {
  if (!ref) return undefined
  return ref.base64 ?? dataUrlToBase64(ref.dataUrl)
}

function refValue(key: string, refs: ImageRef[]): unknown {
  if (key === 'refs.firstFrame') {
    return refBase64(frameRef('firstFrame', refs))
  }
  if (key === 'refs.firstFrameDataUrl') {
    return frameRef('firstFrame', refs)?.dataUrl
  }
  if (key === 'refs.firstFrameMime') {
    return frameRef('firstFrame', refs)?.mime
  }
  if (key === 'refs.lastFrame') {
    return refBase64(frameRef('lastFrame', refs))
  }
  if (key === 'refs.lastFrameDataUrl') {
    return frameRef('lastFrame', refs)?.dataUrl
  }
  if (key === 'refs.lastFrameMime') {
    return frameRef('lastFrame', refs)?.mime
  }
  if (key === 'refs.frames') {
    return refs
      .filter(
        (ref) =>
          ref.media !== 'audio' &&
          (ref.role === 'firstFrame' || ref.role === 'lastFrame')
      )
      .map((ref) => ref.dataUrl)
  }
  if (key === 'refs.subject') {
    return refs.find((ref) => ref.role === 'subject')?.dataUrl
  }
  if (key === 'refs.subjects') {
    return refs
      .filter((ref) => ref.role === 'subject')
      .map((ref) => ref.dataUrl)
  }
  if (key === 'refs.style') {
    return refs.find((ref) => ref.role === 'style')?.dataUrl
  }
  if (key === 'refs.styles') {
    return refs.filter((ref) => ref.role === 'style').map((ref) => ref.dataUrl)
  }
  if (key === 'refs.images') {
    const references = refs.filter(
      (ref) =>
        ref.media !== 'audio' &&
        (ref.role === 'reference' ||
          ref.role === 'subject' ||
          ref.role === 'style' ||
          ref.role === 'source')
    )
    return (
      references.length > 0
        ? references
        : refs.filter((ref) => ref.media !== 'audio' && ref.role !== 'mask')
    ).map((ref) => ref.dataUrl)
  }
  if (key === 'refs.image') {
    const references = refs.filter(
      (ref) =>
        ref.media !== 'audio' &&
        (ref.role === 'reference' ||
          ref.role === 'subject' ||
          ref.role === 'style' ||
          ref.role === 'source')
    )
    const candidates =
      references.length > 0
        ? references
        : refs.filter((ref) => ref.media !== 'audio' && ref.role !== 'mask')
    return candidates[0]?.dataUrl
  }
  if (key === 'refs.audio') {
    return refs.find((ref) => ref.media === 'audio')?.dataUrl
  }
  if (key === 'refs.audios') {
    return refs.filter((ref) => ref.media === 'audio').map((ref) => ref.dataUrl)
  }
  return undefined
}

function tokenValue(token: string, context: TemplateContext): unknown {
  if (token === 'prompt') return context.prompt
  if (token === 'model') return context.model.remoteModel
  if (token === 'mode') return context.mode
  if (token === 'taskId') return context.taskId
  if (token === 'uuid') return context.uuid
  if (token === 'baseUrl') return context.baseUrl
  if (token === 'method') return context.method
  if (token === 'path') return context.path
  if (token === 'timestamp') return context.timestamp
  if (token === 'body') return context.bodyText
  if (token === 'provider.baseUrl') return context.provider.baseUrl
  if (token === 'provider.origin') return originOf(context.baseUrl)
  if (token === 'provider.apiKey') return context.provider.apiKey
  if (token === 'provider.secretKey') return context.provider.secretKey
  if (token.startsWith('item.')) {
    const key = token.slice('item.'.length)
    if (key === 'snakeRole' && context.item?.role) {
      return snakeCase(context.item.role)
    }
    if (key === 'mediaType' && context.item) {
      return mediaTypeOf(context.item)
    }
    return context.item ? context.item[key as keyof ImageRef] : undefined
  }
  if (token === 'video.dataUrl') return context.video?.dataUrl
  if (token === 'video.url') return context.video?.url
  if (token === 'video.mime') return context.video?.mime
  if (token === 'video.base64') {
    return context.video?.dataUrl.replace(/^data:[^;]+;base64,/, '')
  }
  if (token === 'video.start') return context.videoOptions?.range?.start
  if (token === 'video.end') return context.videoOptions?.range?.end
  if (token === 'video.duration') return context.videoOptions?.duration
  if (token === 'video.direction') return context.videoOptions?.direction
  if (token === 'video.operation') return context.videoOptions?.operation
  if (token === 'refs.mask') return context.mask
  if (token.startsWith('params.')) {
    return context.params[token.slice('params.'.length)]
  }
  if (token.startsWith('refs.')) {
    return refValue(token, context.refs)
  }
  return undefined
}

interface MapValue {
  $map: string | string[]
  $as: unknown
}

function isMapValue(value: unknown): value is MapValue {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const record = value as Record<string, unknown>
  const map = record.$map
  return (
    (typeof map === 'string' ||
      (Array.isArray(map) && map.every((item) => typeof item === 'string'))) &&
    record.$as !== undefined
  )
}

function refObjectsFor(path: string, refs: ImageRef[]): ImageRef[] {
  if (path === 'refs.frames') {
    return refs.filter(
      (ref) =>
        ref.media !== 'audio' &&
        (ref.role === 'firstFrame' || ref.role === 'lastFrame')
    )
  }
  if (path === 'refs.audios') return refs.filter((ref) => ref.media === 'audio')
  if (path === 'refs.subjects') {
    return refs.filter((ref) => ref.role === 'subject')
  }
  if (path === 'refs.styles') {
    return refs.filter((ref) => ref.role === 'style')
  }
  if (path === 'refs.images') {
    const references = refs.filter(
      (ref) =>
        ref.media !== 'audio' &&
        (ref.role === 'reference' ||
          ref.role === 'subject' ||
          ref.role === 'style' ||
          ref.role === 'source')
    )
    return references.length > 0
      ? references
      : refs.filter((ref) => ref.media !== 'audio' && ref.role !== 'mask')
  }
  return refs
}

function resolveMapValue(value: MapValue, context: TemplateContext): unknown {
  const paths = Array.isArray(value.$map) ? value.$map : [value.$map]
  const items = paths.flatMap((path) => refObjectsFor(path, context.refs))
  return items.map((item) =>
    resolveTemplateValue(value.$as, { ...context, item })
  )
}

function snakeCase(value: string): string {
  return value
    .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .replace(/[-\s]+/g, '_')
    .toLowerCase()
}

/** 参考素材在通用 media 数组中的类型名；供应商模板可覆盖 */
function mediaTypeOf(item: ImageRef): string {
  if (item.media === 'audio') return 'reference_audio'
  return 'reference_image'
}

function resolveTemplateValue(
  value: unknown,
  context: TemplateContext
): unknown {
  if (isMapValue(value)) return resolveMapValue(value, context)
  if (Array.isArray(value)) {
    return value.flatMap((item) => {
      const resolved = resolveTemplateValue(item, context)
      return isMapValue(item) && Array.isArray(resolved) ? resolved : [resolved]
    })
  }
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([key, item]) => [
        key,
        resolveTemplateValue(item, context)
      ])
    )
  }
  return replaceTemplateVariables(value, (token) => tokenValue(token, context))
}

function matchesCondition(
  condition: HttpTemplateCondition,
  context: TemplateContext
): boolean {
  if (condition.mode && condition.mode !== context.mode) return false

  for (const [key, value] of Object.entries(condition.params ?? {})) {
    if (context.params[key] !== value) return false
  }

  for (const ref of condition.refs ?? []) {
    if (ref === 'video') {
      if (!context.video) return false
      continue
    }
    if (!context.refs.some((item) => item.role === ref || item.media === ref)) {
      return false
    }
  }

  return true
}

function applyConditionalFields(
  body: unknown,
  rules: HttpTemplateConditionalField[] | undefined,
  context: TemplateContext
): unknown {
  if (!rules || rules.length === 0) return body

  let next = body
  for (const rule of rules) {
    if (!matchesCondition(rule.when, context)) continue

    if (next === undefined) next = {}
    if (!next || typeof next !== 'object' || Array.isArray(next)) {
      if (rule.set || (rule.remove && rule.remove.length > 0)) {
        throw new AppError(
          'provider.conditionalNeedsObject',
          undefined,
          'conditional 需要对象类型的请求体'
        )
      }
      continue
    }

    const target = next as Record<string, unknown>
    for (const key of rule.remove ?? []) delete target[key]

    if (rule.set) {
      const resolved = resolveTemplateValue(rule.set, context)
      if (
        resolved &&
        typeof resolved === 'object' &&
        !Array.isArray(resolved)
      ) {
        Object.assign(target, resolved)
      }
    }
  }

  return next
}

function omitEmpty(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value
      .map((item) => omitEmpty(item))
      .filter(
        (item) =>
          item !== undefined &&
          item !== null &&
          item !== '' &&
          !(Array.isArray(item) && item.length === 0)
      )
  }

  if (value && typeof value === 'object') {
    const result: Record<string, unknown> = {}
    for (const [key, item] of Object.entries(
      value as Record<string, unknown>
    )) {
      const next = omitEmpty(item)
      if (next === undefined || next === null || next === '') continue
      if (Array.isArray(next) && next.length === 0) continue
      result[key] = next
    }
    return result
  }

  return value
}

interface DownloadOptions {
  /** 模板配置的 outputMime 兜底 */
  mimeHint?: string
  /** 任务类型对应的默认 MIME */
  defaultMime?: string
  /** 相对结果地址的基准地址（解析后的 resultBaseUrl 或供应商 baseUrl） */
  resultBaseUrl?: string
  /** resultAuth 开启时的下载认证头 */
  authHeaders?: Record<string, string>
  /** 供应商鉴权所需的查询参数 */
  query?: Record<string, string>
}

const MIME_ALIASES: Record<string, string> = {
  'audio/mp3': 'audio/mpeg',
  'audio/x-mp3': 'audio/mpeg',
  'audio/x-wav': 'audio/wav',
  'audio/wave': 'audio/wav',
  'audio/x-m4a': 'audio/mp4',
  'audio/x-ogg': 'audio/ogg',
  'image/jpg': 'image/jpeg',
  'application/gltf-binary': 'model/gltf-binary',
  'application/x-gltf-binary': 'model/gltf-binary'
}

const GENERIC_MIMES = new Set([
  'application/octet-stream',
  'binary/octet-stream',
  'application/download'
])

const MIME_BY_EXT: Record<string, string> = {
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
  oga: 'audio/ogg',
  m4a: 'audio/mp4',
  aac: 'audio/aac',
  flac: 'audio/flac',
  glb: 'model/gltf-binary',
  gltf: 'model/gltf+json',
  obj: 'model/obj',
  fbx: 'model/fbx',
  stl: 'model/stl',
  usdz: 'model/usdz',
  usd: 'model/usd',
  mp4: 'video/mp4',
  webm: 'video/webm',
  mov: 'video/quicktime',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp'
}

function normalizeMime(value: string): string {
  const mime = value.split(';')[0]?.trim().toLowerCase() ?? ''
  return MIME_ALIASES[mime] ?? mime
}

function mimeFromFilename(value: string | undefined): string | undefined {
  if (!value) return undefined
  const ext = /\.([a-z0-9]+)$/i.exec(value)?.[1]?.toLowerCase()
  return ext ? MIME_BY_EXT[ext] : undefined
}

function extFromUrl(value: string): string | undefined {
  let pathname = value.split('#')[0]?.split('?')[0] ?? value
  if (/^https?:\/\//i.test(value)) {
    try {
      pathname = new URL(value).pathname
    } catch {
      // 非法 URL 时保留原始字符串兜底
    }
  }
  return /\.([a-z0-9]+)$/i.exec(pathname)?.[1]?.toLowerCase()
}

function filenameFromDisposition(value: string | null): string | undefined {
  if (!value) return undefined
  let raw: string | undefined
  const encoded = /filename\*\s*=\s*([^;]+)/i.exec(value)?.[1]?.trim()
  if (encoded) {
    const unquoted = encoded.replace(/^"|"$/g, '')
    const sep = unquoted.indexOf("''")
    raw = sep >= 0 ? unquoted.slice(sep + 2) : unquoted
  } else {
    raw =
      /filename\s*=\s*"([^"]*)"/i.exec(value)?.[1] ??
      /filename\s*=\s*([^;]+)/i.exec(value)?.[1]?.trim()
  }
  if (!raw) return undefined
  let decoded = raw.trim()
  try {
    decoded = decodeURIComponent(decoded)
  } catch {
    // 非法转义时保留原文件名
  }
  const base = decoded.split(/[\\/]/).pop() ?? ''
  const cleaned = base.replace(/[\u0000-\u001f\u007f]/g, '').trim()
  return cleaned || undefined
}

function resolveDownloadMeta(
  headerMime: string | null,
  disposition: string | null,
  url: string,
  options: DownloadOptions
): { mime: string; filename?: string } {
  const fallbackMime = normalizeMime(options.defaultMime ?? 'video/mp4')
  const hintMime = options.mimeHint ? normalizeMime(options.mimeHint) : ''
  const parsedFilename = filenameFromDisposition(disposition)
  const header = normalizeMime(headerMime ?? '')
  const urlExt = extFromUrl(url)
  const nameMime =
    mimeFromFilename(parsedFilename) ?? (urlExt ? MIME_BY_EXT[urlExt] : undefined)
  const headerIsSpecific =
    header !== '' &&
    header.includes('/') &&
    !GENERIC_MIMES.has(header) &&
    header !== 'text/plain'
  const mime = headerIsSpecific
    ? header
    : (nameMime ?? (hintMime || fallbackMime))
  // 仅保留与最终 MIME 一致且有已知扩展名的文件名，避免把任意后缀写进资产目录
  const safeFilename =
    parsedFilename && mimeFromFilename(parsedFilename) === mime
      ? parsedFilename
      : undefined
  return {
    mime,
    ...(safeFilename ? { filename: safeFilename } : {})
  }
}

function downloadLabel(options: DownloadOptions): string {
  const kind = normalizeMime(options.mimeHint ?? options.defaultMime ?? '')
  if (kind.startsWith('audio/')) return '下载音频'
  if (kind.startsWith('model/')) return '下载模型'
  if (kind.startsWith('image/')) return '下载图片'
  return '下载视频'
}

async function downloadOutput(
  value: unknown,
  ctx: AdapterContext,
  options: DownloadOptions = {}
): Promise<ProviderOutput[]> {
  const fallbackMime = normalizeMime(options.defaultMime ?? 'video/mp4')
  const hintMime = options.mimeHint ? normalizeMime(options.mimeHint) : ''

  if (typeof value !== 'string' || !value) {
    throw new AppError('provider.missingResultUrl', undefined, '接口没有返回结果地址')
  }

  if (value.startsWith('data:')) {
    const dataMime = normalizeMime(/^data:([^;]+)/.exec(value)?.[1] ?? '')
    const mime =
      dataMime && !GENERIC_MIMES.has(dataMime) && dataMime.includes('/')
        ? dataMime
        : hintMime || fallbackMime
    const base64 = value.split(',')[1] ?? ''
    return [{ data: Buffer.from(base64, 'base64'), mime }]
  }

  const isRelativePath =
    value.startsWith('/') || value.startsWith('./') || value.startsWith('../')
  if (
    !isRelativePath &&
    !/^https?:\/\//i.test(value) &&
    /^[A-Za-z0-9+/=\s]+$/.test(value)
  ) {
    const data = Buffer.from(value, 'base64')
    if (data.length > 0) return [{ data, mime: hintMime || fallbackMime }]
  }

  const url = /^https?:\/\//i.test(value)
    ? value
    : joinUrl(options.resultBaseUrl ?? '', value)

  ctx.onProgress(92, downloadLabel(options))

  let response: Response | null = null
  const headers =
    options.authHeaders && Object.keys(options.authHeaders).length > 0
      ? options.authHeaders
      : undefined
  for (let retry = 0; retry < 3; retry += 1) {
    try {
      const current = await httpFetch(appendQueryParams(url, options.query ?? {}), {
        signal: ctx.signal,
        ...(headers ? { headers } : {})
      })
      if (current.ok) {
        response = current
        break
      }
    } catch {
      // 网络抖动时重试下载
    }
    await sleep(1500, ctx.signal)
  }

  if (!response)
    throw new AppError('provider.downloadResultFailed', undefined, '下载生成结果失败')

  const data = Buffer.from(await response.arrayBuffer())
  const meta = resolveDownloadMeta(
    response.headers.get('content-type'),
    response.headers.get('content-disposition'),
    url,
    options
  )
  return [
    {
      data,
      mime: meta.mime,
      ...(meta.filename ? { filename: meta.filename } : {})
    }
  ]
}

function textOutputs(value: unknown): ProviderOutput[] {
  if (Array.isArray(value)) {
    return value.flatMap((item) => textOutputs(item))
  }
  if (typeof value === 'string') {
    return [{ data: Buffer.alloc(0), mime: 'video/mp4', text: value }]
  }
  return []
}

async function downloadOutputs(
  value: unknown,
  ctx: AdapterContext,
  options: DownloadOptions = {}
): Promise<ProviderOutput[]> {
  if (Array.isArray(value)) {
    const outputs: ProviderOutput[] = []
    for (const item of value) {
      outputs.push(...(await downloadOutputs(item, ctx, options)))
    }
    return outputs
  }

  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>
    const candidate =
      record.url ??
      record.video_url ??
      record.audio_url ??
      record.model_url ??
      record.content_url ??
      record.file_url ??
      record.b64_json ??
      record.base64
    if (typeof candidate === 'string') {
      return downloadOutputs(candidate, ctx, options)
    }
  }

  return downloadOutput(value, ctx, options)
}

function resultValues(polled: unknown, poll: HttpTemplatePoll): unknown[] {
  if (poll.resultPaths && poll.resultPaths.length > 0) {
    return poll.resultPaths
      .map((path) => getPathValue(polled, path))
      .filter((value) => value !== undefined && value !== null)
  }
  return [getPathValue(polled, poll.resultPath)]
}

function pollError(
  polled: unknown,
  poll: HttpTemplatePoll,
  status: string
): string {
  const message = poll.errorMessagePath
    ? getPathValue(polled, poll.errorMessagePath)
    : undefined
  const code = poll.errorPath ? getPathValue(polled, poll.errorPath) : undefined
  const fallback = getPathValue(polled, 'error.message')
  const value = message ?? code ?? fallback
  return value === undefined || value === null || value === ''
    ? `任务失败：${status}`
    : String(value)
}

function parseDataUrl(
  value: string,
  index: number
): { blob: Blob; filename: string } | null {
  const match = /^data:([^;]+);base64,(.+)$/s.exec(value)
  if (!match) return null

  const mime = match[1]
  const ext = mime.startsWith('video/')
    ? mime === 'video/webm'
      ? 'webm'
      : mime === 'video/quicktime'
        ? 'mov'
        : 'mp4'
    : mime === 'image/jpeg'
      ? 'jpg'
      : mime === 'image/webp'
        ? 'webp'
        : 'png'
  return {
    blob: new Blob([Buffer.from(match[2], 'base64')], { type: mime }),
    filename: `upload-${index}.${ext}`
  }
}

interface FileCounter {
  index: number
}

function appendMultipartFormValue(
  form: FormData,
  key: string,
  value: unknown,
  counter: FileCounter
): void {
  if (value === undefined || value === null || value === '') return

  if (typeof value === 'string' && value.startsWith('data:')) {
    const parsed = parseDataUrl(value, counter.index)
    counter.index += 1
    if (parsed) form.append(key, parsed.blob, parsed.filename)
    return
  }

  if (Array.isArray(value)) {
    for (const item of value) {
      appendMultipartFormValue(form, key, item, counter)
    }
    return
  }

  if (typeof value === 'object') {
    for (const [childKey, childValue] of Object.entries(
      value as Record<string, unknown>
    )) {
      appendMultipartFormValue(
        form,
        key ? `${key}[${childKey}]` : childKey,
        childValue,
        counter
      )
    }
    return
  }

  form.append(key, String(value))
}

function buildMultipart(body: unknown): FormData {
  const form = new FormData()
  const counter = { index: 0 }

  if (body && typeof body === 'object' && !Array.isArray(body)) {
    for (const [key, value] of Object.entries(
      body as Record<string, unknown>
    )) {
      appendMultipartFormValue(form, key, value, counter)
    }
  } else {
    appendMultipartFormValue(form, 'body', body, counter)
  }

  return form
}

function buildExplicitMultipart(
  spec: HttpTemplateMultipart,
  context: TemplateContext
): FormData {
  const form = new FormData()
  const counter = { index: 0 }

  const fields = resolveTemplateValue(spec.fields ?? {}, context)
  if (fields && typeof fields === 'object' && !Array.isArray(fields)) {
    for (const [key, value] of Object.entries(fields)) {
      appendMultipartFormValue(form, key, value, counter)
    }
  }

  for (const file of spec.files ?? []) {
    const source = String(resolveTemplateValue(file.source, context) ?? '')
    if (!source) continue
    const parsed = parseDataUrl(source, counter.index)
    counter.index += 1
    if (parsed) {
      form.append(file.field, parsed.blob, file.filename ?? parsed.filename)
    }
  }

  return form
}

function signHeaders(
  template: HttpTemplate,
  context: TemplateContext,
  bodyText: string
): Record<string, string> {
  const sign = template.auth?.sign
  if (!sign) return {}
  if (sign.type !== 'hmac-sha256') {
    throw new AppError(
      'provider.unsupportedSignatureType',
      { type: sign.type },
      `不支持的签名类型：${sign.type}`
    )
  }

  const timestamp = String(Math.floor(Date.now() / 1000))
  const signingContext: TemplateContext = { ...context, timestamp, bodyText }
  const secret = String(resolveTemplateValue(sign.secret, signingContext) ?? '')
  if (!secret)
    throw new AppError('provider.emptySigningSecret', undefined, '签名密钥为空')

  const payload = String(
    resolveTemplateValue(sign.payload, signingContext) ?? ''
  )
  const digest = hmacSha256(secret, payload, sign.encoding === 'base64' ? 'base64' : 'hex')

  return {
    [sign.header]: digest,
    ...(sign.timestampHeader ? { [sign.timestampHeader]: timestamp } : {})
  }
}

/** 解析 headers 中的模板变量（{{uuid}}、{{taskId}} 等），返回字符串头 */
function resolveHeaderMap(
  headers: Record<string, string> | undefined,
  context: TemplateContext
): Record<string, string> {
  if (!headers) return {}
  const resolved = resolveTemplateValue(headers, context)
  if (!resolved || typeof resolved !== 'object' || Array.isArray(resolved)) {
    return {}
  }
  const result: Record<string, string> = {}
  for (const [key, value] of Object.entries(
    resolved as Record<string, unknown>
  )) {
    if (value === undefined || value === null || value === '') continue
    result[key] = String(value)
  }
  return result
}

export async function generateVideoHttpTemplate(
  model: ModelDef,
  provider: ProviderRuntime,
  prompt: string,
  params: Record<string, unknown>,
  refs: ImageRef[],
  video: VideoRef | undefined,
  videoOptions: VideoOperationOptions | undefined,
  ctx: AdapterContext,
  mask?: string,
  options?: HttpTemplateRunOptions
): Promise<ProviderOutput[]> {
  const template = model.template
  if (!template)
    throw new AppError(
      'provider.templateNotConfigured',
      undefined,
      '该模型没有配置 http-template'
    )

  const baseUrl = normalizeBaseUrl(provider.baseUrl)
  const defaultMime = options?.defaultMime ?? 'video/mp4'
  const mode = template.mode ?? refsOfMode(refs, video)
  const context: TemplateContext = {
    prompt,
    model,
    params,
    refs,
    provider,
    ...(video ? { video } : {}),
    ...(videoOptions ? { videoOptions } : {}),
    ...(mask ? { mask } : {}),
    mode,
    baseUrl,
    uuid: options?.uuid ?? randomUUID()
  }

  const submitPath =
    typeof template.submit.path === 'string'
      ? template.submit.path
      : (template.submit.path[mode] ??
        template.submit.path.image ??
        template.submit.path.text)

  if (!submitPath) {
    throw new AppError(
      'provider.submitPathMissing',
      { mode },
      `http-template 没有配置 ${mode} 模式的提交路径`
    )
  }

  const bodyTemplate =
    template.submit.bodyByMode?.[mode] ?? template.submit.body
  let body =
    bodyTemplate === undefined
      ? undefined
      : resolveTemplateValue(bodyTemplate, context)
  body = applyConditionalFields(body, template.submit.conditional, context)
  if (template.submit.omitEmpty) body = omitEmpty(body)

  const multipart =
    Boolean(template.submit.multipart) ||
    template.submit.contentType === 'multipart'
  const submitMethod = template.submit.method ?? 'POST'
  const bodyText = body === undefined ? '' : JSON.stringify(body)
  const submitContext: TemplateContext = {
    ...context,
    method: submitMethod,
    path: submitPath
  }
  const signedHeaders = signHeaders(template, submitContext, bodyText)
  const providerAuth = provider.auth
    ? await resolveProviderAuth(provider, {
        method: submitMethod,
        url: joinUrl(baseUrl, submitPath),
        bodyText
      })
    : undefined
  const providerAuthHeaders = providerAuth?.headers ?? {}
  const providerAuthQuery = providerAuth?.query ?? {}

  const authHeader = template.auth?.header ?? 'Authorization'
  const authHeaders = resolveHeaderMap(template.auth?.headers, submitContext)
  const baseHeaders: Record<string, string> = {
    ...(multipart ? {} : { 'Content-Type': 'application/json' }),
    ...(provider.auth ? providerAuthHeaders : {}),
    ...authHeaders,
    ...resolveHeaderMap(template.submit.headers, submitContext)
  }
  if (!provider.auth && provider.apiKey) {
    baseHeaders[authHeader] =
      `${template.auth?.prefix ?? 'Bearer '}${provider.apiKey}`
  }
  Object.assign(baseHeaders, signedHeaders)
  const headers = mergeHeaders(baseHeaders, provider.headers)
  if (multipart) {
    for (const key of Object.keys(headers)) {
      if (key.toLowerCase() === 'content-type') delete headers[key]
    }
  }

  const downloadAuthHeaders = template.poll.resultAuth
    ? mergeHeaders(
        {
          ...(provider.auth ? providerAuthHeaders : {}),
          ...authHeaders,
          ...(!provider.auth && provider.apiKey
            ? {
                [authHeader]: `${template.auth?.prefix ?? 'Bearer '}${provider.apiKey}`
              }
            : {})
        },
        provider.headers
      )
    : undefined
  const buildDownloadOptions = (): DownloadOptions => {
    const rawBaseUrl = template.poll.resultBaseUrl
      ? String(resolveTemplateValue(template.poll.resultBaseUrl, context) ?? '')
      : ''
    return {
      ...(template.outputMime ? { mimeHint: template.outputMime } : {}),
      defaultMime,
      resultBaseUrl: rawBaseUrl ? normalizeBaseUrl(rawBaseUrl) : baseUrl,
      ...(downloadAuthHeaders ? { authHeaders: downloadAuthHeaders } : {}),
      ...(template.poll.resultAuth && Object.keys(providerAuthQuery).length > 0
        ? { query: providerAuthQuery }
        : {})
    }
  }

  ctx.onProgress(5, '提交任务')

  const submitBody: BodyInit | undefined = template.submit.multipart
    ? buildExplicitMultipart(template.submit.multipart, context)
    : body === undefined
      ? undefined
      : multipart
        ? buildMultipart(body)
        : JSON.stringify(body)

  const submit = await httpFetch(
    appendQueryParams(joinUrl(baseUrl, submitPath), providerAuthQuery),
    {
    method: submitMethod,
    headers,
    ...(submitBody === undefined ? {} : { body: submitBody }),
    signal: ctx.signal
  })

  if (!submit.ok) {
    const text = await submit.text().catch(() => '')
    throw new AppError(
      'provider.httpError',
      { status: submit.status, message: text.slice(0, 400) },
      `HTTP ${submit.status}: ${text.slice(0, 400)}`
    )
  }

  const contentType = normalizeMime(submit.headers.get('content-type') ?? '')
  if (
    contentType.startsWith('video/') ||
    contentType.startsWith('audio/') ||
    contentType.startsWith('model/')
  ) {
    const filename = filenameFromDisposition(
      submit.headers.get('content-disposition')
    )
    const safeFilename =
      filename && mimeFromFilename(filename) === contentType
        ? filename
        : undefined
    return [
      {
        data: Buffer.from(await submit.arrayBuffer()),
        mime: contentType,
        ...(safeFilename ? { filename: safeFilename } : {})
      }
    ]
  }

  const submitted = (await submit.json()) as unknown

  if (template.sync) {
    const values = (
      template.syncResultPath
        ? [getPathValue(submitted, template.syncResultPath)]
        : resultValues(submitted, template.poll)
    ).filter((value) => value !== undefined)
    if (values.length === 0) {
      throw new AppError('provider.missingResultUrl', undefined, '接口没有返回结果地址')
    }
    if (template.poll.download === false) return textOutputs(values)
    return downloadOutputs(values, ctx, buildDownloadOptions())
  }

  const taskId = getPathValue(submitted, template.poll.taskIdPath)
  if (typeof taskId !== 'string' && typeof taskId !== 'number') {
    throw new AppError(
      'provider.missingTaskIdGeneric',
      undefined,
      '接口没有返回任务 ID'
    )
  }

  context.taskId = String(taskId)
  ctx.onProgress(10, '任务已创建，等待生成')

  const interval = ctx.runtime?.pollIntervalMs ?? template.poll.intervalMs ?? 2000
  const maxAttempts = ctx.runtime?.pollMaxAttempts ?? template.poll.maxAttempts ?? 180
  const successValues = template.poll.successValues ?? [
    'completed',
    'succeed',
    'success',
    'succeeded'
  ]
  const failValues = template.poll.failValues ?? [
    'failed',
    'error',
    'cancelled'
  ]
  let consecutiveErrors = 0
  let lastStatus = ''

  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    await sleep(interval, ctx.signal)

    let polled: unknown

    try {
      const pollPath = String(resolveTemplateValue(template.poll.path, context))
      const pollMethod = template.poll.method ?? 'GET'
      const pollContext: TemplateContext = {
        ...context,
        method: pollMethod,
        path: pollPath
      }
      const pollAuthHeaders = provider.auth
        ? (await resolveProviderAuth(provider)).headers
        : {}
      const pollHeaders = mergeHeaders(
        {
          ...headers,
          ...pollAuthHeaders,
          ...resolveHeaderMap(template.poll.headers, pollContext)
        },
        provider.headers
      )

      const response = await httpFetch(
        appendQueryParams(joinUrl(baseUrl, pollPath), providerAuthQuery),
        {
          method: pollMethod,
          headers: pollHeaders,
          signal: ctx.signal
        }
      )

      if (!response.ok) {
        const text = await response.text().catch(() => '')
        throw new AppError(
          'provider.queryHttpError',
          { status: response.status, message: text.slice(0, 1000) },
          `查询任务失败 HTTP ${response.status}: ${text.slice(0, 1000)}`
        )
      }

      polled = await response.json()
      consecutiveErrors = 0
    } catch (error) {
      consecutiveErrors += 1
      if (consecutiveErrors >= 5) throw error
      ctx.onProgress(10, `查询失败，重试中（${consecutiveErrors}/5）`)
      continue
    }

    const status = template.poll.statusPath
      ? String(getPathValue(polled, template.poll.statusPath) ?? '')
      : ''
    const statusKey = status.toLowerCase()
    const mapped = status
      ? (template.poll.statusMap?.[status] ??
        template.poll.statusMap?.[statusKey])
      : undefined

    if (
      mapped === 'fail' ||
      (!template.poll.statusMap &&
        status &&
        failValues.some((value) => value.toLowerCase() === statusKey))
    ) {
      throw new AppError(
        'provider.upstreamError',
        { message: pollError(polled, template.poll, status) },
        pollError(polled, template.poll, status)
      )
    }

    const values = resultValues(polled, template.poll).filter(
      (value) => value !== undefined
    )
    if (status && status !== lastStatus) {
      lastStatus = status
      console.log(
        `[http-template] poll ${template.poll.path} status=${status} values=${values.length}`
      )
    }
    const done = template.poll.statusMap
      ? mapped === 'success'
      : template.poll.statusPath
        ? successValues.some((value) => value.toLowerCase() === statusKey)
        : values.length > 0

    if (done && values.length > 0) {
      if (template.poll.download === false) return textOutputs(values)
      return downloadOutputs(values, ctx, buildDownloadOptions())
    }

    const percent = Math.min(10 + Math.round((attempt / 60) * 70), 80)
    ctx.onProgress(percent, `生成中（${status || 'processing'}）`)
  }

  throw new AppError('provider.taskTimeout', undefined, '生成任务超时')
}
