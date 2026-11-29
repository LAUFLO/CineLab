import { app, safeStorage } from 'electron'
import { promises as fs } from 'node:fs'
import { join } from 'node:path'
import {
  DEFAULT_CLOUD_STORAGE,
  type CloudStorageConfig,
  type CloudStorageInput,
  type CloudStorageStatus,
  type CloudUploadRecord
} from '@shared/cloud-storage'

interface StoredCloudStorage {
  version: 1
  enabled: boolean
  endpoint: string
  region: string
  bucket: string
  accessKeyId: string
  encryptedSecret?: string
  publicBaseUrl?: string
  pathPrefix?: string
  presignExpiry: number
  forcePathStyle: boolean
  uploads?: CloudUploadRecord[]
}

function storageFile(): string {
  return join(app.getPath('userData'), 'cloud-storage.json')
}

function normalize(value: unknown): StoredCloudStorage | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const raw = value as Record<string, unknown>
  const endpoint = typeof raw.endpoint === 'string' ? raw.endpoint.trim() : ''
  const bucket = typeof raw.bucket === 'string' ? raw.bucket.trim() : ''
  const accessKeyId =
    typeof raw.accessKeyId === 'string' ? raw.accessKeyId.trim() : ''
  return {
    version: 1,
    enabled: raw.enabled === true,
    endpoint,
    region:
      typeof raw.region === 'string' && raw.region.trim()
        ? raw.region.trim()
        : DEFAULT_CLOUD_STORAGE.region,
    bucket,
    accessKeyId,
    ...(typeof raw.encryptedSecret === 'string' && raw.encryptedSecret
      ? { encryptedSecret: raw.encryptedSecret }
      : {}),
    ...(typeof raw.publicBaseUrl === 'string' && raw.publicBaseUrl.trim()
      ? { publicBaseUrl: raw.publicBaseUrl.trim().replace(/\/+$/, '') }
      : {}),
    ...(typeof raw.pathPrefix === 'string' && raw.pathPrefix.trim()
      ? { pathPrefix: raw.pathPrefix.trim().replace(/^\/+|\/+$/g, '') }
      : {}),
    presignExpiry:
      typeof raw.presignExpiry === 'number' &&
      Number.isFinite(raw.presignExpiry) &&
      raw.presignExpiry >= 60 &&
      raw.presignExpiry <= 86400
        ? Math.round(raw.presignExpiry)
        : DEFAULT_CLOUD_STORAGE.presignExpiry,
    forcePathStyle: raw.forcePathStyle !== false,
    uploads: readUploads(raw.uploads)
  }
}

function readUploads(value: unknown): CloudUploadRecord[] {
  if (!Array.isArray(value)) return []
  const result: CloudUploadRecord[] = []
  for (const item of value) {
    if (!item || typeof item !== 'object') continue
    const raw = item as Record<string, unknown>
    if (
      typeof raw.key === 'string' &&
      raw.key &&
      typeof raw.size === 'number' &&
      Number.isFinite(raw.size) &&
      typeof raw.uploadedAt === 'number' &&
      Number.isFinite(raw.uploadedAt)
    ) {
      result.push({
        key: raw.key,
        size: raw.size,
        uploadedAt: raw.uploadedAt
      })
    }
  }
  return result.slice(-500)
}

async function writeStored(stored: StoredCloudStorage): Promise<void> {
  await fs.mkdir(app.getPath('userData'), { recursive: true })
  await fs.writeFile(storageFile(), JSON.stringify(stored, null, 2), 'utf8')
}

async function readStored(): Promise<StoredCloudStorage | null> {
  try {
    const text = await fs.readFile(storageFile(), 'utf8')
    return normalize(JSON.parse(text) as unknown)
  } catch {
    return null
  }
}

function encryptSecret(value: string): string {
  if (!safeStorage.isEncryptionAvailable()) {
    throw new Error('当前系统不支持安全存储，无法保存云端存储密钥')
  }
  return safeStorage.encryptString(value).toString('base64')
}

function decryptSecret(value: string): string {
  return safeStorage.decryptString(Buffer.from(value, 'base64'))
}

function validate(input: CloudStorageInput): void {
  if (!input.endpoint.trim()) throw new Error('请填写 Endpoint')
  if (!input.bucket.trim()) throw new Error('请填写 Bucket')
  if (!input.accessKeyId.trim()) throw new Error('请填写 Access Key ID')
}

export async function getCloudStorageStatus(): Promise<CloudStorageStatus> {
  const stored = await readStored()
  if (!stored) return { configured: false, enabled: false }
  return {
    configured: Boolean(
      stored.endpoint &&
      stored.bucket &&
      stored.accessKeyId &&
      stored.encryptedSecret
    ),
    enabled: stored.enabled,
    endpoint: stored.endpoint,
    region: stored.region,
    bucket: stored.bucket,
    accessKeyId: stored.accessKeyId,
    ...(stored.publicBaseUrl ? { publicBaseUrl: stored.publicBaseUrl } : {}),
    ...(stored.pathPrefix ? { pathPrefix: stored.pathPrefix } : {}),
    presignExpiry: stored.presignExpiry,
    forcePathStyle: stored.forcePathStyle,
    hasSecret: Boolean(stored.encryptedSecret)
  }
}

/** 上传模块使用；未启用或配置不完整时返回 null。 */
export async function getCloudStorageConfig(): Promise<
  (CloudStorageConfig & { secretAccessKey: string }) | null
> {
  const stored = await readStored()
  if (
    !stored ||
    !stored.enabled ||
    !stored.endpoint ||
    !stored.bucket ||
    !stored.accessKeyId ||
    !stored.encryptedSecret
  ) {
    return null
  }
  return {
    enabled: true,
    endpoint: stored.endpoint,
    region: stored.region,
    bucket: stored.bucket,
    accessKeyId: stored.accessKeyId,
    secretAccessKey: decryptSecret(stored.encryptedSecret),
    ...(stored.publicBaseUrl ? { publicBaseUrl: stored.publicBaseUrl } : {}),
    ...(stored.pathPrefix ? { pathPrefix: stored.pathPrefix } : {}),
    presignExpiry: stored.presignExpiry,
    forcePathStyle: stored.forcePathStyle
  }
}

export async function saveCloudStorage(
  input: CloudStorageInput
): Promise<CloudStorageStatus> {
  validate(input)
  const existing = await readStored()
  const encryptedSecret = input.secretAccessKey?.trim()
    ? encryptSecret(input.secretAccessKey.trim())
    : existing?.encryptedSecret
  if (!encryptedSecret) throw new Error('请填写 Secret Access Key')

  const stored: StoredCloudStorage = {
    version: 1,
    enabled: input.enabled,
    endpoint: input.endpoint.trim().replace(/\/+$/, ''),
    region: input.region.trim() || DEFAULT_CLOUD_STORAGE.region,
    bucket: input.bucket.trim(),
    accessKeyId: input.accessKeyId.trim(),
    encryptedSecret,
    ...(input.publicBaseUrl?.trim()
      ? { publicBaseUrl: input.publicBaseUrl.trim().replace(/\/+$/, '') }
      : {}),
    ...(input.pathPrefix?.trim()
      ? { pathPrefix: input.pathPrefix.trim().replace(/^\/+|\/+$/g, '') }
      : { pathPrefix: DEFAULT_CLOUD_STORAGE.pathPrefix }),
    presignExpiry:
      Number.isFinite(input.presignExpiry) &&
      input.presignExpiry >= 60 &&
      input.presignExpiry <= 86400
        ? Math.round(input.presignExpiry)
        : DEFAULT_CLOUD_STORAGE.presignExpiry,
    forcePathStyle: input.forcePathStyle !== false,
    uploads: existing?.uploads ?? []
  }

  await writeStored(stored)
  return getCloudStorageStatus()
}

export async function clearCloudStorage(): Promise<void> {
  await fs.rm(storageFile(), { force: true })
}

export async function recordCloudUpload(
  record: CloudUploadRecord
): Promise<void> {
  const stored = await readStored()
  if (!stored) return
  const uploads = [
    ...(stored.uploads ?? []).filter((item) => item.key !== record.key),
    record
  ].slice(-500)
  await writeStored({ ...stored, uploads })
}

export async function removeCloudUploadRecord(key: string): Promise<void> {
  const stored = await readStored()
  if (!stored) return
  const uploads = (stored.uploads ?? []).filter((item) => item.key !== key)
  await writeStored({ ...stored, uploads })
}

export async function setCloudUploadRecords(
  uploads: CloudUploadRecord[]
): Promise<void> {
  const stored = await readStored()
  if (!stored) return
  await writeStored({ ...stored, uploads })
}

export async function listCloudUploads(): Promise<CloudUploadRecord[]> {
  return (await readStored())?.uploads ?? []
}

export async function clearCloudUploadRecords(): Promise<void> {
  const stored = await readStored()
  if (!stored) return
  await writeStored({ ...stored, uploads: [] })
}
