import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { ComponentStatus } from '@shared/components'
import { Icon } from '../../components/Icon'
import { Button, DIALOG_PANEL, Dialog, IconButton, Select } from '../../components/ui'

type Quality = 'fast' | 'standard' | 'long'

interface DepthCaptureDialogProps {
  open: boolean
  duration: number
  onClose: () => void
  onConfirm: (quality: Quality, fps: number) => void
}

const QUALITY_OPTIONS = [
  { value: 'fast', labelKey: 'depth.qualityFast' },
  { value: 'standard', labelKey: 'depth.qualityStandard' },
  { value: 'long', labelKey: 'depth.qualityLong' }
] as const

const FPS_OPTIONS = [
  { value: 'source', labelKey: 'depth.fpsSource' },
  { value: '24', labelKey: 'depth.fpsFixed' }
] as const

export function DepthCaptureDialog({
  open,
  duration,
  onClose,
  onConfirm
}: DepthCaptureDialogProps) {
  const { t } = useTranslation('canvas-overlays')
  const [quality, setQuality] = useState<Quality>('fast')
  const [fpsMode, setFpsMode] = useState<'source' | '24'>('source')
  const [components, setComponents] = useState<ComponentStatus[] | null>(null)
  const [checking, setChecking] = useState(false)

  useEffect(() => {
    if (!open) return
    setQuality('fast')
    setFpsMode('source')
    setChecking(true)

    void window.api.components
      .status()
      .then(setComponents)
      .catch(() => setComponents([]))
      .finally(() => setChecking(false))
  }, [open])

  if (!open) return null

  const runtime = components?.find((item) => item.kind === 'depth-runtime')
  const model = components?.find((item) => item.kind === 'depth-model')
  const installed =
    runtime?.state === 'installed' && model?.state === 'installed'
  const maxSeconds = quality === 'long' ? 30 : 15
  const tooLong = duration > maxSeconds
  const estimatedFrames = Math.round(duration * (fpsMode === '24' ? 24 : 24))
  const estimatedMinutes = Math.max(1, Math.round((estimatedFrames * 1.4) / 60))
  const qualityOptions = QUALITY_OPTIONS.map((item) => ({
    value: item.value,
    label: t(item.labelKey)
  }))
  const fpsOptions = FPS_OPTIONS.map((item) => ({
    value: item.value,
    label: t(item.labelKey)
  }))

  return (
    <Dialog mobilePresentation="framed"
      open={open}
      onClose={checking ? () => {} : onClose}
      bare
      ariaLabel={t('depth.aria')}
      overlayClassName="fixed inset-0 z-[240] flex items-center justify-center bg-overlay px-6 py-12 max-[720px]:px-3 max-[720px]:py-6"
      panelClassName={`w-[380px] max-w-full max-h-[calc(100dvh-48px)] ${DIALOG_PANEL}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="text-[15px] font-semibold">{t('depth.title')}</div>
          <div className="mt-1 text-xs text-fg-subtle">
            {t('depth.subtitle', { seconds: duration.toFixed(1) })}
          </div>
        </div>
        <IconButton label={t('common.close')} size="sm" onClick={onClose}>
          <Icon name="close" size={14} />
        </IconButton>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-2.5">
        <label className="flex flex-col gap-1.5 text-xs text-fg-muted">
          <span>{t('depth.quality')}</span>
          <Select
            value={quality}
            options={qualityOptions}
            onChange={(next) => setQuality(next as Quality)}
          />
        </label>
        <label className="flex flex-col gap-1.5 text-xs text-fg-muted">
          <span>{t('depth.fps')}</span>
          <Select
            value={fpsMode}
            options={fpsOptions}
            onChange={(next) => setFpsMode(next as 'source' | '24')}
          />
        </label>
      </div>

      <div className="mt-3 text-[11px] leading-[1.6] text-fg-subtle">
        {t('depth.estimate', { minutes: estimatedMinutes })}
      </div>

      {!checking && !installed ? (
        <div className="mt-3 text-[11px] leading-[1.6] text-fg-subtle">
          {t('depth.notInstalled')}
        </div>
      ) : null}

      {tooLong ? (
        <div className="mt-3 text-[11px] leading-[1.6] text-fg-subtle">
          {t('depth.tooLong', { seconds: maxSeconds })}
        </div>
      ) : null}

      <div className="mt-4 flex justify-end gap-2 pt-3.5">
        <Button
          type="button"
          variant="secondary"
          onClick={onClose}
        >
          {t('common.cancel')}
        </Button>
        <Button
          type="button"
          variant="primary"
          disabled={checking || !installed || tooLong}
          onClick={() => onConfirm(quality, fpsMode === '24' ? 24 : 0)}
        >
          {t('depth.start')}
        </Button>
      </div>
    </Dialog>
  )
}
