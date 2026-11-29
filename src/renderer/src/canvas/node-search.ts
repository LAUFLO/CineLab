import { NODE_META, type CanvasNodeKind } from '@shared/canvas-schema'
import { VIDEO_OPERATIONS } from '@shared/operation-schema'
import {
  isGroupNode,
  nodeOutputs,
  type CanvasNode
} from '../stores/canvas-model'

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

  pushField(fields, 'title', '标题', node.data.title)
  pushField(fields, 'type', '类型', kindLabel)
  pushField(fields, 'id', '节点 ID', node.id)

  if (node.type === 'cine') {
    pushField(fields, 'text', '正文', node.data.text)
    pushField(fields, 'prompt', '提示词', node.data.prompt)
    pushField(fields, 'model', '模型', node.data.modelKey)
    pushField(fields, 'source', '来源素材', node.data.sourceName)
    pushField(fields, 'output', '输出文件', outputNames(node))
  } else if (node.type === 'video-op') {
    const operation = VIDEO_OPERATIONS.find(
      (item) => item.id === node.data.operation
    )
    pushField(fields, 'operation', '视频操作', operation?.label)
    pushField(fields, 'prompt', '提示词', node.data.prompt)
    pushField(fields, 'model', '模型', node.data.modelKey)
  } else if (node.type === 'film' || node.type === 'studio') {
    pushField(fields, 'output', '输出文件', outputNames(node))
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
    const kindLabel = group ? '分组' : NODE_META[node.data.kind].label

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

function fieldScore(
  field: NodeSearchFieldValue,
  query: string,
  tokens: string[]
): number {
  const text = field.text.toLocaleLowerCase()
  if (!tokens.every((token) => text.includes(token))) return -1
  if (text === query) return field.weight + 600
  if (text.startsWith(query)) return field.weight + 400
  return field.weight + 100
}

function buildSnippet(
  text: string,
  tokens: string[]
): {
  snippet: string
  ranges: NodeSearchRange[]
} {
  const lower = text.toLocaleLowerCase()
  let first = -1
  for (const token of tokens) {
    const index = lower.indexOf(token)
    if (index >= 0 && (first < 0 || index < first)) first = index
  }

  if (first < 0) {
    return { snippet: text.slice(0, 80), ranges: [] }
  }

  const start = Math.max(0, first - 24)
  const end = Math.min(
    text.length,
    first + Math.max(48, (tokens[0]?.length ?? 1) + 48)
  )
  const prefix = start > 0 ? '…' : ''
  const suffix = end < text.length ? '…' : ''
  const snippet = `${prefix}${text.slice(start, end)}${suffix}`
  const lowerSnippet = snippet.toLocaleLowerCase()
  const ranges: NodeSearchRange[] = []

  for (const token of tokens) {
    let from = 0
    while (from < lowerSnippet.length) {
      const index = lowerSnippet.indexOf(token, from)
      if (index < 0) break
      ranges.push({ start: index, end: index + token.length })
      from = index + Math.max(1, token.length)
    }
  }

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

  return { snippet, ranges: merged }
}

export function searchNodeEntries(
  entries: NodeSearchEntry[],
  options: CanvasNodeSearchOptions
): NodeSearchMatch[] {
  const query = options.query.trim().toLocaleLowerCase()
  if (!query) return []

  const tokens = [...new Set(query.split(/\s+/).filter(Boolean))]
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
    let bestScore = -1

    for (const field of entry.fields) {
      const score = fieldScore(field, query, tokens)
      if (score > bestScore) {
        bestScore = score
        bestField = field
      }
    }

    if (!bestField || bestScore < 0) continue

    const { snippet, ranges } = buildSnippet(bestField.text, tokens)
    matches.push({
      entry,
      field: bestField.field,
      label: bestField.label,
      score: bestScore,
      snippet,
      ranges
    })
  }

  matches.sort((a, b) => b.score - a.score || a.entry.order - b.entry.order)

  return limit > 0 ? matches.slice(0, limit) : matches
}

export function searchCanvasNodes(
  nodes: CanvasNode[],
  options: CanvasNodeSearchOptions
): NodeSearchMatch[] {
  return searchNodeEntries(buildNodeSearchIndex(nodes), options)
}
