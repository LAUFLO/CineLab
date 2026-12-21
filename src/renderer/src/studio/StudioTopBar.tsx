import { useTranslation } from 'react-i18next'
import { Icon } from '../components/Icon'
import { Button, IconButton } from '../components/ui'
import { useStudioStore } from '../stores/studio'
import { useTimelineStore } from '../stores/timeline'

export type SaveState = 'saved' | 'dirty' | 'saving' | 'error'

const SAVE_KEYS = {
  saved: 'topBar.saved',
  dirty: 'topBar.unsaved',
  saving: 'topBar.saving',
  error: 'topBar.saveFailed'
} as const satisfies Record<SaveState, string>

const SAVE_TONE: Record<SaveState, string> = {
  saved: 'bg-fg-subtle',
  dirty: 'bg-warning',
  saving: 'bg-accent',
  error: 'bg-danger'
}

export function StudioTopBar({
  saveState = 'saved',
  onRetrySave
}: {
  saveState?: SaveState
  onRetrySave?: () => void
}) {
  const { t } = useTranslation('studio')
  const close = useStudioStore((state) => state.closeStudio)
  const doc = useTimelineStore((state) => state.doc)

  return (
    <header className="flex min-w-0 items-center justify-between gap-3 rounded-card border border-border bg-surface px-3 [grid-area:top]">
      <div className="flex min-w-0 items-center gap-1.5">
        <IconButton
          label={t('topBar.backToCanvas')}
          className="!w-auto !rounded-md !px-2"
          onClick={close}
        >
          <Icon name="chevron-left" size={14} />
        </IconButton>
        <span className="truncate text-[13px] font-semibold">
          {t('topBar.title', {
            name: doc?.name ?? t('topBar.untitledProject')
          })}
        </span>
      </div>

      <div className="flex shrink-0 items-center gap-1.5 whitespace-nowrap text-xs text-fg-muted" role="status">
        <span className={`size-1.5 rounded-full ${SAVE_TONE[saveState]}`} />
        <span>{t(SAVE_KEYS[saveState])}</span>
        {saveState === 'error' && onRetrySave ? (
          <Button type="button" variant="secondary" size="xs" onClick={onRetrySave}>
            {t('topBar.retrySave')}
          </Button>
        ) : null}
      </div>

      <div className="flex min-w-0 items-center gap-1.5">
        <span className="mx-1.5 whitespace-nowrap text-xs text-fg-muted">
          {t('topBar.exportHint')}
        </span>
        <IconButton
          label={t('topBar.close')}
          className="!w-auto !rounded-md !px-2 !text-fg"
          onClick={close}
        >
          <Icon name="close" size={14} />
        </IconButton>
      </div>
    </header>
  )
}
