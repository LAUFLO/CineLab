import { buildCameraMoveTrack, type CameraMovePreset } from '@shared/stage-camera-moves'
import { applyLightingPreset } from '@shared/stage-lighting'
import i18n from '../i18n'
import { useUIStore } from '../stores/ui'
import { useStageStore } from './stageStore'

/**
 * 导演台列表/快捷键共用的动作 helper：
 * 桌面侧栏、时间线与移动端面板、工具面板共用同一份实现，保证行为与撤销历史一致。
 */

/** 删除当前选中：对象 → 机位 → 路径 → 关键帧 → 镜头（与 useStageShortcuts 原逻辑一致） */
export function removeCurrentSelection(): boolean {
  const state = useStageStore.getState()
  if (state.selectedObjectId) return state.removeSelectedObject()
  if (state.selectedCameraId) return state.removeSelectedCamera()
  if (state.selectedPathId && state.selectedShotId) {
    return state.removePath(state.selectedShotId, state.selectedPathId)
  }
  if (state.selectedKeyframeIndex !== null) {
    return state.removeKeyframe(state.selectedKeyframeIndex)
  }
  if (state.selectedShotId) return state.removeSelectedShot()
  return false
}

/** 上一个 / 下一个机位（选中即设为当前机位，与快捷键一致） */
export function cycleCamera(direction: 1 | -1): void {
  const state = useStageStore.getState()
  const cameras = state.doc?.cameras ?? []
  if (cameras.length === 0) return
  const currentId =
    state.selectedCameraId ?? state.doc?.activeCameraId ?? cameras[0]?.id
  const index = Math.max(
    0,
    cameras.findIndex((camera) => camera.id === currentId)
  )
  const next =
    cameras[(index + direction + cameras.length) % cameras.length]
  if (next) state.selectCamera(next.id)
}

/** 上一个 / 下一个镜头 */
export function cycleShot(direction: 1 | -1): void {
  const state = useStageStore.getState()
  const shots = state.doc?.shots ?? []
  if (shots.length === 0) return
  const index = Math.max(
    0,
    shots.findIndex((shot) => shot.id === state.selectedShotId)
  )
  const next = shots[(index + direction + shots.length) % shots.length]
  if (next) state.selectShot(next.id)
}

/** 选中若干对象打组（首个对象作为父级，与桌面左栏「打组」一致） */
export function groupSelectedObjects(objectIds: string[]): void {
  if (objectIds.length < 2) return
  const parentId = objectIds[0]
  const state = useStageStore.getState()
  state.applyCommands(
    objectIds.slice(1).map((id) => ({
      type: 'setParent' as const,
      objectId: id,
      parentId
    }))
  )
}

/** 套用一键运镜预设（与 ShotInspector / StageTimeline 的既有逻辑一致） */
export function applyCameraMovePreset(
  shotId: string,
  presetId: string
): boolean {
  const state = useStageStore.getState()
  const shot = state.doc?.shots.find((item) => item.id === shotId)
  if (!shot) return false
  const camera = state.doc?.cameras.find((item) => item.id === shot.cameraId)
  if (!camera) return false
  const applied = state.applyCommands([
    {
      type: 'setCameraTrack',
      shotId,
      track: buildCameraMoveTrack(
        presetId as CameraMovePreset,
        camera,
        shot.durationMs
      ),
      cameraMove: presetId as CameraMovePreset
    },
    ...(shot.intent
      ? [{ type: 'clearShotIntent' as const, shotId }]
      : [])
  ])
  if (applied && shot.paths?.some((item) => item.kind === 'camera')) {
    useUIStore
      .getState()
      .showToast(
        i18n.getFixedT(null, 'stage')('timeline.cameraMoveApplied'),
        'info'
      )
  }
  return applied
}

/** 套用光照预设（与顶栏 StageLightingMenu 回调一致） */
export function applyLightingPresetId(presetId: string): void {
  const state = useStageStore.getState()
  if (!state.doc) return
  const next = applyLightingPreset(state.doc, presetId)
  state.applyCommands([{ type: 'setLighting', lighting: next.lighting }])
}

/** 给当前镜头加一条成片条目（与桌面时间线「镜头库 +」一致） */
export function addShotToProgram(shotId: string): void {
  const state = useStageStore.getState()
  const doc = state.doc
  if (!doc) return
  const entries = doc.program?.entries?.length
    ? doc.program.entries
    : doc.shots.map((shot) => ({ shotId: shot.id }))
  if (entries.some((entry) => entry.shotId === shotId)) return
  state.applyCommands([
    {
      type: 'setProgram',
      program: { version: 1, entries: [...entries, { shotId }] }
    }
  ])
}
