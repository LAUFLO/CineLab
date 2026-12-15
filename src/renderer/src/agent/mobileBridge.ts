import { applyCanvasBatch, type CanvasCommand, type CanvasCommandNode } from '@shared/canvas-commands'
import type { MobileCanvasPush } from '@shared/mobile-schema'
import { useCanvasStore, type CanvasNode } from '../stores/canvas'
import { useProjectStore } from '../stores/project'
import { executeNodeOperation, listNodeOperations } from '../canvas/nodes/node-operation-runner'
import { operationsForKind } from '../canvas/nodes/node-operations'
import type { NodeKind } from '@shared/canvas-schema'

let initialized = false
let pushTimer: ReturnType<typeof setTimeout> | null = null
let lastPushedNodes: unknown = null
let lastPushedEdges: unknown = null

function relativeMediaPath(value: unknown): string | null {
  if (typeof value !== 'string' || !value) return null
  const meta = /((?:assets|exports)[/].+)$/.exec(value.replace(/\\/g, '/'))
  return meta ? meta[1] : null
}

function buildPush(): MobileCanvasPush {
  const state = useCanvasStore.getState()
  const operationsByNode: Record<string, string[]> = {}
  const nodes = state.nodes.map((node) => {
    if (node.type === 'cine') {
      try {
        operationsByNode[node.id] =
          listNodeOperations(node.id)?.operations
            .filter((op) => op.implemented)
            .map((op) => op.id) ?? []
      } catch {
        operationsByNode[node.id] = []
      }
    }
    const data = node.data as Record<string, unknown>
    const outputUrl = relativeMediaPath(data.outputUrl)
    const outputs = Array.isArray(data.outputs)
      ? (data.outputs as Array<Record<string, unknown>>).map((output) => ({
          ...output,
          path: relativeMediaPath(output.path) ?? output.path,
          url: relativeMediaPath(output.url) ?? output.url
        }))
      : data.outputs
    return {
      ...node,
      data: { ...data, ...(outputUrl ? { outputUrl } : {}), outputs }
    }
  })
  return {
    canvasId: useProjectStore.getState().canvasId,
    viewport: state.viewport ?? null,
    theme: document.documentElement.dataset.theme === 'light' ? 'light' : 'dark',
    operationsByNode,
    nodes: nodes as unknown as CanvasCommandNode[],
    edges: state.edges,
    projectName: useProjectStore.getState().name ?? null,
    updatedAt: Date.now()
  }
}

function schedulePush(): void {
  if (pushTimer) clearTimeout(pushTimer)
  pushTimer = setTimeout(() => {
    pushTimer = null
    try {
      const state = useCanvasStore.getState()
      if (state.nodes === lastPushedNodes && state.edges === lastPushedEdges) return
      const rawPush = buildPush()
      // 真实节点数据可能含不可克隆字段（函数/循环引用），JSON 往返净化后再发送；
      // 发送成功才更新基线，失败下次变更会重试
      const push = JSON.parse(JSON.stringify(rawPush)) as MobileCanvasPush
      window.api.mobile.sendCanvasState(push)
      lastPushedNodes = state.nodes
      lastPushedEdges = state.edges
      console.info('[mobileBridge] push', push.nodes.length, 'nodes')
    } catch (error) {
      console.error('[mobileBridge] push failed', error)
    }
  }, 300)
}

function applyRemoteCommands(commands: CanvasCommand[]): void {
  const state = useCanvasStore.getState()
  const result = applyCanvasBatch(
    {
      nodes: state.nodes as unknown as CanvasCommandNode[],
      edges: state.edges
    },
    commands
  )
  if (result.warnings.length > 0) {
    console.warn('[mobileBridge] 远程命令警告:', result.warnings)
  }
  useCanvasStore.setState({
    nodes: result.nodes as unknown as CanvasNode[],
    edges: result.edges
  })
  schedulePush()
}

async function runRemoteOperation(nodeId: string, operationId?: string): Promise<void> {
  const node = useCanvasStore.getState().nodes.find((item) => item.id === nodeId)
  if (!node || node.type !== 'cine') return
  const kind = (node.data as { kind?: unknown }).kind
  if (typeof kind !== 'string') return
  const operations = operationsForKind(kind as NodeKind)
  const op =
    operations.find((entry) => entry.id === operationId) ??
    operations.find((entry) => entry.implemented)
  if (!op) return
  await executeNodeOperation({ nodeId, operationId: op.id })
}

function selectRemoteNodes(nodeIds: string[]): void {
  const selected = new Set(nodeIds)
  useCanvasStore.setState((state) => ({
    nodes: state.nodes.map((node) => ({ ...node, selected: selected.has(node.id) }))
  }))
  schedulePush()
}

/** 远程桥初始化：接收主进程转发的手机命令，推送画布状态供手机端同步 */
export function initMobileBridge(): void {
  if (initialized) return
  initialized = true
  window.api.mobile.onOpenProjectRequest((path) => {
    void window.api.project.open(path).catch(() => undefined)
  })
  window.api.mobile.onSwitchCanvasRequest((canvasId) => {
    void useProjectStore.getState().switchCanvas(canvasId).catch(() => undefined)
  })
  window.api.mobile.onCanvasCommand((commands) => {
    applyRemoteCommands(commands)
  })
  window.api.mobile.onRunOperation((payload) => {
    void runRemoteOperation(payload.nodeId, payload.operationId)
  })
  window.api.mobile.onSelectNodes((nodeIds) => {
    selectRemoteNodes(nodeIds)
  })
  useCanvasStore.subscribe(() => {
    schedulePush()
  })
  schedulePush()
}