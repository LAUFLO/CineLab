import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { CloseAction } from '@shared/preferences'
import { Button, Dialog, DIALOG_PANEL, Switch } from './ui'

export interface CloseConfirmDialogProps {
  open: boolean
  defaultAction: CloseAction
  onBackground: (remember: boolean) => void
  onQuit: () => void
  onCancel: () => void
}

export function CloseConfirmDialog({
  open,
  defaultAction,
  onBackground,
  onQuit,
  onCancel
}: CloseConfirmDialogProps) {
  const { t } = useTranslation()
  const [remember, setRemember] = useState(false)

  useEffect(() => {
    if (open) setRemember(false)
  }, [open])

  if (!open) return null

  const backgroundPrimary = defaultAction === 'background'

  return (
    <Dialog
      open
      onClose={onCancel}
      bare
      ariaLabel={t('closeConfirm.title')}
      priority="confirm"
      overlayClassName="fixed inset-0 flex items-center justify-center bg-overlay p-6"
      panelClassName={`w-[min(440px,100%)] ${DIALOG_PANEL}`}
    >
      <div className="mb-2.5 text-[16px] text-fg">
        {t('closeConfirm.title')}
      </div>
      <p className="mb-4 mt-0 text-[13px] leading-[1.7] text-fg-muted">
        {t('closeConfirm.body')}
      </p>
      <div className="mb-5 flex items-center justify-between gap-4">
        <span className="text-[12px] text-fg-muted">
          {t('closeConfirm.dontAskAgain')}
        </span>
        <Switch checked={remember} onChange={setRemember} />
      </div>
      <div className="flex justify-end gap-2">
        <Button variant="secondary" onClick={onCancel}>
          {t('actions.cancel')}
        </Button>
        <Button
          variant={backgroundPrimary ? 'secondary' : 'primary'}
          onClick={onQuit}
        >
          {t('closeConfirm.quit')}
        </Button>
        <Button
          variant={backgroundPrimary ? 'primary' : 'secondary'}
          onClick={() => onBackground(remember)}
        >
          {t('closeConfirm.background')}
        </Button>
      </div>
    </Dialog>
  )
}
