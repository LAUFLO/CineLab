import {
  isGroupNode,
  isStudioNode,
  useCanvasStore,
  type CanvasNode
} from '../stores/canvas'
import { useUIStore } from '../stores/ui'
import i18n from '../i18n'

const cm = i18n.getFixedT(null, 'canvas-menu') as unknown as (
  key: string,
  options?: Record<string, unknown>
) => string

interface DeleteTarget {
  ids: Set<string>
  nodes: CanvasNode[]
}

/** 选中项 + 分组子节点，保证嵌套节点也能被识别 */
export function collectDeleteTarget(nodes: CanvasNode[]): DeleteTarget {
  const selected = nodes.filter((node) => node.selected)
  const ids = new Set(selected.map((node) => node.id))

  for (const group of selected.filter(isGroupNode)) {
    for (const child of nodes.filter((node) => node.parentId === group.id)) {
      ids.add(child.id)
    }
  }

  // 框选时分组框通常不会被直接选中：如果组内子节点全部在删除范围内，
  // 把分组本身也加入，避免删完子节点后留下空组框。
  const groups = nodes.filter(isGroupNode)
  let changed = true
  while (changed) {
    changed = false
    for (const group of groups) {
      if (ids.has(group.id)) continue
      const children = nodes.filter((node) => node.parentId === group.id)
      if (
        children.length > 0 &&
        children.every((child) => ids.has(child.id))
      ) {
        ids.add(group.id)
        changed = true
      }
    }
  }

  return { ids, nodes: nodes.filter((node) => ids.has(node.id)) }
}

/** 删除剪辑室节点后立即清理时间线文件；失败只提示，不回滚节点删除。 */
function removeStudioTimelines(nodes: CanvasNode[]): void {
  for (const node of nodes) {
    if (!isStudioNode(node)) continue
    const timelineId = node.data.timelineId
    if (!timelineId) continue
    void window.api.timeline
      .delete(timelineId)
      .catch(() =>
        useUIStore
          .getState()
          .showToast(cm('deleteActions.timelineCleanupFailed'), 'error')
      )
  }
}

/**
 * 统一删除入口：
 * - 剪辑室有成片：二选（取消 / 一起删除 / 保留成片为视频节点）
 * - 分组：组及子节点一起删除
 */
export function requestDeleteSelection(): void {
  const state = useCanvasStore.getState()
  const target = collectDeleteTarget(state.nodes)
  if (target.ids.size === 0) return

  const studios = target.nodes.filter(isStudioNode)
  const withOutputs = studios.filter(
    (studio) => (studio.data.outputs?.length ?? 0) > 0
  )
  const hasStudio = studios.length > 0

  const requestConfirm = useUIStore.getState().requestConfirm
  const showToast = useUIStore.getState().showToast

  if (withOutputs.length > 0) {
    requestConfirm({
      title: cm('deleteActions.studioTitle'),
      message: cm('deleteActions.studioMessage', { count: studios.length }),
      confirmLabel: cm('deleteActions.keepOutput'),
      onConfirm: () => {
        const current = useCanvasStore.getState()
        const next = collectDeleteTarget(current.nodes)

        for (const studio of withOutputs) {
          current.detachStudioOutput(studio.id)
        }

        current.removeNodesByIds([...next.ids])
        removeStudioTimelines(next.nodes)
        showToast(cm('deleteActions.studioDeleted', { count: next.ids.size }))
      },
      secondaryLabel: cm('deleteActions.deleteTogether'),
      secondaryDanger: true,
      onSecondary: () => {
        const current = useCanvasStore.getState()
        const next = collectDeleteTarget(current.nodes)
        current.removeNodesByIds([...next.ids])
        removeStudioTimelines(next.nodes)
        showToast(cm('deleteActions.deleted', { count: next.ids.size }))
      }
    })
    return
  }

  const groupHint = target.nodes.some(isGroupNode)
    ? cm('deleteActions.groupHint')
    : ''
  const timelineHint = hasStudio
    ? cm('deleteActions.timelineHint')
    : cm('deleteActions.irreversibleHint')

  requestConfirm({
    title: target.nodes.some(isGroupNode)
      ? cm('deleteActions.groupTitle')
      : cm('deleteActions.nodeTitle'),
    message: cm('deleteActions.message', {
      count: target.ids.size,
      groupHint,
      timelineHint
    }),
    confirmLabel: cm('deleteActions.confirm'),
    danger: true,
    onConfirm: () => {
      const current = useCanvasStore.getState()
      const next = collectDeleteTarget(current.nodes)
      const count = current.removeNodesByIds([...next.ids])
      removeStudioTimelines(next.nodes)
      showToast(cm('deleteActions.deleted', { count }))
    }
  })
}
