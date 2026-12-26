import { useTranslation } from 'react-i18next'
import {
  CAMERA_MOVE_PRESETS,
  stageCameraMovePreset
} from '@shared/stage-camera-moves'
import { Icon } from '../../components/Icon'
import { Button } from '../../components/ui'
import { applyCameraMovePreset } from '../stage-list-actions'
import { useStageStore } from '../stageStore'
import { CAMERA_MOVE_PRESET_ICONS } from './mobile-stage-utils'

const ACTIVE_ROW_CLASS = '!bg-[var(--ctl-selected-bg)] !text-accent'

interface MobileStageCameraMovePresetsProps {
  shotId: string | null
}

/**
 * 运镜预设分组卡片：机位面板与镜头面板共用。
 * 5 个预设单行横向滚动不换行，避免换行留下孤立按钮。
 */
export function MobileStageCameraMovePresets({
  shotId
}: MobileStageCameraMovePresetsProps) {
  const { t } = useTranslation('stage')
  const shot = useStageStore((state) =>
    state.doc?.shots.find((item) => item.id === shotId)
  )
  const currentMove = shot ? stageCameraMovePreset(shot) : null
  const currentPreset = currentMove
    ? CAMERA_MOVE_PRESETS.find((preset) => preset.id === currentMove)
    : undefined
  const canMove = Boolean(shot && shot.cameraId)

  return (
    <section className="flex flex-col gap-2 rounded-card bg-surface-hover p-2">
      <div className="flex min-w-0 items-center gap-1.5">
        <span className="shrink-0 text-[11px] font-medium text-fg-subtle">
          {t('mobile.cameraMovePresets')}
        </span>
        {currentPreset ? (
          <span className="min-w-0 truncate text-[10px] font-medium text-accent">
            {t('mobile.currentMove', { name: t(currentPreset.labelKey) })}
          </span>
        ) : null}
      </div>
      <div
        className="flex touch-pan-x gap-1.5 overflow-x-auto overscroll-x-contain pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        role="group"
        aria-label={t('timeline.cameraMoveTitle')}
      >
        {CAMERA_MOVE_PRESETS.map((preset) => {
          const active = currentMove === preset.id
          return (
            <Button
              key={preset.id}
              type="button"
              variant="secondary"
              size="xs"
              className={`shrink-0 !px-2 ${active ? ACTIVE_ROW_CLASS : ''}`}
              disabled={!canMove}
              aria-pressed={active}
              title={t(preset.labelKey)}
              onClick={() => {
                if (shotId) applyCameraMovePreset(shotId, preset.id)
              }}
            >
              <Icon name={CAMERA_MOVE_PRESET_ICONS[preset.id]} size={14} />
              <span>{t(preset.labelKey)}</span>
            </Button>
          )
        })}
      </div>
      {!canMove ? (
        <span className="text-[10px] text-fg-subtle">
          {t('timeline.selectShotHint')}
        </span>
      ) : null}
    </section>
  )
}
