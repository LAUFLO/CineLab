import { NODE_META, type CanvasNodeKind } from '@shared/canvas-schema'
import { VIDEO_OPERATIONS } from '@shared/operation-schema'
import {
  isGroupNode,
  nodeOutputs,
  type CanvasNode
} from '../stores/canvas-model'
import i18n from '../i18n'

const cm = i18n.getFixedT(null, 'canvas-menu') as unknown as (
  key: string,
  options?: Record<string, unknown>
) => string

export type NodeSearchKind = CanvasNodeKind | 'group'

export type NodeSearchField =
  | 'title'
  | 'type'
  | 'text'
  | 'prompt'
  | 'model'
  | 'source'
  | 'output'
  | 'operation'
  | 'id'

export interface NodeSearchFieldValue {
  field: NodeSearchField
  label: string
  text: string
  weight: number
}

export interface NodeSearchEntry {
  node: CanvasNode
  kind: NodeSearchKind
  kindLabel: string
  title: string
  isGroup: boolean
  childCount: number
  fields: NodeSearchFieldValue[]
  order: number
}

export interface NodeSearchRange {
  start: number
  end: number
}

export interface NodeSearchMatch {
  entry: NodeSearchEntry
  field: NodeSearchField
  label: string
  score: number
  snippet: string
  ranges: NodeSearchRange[]
  /** 匹配字段不是标题时，标题本身仍可能需要高亮 */
  titleRanges: NodeSearchRange[]
}

export interface CanvasNodeSearchOptions {
  query: string
  kinds?: NodeSearchKind[] | 'all'
  includeGroups?: boolean
  limit?: number
}

const FIELD_WEIGHT: Record<NodeSearchField, number> = {
  title: 1000,
  type: 700,
  prompt: 500,
  text: 400,
  operation: 350,
  source: 320,
  output: 300,
  model: 260,
  id: 100
}

function fileName(path: string): string {
  const normalized = path.replace(/\\/g, '/')
  return normalized.slice(normalized.lastIndexOf('/') + 1) || path
}

function outputNames(node: CanvasNode): string {
  return [
    ...new Set(
      nodeOutputs(node)
        .map((output) => fileName(output.path))
        .filter(Boolean)
    )
  ].join(' · ')
}

function pushField(
  fields: NodeSearchFieldValue[],
  field: NodeSearchField,
  label: string,
  value: string | undefined
): void {
  const text = value?.trim()
  if (!text) return
  fields.push({ field, label, text, weight: FIELD_WEIGHT[field] })
}

function fieldsForNode(
  node: CanvasNode,
  kindLabel: string
): NodeSearchFieldValue[] {
  const fields: NodeSearchFieldValue[] = []

  pushField(fields, 'title', cm('search.fieldTitle'), node.data.title)
  pushField(fields, 'type', cm('search.fieldType'), kindLabel)
  pushField(fields, 'id', cm('search.fieldId'), node.id)

  if (node.type === 'cine') {
    pushField(fields, 'text', cm('search.fieldText'), node.data.text)
    pushField(fields, 'prompt', cm('search.fieldPrompt'), node.data.prompt)
    pushField(fields, 'model', cm('search.fieldModel'), node.data.modelKey)
    pushField(fields, 'source', cm('search.fieldSource'), node.data.sourceName)
    pushField(fields, 'output', cm('search.fieldOutput'), outputNames(node))
  } else if (node.type === 'video-op') {
    const operation = VIDEO_OPERATIONS.find(
      (item) => item.id === node.data.operation
    )
    pushField(
      fields,
      'operation',
      cm('search.fieldOperation'),
      operation?.label
    )
    pushField(fields, 'prompt', cm('search.fieldPrompt'), node.data.prompt)
    pushField(fields, 'model', cm('search.fieldModel'), node.data.modelKey)
  } else if (node.type === 'film' || node.type === 'studio') {
    pushField(fields, 'output', cm('search.fieldOutput'), outputNames(node))
  }

  return fields
}

export function buildNodeSearchIndex(nodes: CanvasNode[]): NodeSearchEntry[] {
  const childCounts = new Map<string, number>()
  for (const node of nodes) {
    if (!node.parentId) continue
    childCounts.set(node.parentId, (childCounts.get(node.parentId) ?? 0) + 1)
  }

  return nodes.map((node, order) => {
    const group = isGroupNode(node)
    const kind: NodeSearchKind = group ? 'group' : node.data.kind
    const kindLabel = group
      ? cm('search.group')
      : NODE_META[node.data.kind].label

    return {
      node,
      kind,
      kindLabel,
      title: node.data.title,
      isGroup: group,
      childCount: group ? (childCounts.get(node.id) ?? 0) : 0,
      fields: fieldsForNode(node, kindLabel),
      order
    }
  })
}

type MatchKind = 'exact' | 'prefix' | 'contains' | 'subsequence'

interface CompactText {
  value: string
  starts: number[]
  ends: number[]
}

interface TextMatch {
  kind: MatchKind
  ranges: NodeSearchRange[]
}

const MATCH_BONUS: Record<MatchKind, number> = {
  exact: 600,
  prefix: 400,
  contains: 100,
  subsequence: 20
}

function compactText(text: string): CompactText {
  const chars: string[] = []
  const starts: number[] = []
  const ends: number[] = []

  for (let index = 0; index < text.length;) {
    const code = text.codePointAt(index)
    if (code === undefined) break
    const char = String.fromCodePoint(code)
    const next = index + char.length
    if (!/\s/u.test(char)) {
      for (const lowerChar of char.toLocaleLowerCase()) {
        chars.push(lowerChar)
        starts.push(index)
        ends.push(next)
      }
    }
    index = next
  }

  return { value: chars.join(''), starts, ends }
}

function mergeSearchRanges(ranges: NodeSearchRange[]): NodeSearchRange[] {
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

function matchText(text: string, compactQuery: string): TextMatch | null {
  if (!compactQuery) return null

  const compact = compactText(text)
  const { value, starts, ends } = compact
  if (!value) return null

  const rangeFor = (from: number, to: number): NodeSearchRange => ({
    start: starts[from],
    end: ends[to - 1]
  })

  if (value === compactQuery) {
    return { kind: 'exact', ranges: [{ start: 0, end: text.length }] }
  }

  if (value.startsWith(compactQuery)) {
    return {
      kind: 'prefix',
      ranges: [rangeFor(0, compactQuery.length)]
    }
  }

  const index = value.indexOf(compactQuery)
  if (index >= 0) {
    return {
      kind: 'contains',
      ranges: [rangeFor(index, index + compactQuery.length)]
    }
  }

  // 模糊兜底：允许字符之间跳过少量空格或其他字符，例如「镜2」匹配「镜 02 首」
  const MAX_FUZZY_GAP = 4
  const positions: number[] = []
  let cursor = 0
  let gap = 0

  for (const char of compactQuery) {
    const at = value.indexOf(char, cursor)
    if (at < 0) return null
    if (positions.length > 0) gap += at - cursor
    if (gap > MAX_FUZZY_GAP) return null
    positions.push(at)
    cursor = at + 1
  }

  return {
    kind: 'subsequence',
    ranges: mergeSearchRanges(
      positions.map((position) => ({
        start: starts[position],
        end: ends[position]
      }))
    )
  }
}

function buildSnippet(
  text: string,
  ranges: NodeSearchRange[]
): {
  snippet: string
  ranges: NodeSearchRange[]
} {
  if (ranges.length === 0) {
    return { snippet: text.slice(0, 80), ranges: [] }
  }

  const first = ranges[0].start
  const last = ranges[ranges.length - 1].end
  const start = Math.max(0, first - 24)
  const end = Math.min(text.length, last + 48)
  const prefix = start > 0 ? '…' : ''
  const suffix = end < text.length ? '…' : ''
  const snippet = `${prefix}${text.slice(start, end)}${suffix}`
  const shifted = ranges
    .filter((range) => range.end > start && range.start < end)
    .map((range) => ({
      start: Math.max(range.start, start) - start + prefix.length,
      end: Math.min(range.end, end) - start + prefix.length
    }))

  return { snippet, ranges: mergeSearchRanges(shifted) }
}

export function searchNodeEntries(
  entries: NodeSearchEntry[],
  options: CanvasNodeSearchOptions
): NodeSearchMatch[] {
  // 去掉空白后再匹配，保证「镜02」能搜到「镜 02 首」
  const query = options.query.replace(/\s+/g, '').toLocaleLowerCase()
  if (!query) return []

  const kinds =
    options.kinds && options.kinds !== 'all'
      ? new Set<NodeSearchKind>(options.kinds)
      : null
  const includeGroups = options.includeGroups ?? true
  const limit = options.limit ?? 50
  const matches: NodeSearchMatch[] = []

  for (const entry of entries) {
    if (entry.isGroup && !includeGroups) continue
    if (kinds && !kinds.has(entry.kind)) continue

    let bestField: NodeSearchFieldValue | null = null
    let bestMatch: TextMatch | null = null
    let bestScore = -1

    for (const field of entry.fields) {
      const match = matchText(field.text, query)
      if (!match) continue
      // 字符跳跃模糊只用于标题和类型，避免正文里相隔很远的字被误命中
      if (
        match.kind === 'subsequence' &&
        field.field !== 'title' &&
        field.field !== 'type'
      ) {
        continue
      }

      const score = field.weight + MATCH_BONUS[match.kind]
      if (score > bestScore) {
        bestScore = score
        bestField = field
        bestMatch = match
      }
    }

    if (!bestField || !bestMatch) continue

    const { snippet, ranges } = buildSnippet(bestField.text, bestMatch.ranges)
    const titleMatch = matchText(entry.title, query)

    matches.push({
      entry,
      field: bestField.field,
      label: bestField.label,
      score: bestScore,
      snippet,
      ranges,
      titleRanges: titleMatch?.ranges ?? []
    })
  }

  matches.sort((a, b) => b.score - a.score || a.entry.order - b.entry.order)

  return limit > 0 ? matches.slice(0, limit) : matches
}

export interface NodeSearchDefaultEntry {
  entry: NodeSearchEntry
  recent: boolean
}

export interface NodeSearchDefaultOptions {
  recentIds: string[]
  kinds?: NodeSearchKind[] | 'all'
  limit?: number
}

/** Empty-query default list: recent picks first, then canvas order. */
export function listDefaultEntries(
  entries: NodeSearchEntry[],
  options: NodeSearchDefaultOptions
): NodeSearchDefaultEntry[] {
  const { recentIds, kinds = 'all', limit = 50 } = options
  const filtered =
    kinds === 'all'
      ? [...entries]
      : entries.filter((entry) => kinds.includes(entry.kind))
  const recentRank = new Map(recentIds.map((id, index) => [id, index]))
  const recent = filtered
    .filter((entry) => recentRank.has(entry.node.id))
    .sort(
      (a, b) =>
        (recentRank.get(a.node.id) ?? 0) - (recentRank.get(b.node.id) ?? 0)
    )
  const rest = filtered
    .filter((entry) => !recentRank.has(entry.node.id))
    .sort((a, b) => a.order - b.order)
  const merged = [
    ...recent.map((entry) => ({ entry, recent: true })),
    ...rest.map((entry) => ({ entry, recent: false }))
  ]
  return limit > 0 ? merged.slice(0, limit) : merged
}
