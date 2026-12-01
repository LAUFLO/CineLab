import { useTranslation } from 'react-i18next'
import { Icon } from '../components/Icon'
import { IconButton, Select } from '../components/ui'
import { docDurationMs, formatTimecode } from '@shared/timeline-layout'
import { useStudioStore } from '../stores/studio'
import { useTimelineStore } from '../stores/timeline'

const RATIOS = [
  { width: 1080, height: 1920, label: '9:16' },
  { width: 1920, height: 1080, label: '16:9' },
  { width: 2560, height: 1080, label: '21:9' },
  { width: 1080, height: 1440, label: '3:4' },
  { width: 1440, height: 1080, label: '4:3' },
  { width: 1080, height: 1080, label: '1:1' }
]

export function StudioTopBar() {
  const { t } = useTranslation('studio')
  const close = useStudioStore((state) => state.closeStudio)
  const toggleLeft = useStudioStore((state) => state.toggleLeft)
  const toggleRight = useStudioStore((state) => state.toggleRight)
  const doc = useTimelineStore((state) => state.doc)
  const dispatch = useTimelineStore((state) => state.dispatch)
  const totalMs = doc ? docDurationMs(doc) : 0
  const ratioKey = doc ? `${doc.video.width}x${doc.video.height}` : ''
  const ratio = RATIOS.find(
    (item) => `${item.width}x${item.height}` === ratioKey
  )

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

      <div className="flex min-w-0 items-center gap-1.5 whitespace-nowrap text-xs text-fg-muted">
        <span className="size-1.5 rounded-full bg-fg-subtle" />
        <span>{t('topBar.saved')}</span>
        <span className="h-3 w-px bg-divider" />
        <span>{formatTimecode(totalMs)}</span>
        <span className="h-3 w-px bg-divider" />
        {doc ? (
          <Select
            className="!h-6 !w-[86px] !rounded-md !px-[7px] !text-[11px]"
            value={ratio ? `${ratio.width}x${ratio.height}` : ''}
            options={[
              ...(ratio
                ? []
                : [
                    {
                      value: '',
                      label: `${doc.video.width}×${doc.video.height}`
                    }
                  ]),
              ...RATIOS.map((item) => ({
                value: `${item.width}x${item.height}`,
                label: item.label
              }))
            ]}
            onChange={(value) => {
              const [width, height] = value.split('x').map(Number)
              if (!width || !height) return
              dispatch({
                op: 'setTimelineVideo',
                video: { ...doc.video, width, height }
              })
            }}
          />
        ) : null}
        <span>{doc ? `${doc.video.fps}fps` : '—'}</span>
      </div>

      <div className="flex min-w-0 items-center gap-1.5">
        <IconButton
          label={t('topBar.toggleMaterialPool')}
          className="!w-auto !rounded-md !px-2 !text-fg"
          onClick={toggleLeft}
        >
          <Icon name="library" size={14} />
        </IconButton>
        <IconButton
          label={t('topBar.toggleInspector')}
          className="!w-auto !rounded-md !px-2 !text-fg"
          onClick={toggleRight}
        >
          <Icon name="layers" size={14} />
        </IconButton>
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
