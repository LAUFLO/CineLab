import { useTranslation } from 'react-i18next'
import type { ProjectCoverCandidate } from '@shared/ipc-contract'
import { Button, Dialog } from '../components/ui'

export function ProjectCoverPickerDialog({
  open,
  candidates,
  loading,
  error,
  onSelect,
  onRetry,
  onClose
}: {
  open: boolean
  candidates: ProjectCoverCandidate[]
  loading: boolean
  error: string
  onSelect: (candidate: ProjectCoverCandidate) => void
  onRetry: () => void
  onClose: () => void
}) {
  const { t } = useTranslation()

  return (
    <Dialog mobilePresentation="framed"
      open={open}
      onClose={onClose}
      title={t('projectCard.pickCanvasImage')}
      size="lg"
      panelClassName="max-h-[calc(100vh-48px)]"
    >
      <div className="max-h-[min(560px,64vh)] overflow-y-auto pr-1">
        {loading ? (
          <div className="grid grid-cols-4 gap-3">
            {[0, 1, 2, 3, 4, 5, 6, 7].map((index) => (
              <div key={index} className="animate-pulse">
                <div className="aspect-square rounded-card bg-surface-hover" />
                <div className="mt-2 h-3 w-2/3 rounded-full bg-surface-hover" />
              </div>
            ))}
          </div>
        ) : error ? (
          <div className="flex flex-col items-center gap-3 px-4 py-10 text-center">
            <div className="text-[13px] text-danger">{error}</div>
            <Button size="sm" variant="secondary" onClick={onRetry}>
              {t('projectCenter.retry')}
            </Button>
          </div>
        ) : candidates.length > 0 ? (
          <div className="grid grid-cols-4 gap-3">
            {candidates.map((candidate) => (
              <Button
                key={candidate.id}
                type="button"
                variant="ghost"
                size="none"
                className="!flex min-w-0 flex-col !items-stretch rounded-card border border-border bg-surface-raised p-2 !text-left hover:border-border-strong hover:bg-surface-hover"
                onClick={() => onSelect(candidate)}
              >
                <img
                  src={candidate.thumbnail}
                  alt=""
                  className="mb-1.5 aspect-square w-full rounded-md object-cover"
                />
                <span className="block truncate text-xs text-fg-muted">
                  {candidate.title}
                </span>
                <span className="block truncate text-[10px] text-fg-subtle">
                  {candidate.canvasName}
                </span>
              </Button>
            ))}
          </div>
        ) : (
          <div className="px-4 py-10 text-center text-[13px] text-fg-subtle">
            {t('projectCard.noCanvasImages')}
          </div>
        )}
      </div>
    </Dialog>
  )
}
