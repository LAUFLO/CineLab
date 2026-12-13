import { promises as fs } from 'node:fs'
import { dirname, join } from 'node:path'
import type { OffsiteConfig } from './offsite'

export type WatermarkPosition =
  | 'top-left'
  | 'top-right'
  | 'bottom-left'
  | 'bottom-right'

export interface ServerBranding {
  watermarkText: string
  watermarkPosition: WatermarkPosition
  /** 0–1，0 表示不显示水印。 */
  watermarkOpacity: number
  introEnabled: boolean
}

export interface ServerSettings {
  /** 团队资产库总配额，0 表示不限制。 */
  storageQuotaBytes: number
  /** 用量达到该百分比时给管理员发审计告警，0 表示关闭。 */
  quotaAlertPercent: number
  backupEnabled: boolean
  backupIntervalHours: number
  backupRetention: number
  branding: ServerBranding
  offsite: OffsiteConfig
}

export const DEFAULT_BRANDING: ServerBranding = {
  watermarkText: '',
  watermarkPosition: 'bottom-right',
  watermarkOpacity: 0.7,
  introEnabled: false
}

export const DEFAULT_SETTINGS: ServerSettings = {
  storageQuotaBytes: 0,
  quotaAlertPercent: 80,
  backupEnabled: true,
  backupIntervalHours: 24,
  backupRetention: 7,
  branding: { ...DEFAULT_BRANDING },
  offsite: {
    enabled: false,
    endpoint: '',
    region: 'us-east-1',
    bucket: '',
    prefix: 'cinelab-backups',
    accessKeyEnv: 'CINELAB_S3_ACCESS_KEY',
    secretKeyEnv: 'CINELAB_S3_SECRET_KEY',
    pathStyle: true
  }
}

interface SettingsFile {
  version: 1
  settings: ServerSettings
}

function clampInt(value: unknown, min: number, max: number): number | null {
  const number = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(number)) return null
  const rounded = Math.round(number)
  if (rounded < min || rounded > max) return null
  return rounded
}

const WATERMARK_POSITIONS: WatermarkPosition[] = [
  'top-left',
  'top-right',
  'bottom-left',
  'bottom-right'
]

function normalizeBranding(input: unknown): ServerBranding {
  const raw =
    input && typeof input === 'object'
      ? (input as Record<string, unknown>)
      : ({} as Record<string, unknown>)
  const text =
    typeof raw.watermarkText === 'string'
      ? raw.watermarkText.trim().slice(0, 80)
      : ''
  const position = WATERMARK_POSITIONS.includes(
    raw.watermarkPosition as WatermarkPosition
  )
    ? (raw.watermarkPosition as WatermarkPosition)
    : DEFAULT_BRANDING.watermarkPosition
  const opacity = Number(raw.watermarkOpacity)
  return {
    watermarkText: text,
    watermarkPosition: position,
    watermarkOpacity: Number.isFinite(opacity)
      ? Math.min(1, Math.max(0, opacity))
      : DEFAULT_BRANDING.watermarkOpacity,
    introEnabled: raw.introEnabled === true
  }
}

function normalizeOffsite(input: unknown): OffsiteConfig {
  const raw =
    input && typeof input === 'object'
      ? (input as Record<string, unknown>)
      : ({} as Record<string, unknown>)
  const text = (key: keyof OffsiteConfig, fallback: string, max = 500): string => {
    const value = raw[key]
    return typeof value === 'string'
      ? value.trim().slice(0, max)
      : fallback
  }
  return {
    enabled: raw.enabled === true,
    endpoint: text('endpoint', DEFAULT_SETTINGS.offsite.endpoint),
    region: text('region', DEFAULT_SETTINGS.offsite.region, 80) || 'us-east-1',
    bucket: text('bucket', DEFAULT_SETTINGS.offsite.bucket, 120),
    prefix: text('prefix', DEFAULT_SETTINGS.offsite.prefix, 200),
    accessKeyEnv:
      text('accessKeyEnv', DEFAULT_SETTINGS.offsite.accessKeyEnv, 80) ||
      DEFAULT_SETTINGS.offsite.accessKeyEnv,
    secretKeyEnv:
      text('secretKeyEnv', DEFAULT_SETTINGS.offsite.secretKeyEnv, 80) ||
      DEFAULT_SETTINGS.offsite.secretKeyEnv,
    pathStyle: raw.pathStyle !== false
  }
}

export function normalizeSettings(input: unknown): ServerSettings | null {
  if (!input || typeof input !== 'object') return null
  const raw = input as Record<string, unknown>
  const quota = clampInt(raw.storageQuotaBytes, 0, Number.MAX_SAFE_INTEGER)
  const quotaAlert =
    raw.quotaAlertPercent === undefined
      ? DEFAULT_SETTINGS.quotaAlertPercent
      : clampInt(raw.quotaAlertPercent, 0, 100)
  const interval = clampInt(raw.backupIntervalHours, 1, 24 * 30)
  const retention = clampInt(raw.backupRetention, 1, 90)
  if (
    quota === null ||
    quotaAlert === null ||
    interval === null ||
    retention === null
  ) {
    return null
  }
  return {
    storageQuotaBytes: quota,
    quotaAlertPercent: quotaAlert,
    backupEnabled: raw.backupEnabled !== false,
    backupIntervalHours: interval,
    backupRetention: retention,
    branding: normalizeBranding(raw.branding),
    offsite: normalizeOffsite(raw.offsite)
  }
}

export class SettingsStore {
  private readonly file: string
  private cached: ServerSettings | null = null

  constructor(dataDir: string) {
    this.file = join(dataDir, 'config', 'server.json')
  }

  async get(): Promise<ServerSettings> {
    if (this.cached) return { ...this.cached }
    try {
      const raw = JSON.parse(await fs.readFile(this.file, 'utf8')) as SettingsFile
      const normalized = normalizeSettings(raw.settings)
      this.cached = normalized ?? { ...DEFAULT_SETTINGS }
    } catch {
      this.cached = { ...DEFAULT_SETTINGS }
    }
    return { ...this.cached }
  }

  async save(settings: ServerSettings): Promise<ServerSettings> {
    await fs.mkdir(dirname(this.file), { recursive: true })
    const temp = `${this.file}.tmp`
    await fs.writeFile(
      temp,
      `${JSON.stringify({ version: 1, settings }, null, 2)}\n`,
      'utf8'
    )
    await fs.rename(temp, this.file)
    this.cached = { ...settings }
    return { ...settings }
  }

  reload(): void {
    this.cached = null
  }
}
