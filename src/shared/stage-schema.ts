

import { sharedT } from './i18n'

export type StageVec3 = [number, number, number]

export type StageAspect = '16:9' | '9:16' | '4:3' | '3:4' | '21:9' | '1:1'

export type StageCameraMove =
  | 'dolly-in'
  | 'dolly-out'
  | 'orbit'
  | 'follow'
  | 'crane'

export const STAGE_CAMERA_MOVES: StageCameraMove[] = [
  'dolly-in',
  'dolly-out',
  'orbit',
  'follow',
  'crane'
]

export type StageEasing = 'linear' | 'easeIn' | 'easeOut' | 'easeInOut'

export type CameraTrackSmoothing = 'linear' | 'hermite'

export type StageObjectType =
  | 'human'
  | 'box'
  | 'sphere'
  | 'plane'
  | 'gltf'
  | 'crowd'

export type StageBackgroundKind = 'color' | 'panorama' | 'model'

export interface StageTransform {
  position: StageVec3
  rotation: StageVec3
  scale: StageVec3
}

export interface StageObject {
  id: string
  type: StageObjectType
  name: string
  transform: StageTransform
  pose?: string
  color?: string
  visible?: boolean
  parentId?: string
  /** gltf 资源的项目内相对路径 */
  assetPath?: string
  /** 画布 3D 模型节点来源 id；连线同步创建的对象用它做幂等标识 */
  sourceNodeId?: string
  /** 群众阵列数量；仅 crowd 使用 */
  count?: number
}

export interface StageCamera {
  id: string
  name: string
  position: StageVec3
  target: StageVec3
  fov: number
  aspect?: StageAspect
  /** 来源：手工或自动分镜 */
  source?: 'manual' | 'auto'
}

export interface CameraKeyframe {
  timeMs: number
  position: StageVec3
  target: StageVec3
  fov: number
  easing?: StageEasing
  /** 关键帧来源：路径生成 / 手动捕获 / 运镜预设 / 语义镜头；缺省按 manual 解释。 */
  source?: 'path' | 'manual' | 'preset' | 'intent'
}

export const STAGE_PATH_KINDS = ['camera', 'object', 'follow'] as const
export type StagePathKind = (typeof STAGE_PATH_KINDS)[number]

export const STAGE_PATH_TARGET_MODES = ['ahead', 'fixed', 'follow'] as const
export type StagePathTargetMode = (typeof STAGE_PATH_TARGET_MODES)[number]

export interface StagePathPoint {
  position: StageVec3
}

export interface StagePathTimeKey {
  /** 归一化路径弧长 0..1 */
  at: number
  timeMs: number
  easing?: StageEasing
}

export interface StagePath {
  id: string
  name?: string
  kind: StagePathKind
  objectId?: string
  points: StagePathPoint[]
  timeKeys?: StagePathTimeKey[]
  closed?: boolean
  smooth?: number
  color?: string
  visible?: boolean
  /** 整体高度偏移 */
  height?: number
  /** 相机路径 look-ahead 距离（米） */
  lookAhead?: number
  targetMode?: StagePathTargetMode
  /** 对象路径沿切线朝向 */
  faceTangent?: boolean
  /** 朝向偏移（弧度） */
  rotationOffset?: number
  createdAt: string
}

export interface ActionKeyframe {
  timeMs: number
  position?: StageVec3
  rotation?: StageVec3
  pose?: string
  easing?: StageEasing
}

export interface ActionTrack {
  objectId: string
  keys: ActionKeyframe[]
}

export type StageCameraRelation =
  | 'front'
  | 'front_side'
  | 'side'
  | 'back_side'
  | 'behind'
  | 'over_shoulder'
  | 'hold'

export type StageCameraDistance = 'close' | 'medium' | 'far'
export type StageCameraHeight = 'floor' | 'low' | 'eye' | 'high' | 'crane'
export type StageCameraAim = 'feet' | 'body' | 'face'
export type StageShotFraming = 'single' | 'two_shot' | 'group'

export interface StageShotIntentKey {
  timeMs: number
  subjectIds: string[]
  framing: StageShotFraming
  relation: StageCameraRelation
  side?: 'left' | 'right'
  towardId?: string
  distance?: StageCameraDistance
  height?: StageCameraHeight
  aim?: StageCameraAim
  angleOffsetDeg?: number
  fovDeg?: number
  still?: boolean
}

export interface StageShotIntent {
  version: 1
  keys: StageShotIntentKey[]
}

export interface StageShot {
  id: string
  name?: string
  cameraId: string
  durationMs: number
  aspect: StageAspect
  cameraTrack?: CameraKeyframe[]
  actionTracks?: ActionTrack[]
  paths?: StagePath[]
  /** 关键帧插值模式；缺省按 'hermite' 解释。 */
  cameraSmoothing?: CameraTrackSmoothing
  /** 当前运镜预设；手绘路径/手动关键帧/语义镜头生成轨迹时清除。 */
  cameraMove?: StageCameraMove
  /** 语义镜头；存在时 cameraTrack 由求解器生成。 */
  intent?: StageShotIntent
  /** 求解器写入的时间戳。 */
  intentSolvedAt?: string
  /** 台词或画面说明；导出时作字幕与镜头表备注。 */
  caption?: string
  /** 来源：手工或自动分镜 */
  source?: 'manual' | 'auto'
}

/** 成片编排的一条 entry；shotId 可重复，表示复用同一镜头 */
export interface StageProgramEntry {
  shotId: string
  /** 成片时间轴起点（ms）；缺省接在上一条之后 */
  startMs?: number
  /** 重叠时播哪条；越大越优先，默认 0 */
  front?: number
}

export interface StageProgram {
  version: 1
  entries: StageProgramEntry[]
}

export interface StageLightingOverride {
  background?: string
  exposure?: number
  /** 天气效果；仅 rain / snow 有粒子实现 */
  weather?: 'rain' | 'snow'
  ambient?: { color?: string; intensity?: number }
  hemi?: { sky?: string; ground?: string; intensity?: number }
  sun?: {
    color?: string
    intensity?: number
    position?: [number, number, number]
  }
  fill?: {
    color?: string
    intensity?: number
    position?: [number, number, number]
  }
  fog?: { color?: string; near?: number; far?: number }
}

export type StageLightKind = 'point' | 'spot' | 'directional'

export const STAGE_LIGHT_KINDS: StageLightKind[] = [
  'point',
  'spot',
  'directional'
]

/** 独立灯光实体：位置/颜色/强度/范围/角度，与全局光照预设互不覆盖 */
export interface StageLight {
  id: string
  name: string
  kind: StageLightKind
  color: string
  intensity: number
  position: StageVec3
  target?: StageVec3
  range?: number
  angle?: number
  penumbra?: number
  visible?: boolean
}

export interface StageBackground {
  kind: StageBackgroundKind
  value: string
}

export interface DirectorStageDoc {
  version: 1
  stageId: string
  name: string
  background: StageBackground
  objects: StageObject[]
  cameras: StageCamera[]
  shots: StageShot[]
  activeCameraId?: string
  /** 成片编排；缺省时按 shots 数组顺序串行。 */
  program?: StageProgram
  /** 手调光照；缺省使用日戏基础光照。 */
  lighting?: StageLightingOverride
  /** 独立灯光实体；光照预设不改动这些灯光。 */
  lights?: StageLight[]
  updatedAt: string
}

export interface PreviewOptions {
  resolution: '720p' | '1080p'
  fps: 24 | 30
  format: 'mp4'
}

export const DEFAULT_PREVIEW_OPTIONS: PreviewOptions = {
  resolution: '720p',
  fps: 24,
  format: 'mp4'
}

export const STAGE_ASPECTS: StageAspect[] = [
  '16:9',
  '9:16',
  '4:3',
  '3:4',
  '21:9',
  '1:1'
]
export const STAGE_ASPECT_RATIOS: Record<StageAspect, number> = {
  '16:9': 16 / 9,
  '9:16': 9 / 16,
  '4:3': 4 / 3,
  '3:4': 3 / 4,
  '21:9': 21 / 9,
  '1:1': 1
}

/** 画幅对应的宽高比数值；缺省按 16:9 */
export function stageAspectRatio(aspect?: StageAspect): number {
  return STAGE_ASPECT_RATIOS[aspect ?? '16:9'] ?? 16 / 9
}
export const STAGE_EASINGS: StageEasing[] = [
  'linear',
  'easeIn',
  'easeOut',
  'easeInOut'
]
export const STAGE_OBJECT_TYPES: StageObjectType[] = [
  'human',
  'box',
  'sphere',
  'plane',
  'gltf',
  'crowd'
]

export const STAGE_POSE_PRESETS = [
  'stand',
  'sit',
  'kneel',
  'crouch',
  'fallen',
  'armsCrossed',
  'wave',
  'point',
  'walk',
  'run',
  'sitDown',
  'standUp',
  'bow',
  'nod',
  'reach',
  'confront',
  'lookBack'
] as const

export const STAGE_LIMITS = {
  maxObjects: 500,
  maxCameras: 24,
  maxLights: 16,
  maxShots: 100,
  maxCameraTrackKeys: 100,
  maxActionTrackKeys: 500,
  maxPathsPerShot: 20,
  maxPathPoints: 200,
  maxPathTimeKeys: 32,
  maxProgramEntries: 200,
  maxDurationMs: 15_000,
  maxNameLength: 100,
  maxStageNameLength: 200
} as const

export function createStageId(prefix = 'stage'): string {
  const suffix =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10)
  return `${prefix}_${suffix}`
}

export function createStageDoc(
  stageId = createStageId(),
  name = '未命名场景'
): DirectorStageDoc {
  return {
    version: 1,
    stageId,
    name,
    background: { kind: 'color', value: '#242428' },
    objects: [],
    cameras: [],
    shots: [],
    updatedAt: new Date().toISOString()
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

function isVec3(value: unknown): value is StageVec3 {
  return (
    Array.isArray(value) &&
    value.length === 3 &&
    value.every((item) => isFiniteNumber(item))
  )
}

function isNonEmptyString(value: unknown, maxLength: number): value is string {
  return (
    typeof value === 'string' &&
    value.trim().length > 0 &&
    value.length <= maxLength
  )
}

function validateTransform(
  value: unknown,
  path: string,
  errors: string[]
): void {
  if (!isRecord(value)) {
    errors.push(sharedT('errors', 'validation.stage.mustBeTransform', { path }))
    return
  }
  for (const key of ['position', 'rotation', 'scale'] as const) {
    if (!isVec3(value[key])) {
      errors.push(
        sharedT('errors', 'validation.stage.mustBeVec3', {
          path: `${path}.${key}`
        })
      )
    }
  }
}

function validateCameraFields(
  camera: Record<string, unknown>,
  path: string,
  errors: string[]
): void {
  if (!isNonEmptyString(camera.name, STAGE_LIMITS.maxNameLength)) {
    errors.push(
      sharedT('errors', 'validation.stage.invalid', { path: `${path}.name` })
    )
  }
  if (!isVec3(camera.position)) {
    errors.push(
      sharedT('errors', 'validation.stage.mustBeVec3', {
        path: `${path}.position`
      })
    )
  }
  if (!isVec3(camera.target)) {
    errors.push(
      sharedT('errors', 'validation.stage.mustBeVec3', {
        path: `${path}.target`
      })
    )
  }
  if (
    !isFiniteNumber(camera.fov) ||
    camera.fov < 10 ||
    camera.fov > 120
  ) {
    errors.push(
      sharedT('errors', 'validation.stage.outOfRange', {
        path: `${path}.fov`,
        min: 10,
        max: 120
      })
    )
  }
  if (
    camera.aspect !== undefined &&
    !STAGE_ASPECTS.includes(camera.aspect as StageAspect)
  ) {
    errors.push(
      sharedT('errors', 'validation.stage.invalid', { path: `${path}.aspect` })
    )
  }
  if (
    camera.source !== undefined &&
    camera.source !== 'manual' &&
    camera.source !== 'auto'
  ) {
    errors.push(
      sharedT('errors', 'validation.stage.invalid', { path: `${path}.source` })
    )
  }
}

export function validateStagePath(
  value: unknown,
  durationMs: number,
  objectIds: Set<string>
): string[] {
  const errors: string[] = []
  if (!isRecord(value)) return [sharedT('errors', 'validation.stage.pathMustBeObject')]
  if (!isNonEmptyString(value.id, STAGE_LIMITS.maxNameLength)) {
    errors.push(sharedT('errors', 'validation.stage.pathIdInvalid'))
  }
  if (
    value.name !== undefined &&
    !isNonEmptyString(value.name, STAGE_LIMITS.maxNameLength)
  ) {
    errors.push(sharedT('errors', 'validation.stage.pathNameInvalid'))
  }
  if (!STAGE_PATH_KINDS.includes(value.kind as StagePathKind)) {
    errors.push(sharedT('errors', 'validation.stage.pathKindInvalid'))
  }
  if (value.kind === 'object' || value.kind === 'follow') {
    if (typeof value.objectId !== 'string' || !objectIds.has(value.objectId)) {
      errors.push(sharedT('errors', 'validation.stage.pathObjectMissing'))
    }
  }
  if (!Array.isArray(value.points)) {
    errors.push(sharedT('errors', 'validation.stage.pathPointsMustBeArray'))
  } else {
    if (value.points.length < 2) errors.push(sharedT('errors', 'validation.stage.pathPointsTooFew'))
    if (value.points.length > STAGE_LIMITS.maxPathPoints) {
      errors.push(sharedT('errors', 'validation.stage.pathPointsTooMany'))
    }
    value.points.forEach((point, index) => {
      if (!isRecord(point) || !isVec3(point.position)) {
        errors.push(
          sharedT('errors', 'validation.stage.pathPointInvalid', {
            index: index + 1
          })
        )
      }
    })
  }
  if (value.timeKeys !== undefined) {
    if (!Array.isArray(value.timeKeys)) {
      errors.push(sharedT('errors', 'validation.stage.pathTimeKeysMustBeArray'))
    } else {
      if (value.timeKeys.length > STAGE_LIMITS.maxPathTimeKeys) {
        errors.push(sharedT('errors', 'validation.stage.pathTimeKeysTooMany'))
      }
      let previousAt = -1
      let previousTime = -1
      value.timeKeys.forEach((key, index) => {
        if (!isRecord(key)) {
          errors.push(
            sharedT('errors', 'validation.stage.pathTimeKeyInvalid', {
              index: index + 1
            })
          )
          return
        }
        if (!isFiniteNumber(key.at) || key.at < 0 || key.at > 1) {
          errors.push(
            sharedT('errors', 'validation.stage.pathTimeKeyAtOutOfRange', {
              index: index + 1
            })
          )
        } else if (key.at <= previousAt) {
          errors.push(
            sharedT('errors', 'validation.stage.pathTimeKeyAtMustIncrease', {
              index: index + 1
            })
          )
        } else {
          previousAt = key.at
        }
        if (
          !isFiniteNumber(key.timeMs) ||
          key.timeMs < 0 ||
          key.timeMs > durationMs
        ) {
          errors.push(
            sharedT('errors', 'validation.stage.pathTimeKeyTimeExceedsShot', {
              index: index + 1
            })
          )
        } else if (key.timeMs <= previousTime) {
          errors.push(
            sharedT('errors', 'validation.stage.pathTimeKeyTimeMustIncrease', {
              index: index + 1
            })
          )
        } else {
          previousTime = key.timeMs
        }
        if (
          key.easing !== undefined &&
          !STAGE_EASINGS.includes(key.easing as StageEasing)
        ) {
          errors.push(
            sharedT('errors', 'validation.stage.pathTimeKeyEasingInvalid', {
              index: index + 1
            })
          )
        }
      })
    }
  }
  if (value.closed !== undefined && typeof value.closed !== 'boolean') {
    errors.push(sharedT('errors', 'validation.stage.pathClosedInvalid'))
  }
  if (
    value.smooth !== undefined &&
    (!isFiniteNumber(value.smooth) || value.smooth < 0 || value.smooth > 1)
  ) {
    errors.push(sharedT('errors', 'validation.stage.pathSmoothOutOfRange'))
  }
  if (
    value.color !== undefined &&
    (!isNonEmptyString(value.color, 40) || !/^#[0-9a-f]{6}$/i.test(value.color))
  ) {
    errors.push(sharedT('errors', 'validation.stage.pathColorInvalid'))
  }
  if (value.visible !== undefined && typeof value.visible !== 'boolean') {
    errors.push(sharedT('errors', 'validation.stage.pathVisibleInvalid'))
  }
  if (value.height !== undefined && !isFiniteNumber(value.height)) {
    errors.push(sharedT('errors', 'validation.stage.pathHeightInvalid'))
  }
  if (
    value.lookAhead !== undefined &&
    (!isFiniteNumber(value.lookAhead) || value.lookAhead < 0.1 || value.lookAhead > 50)
  ) {
    errors.push(sharedT('errors', 'validation.stage.pathLookAheadOutOfRange'))
  }
  if (
    value.targetMode !== undefined &&
    !STAGE_PATH_TARGET_MODES.includes(value.targetMode as StagePathTargetMode)
  ) {
    errors.push(sharedT('errors', 'validation.stage.pathTargetModeInvalid'))
  }
  if (value.faceTangent !== undefined && typeof value.faceTangent !== 'boolean') {
    errors.push(sharedT('errors', 'validation.stage.pathFaceTangentInvalid'))
  }
  if (value.rotationOffset !== undefined && !isFiniteNumber(value.rotationOffset)) {
    errors.push(sharedT('errors', 'validation.stage.pathRotationOffsetInvalid'))
  }
  if (!isNonEmptyString(value.createdAt, 80)) {
    errors.push(sharedT('errors', 'validation.stage.pathCreatedAtInvalid'))
  }
  return errors
}

function validateShot(
  shot: Record<string, unknown>,
  path: string,
  cameraIds: Set<string>,
  objectIds: Set<string>,
  errors: string[]
): void {
  if (!isNonEmptyString(shot.id, STAGE_LIMITS.maxNameLength)) {
    errors.push(
      sharedT('errors', 'validation.stage.invalid', { path: `${path}.id` })
    )
  }
  if (
    shot.name !== undefined &&
    !isNonEmptyString(shot.name, STAGE_LIMITS.maxNameLength)
  ) {
    errors.push(
      sharedT('errors', 'validation.stage.invalid', { path: `${path}.name` })
    )
  }
  if (shot.caption !== undefined && !isNonEmptyString(shot.caption, 500)) {
    errors.push(
      sharedT('errors', 'validation.stage.invalid', { path: `${path}.caption` })
    )
  }
  if (
    shot.source !== undefined &&
    shot.source !== 'manual' &&
    shot.source !== 'auto'
  ) {
    errors.push(
      sharedT('errors', 'validation.stage.invalid', { path: `${path}.source` })
    )
  }
  if (typeof shot.cameraId !== 'string' || !cameraIds.has(shot.cameraId)) {
    errors.push(
      sharedT('errors', 'validation.stage.notFound', {
        path: `${path}.cameraId`
      })
    )
  }
  if (
    !isFiniteNumber(shot.durationMs) ||
    shot.durationMs < 1 ||
    shot.durationMs > STAGE_LIMITS.maxDurationMs
  ) {
    errors.push(
      sharedT('errors', 'validation.stage.outOfRange', {
        path: `${path}.durationMs`,
        min: 1,
        max: STAGE_LIMITS.maxDurationMs
      })
    )
  }
  if (!STAGE_ASPECTS.includes(shot.aspect as StageAspect)) {
    errors.push(
      sharedT('errors', 'validation.stage.invalid', { path: `${path}.aspect` })
    )
  }
  if (
    shot.cameraMove !== undefined &&
    !STAGE_CAMERA_MOVES.includes(shot.cameraMove as StageCameraMove)
  ) {
    errors.push(
      sharedT('errors', 'validation.stage.invalid', {
        path: `${path}.cameraMove`
      })
    )
  }

  if (shot.cameraTrack !== undefined) {
    if (!Array.isArray(shot.cameraTrack)) {
      errors.push(
        sharedT('errors', 'validation.stage.mustBeArray', {
          path: `${path}.cameraTrack`
        })
      )
    } else if (shot.cameraTrack.length > STAGE_LIMITS.maxCameraTrackKeys) {
      errors.push(
        sharedT('errors', 'validation.stage.tooManyKeys', {
          path: `${path}.cameraTrack`
        })
      )
    } else {
      const duration = isFiniteNumber(shot.durationMs)
        ? shot.durationMs
        : STAGE_LIMITS.maxDurationMs
      shot.cameraTrack.forEach((key, index) => {
        const keyPath = `${path}.cameraTrack[${index}]`
        if (!isRecord(key)) {
          errors.push(
            sharedT('errors', 'validation.stage.mustBeObject', { path: keyPath })
          )
          return
        }
        if (
          !isFiniteNumber(key.timeMs) ||
          key.timeMs < 0 ||
          key.timeMs > duration
        ) {
          errors.push(
            sharedT('errors', 'validation.stage.exceedsShotDuration', {
              path: `${keyPath}.timeMs`
            })
          )
        }
        if (!isVec3(key.position)) errors.push(
            sharedT('errors', 'validation.stage.invalid', {
              path: `${keyPath}.position`
            })
          )
        if (!isVec3(key.target)) errors.push(sharedT('errors', 'validation.stage.invalid', { path: `${keyPath}.target` }))
        if (!isFiniteNumber(key.fov) || key.fov < 10 || key.fov > 120) {
          errors.push(
            sharedT('errors', 'validation.stage.outOfRange', {
              path: `${keyPath}.fov`,
              min: 10,
              max: 120
            })
          )
        }
        if (
          key.easing !== undefined &&
          !STAGE_EASINGS.includes(key.easing as StageEasing)
        ) {
          errors.push(
            sharedT('errors', 'validation.stage.invalid', {
              path: `${keyPath}.easing`
            })
          )
        }
        if (
          key.source !== undefined &&
          key.source !== 'path' &&
          key.source !== 'manual' &&
          key.source !== 'preset' &&
          key.source !== 'intent'
        ) {
          errors.push(
            sharedT('errors', 'validation.stage.invalid', {
              path: `${keyPath}.source`
            })
          )
        }
      })
    }
  }

  if (shot.paths !== undefined) {
    if (!Array.isArray(shot.paths)) {
      errors.push(
        sharedT('errors', 'validation.stage.mustBeArray', {
          path: `${path}.paths`
        })
      )
    } else if (shot.paths.length > STAGE_LIMITS.maxPathsPerShot) {
      errors.push(
        sharedT('errors', 'validation.stage.tooManyItems', {
          path: `${path}.paths`
        })
      )
    } else {
      const duration = isFiniteNumber(shot.durationMs)
        ? shot.durationMs
        : STAGE_LIMITS.maxDurationMs
      const seen = new Set<string>()
      shot.paths.forEach((item, index) => {
        const itemPath = `${path}.paths[${index}]`
        if (!isRecord(item)) {
          errors.push(
            sharedT('errors', 'validation.stage.mustBeObject', { path: itemPath })
          )
          return
        }
        for (const message of validateStagePath(item, duration, objectIds)) {
          errors.push(`${itemPath}: ${message}`)
        }
        if (typeof item.id === 'string') {
          if (seen.has(item.id)) errors.push(
            sharedT('errors', 'validation.stage.duplicate', {
              path: `${itemPath}.id`
            })
          )
          seen.add(item.id)
        }
      })
    }
  }

  if (shot.actionTracks !== undefined) {
    if (!Array.isArray(shot.actionTracks)) {
      errors.push(
        sharedT('errors', 'validation.stage.mustBeArray', {
          path: `${path}.actionTracks`
        })
      )
    } else {
      shot.actionTracks.forEach((track, index) => {
        const trackPath = `${path}.actionTracks[${index}]`
        if (!isRecord(track)) {
          errors.push(
            sharedT('errors', 'validation.stage.mustBeObject', {
              path: trackPath
            })
          )
          return
        }
        if (
          typeof track.objectId !== 'string' ||
          !objectIds.has(track.objectId)
        ) {
          errors.push(
            sharedT('errors', 'validation.stage.notFound', {
              path: `${trackPath}.objectId`
            })
          )
        }
        if (!Array.isArray(track.keys)) {
          errors.push(
            sharedT('errors', 'validation.stage.mustBeArray', {
              path: `${trackPath}.keys`
            })
          )
          return
        }
        if (track.keys.length > STAGE_LIMITS.maxActionTrackKeys) {
          errors.push(
            sharedT('errors', 'validation.stage.tooManyKeys', {
              path: `${trackPath}.keys`
            })
          )
        }
        const duration = isFiniteNumber(shot.durationMs)
          ? shot.durationMs
          : STAGE_LIMITS.maxDurationMs
        track.keys.forEach((key, keyIndex) => {
          const keyPath = `${trackPath}.keys[${keyIndex}]`
          if (!isRecord(key)) {
            errors.push(
            sharedT('errors', 'validation.stage.mustBeObject', { path: keyPath })
          )
            return
          }
          if (
            !isFiniteNumber(key.timeMs) ||
            key.timeMs < 0 ||
            key.timeMs > duration
          ) {
            errors.push(
            sharedT('errors', 'validation.stage.exceedsShotDuration', {
              path: `${keyPath}.timeMs`
            })
          )
          }
          if (key.position !== undefined && !isVec3(key.position)) {
            errors.push(
            sharedT('errors', 'validation.stage.invalid', {
              path: `${keyPath}.position`
            })
          )
          }
          if (key.rotation !== undefined && !isVec3(key.rotation)) {
            errors.push(
              sharedT('errors', 'validation.stage.invalid', {
                path: `${keyPath}.rotation`
              })
            )
          }
          if (
            key.pose !== undefined &&
            !isNonEmptyString(key.pose, STAGE_LIMITS.maxNameLength)
          ) {
            errors.push(
              sharedT('errors', 'validation.stage.invalid', {
                path: `${keyPath}.pose`
              })
            )
          }
          if (
            key.easing !== undefined &&
            !STAGE_EASINGS.includes(key.easing as StageEasing)
          ) {
            errors.push(
            sharedT('errors', 'validation.stage.invalid', {
              path: `${keyPath}.easing`
            })
          )
          }
        })
      })
    }
  }
}

function validateProgram(
  value: unknown,
  shotIds: Set<string>,
  errors: string[]
): void {
  if (value === undefined) return
  if (!isRecord(value)) {
    errors.push(sharedT('errors', 'validation.stage.mustBeObject', { path: 'program' }))
    return
  }
  if (value.version !== 1) {
    errors.push(
      sharedT('errors', 'validation.stage.versionMustBe1', {
        path: 'program.version'
      })
    )
  }
  if (!Array.isArray(value.entries)) {
    errors.push(
      sharedT('errors', 'validation.stage.mustBeArray', {
        path: 'program.entries'
      })
    )
    return
  }
  if (value.entries.length > STAGE_LIMITS.maxProgramEntries) {
    errors.push(
      sharedT('errors', 'validation.stage.programTooManyEntries', {
        max: STAGE_LIMITS.maxProgramEntries
      })
    )
  }
  value.entries.forEach((entry, index) => {
    const path = `program.entries[${index}]`
    if (!isRecord(entry)) {
      errors.push(sharedT('errors', 'validation.stage.mustBeObject', { path }))
      return
    }
    if (typeof entry.shotId !== 'string' || !shotIds.has(entry.shotId)) {
      errors.push(
        sharedT('errors', 'validation.stage.notFound', {
          path: `${path}.shotId`
        })
      )
    }
    if (
      entry.startMs !== undefined &&
      (!isFiniteNumber(entry.startMs) || entry.startMs < 0)
    ) {
      errors.push(
        sharedT('errors', 'validation.stage.mustBeNonNegativeNumber', {
          path: `${path}.startMs`
        })
      )
    }
    if (
      entry.front !== undefined &&
      (!isFiniteNumber(entry.front) ||
        !Number.isInteger(entry.front) ||
        entry.front < 0 ||
        entry.front > 1_000_000)
    ) {
      errors.push(
        sharedT('errors', 'validation.stage.integerOutOfRange', {
          path: `${path}.front`,
          min: 0,
          max: 1000000
        })
      )
    }
  })
}

/** 校验场景文档；返回空数组表示有效 */
export function validateStageDoc(value: unknown): string[] {
  const errors: string[] = []
  if (!isRecord(value)) return [sharedT('errors', 'validation.stage.docMustBeObject')]
  if (value.version !== 1) errors.push(sharedT('errors', 'validation.stage.unsupportedVersion'))
  if (!isNonEmptyString(value.stageId, STAGE_LIMITS.maxNameLength)) {
    errors.push(sharedT('errors', 'validation.stage.invalid', { path: 'stageId' }))
  }
  if (!isNonEmptyString(value.name, STAGE_LIMITS.maxStageNameLength)) {
    errors.push(sharedT('errors', 'validation.stage.docNameInvalid'))
  }
  if (!isRecord(value.background)) {
    errors.push(
      sharedT('errors', 'validation.stage.mustBeObject', { path: 'background' })
    )
  } else {
    if (
      !['color', 'panorama', 'model'].includes(
        String(value.background.kind)
      )
    ) {
      errors.push(sharedT('errors', 'validation.stage.invalid', { path: 'background.kind' }))
    }
    if (
      !isNonEmptyString(value.background.value, 2048)
    ) {
      errors.push(sharedT('errors', 'validation.stage.invalid', { path: 'background.value' }))
    }
  }

  for (const key of ['objects', 'cameras', 'shots'] as const) {
    if (!Array.isArray(value[key])) errors.push(sharedT('errors', 'validation.stage.mustBeArray', { path: key }))
  }
  if (errors.length > 0) return errors

  const objects = value.objects as unknown[]
  const cameras = value.cameras as unknown[]
  const shots = value.shots as unknown[]

  if (objects.length > STAGE_LIMITS.maxObjects) errors.push(sharedT('errors', 'validation.stage.tooManyObjects'))
  if (cameras.length > STAGE_LIMITS.maxCameras) errors.push(sharedT('errors', 'validation.stage.tooManyCameras'))
  if (shots.length > STAGE_LIMITS.maxShots) errors.push(sharedT('errors', 'validation.stage.tooManyShots'))

  const objectIds = new Set<string>()
  objects.forEach((object, index) => {
    const path = `objects[${index}]`
    if (!isRecord(object)) {
      errors.push(sharedT('errors', 'validation.stage.mustBeObject', { path }))
      return
    }
    if (!isNonEmptyString(object.id, STAGE_LIMITS.maxNameLength)) {
      errors.push(
      sharedT('errors', 'validation.stage.invalid', { path: `${path}.id` })
    )
    } else if (objectIds.has(object.id)) {
      errors.push(
      sharedT('errors', 'validation.stage.duplicate', { path: `${path}.id` })
    )
    } else {
      objectIds.add(object.id)
    }
    if (!STAGE_OBJECT_TYPES.includes(object.type as StageObjectType)) {
      errors.push(sharedT('errors', 'validation.stage.invalid', { path: `${path}.type` }))
    }
    if (!isNonEmptyString(object.name, STAGE_LIMITS.maxNameLength)) {
      errors.push(
      sharedT('errors', 'validation.stage.invalid', { path: `${path}.name` })
    )
    }
    validateTransform(object.transform, `${path}.transform`, errors)
    if (object.color !== undefined && !isNonEmptyString(object.color, 40)) {
      errors.push(sharedT('errors', 'validation.stage.invalid', { path: `${path}.color` }))
    }
    if (
      object.count !== undefined &&
      (!isFiniteNumber(object.count) ||
        !Number.isInteger(object.count) ||
        object.count < 1 ||
        object.count > 100)
    ) {
      errors.push(
        sharedT('errors', 'validation.stage.integerOutOfRange', {
          path: `${path}.count`,
          min: 1,
          max: 100
        })
      )
    }
  })

  objects.forEach((object, index) => {
    if (!isRecord(object)) return
    if (
      object.parentId !== undefined &&
      (typeof object.parentId !== 'string' ||
        !objectIds.has(object.parentId) ||
        object.parentId === object.id)
    ) {
      errors.push(
        sharedT('errors', 'validation.stage.invalid', {
          path: `objects[${index}].parentId`
        })
      )
    }
  })

  const cameraIds = new Set<string>()
  cameras.forEach((camera, index) => {
    const path = `cameras[${index}]`
    if (!isRecord(camera)) {
      errors.push(sharedT('errors', 'validation.stage.mustBeObject', { path }))
      return
    }
    if (!isNonEmptyString(camera.id, STAGE_LIMITS.maxNameLength)) {
      errors.push(
      sharedT('errors', 'validation.stage.invalid', { path: `${path}.id` })
    )
    } else if (cameraIds.has(camera.id)) {
      errors.push(
      sharedT('errors', 'validation.stage.duplicate', { path: `${path}.id` })
    )
    } else {
      cameraIds.add(camera.id)
    }
    validateCameraFields(camera, path, errors)
  })

  if (
    value.activeCameraId !== undefined &&
    (typeof value.activeCameraId !== 'string' ||
      !cameraIds.has(value.activeCameraId))
  ) {
    errors.push(
      sharedT('errors', 'validation.stage.notFound', { path: 'activeCameraId' })
    )
  }

  const shotIds = new Set<string>()
  shots.forEach((shot, index) => {
    const path = `shots[${index}]`
    if (!isRecord(shot)) {
      errors.push(sharedT('errors', 'validation.stage.mustBeObject', { path }))
      return
    }
    if (typeof shot.id === 'string' && shotIds.has(shot.id)) {
      errors.push(
      sharedT('errors', 'validation.stage.duplicate', { path: `${path}.id` })
    )
    } else if (typeof shot.id === 'string') {
      shotIds.add(shot.id)
    }
    validateShot(shot, path, cameraIds, objectIds, errors)
  })

  validateProgram(value.program, shotIds, errors)

  if (value.lights !== undefined) {
    if (!Array.isArray(value.lights)) {
      errors.push(sharedT('errors', 'validation.stage.mustBeArray', { path: 'lights' }))
    } else {
      if (value.lights.length > STAGE_LIMITS.maxLights) {
        errors.push(
          sharedT('errors', 'validation.stage.invalid', { path: 'lights' })
        )
      }
      const lightIds = new Set<string>()
      value.lights.forEach((light, index) => {
        const path = `lights[${index}]`
        if (!isRecord(light)) {
          errors.push(
            sharedT('errors', 'validation.stage.mustBeObject', { path })
          )
          return
        }
        if (!isNonEmptyString(light.id, STAGE_LIMITS.maxNameLength)) {
          errors.push(
            sharedT('errors', 'validation.stage.invalid', {
              path: `${path}.id`
            })
          )
        } else if (lightIds.has(light.id)) {
          errors.push(
            sharedT('errors', 'validation.stage.duplicate', {
              path: `${path}.id`
            })
          )
        } else {
          lightIds.add(light.id)
        }
        if (!isNonEmptyString(light.name, STAGE_LIMITS.maxNameLength)) {
          errors.push(
            sharedT('errors', 'validation.stage.invalid', {
              path: `${path}.name`
            })
          )
        }
        if (!STAGE_LIGHT_KINDS.includes(light.kind as StageLightKind)) {
          errors.push(
            sharedT('errors', 'validation.stage.invalid', {
              path: `${path}.kind`
            })
          )
        }
        if (
          !isNonEmptyString(light.color, 40) ||
          !/^#[0-9a-f]{6}$/i.test(light.color)
        ) {
          errors.push(
            sharedT('errors', 'validation.stage.invalid', {
              path: `${path}.color`
            })
          )
        }
        if (
          !isFiniteNumber(light.intensity) ||
          light.intensity < 0 ||
          light.intensity > 100
        ) {
          errors.push(
            sharedT('errors', 'validation.stage.invalid', {
              path: `${path}.intensity`
            })
          )
        }
        if (!isVec3(light.position)) {
          errors.push(
            sharedT('errors', 'validation.stage.mustBeVec3', {
              path: `${path}.position`
            })
          )
        }
        if (light.target !== undefined && !isVec3(light.target)) {
          errors.push(
            sharedT('errors', 'validation.stage.mustBeVec3', {
              path: `${path}.target`
            })
          )
        }
        if (
          light.range !== undefined &&
          (!isFiniteNumber(light.range) || light.range < 0 || light.range > 500)
        ) {
          errors.push(
            sharedT('errors', 'validation.stage.invalid', {
              path: `${path}.range`
            })
          )
        }
        if (
          light.angle !== undefined &&
          (!isFiniteNumber(light.angle) ||
            light.angle < 0.01 ||
            light.angle > Math.PI / 2)
        ) {
          errors.push(
            sharedT('errors', 'validation.stage.invalid', {
              path: `${path}.angle`
            })
          )
        }
        if (
          light.penumbra !== undefined &&
          (!isFiniteNumber(light.penumbra) ||
            light.penumbra < 0 ||
            light.penumbra > 1)
        ) {
          errors.push(
            sharedT('errors', 'validation.stage.invalid', {
              path: `${path}.penumbra`
            })
          )
        }
        if (
          light.visible !== undefined &&
          typeof light.visible !== 'boolean'
        ) {
          errors.push(
            sharedT('errors', 'validation.stage.invalid', {
              path: `${path}.visible`
            })
          )
        }
      })
    }
  }

  return errors
}
