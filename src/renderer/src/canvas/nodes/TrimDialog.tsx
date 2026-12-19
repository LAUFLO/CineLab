import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Icon } from '../../components/Icon'
import { Button, DIALOG_PANEL, Dialog, IconButton, Input } from '../../components/ui'

interface TrimDialogProps {
  open: boolean
  duration: number
  busy: boolean
  onClose: () => void
  onConfirm: (start: number, end: number) => void
}

export function TrimDialog({
  open,
  duration,
  busy,
  onClose,
  onConfirm
}: TrimDialogProps) {
  const { t } = useTranslation('canvas-overlays')
  const [start, setStart] = useState('0')
  const [end, setEnd] = useState(duration.toFixed(1))

  useEffect(() => {
    if (!open) return
    setStart('0')
    setEnd(duration.toFixed(1))
  }, [open, duration])

  if (!open) return null

  const startValue = Number(start)
  const endValue = Number(end)
  const valid =
    Number.isFinite(startValue) &&
    Number.isFinite(endValue) &&
    startValue >= 0 &&
    endValue <= duration + 0.001 &&
    endValue - startValue >= 0.1

  return (
    <Dialog mobilePresentation="framed"
      open={open}
      onClose={busy ? () => {} : onClose}
      bare
      ariaLabel={t('trim.title')}
      overlayClassName="fixed inset-0 z-[240] flex items-center justify-center bg-overlay px-6 py-12 max-[720px]:px-3 max-[720px]:py-6"
      panelClassName={`w-[380px] max-w-full max-h-[calc(100dvh-48px)] ${DIALOG_PANEL}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="text-[15px] font-semibold">{t('trim.title')}</div>
          <div className="mt-1 text-xs text-fg-subtle">
            {t('trim.duration', { seconds: duration.toFixed(1) })}
          </div>
        </div>
        <IconButton
          label={t('common.close')}
          size="sm"
          className="disabled:!opacity-100"
          disabled={busy}
          onClick={onClose}
        >
          <Icon name="close" size={14} />
        </IconButton>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-2.5">
        <label className="flex flex-col gap-1.5 text-xs text-fg-muted">
          <span>{t('trim.start')}</span>
          <Input
            type="number"
            min="0"
            max={duration}
            step="0.1"
            value={start}
            onChange={(event) => setStart(event.target.value)}
            className="!h-8 !rounded-md !border-border-strong !bg-surface-hover !px-2 !text-xs focus:!border-border-selected"
          />
        </label>
        <label className="flex flex-col gap-1.5 text-xs text-fg-muted">
          <span>{t('trim.end')}</span>
          <Input
            type="number"
            min="0"
            max={duration}
            step="0.1"
            value={end}
            onChange={(event) => setEnd(event.target.value)}
            className="!h-8 !rounded-md !border-border-strong !bg-surface-hover !px-2 !text-xs focus:!border-border-selected"
          />
        </label>
      </div>

      <div className="mt-3 text-[11px] leading-[1.6] text-fg-subtle">
        {t('trim.hint')}
      </div>

      <div className="mt-4 flex justify-end gap-2 pt-3.5">
        <Button
          type="button"
          variant="secondary"
          disabled={busy}
          onClick={onClose}
        >
          {t('common.cancel')}
        </Button>
        <Button
          type="button"
          variant="primary"
          disabled={!valid || busy}
          onClick={() => onConfirm(startValue, endValue)}
        >
          {busy ? t('trim.trimming') : t('trim.confirm')}
        </Button>
      </div>
    </Dialog>
  )
}
