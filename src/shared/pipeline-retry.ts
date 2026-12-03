import type { PipelineChange, PipelinePlan } from './pipeline-schema'

export interface PipelineNodeMetaSource {
  data?: {
    pipelinePlan?: {
      planId?: string
      changeId?: string
    }
    pipelineEdgeChanges?: string[]
    [key: string]: unknown
  }
}

/** 收集某个计划已经落地过的 changeId；group/stage/video/image 都算。 */
export function existingPipelineChangeIds(
  nodes: PipelinePlanNodeSourceList,
  planId: string
): Set<string> {
  const ids = new Set<string>()
  for (const node of nodes) {
    const meta = node.data?.pipelinePlan
    if (meta?.planId === planId && meta.changeId) ids.add(meta.changeId)
    const edgeIds = node.data?.pipelineEdgeChanges
    if (Array.isArray(edgeIds)) {
      for (const id of edgeIds) {
        if (typeof id === 'string' && id.startsWith(`${planId}:`)) {
          ids.add(id.slice(planId.length + 1))
        }
      }
    }
  }
  return ids
}

/** 收集画布上所有计划已落地的 changeId（忽略 planId），用于重跑布局时保留节点。 */
export function allPipelineChangeIds(
  nodes: PipelinePlanNodeSourceList
): Set<string> {
  const ids = new Set<string>()
  for (const node of nodes) {
    const changeId = node.data?.pipelinePlan?.changeId
    if (changeId) ids.add(changeId)
    const edgeIds = node.data?.pipelineEdgeChanges
    if (!Array.isArray(edgeIds)) continue
    for (const id of edgeIds) {
      if (typeof id !== 'string') continue
      const separator = id.indexOf(':')
      if (separator > 0) ids.add(id.slice(separator + 1))
    }
  }
  return ids
}

export type PipelinePlanNodeSourceList = PipelineNodeMetaSource[]

/** 从指定 change 开始，过滤掉已经创建过的 change。 */
export function changesForRetry(
  plan: PipelinePlan,
  existingChangeIds: ReadonlySet<string>,
  fromChangeId?: string
): PipelineChange[] {
  const startIndex = fromChangeId
    ? plan.changes.findIndex((change) => change.id === fromChangeId)
    : 0
  return plan.changes
    .slice(startIndex >= 0 ? startIndex : 0)
    .filter((change) => !existingChangeIds.has(change.id))
}
