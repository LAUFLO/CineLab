import { promises as fs } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
  randomUUID,
  scryptSync
} from 'node:crypto'
import { pathSize } from './storage'
import { zipDirectory } from '../main/export/zip'
import { extractZipSafely } from '../main/components/zip-extract'
import {
  getOffsite,
  listOffsite,
  putOffsite,
  type OffsiteConfig,
  type OffsiteObject
} from './offsite'

export interface BackupInfo {
  id: string
  createdAt: string
  reason: string
  bytes: number
  encrypted?: boolean
  offsiteKey?: string
  offsiteBytes?: number
  offsiteError?: string
}

interface BackupManifest extends BackupInfo {
  version: 1
  items: string[]
  offsiteKey?: string
  offsiteBytes?: number
  offsiteError?: string
}

const BACKUP_ITEMS = [
  'projects',
  'trash',
  'library',
  'collab',
  'config',
  'notifications.json',
  'audit.jsonl'
] as const

const ID_PATTERN = /^backup-[0-9A-Za-z-]+$/

function sanitizeReason(reason: string | undefined): string {
  const text = (reason ?? 'manual').trim().slice(0, 80)
  return text || 'manual'
}

function stamp(): string {
  return new Date()
    .toISOString()
    .replace(/[:.]/g, '-')
    .replace('T', '-')
    .replace('Z', '')
}

const ENCRYPTION_MAGIC = Buffer.from('CLB1')

function encryptionKeyFromEnv(): Buffer | null {
  const secret = process.env.CINELAB_BACKUP_KEY?.trim()
  if (!secret) return null
  return scryptSync(secret, 'cinelab-backup-v1', 32)
}

function encryptBytes(data: Buffer, key: Buffer): Buffer {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', key, iv)
  const encrypted = Buffer.concat([cipher.update(data), cipher.final()])
  return Buffer.concat([ENCRYPTION_MAGIC, iv, cipher.getAuthTag(), encrypted])
}

function decryptBytes(data: Buffer, key: Buffer): Buffer {
  if (data.length < 32 || !data.subarray(0, 4).equals(ENCRYPTION_MAGIC)) {
    throw new Error('backup_decrypt_failed')
  }
  const iv = data.subarray(4, 16)
  const tag = data.subarray(16, 32)
  const decipher = createDecipheriv('aes-256-gcm', key, iv)
  decipher.setAuthTag(tag)
  return Buffer.concat([decipher.update(data.subarray(32)), decipher.final()])
}

async function walkFiles(root: string, dir = root): Promise<string[]> {
  const entries = await fs.readdir(dir, { withFileTypes: true })
  const files: string[] = []
  for (const entry of entries) {
    const full = join(dir, entry.name)
    if (entry.isDirectory()) files.push(...(await walkFiles(root, full)))
    else if (entry.isFile()) files.push(full)
  }
  return files
}

async function encryptTree(root: string, key: Buffer): Promise<void> {
  for (const file of await walkFiles(root)) {
    if (file.endsWith('manifest.json')) continue
    const data = await fs.readFile(file)
    if (data.subarray(0, 4).equals(ENCRYPTION_MAGIC)) continue
    const temp = `${file}.enc.tmp`
    await fs.writeFile(temp, encryptBytes(data, key))
    await fs.rename(temp, file)
  }
}

async function decryptTree(root: string, key: Buffer): Promise<void> {
  for (const file of await walkFiles(root)) {
    if (file.endsWith('manifest.json')) continue
    const data = await fs.readFile(file)
    if (!data.subarray(0, 4).equals(ENCRYPTION_MAGIC)) continue
    const temp = `${file}.dec.tmp`
    await fs.writeFile(temp, decryptBytes(data, key))
    await fs.rename(temp, file)
  }
}

export class BackupStore {
  private readonly dataDir: string
  private readonly root: string

  constructor(dataDir: string) {
    this.dataDir = dataDir
    this.root = join(dataDir, 'backups')
  }

  get backupsRoot(): string {
    return this.root
  }

  async list(): Promise<BackupInfo[]> {
    let entries: string[] = []
    try {
      entries = await fs.readdir(this.root)
    } catch {
      return []
    }
    const backups: BackupInfo[] = []
    for (const entry of entries) {
      if (!ID_PATTERN.test(entry)) continue
      try {
        const manifest = JSON.parse(
          await fs.readFile(join(this.root, entry, 'manifest.json'), 'utf8')
        ) as BackupManifest
        backups.push({
          id: entry,
          createdAt: manifest.createdAt,
          reason: manifest.reason,
          bytes: manifest.bytes,
          ...(manifest.encrypted ? { encrypted: true } : {}),
          ...(manifest.offsiteKey ? { offsiteKey: manifest.offsiteKey } : {}),
          ...(manifest.offsiteBytes ? { offsiteBytes: manifest.offsiteBytes } : {}),
          ...(manifest.offsiteError ? { offsiteError: manifest.offsiteError } : {})
        })
      } catch {
        // 忽略不完整或损坏的备份目录。
      }
    }
    return backups.sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  }

  async lastCreatedAt(): Promise<string | null> {
    const list = await this.list()
    return list[0]?.createdAt ?? null
  }

  async create(
    reason = 'manual',
    options: { offsite?: OffsiteConfig } = {}
  ): Promise<BackupInfo> {
    const createdAt = new Date().toISOString()
    const id = `backup-${stamp()}-${randomBytes(3).toString('hex')}`
    const target = join(this.root, id)
    await fs.mkdir(target, { recursive: true })

    const items: string[] = []
    for (const item of BACKUP_ITEMS) {
      const source = join(this.dataDir, item)
      try {
        await fs.access(source)
      } catch {
        continue
      }
      await fs.cp(source, join(target, item), { recursive: true, force: true })
      items.push(item)
    }

    const key = encryptionKeyFromEnv()
    if (key) await encryptTree(target, key)

    const bytes = await pathSize(target)
    const manifest: BackupManifest = {
      version: 1,
      id,
      createdAt,
      reason: sanitizeReason(reason),
      bytes,
      items,
      ...(key ? { encrypted: true } : {})
    }

    if (options.offsite?.enabled) {
      await fs.writeFile(
        join(target, 'manifest.json'),
        `${JSON.stringify(manifest, null, 2)}\n`,
        'utf8'
      )
      const zipFile = join(tmpdir(), `cinelab-backup-${id}.zip`)
      try {
        await zipDirectory(target, zipFile, { rootName: id })
        const zipBytes = await fs.readFile(zipFile)
        const uploaded = await putOffsite(options.offsite, id, zipBytes)
        manifest.offsiteKey = uploaded.key
        manifest.offsiteBytes = uploaded.bytes
      } catch (error) {
        manifest.offsiteError =
          error instanceof Error ? error.message.slice(0, 200) : String(error)
      } finally {
        await fs.rm(zipFile, { force: true }).catch(() => undefined)
      }
    }

    await fs.writeFile(
      join(target, 'manifest.json'),
      `${JSON.stringify(manifest, null, 2)}\n`,
      'utf8'
    )
    return {
      id,
      createdAt,
      reason: manifest.reason,
      bytes,
      ...(key ? { encrypted: true } : {}),
      ...(manifest.offsiteKey ? { offsiteKey: manifest.offsiteKey } : {}),
      ...(manifest.offsiteBytes ? { offsiteBytes: manifest.offsiteBytes } : {}),
      ...(manifest.offsiteError ? { offsiteError: manifest.offsiteError } : {})
    }
  }

  async restore(id: string): Promise<{ restored: string; preRestore: string }> {
    if (!ID_PATTERN.test(id)) throw new Error('backup_not_found')
    const source = join(this.root, id)
    let manifest: BackupManifest
    try {
      manifest = JSON.parse(
        await fs.readFile(join(source, 'manifest.json'), 'utf8')
      ) as BackupManifest
    } catch {
      throw new Error('backup_not_found')
    }

    const staging = join(this.root, `.restore-${randomUUID()}`)
    await fs.cp(source, staging, { recursive: true, force: true })
    try {
      if (manifest.encrypted) {
        const key = encryptionKeyFromEnv()
        if (!key) throw new Error('backup_key_required')
        await decryptTree(staging, key)
      }

      const pre = await this.create('before-restore')
      for (const item of BACKUP_ITEMS) {
        const target = join(this.dataDir, item)
        await fs.rm(target, { recursive: true, force: true })
        if (!manifest.items.includes(item)) continue
        try {
          await fs.access(join(staging, item))
        } catch {
          continue
        }
        await fs.cp(join(staging, item), target, {
          recursive: true,
          force: true
        })
      }
      return { restored: id, preRestore: pre.id }
    } finally {
      await fs.rm(staging, { recursive: true, force: true }).catch(() => undefined)
    }
  }

  async listOffsite(config: OffsiteConfig): Promise<OffsiteObject[]> {
    return listOffsite(config)
  }

  async restoreOffsite(
    key: string,
    config: OffsiteConfig
  ): Promise<{ restored: string; preRestore: string }> {
    const id = key.split('/').pop()?.replace(/\.zip$/i, '') ?? ''
    if (!ID_PATTERN.test(id)) throw new Error('backup_not_found')
    const zipFile = join(tmpdir(), `cinelab-restore-${randomUUID()}.zip`)
    const staging = join(this.root, `.restore-${randomUUID()}`)
    try {
      const bytes = await getOffsite(config, key)
      await fs.writeFile(zipFile, bytes)
      await fs.mkdir(staging, { recursive: true })
      await extractZipSafely(zipFile, staging, {
        maxFiles: 200_000,
        maxTotalBytes: 8 * 1024 * 1024 * 1024
      })
      const source = join(staging, id)
      let manifest: BackupManifest
      try {
        manifest = JSON.parse(
          await fs.readFile(join(source, 'manifest.json'), 'utf8')
        ) as BackupManifest
      } catch {
        throw new Error('backup_not_found')
      }
      if (manifest.encrypted) {
        const encryptionKey = encryptionKeyFromEnv()
        if (!encryptionKey) throw new Error('backup_key_required')
        await decryptTree(source, encryptionKey)
      }

      const pre = await this.create('before-restore')
      for (const item of BACKUP_ITEMS) {
        const target = join(this.dataDir, item)
        await fs.rm(target, { recursive: true, force: true })
        if (!manifest.items.includes(item)) continue
        try {
          await fs.access(join(source, item))
        } catch {
          continue
        }
        await fs.cp(join(source, item), target, {
          recursive: true,
          force: true
        })
      }
      return { restored: id, preRestore: pre.id }
    } finally {
      await fs.rm(zipFile, { force: true }).catch(() => undefined)
      await fs.rm(staging, { recursive: true, force: true }).catch(() => undefined)
    }
  }

  async prune(keep: number): Promise<number> {    const list = await this.list()
    const limit = Math.max(1, Math.min(90, Math.round(keep)))
    let removed = 0
    for (const backup of list.slice(limit)) {
      await fs.rm(join(this.root, backup.id), { recursive: true, force: true })
      removed += 1
    }
    return removed
  }
}

export function backupDue(
  lastCreatedAt: string | null,
  intervalHours: number,
  now = Date.now()
): boolean {
  if (!lastCreatedAt) return true
  const last = Date.parse(lastCreatedAt)
  if (!Number.isFinite(last)) return true
  return now - last >= Math.max(1, intervalHours) * 3600_000
}
