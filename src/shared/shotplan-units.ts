import type { GenerationMode, ShotPlan, ShotPlanRow } from './shotplan-types'
import { inferGenerationMode, strongestMode } from './shotplan-mode'

export interface GenerationUnitSuggestion {
  id: string
  sceneId: string
  shotIds: string[]
  mode: GenerationMode
  /** 实际生成时长，不低于模型下限 */
  durationMs: number
  /** 分镜原始总时长；低于模型下限时用于后期裁剪 */
  trimToMs?: number
  reasons: string[]
}

export interface SuggestGenerationUnitsOptions {
  minDurationMs?: number
  maxDurationMs?: number
}

/**
 * 按场景把连续短镜合并成生成单元：
 * - 跨场景不合并；
 * - 复杂运镜/首尾帧镜头单独成单元；
 * - 单元总时长达到模型下限后收口，超过上限前先收口；
 * - 低于下限的单元记录 trimToMs，生成后裁剪回分镜时长。
 */
export function suggestGenerationUnits(
  plan: ShotPlan,
  options: SuggestGenerationUnitsOptions = {}
): GenerationUnitSuggestion[] {
  const min = Math.max(1000, options.minDurationMs ?? 4000)
  const max = Math.max(min, options.maxDurationMs ?? 15_000)
  const units: GenerationUnitSuggestion[] = []
  let index = 0

  const push = (
    rows: ShotPlanRow[],
    mode: GenerationMode,
    reasons: string[]
  ): void => {
    if (rows.length === 0) return
    index += 1
    const total = rows.reduce((sum, row) => sum + row.durationMs, 0)
    units.push({
      id: `G${index}`,
      sceneId: rows[0]?.sceneId ?? '',
      shotIds: rows.map((row) => row.id),
      mode,
      durationMs: Math.min(max, Math.max(min, total || min)),
      ...(total < min ? { trimToMs: total } : {}),
      reasons: [...new Set(reasons)]
    })
  }

  for (const scene of plan.scenes) {
    const rows = scene.shotIds
      .map((shotId) => plan.rows.find((row) => row.id === shotId))
      .filter((row): row is ShotPlanRow => Boolean(row))

    let current: ShotPlanRow[] = []
    let currentModes: GenerationMode[] = []
    let currentReasons: string[] = []

    const totalOf = (list: ShotPlanRow[]): number =>
      list.reduce((sum, row) => sum + row.durationMs, 0)

    const flush = (): void => {
      if (current.length === 0) return
      push(current, strongestMode(currentModes), currentReasons)
      current = []
      currentModes = []
      currentReasons = []
    }

    for (const row of rows) {
      const inferred = inferGenerationMode(row)
      const critical =
        inferred.mode === 'previs-to-video' ||
        inferred.mode === 'first-last'

      if (critical || row.durationMs >= min) {
        flush()
        push([row], inferred.mode, inferred.reasons)
        continue
      }

      if (current.length > 0 && totalOf(current) + row.durationMs > max) {
        flush()
      }

      current.push(row)
      currentModes.push(inferred.mode)
      currentReasons.push(...inferred.reasons)

      if (totalOf(current) >= min) {
        flush()
      }
    }

    flush()
  }

  return units
}
