import type { TimelineDoc } from '@shared/timeline-schema'
import { nodeOutputs, type CanvasNode } from '../stores/canvas'
import type { ClipReferenceIssue } from '../stores/timeline'

export type ClipReferenceIssues = Record<string, ClipReferenceIssue>
export type StudioReferences = Record<string, string | string[]>

/** 兼容旧项目字符串引用与新数组引用 */
export function referenceOutputIds(value: string | string[] | undefined): string[] {
  if (!value) return []
  return Array.isArray(value) ? value : [value]
}

/** 分析时间线片段的画布引用与文件存在性 */
export async function analyzeClipReferences(
  doc: TimelineDoc,
  nodes: CanvasNode[],
  nodeMapInput?: Map<string, CanvasNode>
): Promise<ClipReferenceIssues> {
  const issues: ClipReferenceIssues = {}
  const nodeMap =
    nodeMapInput ?? new Map(nodes.map((node) => [node.id, node]))

  const entries = new Map<
    string,
    { path: string; scope: 'project' | 'global' }
  >()
  for (const clip of doc.clips) {
    if (!clip.media) continue
    const key = `${clip.media.scope}:${clip.media.path}`
    entries.set(key, { path: clip.media.path, scope: clip.media.scope })
  }

  const keys = [...entries.keys()]
  const results =
    keys.length > 0
      ? await window.api.media.existsMany([...entries.values()])
      : []
  const existsMap = new Map(keys.map((key, index) => [key, results[index]]))

  const outputCache = new Map<string, ReturnType<typeof nodeOutputs>>()
  for (const clip of doc.clips) {
    if (!clip.media) continue
    const media = clip.media
    const issue: ClipReferenceIssue = {}

    if (media.nodeId) {
      const node = nodeMap.get(media.nodeId)
      if (!node || (node.type !== 'cine' && node.type !== 'film')) {
        issue.missing = true
      } else {
        let outputs = outputCache.get(node.id)
        if (!outputs) {
          outputs = nodeOutputs(node)
          outputCache.set(node.id, outputs)
        }
        const referenced = outputs.find(
          (output) => output.id === media.outputId
        )
        if (!referenced) {
          issue.missing = true
        } else {
          const latest = outputs[0]
          if (
            latest &&
            (latest.id !== referenced.id || latest.path !== referenced.path)
          ) {
            issue.updateAvailable = true
          }
        }
      }
    }

    if (!existsMap.get(`${media.scope}:${media.path}`)) {
      issue.missing = true
    }

    if (issue.missing || issue.updateAvailable) {
      issues[clip.id] = issue
    }
  }

  return issues
}

/** 时间线引用的画布节点 → 所有引用 outputId（同节点多版本不再互相覆盖） */
export function referencesFromDoc(doc: TimelineDoc): Record<string, string[]> {
  const sets = new Map<string, Set<string>>()
  for (const clip of doc.clips) {
    if (!clip.media?.nodeId || !clip.media.outputId) continue
    const existing = sets.get(clip.media.nodeId) ?? new Set<string>()
    existing.add(clip.media.outputId)
    sets.set(clip.media.nodeId, existing)
  }
  const references: Record<string, string[]> = {}
  for (const [nodeId, set] of sets) {
    references[nodeId] = [...set].sort()
  }
  return references
}

/** 上游输出签名：节点当前最新 output 与所有引用 output 的组合（兼容旧字符串） */
export function upstreamSignature(
  references: StudioReferences | undefined,
  nodes: CanvasNode[]
): string {
  if (!references) return ''
  const nodeMap = new Map(nodes.map((node) => [node.id, node]))

  return Object.keys(references)
    .sort((a, b) => a.localeCompare(b))
    .map((nodeId) => {
      const node = nodeMap.get(nodeId)
      const latest =
        node && (node.type === 'cine' || node.type === 'film')
          ? nodeOutputs(node)[0]
          : undefined
      const outputIds = [...new Set(referenceOutputIds(references[nodeId]))].sort()
      return `${nodeId}:${outputIds.join(',')}:${latest?.id ?? 'missing'}:${
        latest?.path ?? ''
      }`
    })
    .join('|')
}
