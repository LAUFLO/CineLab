import { useTranslation } from 'react-i18next'
import { Icon } from '../components/Icon'
import { IconButton } from '../components/ui'
import { useStudioStore } from '../stores/studio'
import { useTimelineStore } from '../stores/timeline'

export function StudioTopBar() {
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

      <div className="flex shrink-0 items-center gap-1.5 whitespace-nowrap text-xs text-fg-muted">
        <span className="size-1.5 rounded-full bg-fg-subtle" />
        <span>{t('topBar.saved')}</span>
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
