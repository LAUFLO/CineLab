import { useMemo, useState, type RefObject } from 'react'
import { useTranslation } from 'react-i18next'
import { Button, IconButton, Popover } from '../components/ui'
import { Icon } from '../components/Icon'
import { useAnnotationStore } from '../stores/annotations'
import { locateAnnotation } from './annotate-locate'
import { annotationThreads } from './annotation-model'
import { annotationColor } from './annotation-style'
import { useCanvasAnnotations } from './useAnnotations'

type Filter = 'all' | 'unresolved' | 'resolved'

const FILTERS: Filter[] = ['all', 'unresolved', 'resolved']

/** 本地批注索引浮窗（锚定 TopBar 批注按钮）：只展示列表，操作回批注详情。 */
export function AnnotationListDialog({
  anchorRef
}: {
  anchorRef: RefObject<HTMLElement | null>
}) {
  const { t } = useTranslation('annotation')
  const open = useAnnotationStore((state) => state.listOpen)
  const close = useAnnotationStore((state) => state.closeList)
  const annotations = useCanvasAnnotations()
  const openDetail = useAnnotationStore((state) => state.openDetail)
  const [filter, setFilter] = useState<Filter>('all')

  const threads = useMemo(() => {
    const base = annotationThreads(annotations)
    const activity = (thread: (typeof base)[number]): string => {
      let latest = thread.root.createdAt
      for (const reply of thread.replies) {
        if (reply.createdAt > latest) latest = reply.createdAt
      }
      return latest
    }
    return [...base].sort((a, b) => activity(b).localeCompare(activity(a)))
  }, [annotations])
  const replyCounts = useMemo(() => {
    const map = new Map<string, number>()
    for (const thread of threads) map.set(thread.root.id, thread.replies.length)
    return map
  }, [threads])
  const roots = useMemo(
    () => threads.map((thread) => thread.root),
    [threads]
  )
  const counts = useMemo(
    () => ({
      all: roots.length,
      unresolved: roots.filter((root) => !root.resolved).length,
      resolved: roots.filter((root) => root.resolved).length
    }),
    [roots]
  )
  const filteredRoots = useMemo(() => {
    if (filter === 'unresolved') {
      return roots.filter((root) => !root.resolved)
    }
    if (filter === 'resolved') {
      return roots.filter((root) => root.resolved)
    }
    return roots
  }, [roots, filter])

  const openAnnotation = async (id: string): Promise<void> => {
    const annotation = annotations.find((item) => item.id === id)
    if (!annotation) return
    close()
    const located = await locateAnnotation(annotation)
    if (located) openDetail(id)
  }

  const panelHeight = Math.min(640, window.innerHeight - 96)

  return (
    <Popover
      open={open}
      mobilePresentation="framed"
      onClose={close}
      anchorRef={anchorRef}
      align="end"
      placement="bottom"
      width={440}
      height={panelHeight}
      maxHeight={640}
      className="!flex !flex-col overflow-hidden !p-0"
      ariaLabel={t('listTitle')}
    >
      <div className="flex shrink-0 items-center gap-2 px-4 pt-3">
        <span className="text-[15px] font-medium text-fg">
          {t('listTitle')}
        </span>
        <span className="text-[10.5px] text-fg-subtle">
          {t('currentCanvas')}
        </span>
        <IconButton
          label={t('cancel')}
          size="sm"
          className="ml-auto hover:!bg-danger hover:!text-fg-inverse"
          onClick={close}
        >
          <Icon name="close" size={15} />
        </IconButton>
      </div>

      <div className="flex shrink-0 flex-wrap items-center gap-1.5 px-4 pt-2.5">
        {FILTERS.map((item) => (
          <Button
            key={item}
            size="xs"
            variant={filter === item ? 'primary' : 'secondary'}
            onClick={() => setFilter(item)}
          >
            {item === 'all'
              ? t('filterAll')
              : item === 'unresolved'
                ? t('filterUnresolved')
                : t('filterResolved')}{' '}
            {counts[item]}
          </Button>
        ))}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4">
        <div className="mt-2.5 space-y-1.5">
          {filteredRoots.length === 0 ? (
            <div className="py-8 text-center text-xs text-fg-subtle">
              {t('listEmpty')}
            </div>
          ) : (
            filteredRoots.map((root) => {
              const replies = replyCounts.get(root.id) ?? 0
              return (
                <Button
                  key={root.id}
                  type="button"
                  variant="ghost"
                  size="none"
                  className="!block w-full !justify-start rounded-md px-2.5 py-2 text-left !font-normal hover:bg-surface-hover"
                  onClick={() => void openAnnotation(root.id)}
                >
                  <span className="flex items-center gap-1.5 text-[10.5px] text-fg-subtle">
                    <span
                      className="flex size-5 shrink-0 items-center justify-center rounded-full text-[10px] font-semibold text-fg-inverse"
                      style={{
                        backgroundColor: annotationColor(root.authorId)
                      }}
                    >
                      {root.authorName.slice(0, 1).toUpperCase()}
                    </span>
                    <span className="text-fg">{root.authorName}</span>
                    <span>
                      {new Date(root.createdAt).toLocaleString()}
                    </span>
                    <span className="rounded-pill border border-border px-1.5 py-px">
                      {root.anchorType === 'nodes' ? t('nodes') : t('area')}
                    </span>
                    {root.resolved ? (
                      <span className="ml-auto text-success">
                        {t('filterResolved')}
                      </span>
                    ) : (
                      <span
                        className="ml-auto h-1.5 w-1.5 rounded-full bg-warning"
                        title={t('filterUnresolved')}
                      />
                    )}
                  </span>
                  <span className="mt-1 line-clamp-2 block whitespace-pre-wrap text-left text-xs text-fg">
                    {root.body}
                  </span>
                  {replies > 0 ? (
                    <span className="mt-1 block text-[10px] text-fg-subtle">
                      {t('replies', { count: replies })}
                    </span>
                  ) : null}
                </Button>
              )
            })
          )}
        </div>
      </div>
    </Popover>
  )
}
