import { builtinObjectPresets } from '@shared/scene-object-presets'
import type { CameraMovePreset } from '@shared/stage-camera-moves'
import type { DirectorStageDoc, StageProgramEntry } from '@shared/stage-schema'
import type { IconName } from '../../components/Icon'

export type MobileStagePanelId =
  | 'objects'
  | 'cameras'
  | 'shots'
  | 'props'
  | 'tools'

export interface MobileStageDockItem {
  id: MobileStagePanelId
  icon: IconName
  labelKey:
    | 'mobile.dockObjects'
    | 'mobile.dockCameras'
    | 'mobile.dockShots'
    | 'mobile.dockProps'
    | 'mobile.dockTools'
}

/** 底部 dock 五项（对象 / 机位 / 镜头 / 属性 / 工具），与桌面左右侧栏 + 时间线一一对应 */
export const MOBILE_STAGE_DOCK: MobileStageDockItem[] = [
  { id: 'objects', icon: 'model3d', labelKey: 'mobile.dockObjects' },
  { id: 'cameras', icon: 'camera', labelKey: 'mobile.dockCameras' },
  { id: 'shots', icon: 'film', labelKey: 'mobile.dockShots' },
  { id: 'props', icon: 'sliders', labelKey: 'mobile.dockProps' },
  { id: 'tools', icon: 'wrench', labelKey: 'mobile.dockTools' }
]

/** 运镜预设图标映射（推近/拉远/环绕/跟拍/升降各自对应语义图标） */
export const CAMERA_MOVE_PRESET_ICONS: Record<CameraMovePreset, IconName> = {
  'dolly-in': 'zoom-in',
  'dolly-out': 'zoom-out',
  orbit: 'orbit',
  follow: 'follow-cam',
  crane: 'arrow-up-down'
}

/** 对象面板 tab（对象 / 机位 / 镜头） */
export const MOBILE_STAGE_TABS: Array<{
  id: 'objects' | 'cameras' | 'shots'
  labelKey: 'window.objects' | 'window.cameras' | 'window.shots'
}> = [
  { id: 'objects', labelKey: 'window.objects' },
  { id: 'cameras', labelKey: 'window.cameras' },
  { id: 'shots', labelKey: 'window.shots' }
]

export const MOBILE_STAGE_OBJECT_OPTIONS = [
  { type: 'human', labelKey: 'window.objectHuman' },
  { type: 'box', labelKey: 'window.objectBox' },
  { type: 'sphere', labelKey: 'window.objectSphere' },
  { type: 'plane', labelKey: 'window.objectPlane' },
  { type: 'gltf', labelKey: 'window.objectGltf' },
  { type: 'crowd', labelKey: 'window.objectCrowd' }
] as const

export const MOBILE_STAGE_PRESET_LIST = builtinObjectPresets().filter(
  (preset) =>
    !['human', 'crowd', 'box', 'sphere', 'plane'].includes(preset.name)
)

export const MOBILE_STAGE_TRANSFORM_OPTIONS: Array<{
  mode: 'translate' | 'rotate' | 'scale'
  labelKey: 'window.translate' | 'window.rotate' | 'window.scale'
}> = [
  { mode: 'translate', labelKey: 'window.translate' },
  { mode: 'rotate', labelKey: 'window.rotate' },
  { mode: 'scale', labelKey: 'window.scale' }
] as const

export const STAGE_GLASS_CLASS =
  'border border-[var(--ctl-secondary-border)] bg-[var(--ctl-glass)] shadow-[var(--ctl-secondary-shadow)] backdrop-blur-[12px]'

/** 视口内悬浮面板（变换条 / 播放条 / 手绘提示）：全局玻璃 + 浮层阴影，跟随主题 */
export const STAGE_OVERLAY_PANEL_CLASS =
  'rounded-card border border-[var(--ctl-secondary-border)] bg-[var(--ctl-glass)] text-fg shadow-[var(--shadow-float)] backdrop-blur-[12px]'

/** 与桌面 StageTimeline 相同的时间格式（秒，一位小数） */
export function formatStageTime(ms: number): string {
  const seconds = Math.max(0, ms) / 1000
  return `${seconds.toFixed(1)}s`
}

/** 成片条目（无 program 时默认按全部镜头顺序） */
export function stageProgramEntries(doc: DirectorStageDoc): StageProgramEntry[] {
  return doc.program?.entries?.length
    ? doc.program.entries
    : doc.shots.map((shot) => ({ shotId: shot.id }))
}

/** 成片条目重排：把 from 项移动到 to（目标数组下标，越界自动裁剪） */
export function reorderStageEntries<T>(
  entries: T[],
  from: number,
  to: number
): T[] {
  if (from < 0 || from >= entries.length) return entries
  if (to < 0 || to >= entries.length || to === from) return entries
  const next = [...entries]
  const [item] = next.splice(from, 1)
  next.splice(to, 0, item)
  return next
}

/** 镜头时长拖动把手夹取（与 stageStore.setShotDuration 校验一致：100–15000ms） */
export function clampStageShotDuration(
  ms: number,
  minMs = 100,
  maxMs = 15000
): number {
  if (!Number.isFinite(ms)) return minMs
  return Math.min(maxMs, Math.max(minMs, Math.round(ms)))
}
