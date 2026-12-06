import type { ConfigSource } from '../provider-schema'

/** 预设超过这个天数没有重新验证，就提示可能过期。 */
export const PRESET_MAX_AGE_DAYS = 180

export type PresetFreshness = 'verified' | 'unverified' | 'stale'

export interface PresetStatus {
  status: PresetFreshness
  /** 用于判断的日期（verifiedAt 优先，其次 retrievedAt） */
  date?: string
  ageDays?: number
}

function parseDate(value: string | undefined): Date | null {
  if (!value) return null
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? null : date
}

function dayString(date: Date): string {
  return date.toISOString().slice(0, 10)
}

/**
 * 根据预设来源元数据判断新鲜度。
 *
 * - 有近期 verifiedAt 且不是低置信度：verified
 * - 有日期但超过 maxAgeDays：stale
 * - 缺日期、只有 retrievedAt 或低置信度：unverified
 *
 * 这是纯函数，`now` 可注入，便于测试和后续配置页预览。
 */
export function presetStatus(
  source: ConfigSource | undefined,
  now: Date = new Date(),
  maxAgeDays: number = PRESET_MAX_AGE_DAYS
): PresetStatus {
  if (!source || source.kind !== 'preset') {
    return { status: 'unverified' }
  }

  const verified = parseDate(source.verifiedAt)
  const retrieved = parseDate(source.retrievedAt)
  const date = verified ?? retrieved
  if (!date) return { status: 'unverified' }

  const ageDays = Math.floor(
    (now.getTime() - date.getTime()) / (24 * 60 * 60 * 1000)
  )
  const base = { date: dayString(date), ageDays }

  if (ageDays > maxAgeDays) {
    return { status: 'stale', ...base }
  }
  if (!verified || source.confidence === 'low') {
    return { status: 'unverified', ...base }
  }
  return { status: 'verified', ...base }
}
