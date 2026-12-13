import { AppError } from '@shared/errors'

/**
 * 逐帧拉片 v2 数据模型。
 *
 * 与 v1 的区别：
 * - 镜头是核心单元（shots），段落（segments）不再承担分镜职责
 * - 场次（scenes）由 VLM 分场得到，按镜号范围表示
 * - 场景（scenes）、风格（style）、音频（audio）独立聚合
 *
 * v2 不兼容 v1，旧 study 不读取、不迁移。
 */
export interface FilmStudyShot {
  /** 从 1 开始，连续递增 */
  index: number
  startTime: number
  endTime: number
  duration: number
  sceneId?: string
  /** 相对项目根 */
  firstFrame: string
  midFrame?: string
  /** 相对项目根 */
  lastFrame: string
  /** 可选动态切片，相对项目根 */
  clip?: string
  shotSize?: string
  cameraAngle?: string
  cameraMove?: string
  lighting?: string
  visualDescription?: string
  actionSummary?: string
  emotion?: string
  dialogue?: Array<{
    speaker?: string
    text: string
    startTime?: number
    words?: Array<{ startMs?: number; endMs?: number; text: string }>
  }>
  sfx?: Array<{ time: number; type: string; event?: string }>
  production?: {
    label: string
    confidence: number
    evidence: string[]
    material?: 'real' | 'ai' | 'rendered' | 'unknown'
  }
  imagePrompt?: string
  videoPrompt?: string
  status?: 'pending' | 'generated' | 'edited'
}

export interface FilmStudyScene {
  /** S1, S2 … */
  id: string
  name: string
  location?: string
  daypart?: string
  lighting?: string
  palette?: string
  /** [起始镜号, 结束镜号]，闭区间 */
  shots: [number, number]
  /** 模型选出的场景代表镜号；缺省回退首镜 */
  baseShot?: number
  basePath?: string
}

export interface FilmStudyStyle {
  look?: string
  palette?: string
  composition?: string
  camera?: string
  pacing?: string
  prompt?: string
}

export interface FilmStudyAudio {
  /** 整条原音轨 */
  bgmPath?: string
  /** 分离后的人声 */
  vocalPath?: string
  /** 分离后的背景音 */
  backgroundPath?: string
  bgm?: { bpm?: number; key?: string; source?: string }
  voicePaths?: Record<string, string>
  sfx?: Array<{ time: number; type: string; event?: string }>
}

function fail(path: string, message: string): never {
  throw new AppError(
    'filmStudy.v2Invalid',
    { path, message },
    `拉片数据 v2 校验失败：${path} ${message}`
  )
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0
}

function checkFramePath(value: unknown, path: string): string {
  if (!isNonEmptyString(value)) fail(path, '必须是非空路径')
  return value
}

function checkShot(
  value: unknown,
  index: number,
  duration: number
): FilmStudyShot {
  const path = `shots[${index}]`
  if (!isRecord(value)) fail(path, '必须是对象')

  const shotIndex = value.index
  if (!Number.isInteger(shotIndex) || (shotIndex as number) < 1) {
    fail(`${path}.index`, '必须是从 1 开始的整数')
  }
  if (shotIndex !== index + 1) {
    fail(`${path}.index`, `应为 ${index + 1}，实际为 ${String(shotIndex)}`)
  }

  if (!isFiniteNumber(value.startTime)) fail(`${path}.startTime`, '必须是数字')
  if (!isFiniteNumber(value.endTime)) fail(`${path}.endTime`, '必须是数字')
  if (value.startTime < 0) fail(`${path}.startTime`, '不能小于 0')
  if (value.endTime <= value.startTime) {
    fail(`${path}.endTime`, '必须大于 startTime')
  }
  if (value.endTime > duration + 0.001) {
    fail(`${path}.endTime`, `不能超过片长 ${duration}`)
  }

  if (isFiniteNumber(value.duration)) {
    const expected = value.endTime - value.startTime
    if (Math.abs(value.duration - expected) > 0.01) {
      fail(`${path}.duration`, `应等于 ${expected.toFixed(3)}`)
    }
  }

  checkFramePath(value.firstFrame, `${path}.firstFrame`)
  checkFramePath(value.lastFrame, `${path}.lastFrame`)
  if (value.midFrame !== undefined) {
    checkFramePath(value.midFrame, `${path}.midFrame`)
  }

  return value as unknown as FilmStudyShot
}

function checkScene(
  value: unknown,
  index: number,
  shotCount: number
): FilmStudyScene {
  const path = `scenes[${index}]`
  if (!isRecord(value)) fail(path, '必须是对象')
  if (!isNonEmptyString(value.id)) fail(`${path}.id`, '必须是非空字符串')

  const range = value.shots
  if (!Array.isArray(range) || range.length !== 2) {
    fail(`${path}.shots`, '必须是 [起始镜号, 结束镜号]')
  }
  const [start, end] = range
  if (!Number.isInteger(start) || !Number.isInteger(end)) {
    fail(`${path}.shots`, '镜号必须是整数')
  }
  if (start < 1 || start > shotCount) {
    fail(`${path}.shots[0]`, `必须在 1–${shotCount}`)
  }
  if (end < start || end > shotCount) {
    fail(`${path}.shots[1]`, `必须在 ${start}–${shotCount}`)
  }

  return value as unknown as FilmStudyScene
}

/**
 * 把 VLM 分场结果修成有序、无重叠、无缺口的范围。
 * 对齐 rea-toon 的 _fix_scenes：
 * - 第一个场景从 1 开始
 * - 中间缺口并入前一场
 * - 最后一个场景延伸到片尾
 * - 非法范围丢弃
 * - 为空时返回一个覆盖全片的场景
 * 重新编号 S1…Sn。
 */
export function sortScenes(
  scenes: FilmStudyScene[],
  shotCount: number
): FilmStudyScene[] {
  if (shotCount < 1) return []

  const valid = scenes
    .filter((scene) => {
      const range = scene.shots
      return (
        Array.isArray(range) &&
        range.length === 2 &&
        Number.isInteger(range[0]) &&
        Number.isInteger(range[1]) &&
        range[0] >= 1 &&
        range[1] <= shotCount &&
        range[0] <= range[1]
      )
    })
    .sort((a, b) => a.shots[0] - b.shots[0])

  if (valid.length === 0) {
    return [
      {
        id: 'S1',
        name: '全片',
        shots: [1, shotCount]
      }
    ]
  }

  const out: FilmStudyScene[] = []
  let next = 1

  for (const scene of valid) {
    let start = Math.max(scene.shots[0], next)
    let end = Math.min(scene.shots[1], shotCount)
    if (end < start) continue

    if (start > next && out.length > 0) {
      out[out.length - 1].shots[1] = start - 1
    } else if (start > next) {
      start = 1
    }

    out.push({ ...scene, shots: [start, end] })
    next = end + 1
    if (next > shotCount) break
  }

  if (out.length === 0) {
    return [
      {
        id: 'S1',
        name: '全片',
        shots: [1, shotCount]
      }
    ]
  }

  out[out.length - 1].shots[1] = shotCount
  return out.map((scene, index) => ({ ...scene, id: `S${index + 1}` }))
}

export interface FilmStudyCompleteness {
  shotCount: number
  missingImagePrompt: number[]
  missingVideoPrompt: number[]
  missingWordDialogue: number[]
  lowConfidence: number[]
}

/** 与 production-review.ts 的 REVIEW_THRESHOLD 对齐 */
const LOW_CONFIDENCE_THRESHOLD = 0.5

/** 逐镜派生完整度：缺提示词、无词级台词、低置信取证。不落盘，旧数据打开即算。 */
export function studyCompleteness(
  shots: FilmStudyShot[] | undefined
): FilmStudyCompleteness {
  const list = shots ?? []
  const missingImagePrompt: number[] = []
  const missingVideoPrompt: number[] = []
  const missingWordDialogue: number[] = []
  const lowConfidence: number[] = []
  for (const shot of list) {
    if (!shot.imagePrompt) missingImagePrompt.push(shot.index)
    if (!shot.videoPrompt) missingVideoPrompt.push(shot.index)
    const hasWords = (shot.dialogue ?? []).some(
      (line) => (line.words?.length ?? 0) > 0
    )
    if (!hasWords) missingWordDialogue.push(shot.index)
    if ((shot.production?.confidence ?? 1) < LOW_CONFIDENCE_THRESHOLD) {
      lowConfidence.push(shot.index)
    }
  }
  return {
    shotCount: list.length,
    missingImagePrompt,
    missingVideoPrompt,
    missingWordDialogue,
    lowConfidence
  }
}
