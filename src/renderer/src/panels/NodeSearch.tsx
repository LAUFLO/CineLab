import {
  Fragment,
  useDeferredValue,
  useEffect,
  useMemo,
  useState,
  type ReactNode
} from 'react'
import { useReactFlow } from '@xyflow/react'
import { useTranslation } from 'react-i18next'
import { Icon, type IconName } from '../components/Icon'
import { useCanvasStore } from '../stores/canvas'
import { useUIStore } from '../stores/ui'
import {
  Button,
  IconButton,
  Input,
  Select,
  WindowDragStrip
} from '../components/ui'
import { useLayerStackZ } from '../components/ui/layers'
import { motionDuration } from '../canvas/node-motion'
import { isMobileWeb } from '../lib/mobile-web'
import {
  buildNodeSearchIndex,
  listDefaultEntries,
  searchNodeEntries,
  type NodeSearchEntry,
  type NodeSearchKind,
  type NodeSearchRange
} from '../canvas/node-search'
import {
  readSearchHistory,
  recordSearchPick
} from '../canvas/node-search-history'

const ICONS: Record<NodeSearchKind, IconName> = {
  text: 'text',
  image: 'image',
  video: 'video',
  audio: 'audio',
  studio: 'film',
  stage: 'frame',
  film: 'film',
  'video-op': 'history',
  study: 'film',
  model3d: 'model3d',
  group: 'grid'
}

const KIND_OPTIONS = [
  { value: 'all', labelKey: 'nodeSearch.allKinds' },
  { value: 'text', labelKey: 'nodeSearch.kind.text' },
  { value: 'image', labelKey: 'nodeSearch.kind.image' },
  { value: 'video', labelKey: 'nodeSearch.kind.video' },
  { value: 'audio', labelKey: 'nodeSearch.kind.audio' },
  { value: 'model3d', labelKey: 'nodeSearch.kind.model3d' },
  { value: 'study', labelKey: 'nodeSearch.kind.study' },
  { value: 'stage', labelKey: 'nodeSearch.kind.stage' },
  { value: 'studio', labelKey: 'nodeSearch.kind.studio' },
  { value: 'film', labelKey: 'nodeSearch.kind.film' },
  { value: 'video-op', labelKey: 'nodeSearch.kind.videoOp' },
  { value: 'group', labelKey: 'nodeSearch.kind.group' }
] as const satisfies Array<{ value: NodeSearchKind | 'all'; labelKey: string }>

function highlight(text: string, ranges: NodeSearchRange[]): ReactNode {
  if (ranges.length === 0) return text

  const parts: ReactNode[] = []
  let cursor = 0
  ranges.forEach((range, index) => {
    if (range.start > cursor) {
      parts.push(text.slice(cursor, range.start))
    }
    parts.push(
      <span
        key={`${range.start}-${index}`}
        className="rounded-[2px] bg-surface-hover px-0.5 text-fg"
      >
        {text.slice(range.start, range.end)}
      </span>
    )
    cursor = Math.max(cursor, range.end)
  })

  if (cursor < text.length) parts.push(text.slice(cursor))
  return parts
}

export function NodeSearch() {
  const { t } = useTranslation('panels')
  const mobile = isMobileWeb()
  const open = useUIStore((state) => state.searchOpen)
  const layerZ = useLayerStackZ(open)
  const close = useUIStore((state) => state.closeSearch)
  const nodes = useCanvasStore((state) => state.nodes)
  const { fitView, setEdges, setNodes } = useReactFlow()

  const [query, setQuery] = useState('')
  const deferredQuery = useDeferredValue(query)
  const [kind, setKind] = useState<NodeSearchKind | 'all'>('all')
  const [active, setActive] = useState(0)
  const [historyIds, setHistoryIds] = useState<string[]>([])

  useEffect(() => {
    if (!open) return
    setQuery('')
    setKind('all')
    setActive(0)
    setHistoryIds(readSearchHistory())
  }, [open])

  useEffect(() => {
    if (!open) return

    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      event.stopPropagation()
      close()
    }

    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [close, open])

  const entries = useMemo(
    () => (open ? buildNodeSearchIndex(nodes) : []),
    [nodes, open]
  )

  const results = useMemo(
    () =>
      searchNodeEntries(entries, {
        query: deferredQuery,
        kinds: kind === 'all' ? 'all' : [kind],
        includeGroups: true,
        limit: 50
      }),
    [deferredQuery, entries, kind]
  )

  useEffect(() => {
    setActive(0)
  }, [deferredQuery, kind])

  const hasQuery = deferredQuery.trim().length > 0

  const defaultEntries = useMemo(
    () =>
      hasQuery
        ? []
        : listDefaultEntries(entries, {
            recentIds: historyIds,
            kinds: kind === 'all' ? 'all' : [kind],
            limit: 50
          }),
    [entries, hasQuery, historyIds, kind]
  )

  const filteredCount =
    kind === 'all'
      ? entries.length
      : entries.filter((entry) => entry.kind === kind).length
  const visibleCount = hasQuery ? results.length : defaultEntries.length
  const countSource = hasQuery ? results.length : filteredCount

  useEffect(() => {
    if (active >= visibleCount) {
      setActive(Math.max(0, visibleCount - 1))
    }
  }, [active, visibleCount])

  if (!open) return null

  const pickEntry = (entry: NodeSearchEntry): void => {
    const node = entry.node

    setNodes((current) =>
      current.map((item) => ({
        ...item,
        selected: item.id === node.id
      }))
    )
    setEdges((current) =>
      current.map((edge) =>
        edge.selected ? { ...edge, selected: false } : edge
      )
    )
    void fitView({
      nodes: [node],
      padding: '22%',
      duration: motionDuration(300),
      maxZoom: 1.2
    })
    recordSearchPick(node.id)
    close()
  }

  const pick = (index: number): void => {
    const entry = hasQuery
      ? results[index]?.entry
      : defaultEntries[index]?.entry
    if (!entry) return
    pickEntry(entry)
  }

  return (
    <div
      className={`fixed inset-0 flex items-start justify-center bg-overlay pt-[12vh] [-webkit-app-region:no-drag] ${
        mobile ? 'cm-mobile-top-search-layer' : ''
      }`}
      style={{ zIndex: layerZ }}
      onPointerDown={close}
    >
      <WindowDragStrip />
      <div
        className={`flex max-h-[520px] w-[640px] max-w-[calc(100vw-48px)] flex-col overflow-hidden rounded-panel border border-border bg-surface-raised shadow-float animate-[promptbar-in_180ms_ease-out] ${
          mobile ? 'cm-mobile-top-search-panel' : ''
        }`}
        onPointerDown={(event) => event.stopPropagation()}
      >
        <div className="flex h-12 items-center gap-2 border-b border-divider px-3.5 text-fg-subtle">
          <Icon name="search" size={15} />
          <Input
            unstyled
            autoFocus
            className="min-w-0 flex-1 bg-transparent px-0 text-[14px] text-fg outline-none placeholder:text-fg-subtle"
            value={query}
            placeholder={t('nodeSearch.placeholder')}
            onChange={(event) => {
              setQuery(event.target.value)
              setActive(0)
            }}
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                close()
                return
              }
              if (event.key === 'ArrowDown') {
                event.preventDefault()
                setActive((index) =>
                  visibleCount === 0 ? 0 : Math.min(index + 1, visibleCount - 1)
                )
                return
              }
              if (event.key === 'ArrowUp') {
                event.preventDefault()
                setActive((index) => Math.max(index - 1, 0))
                return
              }
              if (event.key === 'Enter') {
                event.preventDefault()
                pick(active)
              }
            }}
          />
          <IconButton
            label={t('nodeSearch.closeLabel')}
            title={t('nodeSearch.closeTitle')}
            size="sm"
            onClick={close}
          >
            <Icon name="close" size={14} />
          </IconButton>
        </div>

        <>
          <div className="flex items-center gap-2 border-b border-divider px-3.5 py-2">
            <Select
              size="xs"
              value={kind}
              options={KIND_OPTIONS.map((option) => ({
                value: option.value,
                label: t(option.labelKey)
              }))}
              onChange={setKind}
              ariaLabel={t('nodeSearch.filterLabel')}
            />
            <span className="text-[11px] text-fg-subtle">
              {t('nodeSearch.canvasSummary', { count: nodes.length })}
            </span>
            <span className="ml-auto text-[11px] text-fg-subtle">
              {countSource >= 50
                ? t('nodeSearch.topResults', { count: 50 })
                : t('nodeSearch.resultCount', { count: countSource })}
            </span>
          </div>

          <div className="cm-mobile-top-search-list max-h-[420px] overflow-y-auto p-1.5">
            {hasQuery ? (
              results.length === 0 ? (
                <div className="px-3 py-6 text-center text-[13px] text-fg-subtle">
                  {t('nodeSearch.noResults')}
                </div>
              ) : (
                results.map((match, index) => {
                  const titleRanges = match.titleRanges
                  return (
                    <Button
                      key={match.entry.node.id}
                      type="button"
                      variant="ghost"
                      size="none"
                      className={`!flex min-h-[44px] w-full items-start gap-2.5 !justify-start rounded-card px-2.5 py-2 text-left text-[13px] !font-normal ${
                        index === active ? '!bg-surface-hover !text-fg' : ''
                      }`}
                      onPointerEnter={() => setActive(index)}
                      onClick={() => pick(index)}
                    >
                      <Icon
                        name={ICONS[match.entry.kind]}
                        size={14}
                        className="mt-0.5 shrink-0"
                      />
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-2">
                          <span className="min-w-0 flex-1 overflow-hidden text-ellipsis whitespace-nowrap">
                            {highlight(match.entry.title, titleRanges)}
                          </span>
                          <span className="shrink-0 text-[10px] text-fg-subtle">
                            {match.entry.kindLabel}
                          </span>
                        </span>
                        {match.field !== 'title' ? (
                          <span className="mt-0.5 block overflow-hidden text-ellipsis whitespace-nowrap text-[11px] text-fg-subtle">
                            <span className="text-fg-muted">
                              {match.label}
                              {t('nodeSearch.fieldSeparator')}
                            </span>
                            {highlight(match.snippet, match.ranges)}
                          </span>
                        ) : null}
                      </span>
                      {match.entry.isGroup ? (
                        <span className="shrink-0 pt-0.5 text-[10px] text-fg-subtle">
                          {t('nodeSearch.childCount', {
                            count: match.entry.childCount
                          })}
                        </span>
                      ) : null}
                    </Button>
                  )
                })
              )
            ) : nodes.length === 0 ? (
              <div className="px-3 py-6 text-center text-[13px] text-fg-subtle">
                {t('nodeSearch.emptyCanvas')}
              </div>
            ) : defaultEntries.length === 0 ? (
              <div className="px-3 py-6 text-center text-[13px] text-fg-subtle">
                {t('nodeSearch.noResults')}
              </div>
            ) : (
              defaultEntries.map((item, index) => {
                const prevRecent =
                  index > 0 ? defaultEntries[index - 1]?.recent : undefined
                const showRecentHeader = item.recent && prevRecent !== true
                const showAllHeader = !item.recent && prevRecent !== false
                return (
                  <Fragment key={item.entry.node.id}>
                    {showRecentHeader ? (
                      <div className="px-2.5 pb-1 pt-2 text-[11px] font-medium text-fg-subtle">
                        {t('nodeSearch.recentTitle')}
                      </div>
                    ) : null}
                    {showAllHeader ? (
                      <div className="px-2.5 pb-1 pt-2 text-[11px] font-medium text-fg-subtle">
                        {t('nodeSearch.allTitle')}
                      </div>
                    ) : null}
                    <Button
                      type="button"
                      variant="ghost"
                      size="none"
                      className={`!flex min-h-[44px] w-full items-start gap-2.5 !justify-start rounded-card px-2.5 py-2 text-left text-[13px] !font-normal ${
                        index === active ? '!bg-surface-hover !text-fg' : ''
                      }`}
                      onPointerEnter={() => setActive(index)}
                      onClick={() => pick(index)}
                    >
                      <Icon
                        name={ICONS[item.entry.kind]}
                        size={14}
                        className="mt-0.5 shrink-0"
                      />
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-2">
                          <span className="min-w-0 flex-1 overflow-hidden text-ellipsis whitespace-nowrap">
                            {item.entry.title}
                          </span>
                          <span className="shrink-0 text-[10px] text-fg-subtle">
                            {item.entry.kindLabel}
                          </span>
                        </span>
                      </span>
                      {item.entry.isGroup ? (
                        <span className="shrink-0 pt-0.5 text-[10px] text-fg-subtle">
                          {t('nodeSearch.childCount', {
                            count: item.entry.childCount
                          })}
                        </span>
                      ) : null}
                    </Button>
                  </Fragment>
                )
              })
            )}
          </div>
        </>
      </div>
    </div>
  )
}
