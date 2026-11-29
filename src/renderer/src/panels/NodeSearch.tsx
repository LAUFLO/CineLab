import {
  useDeferredValue,
  useEffect,
  useMemo,
  useState,
  type ReactNode
} from 'react'
import { useReactFlow } from '@xyflow/react'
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
import {
  buildNodeSearchIndex,
  searchNodeEntries,
  type NodeSearchKind,
  type NodeSearchRange
} from '../canvas/node-search'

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
  group: 'grid'
}

const KIND_OPTIONS: Array<{
  value: NodeSearchKind | 'all'
  label: string
}> = [
  { value: 'all', label: '全部类型' },
  { value: 'text', label: '文本' },
  { value: 'image', label: '图片' },
  { value: 'video', label: '视频' },
  { value: 'audio', label: '音频' },
  { value: 'study', label: '拉片' },
  { value: 'stage', label: '导演台' },
  { value: 'studio', label: '剪辑室' },
  { value: 'film', label: '成片' },
  { value: 'video-op', label: '视频操作' },
  { value: 'group', label: '分组' }
]

function mergeRanges(ranges: NodeSearchRange[]): NodeSearchRange[] {
  ranges.sort((a, b) => a.start - b.start)
  const merged: NodeSearchRange[] = []
  for (const range of ranges) {
    const last = merged[merged.length - 1]
    if (last && range.start <= last.end) {
      last.end = Math.max(last.end, range.end)
    } else {
      merged.push({ ...range })
    }
  }
  return merged
}

function rangesForText(text: string, query: string): NodeSearchRange[] {
  const lower = text.toLocaleLowerCase()
  const tokens = query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean)
  const ranges: NodeSearchRange[] = []

  for (const token of tokens) {
    let from = 0
    while (from < lower.length) {
      const index = lower.indexOf(token, from)
      if (index < 0) break
      ranges.push({ start: index, end: index + token.length })
      from = index + Math.max(1, token.length)
    }
  }

  return mergeRanges(ranges)
}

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
  const open = useUIStore((state) => state.searchOpen)
  const close = useUIStore((state) => state.closeSearch)
  const nodes = useCanvasStore((state) => state.nodes)
  const { fitView, setEdges, setNodes } = useReactFlow()

  const [query, setQuery] = useState('')
  const deferredQuery = useDeferredValue(query)
  const [kind, setKind] = useState<NodeSearchKind | 'all'>('all')
  const [active, setActive] = useState(0)

  useEffect(() => {
    if (!open) return
    setQuery('')
    setKind('all')
    setActive(0)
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

  if (!open) return null

  const hasQuery = deferredQuery.trim().length > 0

  const pick = (index: number): void => {
    const match = results[index]
    if (!match) return
    const node = match.entry.node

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
      duration: 300,
      maxZoom: 1.2
    })
    close()
  }

  return (
    <div
      className="fixed inset-0 z-[240] flex items-start justify-center bg-overlay pt-[12vh] [-webkit-app-region:no-drag]"
      onPointerDown={close}
    >
      <WindowDragStrip />
      <div
        className="flex max-h-[520px] w-[640px] max-w-[calc(100vw-48px)] flex-col overflow-hidden rounded-panel border border-border bg-surface-raised shadow-float"
        onPointerDown={(event) => event.stopPropagation()}
      >
        <div
          className={`flex h-12 items-center gap-2 px-3.5 text-fg-subtle ${
            hasQuery ? 'border-b border-divider' : ''
          }`}
        >
          <Icon name="search" size={15} />
          <Input
            unstyled
            autoFocus
            className="min-w-0 flex-1 bg-transparent px-0 text-[14px] text-fg outline-none placeholder:text-fg-subtle"
            value={query}
            placeholder="搜索节点标题、类型、正文、提示词或输出文件"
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
                  results.length === 0
                    ? 0
                    : Math.min(index + 1, results.length - 1)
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
            label="关闭搜索"
            title="关闭搜索 (Esc)"
            size="sm"
            onClick={close}
          >
            <Icon name="close" size={14} />
          </IconButton>
        </div>

        {hasQuery ? (
          <>
            <div className="flex items-center gap-2 border-b border-divider px-3.5 py-2">
              <Select
                size="xs"
                value={kind}
                options={KIND_OPTIONS}
                onChange={setKind}
                ariaLabel="筛选节点类型"
              />
              <span className="text-[11px] text-fg-subtle">
                当前画布 · 共 {nodes.length} 个节点
              </span>
              <span className="ml-auto text-[11px] text-fg-subtle">
                {results.length >= 50
                  ? '前 50 个结果'
                  : `${results.length} 个结果`}
              </span>
            </div>

            <div className="max-h-[420px] overflow-y-auto p-1.5">
              {results.length === 0 ? (
                <div className="px-3 py-6 text-center text-[13px] text-fg-subtle">
                  没有匹配的节点
                </div>
              ) : (
                results.map((match, index) => {
                  const titleRanges =
                    match.field === 'title'
                      ? rangesForText(match.entry.title, deferredQuery)
                      : []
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
                              {match.label}：
                            </span>
                            {highlight(match.snippet, match.ranges)}
                          </span>
                        ) : null}
                      </span>
                      {match.entry.isGroup ? (
                        <span className="shrink-0 pt-0.5 text-[10px] text-fg-subtle">
                          {match.entry.childCount} 个节点
                        </span>
                      ) : null}
                    </Button>
                  )
                })
              )}
            </div>
          </>
        ) : null}
      </div>
    </div>
  )
}
