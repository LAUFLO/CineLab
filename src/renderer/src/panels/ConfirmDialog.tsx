import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button, DIALOG_PANEL, Dialog } from '../components/ui'
import { useUIStore } from '../stores/ui'

export function ConfirmDialog() {
  const { t } = useTranslation()
  const confirm = useUIStore((state) => state.confirm)
  const closeConfirm = useUIStore((state) => state.closeConfirm)
  const [busy, setBusy] = useState(false)

  if (!confirm) return null

  const handleConfirm = async (): Promise<void> => {
    setBusy(true)
    try {
      await confirm.onConfirm()
    } finally {
      setBusy(false)
      closeConfirm()
    }
  }

  const handleSecondary = async (): Promise<void> => {
    if (!confirm.onSecondary) return
    setBusy(true)
    try {
      await confirm.onSecondary()
    } finally {
      setBusy(false)
      closeConfirm()
    }
  }

  const handleCancel = async (): Promise<void> => {
    setBusy(true)
    try {
      await confirm.onCancel?.()
    } finally {
      setBusy(false)
      closeConfirm()
    }
  }

  return (
    <Dialog
      open
      onClose={() => void handleCancel()}
      bare
      ariaLabel={confirm.title}
      priority="confirm"
      overlayClassName="fixed inset-0 flex items-center justify-center bg-overlay p-6"
      panelClassName={`w-[min(420px,100%)] ${DIALOG_PANEL}`}
    >
      <div className="mb-2.5 text-[16px] text-fg">{confirm.title}</div>
      <p className="mb-[22px] mt-0 text-[13px] leading-[1.7] text-fg-muted">
        {confirm.message}
      </p>
      <div className="flex justify-end gap-2">
        <Button
          variant="secondary"
          onClick={() => void handleCancel()}
          disabled={busy}
        >
          {t('actions.cancel')}
        </Button>
        {confirm.onSecondary ? (
          <Button
            variant={confirm.secondaryDanger ? 'danger' : 'primary'}
            onClick={() => void handleSecondary()}
            disabled={busy}
          >
            {busy
              ? t('actions.processing')
              : (confirm.secondaryLabel ?? t('actions.secondary'))}
          </Button>
        ) : null}
        <Button
          variant={confirm.danger ? 'danger' : 'primary'}
          onClick={() => void handleConfirm()}
          disabled={busy}
        >
          {busy
            ? t('actions.processing')
            : (confirm.confirmLabel ?? t('actions.confirm'))}
        </Button>
      </div>
    </Dialog>
  )
}
