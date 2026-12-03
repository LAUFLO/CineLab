import { useTranslation } from 'react-i18next'
import type { ShotPlanRow } from '@shared/shotplan-types'
import { Button, Dialog } from '../../components/ui'

interface ShotplanLocatorDialogProps {
  open: boolean
  rows: ShotPlanRow[]
  onClose: () => void
  onLocate: (shotId: string) => void
}

export function ShotplanLocatorDialog({
  open,
  rows,
  onClose,
  onLocate
}: ShotplanLocatorDialogProps) {
  const { t } = useTranslation('canvas-doc')

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={t('locatorTitle')}
      size="md"
    >
      {rows.length === 0 ? (
        <p className="text-xs text-fg-subtle">{t('locatorEmpty')}</p>
      ) : (
        <div className="flex max-h-[50vh] flex-col gap-1 overflow-y-auto">
          {rows.map((row) => (
            <Button
              key={row.id}
              type="button"
              variant="ghost"
              size="none"
              className="!h-auto !justify-start !rounded-md !px-2 !py-1.5 !text-left !text-xs !font-normal"
              onClick={() => onLocate(row.id)}
            >
              <span className="shrink-0 tabular-nums text-fg-muted">
                {row.shotNo}
              </span>
              <span className="shrink-0 text-fg-subtle">{row.framing}</span>
              <span className="shrink-0 tabular-nums text-fg-subtle">
                {(row.durationMs / 1000).toFixed(1)}s
              </span>
              <span className="min-w-0 truncate text-fg">{row.content}</span>
            </Button>
          ))}
        </div>
      )}
    </Dialog>
  )
}
