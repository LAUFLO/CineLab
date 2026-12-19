import { Icon } from '../../components/Icon'
import { useTranslation } from 'react-i18next'
import { BoxHandles } from './BoxHandles'
import { useBoxEditor } from './useBoxEditor'
import { Button, DIALOG_PANEL, Dialog, IconButton } from '../../components/ui'

interface CropDialogProps {
  open: boolean
  src: string
  imageWidth: number
  imageHeight: number
  busy: boolean
  title?: string
  subtitle?: string
  confirmLabel?: string
  busyLabel?: string
  sizeLabel?: string
  onClose: () => void
  onConfirm: (rect: {
    x: number
    y: number
    width: number
    height: number
  }) => void
}

const MAX_WIDTH = 560
const MAX_HEIGHT = 420

export function CropDialog({
  open,
  src,
  imageWidth,
  imageHeight,
  busy,
  title,
  subtitle,
  confirmLabel,
  busyLabel,
  sizeLabel,
  onClose,
  onConfirm
}: CropDialogProps) {
  const { t } = useTranslation('canvas-overlays')
  const dialogTitle = title ?? t('crop.title')
  const dialogSubtitle = subtitle ?? t('crop.subtitle')
  const dialogConfirmLabel = confirmLabel ?? t('crop.confirm')
  const dialogBusyLabel = busyLabel ?? t('crop.busy')
  const dialogSizeLabel = sizeLabel ?? t('crop.size')
  const scale = Math.min(
    MAX_WIDTH / Math.max(1, imageWidth),
    MAX_HEIGHT / Math.max(1, imageHeight),
    1
  )
  const displayWidth = Math.max(1, Math.round(imageWidth * scale))
  const displayHeight = Math.max(1, Math.round(imageHeight * scale))

  const { box, startDrag } = useBoxEditor(
    displayWidth,
    displayHeight,
    {
      x: displayWidth * 0.1,
      y: displayHeight * 0.1,
      width: displayWidth * 0.8,
      height: displayHeight * 0.8
    },
    open
  )

  if (!open) return null

  const scaleX = imageWidth / displayWidth
  const scaleY = imageHeight / displayHeight
  const rect = {
    x: Math.round(box.x * scaleX),
    y: Math.round(box.y * scaleY),
    width: Math.round(box.width * scaleX),
    height: Math.round(box.height * scaleY)
  }

  return (
    <Dialog mobilePresentation="framed"
      open={open}
      onClose={busy ? () => {} : onClose}
      bare
      ariaLabel={dialogTitle}
      overlayClassName="fixed inset-0 z-[240] flex items-center justify-center bg-overlay px-6 py-12"
      panelClassName={`max-w-[calc(100vw-48px)] ${DIALOG_PANEL}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="text-[15px] font-semibold">{dialogTitle}</div>
          <div className="mt-1 text-xs text-fg-subtle">{dialogSubtitle}</div>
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

      <div
        className="relative mt-3.5 overflow-hidden rounded-card bg-canvas select-none touch-none"
        style={{ width: displayWidth, height: displayHeight }}
      >
        <img
          src={src}
          alt=""
          className="absolute inset-0 block h-full w-full object-fill"
          draggable={false}
        />
        <div
          className="absolute cursor-move border border-pick-bar shadow-[0_0_0_9999px_rgba(0,0,0,0.55)]"
          style={{
            left: box.x,
            top: box.y,
            width: box.width,
            height: box.height
          }}
          onPointerDown={startDrag('move')}
        >
          <BoxHandles startDrag={startDrag} />
        </div>
      </div>

      <div className="mt-2.5 text-xs text-fg-muted">
        {t('crop.sizeValue', {
          label: dialogSizeLabel,
          width: rect.width,
          height: rect.height
        })}
      </div>

      <div className="mt-3.5 flex justify-end gap-2 pt-3.5">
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
          disabled={busy || rect.width < 2 || rect.height < 2}
          onClick={() => onConfirm(rect)}
        >
          {busy ? dialogBusyLabel : dialogConfirmLabel}
        </Button>
      </div>
    </Dialog>
  )
}
