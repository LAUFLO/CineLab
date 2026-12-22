import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { StageExportItems } from '@shared/ipc-contract'
import {
  clampNumber,
  loadStageExportSettings,
  saveStageExportSettings,
  type StageExportSettings
} from './stageExportSettings'
export type { StageExportSettings } from './stageExportSettings'
export {
  DEFAULT_STAGE_EXPORT_SETTINGS,
  STAGE_EXPORT_STORAGE_KEY,
  loadStageExportSettings,
  normalizeStageExportSettings,
  saveStageExportSettings
} from './stageExportSettings'
import { Button, Dialog, Input, Select } from '../components/ui'

export interface StageExportDialogProps {
  open: boolean
  onClose: () => void
  /** 打开时的默认范围（跟随当前播放范围） */
  defaultScope: StageExportSettings['scope']
  /** 当前镜头不可用时的提示 */
  shotAvailable: boolean
  programAvailable: boolean
  /** 可选区间上限（秒），用于输入提示 */
  maxDurationSec: number
  onExport: (settings: StageExportSettings) => void
}

function ToggleRow({
  label,
  checked,
  disabled,
  onChange
}: {
  label: string
  checked: boolean
  disabled?: boolean
  onChange: (value: boolean) => void
}) {
  return (
    <label className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-[12px] text-fg hover:bg-[var(--ctl-ghost-hover)]">
      <Input
        unstyled
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
      />
      <span>{label}</span>
    </label>
  )
}

function FieldRow({
  label,
  children
}: {
  label: string
  children: React.ReactNode
}) {
  return (
    <div className="flex items-center justify-between gap-3 text-[12px] text-fg-muted">
      <span className="shrink-0">{label}</span>
      <div className="min-w-0 flex-1 flex justify-end">{children}</div>
    </div>
  )
}

export function StageExportDialog({
  open,
  onClose,
  defaultScope,
  shotAvailable,
  programAvailable,
  maxDurationSec,
  onExport
}: StageExportDialogProps) {
  const { t } = useTranslation('stage')
  const [settings, setSettings] = useState<StageExportSettings>(() => ({
    ...loadStageExportSettings(),
    scope: defaultScope
  }))

  useEffect(() => {
    if (!open) return
    setSettings({ ...loadStageExportSettings(), scope: defaultScope })
  }, [open, defaultScope])

  const update = (patch: Partial<StageExportSettings>): void => {
    setSettings((current) => ({ ...current, ...patch }))
  }

  const updateItem = (key: keyof StageExportItems, value: boolean): void => {
    setSettings((current) => ({
      ...current,
      items: { ...current.items, [key]: value }
    }))
  }

  const isProgram = settings.scope === 'program'
  const rangeDisabled = settings.scope === 'shot' ? !shotAvailable : !programAvailable
  const submitDisabled =
    !programAvailable ||
    (settings.scope === 'shot' && !shotAvailable) ||
    (settings.useRange &&
      settings.rangeEndSec > 0 &&
      settings.rangeEndSec <= settings.rangeStartSec)

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={t('window.exportDialog.title')}
      size="md"
      footer={
        <div className="flex items-center justify-end gap-2">
          <Button variant="secondary" size="sm" onClick={onClose}>
            {t('window.cancel')}
          </Button>
          <Button
            variant="primary"
            size="sm"
            disabled={submitDisabled}
            onClick={() => {
              saveStageExportSettings(settings)
              onExport(settings)
            }}
          >
            {t('window.exportDialog.confirm')}
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-3">
        <FieldRow label={t('window.exportDialog.scope')}>
          <Select
            className="w-44"
            value={settings.scope}
            options={[
              {
                value: 'program',
                label: t('window.exportDialog.scopeProgram'),
                disabled: !programAvailable
              },
              {
                value: 'shot',
                label: t('window.exportDialog.scopeShot'),
                disabled: !shotAvailable
              }
            ]}
            onChange={(value) =>
              update({ scope: value as StageExportSettings['scope'] })
            }
          />
        </FieldRow>

        <FieldRow label={t('window.exportDialog.resolution')}>
          <Select
            className="w-44"
            value={settings.resolution}
            options={[
              { value: '720p', label: '720p' },
              { value: '1080p', label: '1080p' }
            ]}
            onChange={(value) =>
              update({
                resolution: value as StageExportSettings['resolution']
              })
            }
          />
        </FieldRow>

        <FieldRow label={t('window.exportDialog.fps')}>
          <Select
            className="w-44"
            value={String(settings.fps)}
            options={[
              { value: '24', label: '24 fps' },
              { value: '30', label: '30 fps' }
            ]}
            onChange={(value) =>
              update({ fps: value === '30' ? 30 : 24 })
            }
          />
        </FieldRow>

        <FieldRow label={t('window.exportDialog.quality')}>
          <Select
            className="w-44"
            value={settings.quality}
            options={[
              { value: 'high', label: t('window.exportDialog.qualityHigh') },
              {
                value: 'balanced',
                label: t('window.exportDialog.qualityBalanced')
              },
              {
                value: 'compact',
                label: t('window.exportDialog.qualityCompact')
              }
            ]}
            onChange={(value) =>
              update({ quality: value as StageExportSettings['quality'] })
            }
          />
        </FieldRow>

        <div className="flex flex-col gap-0.5">
          <ToggleRow
            label={t('window.exportDialog.hardware')}
            checked={settings.hardware}
            onChange={(value) => update({ hardware: value })}
          />
          <ToggleRow
            label={t('window.exportDialog.range')}
            checked={settings.useRange}
            disabled={rangeDisabled}
            onChange={(value) => update({ useRange: value })}
          />
          {settings.useRange ? (
            <div className="flex items-center gap-2 px-2 pb-1">
              <span className="text-[11px] text-fg-subtle">
                {t('window.exportDialog.rangeStart')}
              </span>
              <Input
                type="number"
                size="sm"
                className="w-24 text-right text-[11px]"
                min={0}
                max={maxDurationSec}
                step={0.1}
                value={settings.rangeStartSec}
                onChange={(event) =>
                  update({
                    rangeStartSec: clampNumber(
                      event.target.value,
                      0,
                      0,
                      maxDurationSec
                    )
                  })
                }
              />
              <span className="text-[11px] text-fg-subtle">
                {t('window.exportDialog.rangeEnd')}
              </span>
              <Input
                type="number"
                size="sm"
                className="w-24 text-right text-[11px]"
                min={0}
                max={maxDurationSec}
                step={0.1}
                placeholder={String(maxDurationSec)}
                value={settings.rangeEndSec}
                onChange={(event) =>
                  update({
                    rangeEndSec: clampNumber(
                      event.target.value,
                      0,
                      0,
                      maxDurationSec
                    )
                  })
                }
              />
            </div>
          ) : null}
          {settings.useRange ? (
            <p className="px-2 text-[10px] leading-relaxed text-fg-subtle">
              {t('window.exportDialog.rangeHint')}
            </p>
          ) : null}
        </div>

        {isProgram ? (
          <div className="flex flex-col gap-0.5 rounded-card border border-border p-1.5">
            <span className="px-2 pt-1 text-[11px] text-fg-subtle">
              {t('window.exportDialog.items')}
            </span>
            <div className="flex items-center gap-2 rounded-md px-2 py-1.5 text-[12px] text-fg">
              <span
                className="rounded-full bg-accent"
                style={{ width: 6, height: 6 }}
              />
              <span>{t('window.exportDialog.itemPrevis')}</span>
            </div>
            <ToggleRow
              label={t('window.exportDialog.itemClips')}
              checked={settings.items.clips}
              disabled={settings.useRange}
              onChange={(value) => updateItem('clips', value)}
            />
            <ToggleRow
              label={t('window.exportDialog.itemFrames')}
              checked={settings.items.frames}
              disabled={settings.useRange}
              onChange={(value) => updateItem('frames', value)}
            />
            {settings.items.frames && !settings.useRange ? (
              <FieldRow label={t('window.exportDialog.frameDensity')}>
                <Select
                  className="w-44"
                  value={settings.frameDensity}
                  options={[
                    {
                      value: 'three',
                      label: t('window.exportDialog.densityThree')
                    },
                    {
                      value: 'first-only',
                      label: t('window.exportDialog.densityFirst')
                    }
                  ]}
                  onChange={(value) =>
                    update({
                      frameDensity:
                        value as StageExportSettings['frameDensity']
                    })
                  }
                />
              </FieldRow>
            ) : null}
            <ToggleRow
              label={t('window.exportDialog.itemOverview')}
              checked={settings.items.overview}
              disabled={settings.useRange}
              onChange={(value) => updateItem('overview', value)}
            />
            <ToggleRow
              label={t('window.exportDialog.itemShotList')}
              checked={settings.items.shotList}
              disabled={settings.useRange}
              onChange={(value) => updateItem('shotList', value)}
            />
            <ToggleRow
              label={t('window.exportDialog.itemScript')}
              checked={settings.items.script}
              disabled={settings.useRange}
              onChange={(value) => updateItem('script', value)}
            />
          </div>
        ) : (
          <p className="rounded-card border border-border bg-surface-hover p-2 text-[10px] leading-relaxed text-fg-muted">
            {t('window.exportDialog.shotItemsHint')}
          </p>
        )}
        {!shotAvailable && defaultScope === 'shot' ? (
          <p className="text-[10px] text-danger">
            {t('window.exportDialog.noShot')}
          </p>
        ) : null}
      </div>
    </Dialog>
  )
}
