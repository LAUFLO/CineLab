import type {
  CameraKeyframe,
  StageCamera,
  StageCameraMove,
  StageShot,
  StageVec3
} from './stage-schema'

export type CameraMovePreset = StageCameraMove

export type CameraMoveLabelKey =
  | 'timeline.cameraMoveDollyIn'
  | 'timeline.cameraMoveDollyOut'
  | 'timeline.cameraMoveOrbit'
  | 'timeline.cameraMoveFollow'
  | 'timeline.cameraMoveCrane'
  | 'timeline.cameraMovePreset'
  | 'timeline.cameraMovePath'
  | 'timeline.cameraMoveIntent'
  | 'timeline.cameraMoveManual'

export const CAMERA_MOVE_PRESETS: Array<{
  id: CameraMovePreset
  label: string
  labelKey:
    | 'timeline.cameraMoveDollyIn'
    | 'timeline.cameraMoveDollyOut'
    | 'timeline.cameraMoveOrbit'
    | 'timeline.cameraMoveFollow'
    | 'timeline.cameraMoveCrane'
}> = [
  { id: 'dolly-in', label: '推近', labelKey: 'timeline.cameraMoveDollyIn' },
  { id: 'dolly-out', label: '拉远', labelKey: 'timeline.cameraMoveDollyOut' },
  { id: 'orbit', label: '环绕', labelKey: 'timeline.cameraMoveOrbit' },
  { id: 'follow', label: '跟拍', labelKey: 'timeline.cameraMoveFollow' },
  { id: 'crane', label: '升降', labelKey: 'timeline.cameraMoveCrane' }
]

/** 当前镜头选中的预设（仅当字段合法时返回） */
export function stageCameraMovePreset(
  shot: Pick<StageShot, 'cameraMove'>
): CameraMovePreset | null {
  if (!shot.cameraMove) return null
  return CAMERA_MOVE_PRESETS.some((item) => item.id === shot.cameraMove)
    ? shot.cameraMove
    : null
}

/** 当前镜头运镜名称对应的 i18n key；无运镜轨迹时返回 null */
export function stageCameraMoveLabelKey(
  shot: Pick<StageShot, 'cameraMove' | 'cameraTrack'>
): CameraMoveLabelKey | null {
  const track = shot.cameraTrack ?? []
  if (track.length === 0) return null
  if (shot.cameraMove) {
    const preset = CAMERA_MOVE_PRESETS.find((item) => item.id === shot.cameraMove)
    if (preset) return preset.labelKey
  }
  if (track.some((key) => key.source === 'path')) return 'timeline.cameraMovePath'
  if (track.some((key) => key.source === 'intent')) return 'timeline.cameraMoveIntent'
  if (track.some((key) => key.source === 'preset')) return 'timeline.cameraMovePreset'
  return 'timeline.cameraMoveManual'
}

function offsetVec(base: StageVec3, dir: StageVec3, amount: number): StageVec3 {
  return [
    base[0] + dir[0] * amount,
    base[1] + dir[1] * amount,
    base[2] + dir[2] * amount
  ]
}

/**
 * 按当前机位与镜头时长生成一个 2-3 帧的运镜轨迹。
 * 方向基于机位 → 目标视线计算（不再写死世界 Z 轴）；
 * 纯几何计算，不依赖 three.js，可在 shared 层复用。
 */
export function buildCameraMoveTrack(
  preset: CameraMovePreset,
  camera: StageCamera,
  durationMs: number
): CameraKeyframe[] {
  const pos = camera.position
  const target = camera.target
  const mid = Math.round(durationMs / 2)
  const frame = (
    timeMs: number,
    position: StageVec3,
    aim: StageVec3 = target
  ): CameraKeyframe => ({
    timeMs,
    position: [...position] as StageVec3,
    target: [...aim] as StageVec3,
    fov: camera.fov,
    easing: 'easeInOut',
    source: 'preset'
  })

  const dx = target[0] - pos[0]
  const dy = target[1] - pos[1]
  const dz = target[2] - pos[2]
  const distance = Math.max(0.5, Math.hypot(dx, dy, dz))
  const view: StageVec3 = [dx / distance, dy / distance, dz / distance]
  const horizontal = Math.hypot(dx, dz)
  const hDir: StageVec3 =
    horizontal > 0.001 ? [dx / horizontal, 0, dz / horizontal] : [0, 0, -1]
  const sideDir: StageVec3 = [-hDir[2], 0, hDir[0]]

  switch (preset) {
    case 'dolly-in': {
      const amount = Math.min(3, distance * 0.6)
      return [
        frame(0, offsetVec(pos, view, -amount)),
        frame(durationMs, pos)
      ]
    }
    case 'dolly-out': {
      const amount = Math.min(3, distance * 0.6)
      return [
        frame(0, pos),
        frame(durationMs, offsetVec(pos, view, -amount))
      ]
    }
    case 'orbit': {
      const radius = Math.max(1, horizontal)
      const baseAngle = Math.atan2(pos[0] - target[0], pos[2] - target[2])
      const sweep = Math.PI * 0.75
      const at = (t: number): StageVec3 => {
        const angle = baseAngle + sweep * t
        return [
          target[0] + Math.sin(angle) * radius,
          pos[1],
          target[2] + Math.cos(angle) * radius
        ]
      }
      return [frame(0, at(0)), frame(mid, at(0.5)), frame(durationMs, at(1))]
    }
    case 'follow': {
      const amount = Math.min(2, Math.max(0.5, distance * 0.4))
      return [
        frame(0, offsetVec(pos, sideDir, -amount)),
        frame(mid, pos),
        frame(durationMs, offsetVec(pos, sideDir, amount))
      ]
    }
    case 'crane':
      return [
        frame(0, [pos[0], Math.max(0.5, pos[1] - 2), pos[2]]),
        frame(durationMs, [pos[0], pos[1] + 2, pos[2]])
      ]
    default:
      return [frame(0, pos), frame(durationMs, pos)]
  }
}
