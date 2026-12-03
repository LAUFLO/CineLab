import type { GenerationMode, ShotPlanRow } from './shotplan-types'

export interface InferredMode {
  mode: GenerationMode
  reasons: string[]
}

const CAMERA_MOVE_PATTERN =
  /推|拉|摇|移|跟|升|降|环绕|长镜头|一镜到底|斯坦尼康|手持|航拍|无人机/
const FIRST_LAST_PATTERN = /首尾帧|首帧.*尾帧|起止画面|起始画面/
const CLOSE_FRAMING = new Set(['中近景', '近景', '特写', '大特写', '微距'])
const WIDE_FRAMING = new Set(['大全景', '远景', '全景'])
const DIALOGUE_PATTERN = /^[^：:\s]{1,20}[：:]/m

/**
 * 根据分镜行推断生成方式。分镜表显式填写时优先，其次按运镜、景别、
 * 角色数量和台词判断；用户可在分镜表「生成方式」列覆盖。
 */
export function inferGenerationMode(row: ShotPlanRow): InferredMode {
  if (row.generationMode) {
    return { mode: row.generationMode, reasons: ['分镜表已指定'] }
  }

  if (row.note && FIRST_LAST_PATTERN.test(row.note)) {
    return { mode: 'first-last', reasons: ['备注指定首尾帧'] }
  }

  if (row.note && CAMERA_MOVE_PATTERN.test(row.note)) {
    return { mode: 'previs-to-video', reasons: [`复杂运镜：${row.note}`] }
  }

  if (row.characterIds.length >= 2) {
    return {
      mode: 'multi-reference',
      reasons: [`多角色同框：${row.characterIds.length} 人`]
    }
  }

  const hasDialogue = DIALOGUE_PATTERN.test(row.sound)
  if (CLOSE_FRAMING.has(row.framing) || hasDialogue) {
    return {
      mode: 'keyframe-to-video',
      reasons: hasDialogue
        ? ['有台词，需要关键帧控制口型和构图']
        : [`景别 ${row.framing}，需要关键帧控制构图`]
    }
  }

  if (WIDE_FRAMING.has(row.framing) && row.characterIds.length === 0) {
    return { mode: 'text-to-video', reasons: ['空镜/环境镜头'] }
  }

  return { mode: 'text-to-video', reasons: ['默认'] }
}

export function generationModePriority(mode: GenerationMode): number {
  switch (mode) {
    case 'text-to-video':
      return 0
    case 'keyframe-to-video':
      return 1
    case 'multi-reference':
      return 2
    case 'first-last':
      return 3
    case 'previs-to-video':
      return 4
  }
}

export function strongestMode(modes: GenerationMode[]): GenerationMode {
  return modes.reduce<GenerationMode>(
    (strongest, mode) =>
      generationModePriority(mode) > generationModePriority(strongest)
        ? mode
        : strongest,
    'text-to-video'
  )
}
