export type GenerationMode =
  | 'text-to-video'
  | 'keyframe-to-video'
  | 'previs-to-video'
  | 'first-last'
  | 'multi-reference'

export type PrevisMode = 'reference-video' | 'first-frame' | 'camera-only'
export type KeyframeSource = 'generate' | 'reuse' | 'previs-frame'

export interface ShotContinuity {
  fromShotId: string
  tailFrameNodeId?: string
  mode: 'tail-to-head' | 'scene-anchor'
  at: 'shot-end' | 'video-end'
  timeMs?: number
}

export interface ShotPlanRow {
  id: string
  sceneId: string
  shotNo: number
  durationMs: number
  angle: string
  framing: string
  content: string
  location: string
  sound: string
  note: string
  purpose: string
  /** 视频提示词，由提示词大师回写 */
  prompt?: string

  /** 未填写时由规则推断，P2 补齐 */
  generationMode?: GenerationMode
  previsMode?: PrevisMode
  keyframeSource?: KeyframeSource
  generationUnitId?: string
  characterIds: string[]
  continuity?: ShotContinuity

  /** 解析来源行号，便于 UI 定位 */
  sourceLine?: number
}

export interface ShotScene {
  id: string
  heading: string
  location: string
  timeOfDay: string
  shotIds: string[]
}

export interface ShotPlan {
  version: 1
  title: string
  aspect: '16:9' | '9:16' | '1:1' | '2.39:1'
  scenes: ShotScene[]
  rows: ShotPlanRow[]
  totalDurationMs: number
  /** Markdown 真相源 */
  markdown: string
  updatedAt: string
}
