import aws4 from 'aws4'
import { AppError } from '@shared/errors'
import { createHash } from 'node:crypto'
import { createReadStream, promises as fs } from 'node:fs'
import { tmpdir } from 'node:os'
import { extname, join } from 'node:path'
import type {
  CloudClearResult,
  CloudStorageConfig,
  CloudStorageTestResult,
  CloudUploadResult,
  CloudUploadStats
} from '@shared/cloud-storage'
import {
  getCloudStorageConfig,
  listCloudUploads,
  recordCloudUpload,
  removeCloudUploadRecord,
  setCloudUploadRecords
} from './store'

type Config = CloudStorageConfig & { secretAccessKey: string }

interface CacheEntry {
  url: string
  key: string
  expiresAt?: number
}

const uploadCache = new Map<string, CacheEntry>()

/** 正在生成的输入对象引用计数；归零后才真正删除。 */
const activeRefs = new Map<string, number>()

const MIME: Record<string, string> = {
  '.mp4': 'video/mp4',
  '.mov': 'video/quicktime',
  '.webm': 'video/webm',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.obj': 'model/obj',
  '.fbx': 'model/fbx',
  '.stl': 'model/stl'
}

function endpointParts(config: Config): {
  protocol: string
  host: string
  basePath: string
} {
  const raw = config.endpoint.trim().replace(/\/+$/, '')
  const url = new URL(raw)
  return {
    protocol: url.protocol,
    host: url.host,
    basePath: url.pathname.replace(/\/+$/, '')
  }
}

function objectTarget(
  config: Config,
  key: string
): {
  protocol: string
  host: string
  path: string
} {
  const { protocol, host, basePath } = endpointParts(config)
  if (config.forcePathStyle) {
    return {
      protocol,
      host,
      path: `${basePath}/${config.bucket}/${key}`
    }
  }
  return {
    protocol,
    host: `${config.bucket}.${host}`,
    path: `${basePath}/${key}`
  }
}

function credentials(config: Config) {
  return {
    accessKeyId: config.accessKeyId,
    secretAccessKey: config.secretAccessKey
  }
}

function contentTypeFor(path: string, fallback?: string): string {
  return (
    fallback ?? MIME[extname(path).toLowerCase()] ?? 'application/octet-stream'
  )
}

function objectKey(config: Config, hash: string, ext: string): string {
  const prefix = (config.pathPrefix ?? 'cinelab').replace(/^\/+|\/+$/g, '')
  const suffix = ext.startsWith('.') ? ext : ext ? `.${ext}` : ''
  return `${prefix}/${hash}${suffix}`
}

function publicUrl(config: Config, key: string): string | null {
  if (!config.publicBaseUrl) return null
  return `${config.publicBaseUrl.replace(/\/+$/, '')}/${key}`
}

function presignedUrl(
  config: Config,
  key: string
): {
  url: string
  expiresAt: number
} {
  const target = objectTarget(config, key)
  const signed = aws4.sign(
    {
      host: target.host,
      path: target.path,
      method: 'GET',
      service: 's3',
      region: config.region,
      signQuery: true,
      expires: config.presignExpiry
    } as unknown as aws4.Request,
    credentials(config)
  )
  return {
    url: `${target.protocol}//${signed.host}${signed.path}`,
    expiresAt: Date.now() + config.presignExpiry * 1000
  }
}

async function putObject(
  config: Config,
  key: string,
  body: Buffer,
  contentType: string
): Promise<void> {
  const target = objectTarget(config, key)
  const signed = aws4.sign(
    {
      host: target.host,
      path: target.path,
      method: 'PUT',
      service: 's3',
      region: config.region,
      body,
      headers: {
        'Content-Type': contentType,
        'Content-Length': String(body.length)
      }
    },
    credentials(config)
  )

  const headers: Record<string, string> = {}
  for (const [name, value] of Object.entries(signed.headers ?? {})) {
    if (value === undefined) continue
    if (name.toLowerCase() === 'host') continue
    headers[name] = String(value)
  }

  const response = await fetch(
    `${target.protocol}//${target.host}${target.path}`,
    {
      method: 'PUT',
      headers,
      body: new Uint8Array(body)
    }
  )
  if (!response.ok) {
    const text = await response.text().catch(() => '')
    const detail = text ? ` ${text.slice(0, 200)}` : ''
    throw new AppError(
      'common.cloudUploadFailed',
      { status: response.status, detail },
      `HTTP ${response.status}${detail}`
    )
  }
}

async function putFile(
  config: Config,
  key: string,
  filePath: string,
  contentType: string,
  onProgress?: (percent: number) => void
): Promise<number> {
  const target = objectTarget(config, key)
  // B2 对流的 Content-Length 校验严格，直接读取完整 Buffer 上传更稳定；
  // 主体编辑限制 15 秒，单文件体积可控。
  const body = await fs.readFile(filePath)
  const signed = aws4.sign(
    {
      host: target.host,
      path: target.path,
      method: 'PUT',
      service: 's3',
      region: config.region,
      body,
      headers: {
        'Content-Type': contentType,
        'Content-Length': String(body.length)
      }
    },
    credentials(config)
  )

  const headers: Record<string, string> = {}
  for (const [name, value] of Object.entries(signed.headers ?? {})) {
    if (value === undefined || name.toLowerCase() === 'host') continue
    headers[name] = String(value)
  }

  onProgress?.(1)
  const response = await fetch(
    `${target.protocol}//${target.host}${target.path}`,
    {
      method: 'PUT',
      headers,
      body: new Uint8Array(body)
    }
  )
  if (!response.ok) {
    const text = await response.text().catch(() => '')
    const detail = text ? ` ${text.slice(0, 200)}` : ''
    throw new AppError(
      'common.cloudUploadFailed',
      { status: response.status, detail },
      `HTTP ${response.status}${detail}`
    )
  }
  return body.length
}

async function deleteObject(config: Config, key: string): Promise<void> {
  const target = objectTarget(config, key)
  const signed = aws4.sign(
    {
      host: target.host,
      path: target.path,
      method: 'DELETE',
      service: 's3',
      region: config.region
    },
    credentials(config)
  )
  const headers: Record<string, string> = {}
  for (const [name, value] of Object.entries(signed.headers ?? {})) {
    if (value === undefined || name.toLowerCase() === 'host') continue
    headers[name] = String(value)
  }
  const response = await fetch(
    `${target.protocol}//${target.host}${target.path}`,
    {
      method: 'DELETE',
      headers
    }
  )
  if (!response.ok) {
    throw new AppError('common.cloudDeleteFailed', {
      status: response.status
    })
  }
}

async function hashFile(path: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = createHash('sha256')
    const stream = createReadStream(path)
    stream.on('data', (chunk: string | Buffer) => {
      hash.update(typeof chunk === 'string' ? Buffer.from(chunk) : chunk)
    })
    stream.on('error', reject)
    stream.on('end', () => resolve(hash.digest('hex')))
  })
}

/** 上传本地文件并返回模型可访问的 URL；按 SHA-256 复用缓存。 */
export async function uploadToCloudStorage(
  path: string,
  contentType?: string,
  onProgress?: (percent: number) => void
): Promise<CloudUploadResult> {
  const config = await getCloudStorageConfig()
  if (!config) {
    throw new AppError('common.cloudStorageNotConfigured')
  }

  const hash = await hashFile(path)
  const cacheKey = `${config.bucket}:${hash}`
  const cached = uploadCache.get(cacheKey)
  if (cached && (!cached.expiresAt || cached.expiresAt > Date.now() + 60_000)) {
    return { ...cached, cached: true }
  }

  const key = objectKey(config, hash, extname(path))
  const size = await putFile(
    config,
    key,
    path,
    contentTypeFor(path, contentType),
    onProgress
  )
  await recordCloudUpload({ key, size, uploadedAt: Date.now() })

  const direct = publicUrl(config, key)
  const result: {
    url: string
    key: string
    expiresAt?: number
    cached: boolean
  } = direct
    ? { url: direct, key, cached: false }
    : { ...presignedUrl(config, key), key, cached: false }

  uploadCache.set(cacheKey, {
    url: result.url,
    key,
    ...(result.expiresAt ? { expiresAt: result.expiresAt } : {})
  })
  return result
}

/** 把 data URL 临时落盘后上传云存储并返回可访问 URL（供要求公网图片的模型适配器用）。 */
export async function uploadDataUrlToCloudStorage(
  dataUrl: string
): Promise<CloudUploadResult> {
  const match = /^data:([^;]+);base64,(.*)$/s.exec(dataUrl)
  if (!match) throw new AppError('generation.referencesInvalid')
  const mime = match[1]
  const ext =
    mime === 'image/png' ? '.png' : mime === 'image/webp' ? '.webp' : '.jpg'
  const tempPath = join(
    tmpdir(),
    'cinelab-ref-' +
      Date.now() +
      '-' +
      Math.random().toString(36).slice(2) +
      ext
  )
  await fs.writeFile(tempPath, Buffer.from(match[2], 'base64'))
  try {
    return await uploadToCloudStorage(tempPath, mime)
  } finally {
    await fs.unlink(tempPath).catch(() => undefined)
  }
}
/** 生成任务开始使用某个云端对象时登记引用。 */
export function retainCloudUpload(key: string): void {
  activeRefs.set(key, (activeRefs.get(key) ?? 0) + 1)
}

async function deleteCloudUploadObject(key: string): Promise<void> {
  const config = await getCloudStorageConfig()
  if (!config) return
  await deleteObject(config, key)
  await removeCloudUploadRecord(key)
  for (const [cacheKey, entry] of uploadCache) {
    if (entry.key === key) uploadCache.delete(cacheKey)
  }
}

/**
 * 生成任务结束时释放引用；最后一个使用者释放后删除云端对象。
 * 删除失败时保留上传记录，交给手动清理或启动清理。
 */
export async function releaseCloudUpload(key: string): Promise<void> {
  const count = (activeRefs.get(key) ?? 1) - 1
  if (count > 0) {
    activeRefs.set(key, count)
    return
  }
  activeRefs.delete(key)
  try {
    await deleteCloudUploadObject(key)
  } catch {
    // 保留记录，下次手动清理或启动清理会重试
  }
}

/** 上传一个小测试对象并读取，验证 Key、Bucket 和访问权限。 */
export async function testCloudStorage(): Promise<CloudStorageTestResult> {
  const config = await getCloudStorageConfig()
  if (!config) {
    return { ok: false, message: '云端存储未启用或配置不完整' }
  }

  const body = Buffer.from(`cinelab-storage-test-${Date.now()}`)
  const key = objectKey(
    config,
    createHash('sha256').update(body).digest('hex'),
    '.txt'
  )

  try {
    await putObject(config, key, body, 'text/plain')
    const url = publicUrl(config, key) ?? presignedUrl(config, key).url
    const response = await fetch(url)
    if (!response.ok) {
      return {
        ok: false,
        message: `上传成功但读取失败：HTTP ${response.status}`
      }
    }
    await deleteObject(config, key).catch(() => undefined)
    return {
      ok: true,
      message: config.publicBaseUrl
        ? '上传、读取成功（公共读）'
        : '上传、预签名读取成功'
    }
  } catch (error) {
    return {
      ok: false,
      message: error instanceof Error ? error.message : String(error)
    }
  }
}

export async function getCloudUploadStats(): Promise<CloudUploadStats> {
  const uploads = await listCloudUploads()
  return {
    count: uploads.length,
    bytes: uploads.reduce((sum, item) => sum + item.size, 0)
  }
}

function pruneUploadCache(keys: Set<string>): void {
  if (keys.size === 0) return
  for (const [cacheKey, entry] of uploadCache) {
    if (keys.has(entry.key)) uploadCache.delete(cacheKey)
  }
}

/** 手动清理：跳过正在被生成任务使用的对象，避免删掉运行中的输入。 */
export async function clearCloudUploads(): Promise<CloudClearResult> {
  const config = await getCloudStorageConfig()
  if (!config) return { deleted: 0, failed: 0, skipped: 0 }

  const uploads = await listCloudUploads()
  const kept: typeof uploads = []
  const removed = new Set<string>()
  let deleted = 0
  let failed = 0
  let skipped = 0

  for (const upload of uploads) {
    if ((activeRefs.get(upload.key) ?? 0) > 0) {
      skipped += 1
      kept.push(upload)
      continue
    }
    try {
      await deleteObject(config, upload.key)
      deleted += 1
      removed.add(upload.key)
    } catch {
      failed += 1
      kept.push(upload)
    }
  }

  await setCloudUploadRecords(kept)
  pruneUploadCache(removed)
  return { deleted, failed, skipped }
}

/** 启动时清理超过 maxAgeMs 的残留输入；进程异常退出时留下的对象靠这里兜底。 */
export async function cleanupStaleCloudUploads(
  maxAgeMs: number
): Promise<CloudClearResult> {
  const config = await getCloudStorageConfig()
  if (!config) return { deleted: 0, failed: 0, skipped: 0 }

  const now = Date.now()
  const uploads = await listCloudUploads()
  const kept: typeof uploads = []
  const removed = new Set<string>()
  let deleted = 0
  let failed = 0
  let skipped = 0

  for (const upload of uploads) {
    if (now - upload.uploadedAt < maxAgeMs) {
      kept.push(upload)
      continue
    }
    if ((activeRefs.get(upload.key) ?? 0) > 0) {
      skipped += 1
      kept.push(upload)
      continue
    }
    try {
      await deleteObject(config, upload.key)
      deleted += 1
      removed.add(upload.key)
    } catch {
      failed += 1
      kept.push(upload)
    }
  }

  await setCloudUploadRecords(kept)
  pruneUploadCache(removed)
  return { deleted, failed, skipped }
}
