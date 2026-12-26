import { useTranslation } from 'react-i18next'
import { Icon, type IconName } from '../../components/Icon'
import { Button } from '../../components/ui'
import { removeCurrentSelection } from '../stage-list-actions'
import { useStageStore, type StageTransformMode } from '../stageStore'

const TRANSFORM_OPTIONS: Array<{
  mode: StageTransformMode
  labelKey: 'window.translate' | 'window.rotate' | 'window.scale'
}> = [
  { mode: 'translate', labelKey: 'window.translate' },
  { mode: 'rotate', labelKey: 'window.rotate' },
  { mode: 'scale', labelKey: 'window.scale' }
]

const DRAW_MODE_OPTIONS = [
  { mode: 'off', icon: 'close', labelKey: 'window.drawOff' },
  { mode: 'camera', icon: 'camera-path', labelKey: 'window.drawCamera' },
  { mode: 'object', icon: 'object-path', labelKey: 'window.drawObject' },
  { mode: 'follow', icon: 'follow-path', labelKey: 'window.drawFollow' }
] as const satisfies ReadonlyArray<{
  mode: 'off' | 'camera' | 'object' | 'follow'
  icon: IconName
  labelKey:
    | 'window.drawOff'
    | 'window.drawCamera'
    | 'window.drawObject'
    | 'window.drawFollow'
}>

const ACTIVE_CLASS = '!bg-[var(--ctl-selected-bg)] !text-accent'

/** 移动端工具面板：变换模式、视角、聚焦、播放范围、撤销/重做、保存、删除、手绘路径、垂直拖动 */
export function MobileStageToolsPanel() {
  const { t } = useTranslation('stage')
  const doc = useStageStore((state) => state.doc)
  const transformMode = useStageStore((state) => state.transformMode)
  const setTransformMode = useStageStore((state) => state.setTransformMode)
  const viewMode = useStageStore((state) => state.viewMode)
  const setViewMode = useStageStore((state) => state.setViewMode)
  const playbackScope = useStageStore((state) => state.playbackScope)
  const setPlaybackScope = useStageStore((state) => state.setPlaybackScope)
  const selectedObjectId = useStageStore((state) => state.selectedObjectId)
  const selectedCameraId = useStageStore((state) => state.selectedCameraId)
  const selectedPathId = useStageStore((state) => state.selectedPathId)
  const selectedKeyframeIndex = useStageStore(
    (state) => state.selectedKeyframeIndex
  )
  const selectedShotId = useStageStore((state) => state.selectedShotId)
  const history = useStageStore((state) => state.history)
  const undo = useStageStore((state) => state.undo)
  const redo = useStageStore((state) => state.redo)
  const saveNow = useStageStore((state) => state.saveNow)
  const focusSelection = useStageStore((state) => state.focusSelection)
  const drawMode = useStageStore((state) => state.drawMode)
  const setDrawMode = useStageStore((state) => state.setDrawMode)
  const pathDragHeightMode = useStageStore((state) => state.pathDragHeightMode)
  const setPathDragHeightMode = useStageStore(
    (state) => state.setPathDragHeightMode
  )

  const hasCamera = Boolean(doc && doc.cameras.length > 0)
  const cameraLocked = Boolean(selectedCameraId) && !selectedObjectId
  const hasSelection = Boolean(selectedObjectId || selectedCameraId)
  const canRemove = Boolean(
    selectedObjectId ||
      selectedCameraId ||
      (selectedPathId && selectedShotId) ||
      selectedKeyframeIndex !== null ||
      selectedShotId
  )

  const actionButton = (
    key: string,
    icon: IconName,
    label: string,
    onClick: () => void,
    options: { active?: boolean; disabled?: boolean } = {}
  ) => (
    <Button
      key={key}
      type="button"
      variant="ghost"
      size="sm"
      className={`w-full !justify-center !gap-1.5 ${
        options.active ? ACTIVE_CLASS : ''
      }`}
      disabled={options.disabled}
      aria-pressed={options.active}
      onClick={onClick}
    >
      <Icon name={icon} size={14} />
      <span className="truncate">{label}</span>
    </Button>
  )

  return (
    <div className="flex flex-col gap-3 overflow-y-auto p-2.5">
      <section className="flex flex-col gap-1.5 rounded-card bg-surface-hover p-1.5">
        <span className="px-1 text-[10px] font-medium text-fg-subtle">
          {t('window.transformTools')}
        </span>
        <div className="grid grid-cols-3 gap-1.5">
          {TRANSFORM_OPTIONS.map((option) =>
            actionButton(
              option.mode,
              option.mode === 'translate'
                ? 'arrows-move'
                : option.mode === 'rotate'
                  ? 'rotate'
                  : 'scale',
              t(option.labelKey),
              () => setTransformMode(option.mode),
              {
                active: transformMode === option.mode,
                disabled:
                  !hasSelection ||
                  (cameraLocked && option.mode !== 'translate')
              }
            )
          )}
        </div>
      </section>

      <section className="flex flex-col gap-1.5 rounded-card bg-surface-hover p-1.5">
        <span className="px-1 text-[10px] font-medium text-fg-subtle">
          {t('window.viewGroup')}
        </span>
        <div className="grid grid-cols-2 gap-1.5">
          {actionButton(
            'view-director',
            'eye',
            t('window.directorView'),
            () => setViewMode('director'),
            { active: viewMode === 'director' }
          )}
          {actionButton(
            'view-camera',
            'camera',
            t('window.cameraView'),
            () => setViewMode('camera'),
            { active: viewMode === 'camera', disabled: !hasCamera }
          )}
          {actionButton(
            'focus',
            'target',
            t('mobile.focus'),
            () => focusSelection(),
            { disabled: !hasSelection }
          )}
          {actionButton(
            'scope-shot',
            'film',
            t('timeline.scopeShot'),
            () => setPlaybackScope('shot'),
            { active: playbackScope === 'shot', disabled: !doc }
          )}
          {actionButton(
            'scope-program',
            'layers',
            t('timeline.scopeProgram'),
            () => setPlaybackScope('program'),
            { active: playbackScope === 'program', disabled: !doc }
          )}
        </div>
      </section>

      <section className="flex flex-col gap-1.5 rounded-card bg-surface-hover p-1.5">
        <span className="px-1 text-[10px] font-medium text-fg-subtle">
          {t('mobile.actions')}
        </span>
        <div className="grid grid-cols-2 gap-1.5">
          {actionButton(
            'undo',
            'undo',
            t('mobile.undo'),
            () => undo(),
            { disabled: history.past.length === 0 }
          )}
          {actionButton(
            'redo',
            'redo',
            t('mobile.redo'),
            () => redo(),
            { disabled: history.future.length === 0 }
          )}
          {actionButton(
            'save',
            'save',
            t('mobile.save'),
            () => void saveNow(),
            { disabled: !doc }
          )}
          {actionButton(
            'delete',
            'trash',
            t('mobile.deleteSelection'),
            () => {
              removeCurrentSelection()
            },
            { disabled: !canRemove }
          )}
        </div>
      </section>

      <section className="flex flex-col gap-1.5 rounded-card bg-surface-hover p-1.5">
        <span className="px-1 text-[10px] font-medium text-fg-subtle">
          {t('window.path')}
        </span>
        <div className="grid grid-cols-2 gap-1.5">
          {DRAW_MODE_OPTIONS.map((item) =>
            actionButton(
              item.mode,
              item.icon,
              t(item.labelKey),
              () => setDrawMode(item.mode),
              {
                active: drawMode === item.mode,
                disabled:
                  !doc ||
                  (item.mode === 'object' || item.mode === 'follow'
                    ? !selectedObjectId
                    : item.mode === 'camera'
                      ? !selectedShotId
                      : false)
              }
            )
          )}
        </div>
      </section>

      <section className="flex flex-col gap-1.5 rounded-card bg-surface-hover p-1.5">
        <span className="px-1 text-[10px] font-medium text-fg-subtle">
          {t('mobile.dragMode')}
        </span>
        {actionButton(
          'vertical',
          'arrow-up-down',
          t('mobile.verticalDrag'),
          () => setPathDragHeightMode(!pathDragHeightMode),
          { active: pathDragHeightMode }
        )}
        <span className="px-1 text-[10px] leading-relaxed text-fg-subtle">
          {t('mobile.verticalDragHint')}
        </span>
      </section>
    </div>
  )
}
