import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Background,
  Handle,
  Position,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  type Edge,
  type Node,
  type NodeChange,
  type NodeProps,
  type OnConnect
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import type { CanvasCommand } from '@shared/canvas-commands'
import { NODE_META } from '@shared/canvas-schema'
import type { MobileCanvasPush, MobileModelOption } from '@shared/mobile-schema'
import { mobileApi } from './api'

export interface MobileCanvasProps {
  state: MobileCanvasPush | null
  selectedNodeId: string | null
  onSelect: (nodeId: string | null) => void
  onSendCommands: (commands: CanvasCommand[]) => Promise<void>
  onRun: (nodeId: string, operationId?: string) => Promise<void>
}

type PushNode = MobileCanvasPush['nodes'][number]

function nodeKindOf(node: PushNode): string {
  if (node.type === 'cine') {
    const kind = (node.data as { kind?: unknown }).kind
    return typeof kind === 'string' ? kind : 'image'
  }
  return node.type
}

function nodeSizeOf(node: PushNode): { width: number; height: number } {
  const meta = NODE_META as Record<string, { width: number; height: number } | undefined>
  const sized = node as unknown as { width?: number; height?: number }
  if (typeof sized.width === 'number' && typeof sized.height === 'number') {
    return { width: sized.width, height: sized.height }
  }
  return meta[nodeKindOf(node)] ?? meta[node.type] ?? { width: 320, height: 200 }
}

function nodeTitleOf(node: PushNode): string {
  const title = (node.data as { title?: unknown }).title
  return typeof title === 'string' && title.trim() ? title : node.id
}

function statusColor(node: PushNode): string {
  const status = (node.data as { status?: unknown }).status
  if (status === 'running' || status === 'generating') return 'var(--warning)'
  if (status === 'error' || status === 'failed') return 'var(--danger)'
  if (status === 'done' || status === 'success' || status === 'completed') return 'var(--success)'
  return 'var(--text-3)'
}

function mediaSrcOf(node: PushNode): string | null {
  const data = node.data as {
    outputUrl?: unknown
    outputs?: unknown
    selectedOutputId?: unknown
  }
  let rel: string | null = null
  if (typeof data.outputUrl === 'string' && data.outputUrl) {
    rel = data.outputUrl
  } else if (Array.isArray(data.outputs) && data.outputs.length > 0) {
    const outputs = data.outputs as Array<{
      id?: unknown
      path?: unknown
      url?: unknown
    }>
    const picked =
      outputs.find(
        (output) =>
          typeof data.selectedOutputId === 'string' &&
          output.id === data.selectedOutputId
      ) ?? outputs[0]
    const candidate =
      typeof picked?.path === 'string'
        ? picked.path
        : typeof picked?.url === 'string'
          ? picked.url
          : null
    rel = candidate
  }
  return rel ? `/api/media/${encodeURIComponent(rel)}` : null
}

function NodeCard({ data, selected }: NodeProps) {
  const [playing, setPlaying] = useState(false)
  const typed = data as unknown as {
    title: string
    kindLabel: string
    statusColor: string
    mediaKind: string
    mediaSrc: string | null
    textPreview: string
  }
  return (
    <div className="cm-node-card" data-selected={selected || undefined}>
      <Handle type="target" position={Position.Left} />
      <div className="cm-node-header">
        <span className="cm-node-status" style={{ background: typed.statusColor }} />
        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{typed.title}</span>
        <span style={{ color: 'var(--text-3)', fontWeight: 400 }}>{typed.kindLabel}</span>
      </div>
      {typed.mediaKind === 'image' && typed.mediaSrc ? (
        <div className="cm-node-media">
          <img alt={typed.title} loading="lazy" src={`${typed.mediaSrc}/file`} />
        </div>
      ) : null}
      {typed.mediaKind === 'video' && typed.mediaSrc ? (
        <div className="cm-node-media">
          {playing ? (
            <video
              controls
              playsInline
              autoPlay
              preload="metadata"
              src={`${typed.mediaSrc}/preview?transcode=1`}
            />
          ) : (
            <img
              alt={typed.title}
              loading="lazy"
              src={`${typed.mediaSrc}/thumb`}
              onClick={() => setPlaying(true)}
              style={{ cursor: 'pointer' }}
            />
          )}
        </div>
      ) : null}
      {typed.mediaKind === 'text' ? (
        <div className="cm-node-text">{typed.textPreview || '（空）'}</div>
      ) : null}
      <Handle type="source" position={Position.Right} />
    </div>
  )
}

const nodeTypes = {
  cine: NodeCard,
  studio: NodeCard,
  stage: NodeCard,
  film: NodeCard,
  'video-op': NodeCard,
  group: NodeCard
}

const ADD_KINDS: Array<{ kind: string; label: string }> = [
  { kind: 'text', label: '文本节点' },
  { kind: 'image', label: '图片节点' },
  { kind: 'video', label: '视频节点' },
  { kind: 'audio', label: '音频节点' }
]

function beautifyOp(opId: string): string {
  return opId
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[-_]+/g, ' ')
    .trim()
}

function CanvasInner({ state, selectedNodeId, onSelect, onSendCommands, onRun }: MobileCanvasProps) {
  const flow = useReactFlow()
  const viewportAppliedRef = useRef(false)
  const moveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const pendingMovesRef = useRef<Map<string, { x: number; y: number }>>(new Map())
  const [addMenuOpen, setAddMenuOpen] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)
  const [keyword, setKeyword] = useState('')
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [titleDraft, setTitleDraft] = useState('')
  const [promptDraft, setPromptDraft] = useState('')
  const [paramsDraft, setParamsDraft] = useState('')
  const [models, setModels] = useState<MobileModelOption[]>([])
  const [modelKey, setModelKey] = useState('')
  const [drawerError, setDrawerError] = useState<string | null>(null)
  const [drawerBusy, setDrawerBusy] = useState(false)

  // 首次到达时按桌面视口还原视角（之后由用户手势控制）
  useEffect(() => {
    if (state?.viewport && !viewportAppliedRef.current) {
      viewportAppliedRef.current = true
      flow.setViewport(state.viewport, { duration: 0 })
    }
  }, [state?.viewport, flow])

  const nodes = useMemo<Node[]>(() => {
    if (!state) return []
    return state.nodes.map((node) => {
      const size = nodeSizeOf(node)
      const kindLabel = nodeKindOf(node)
      const data = node.data as Record<string, unknown>
      return {
        id: node.id,
        type: node.type,
        position: node.position,
        parentId: (node as { parentId?: string }).parentId,
        width: size.width,
        height: size.height,
        selected: node.id === selectedNodeId,
        data: {
          title: nodeTitleOf(node),
          kindLabel,
          statusColor: statusColor(node),
          mediaKind: kindLabel,
          mediaSrc: mediaSrcOf(node),
          textPreview:
            typeof data.text === 'string'
              ? String(data.text).slice(0, 240)
              : typeof data.prompt === 'string'
                ? String(data.prompt).slice(0, 240)
                : ''
        }
      } as Node
    })
  }, [state, selectedNodeId])

  const edges = useMemo<Edge[]>(() => (state?.edges ?? []) as Edge[], [state])
  const selectedNode = state?.nodes.find((node) => node.id === selectedNodeId) ?? null
  const selectedOps = selectedNodeId && state
    ? (state.operationsByNode?.[selectedNodeId] ?? [])
    : []

  useEffect(() => {
    if (!selectedNode) {
      setDrawerOpen(false)
      return
    }
    const data = selectedNode.data as {
      title?: unknown
      prompt?: unknown
      params?: unknown
      modelKey?: unknown
    }
    setTitleDraft(typeof data.title === 'string' ? data.title : '')
    setPromptDraft(typeof data.prompt === 'string' ? data.prompt : '')
    setParamsDraft(
      data.params && typeof data.params === 'object'
        ? JSON.stringify(data.params, null, 2)
        : ''
    )
    setModelKey(typeof data.modelKey === 'string' ? data.modelKey : '')
  }, [selectedNodeId]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!drawerOpen) return
    let alive = true
    void mobileApi
      .fetchJson<MobileModelOption[]>('/api/media-models')
      .then((list) => {
        if (alive) setModels(Array.isArray(list) ? list : [])
      })
      .catch(() => undefined)
    return () => {
      alive = false
    }
  }, [drawerOpen])

  const flushMoves = useCallback(() => {
    const pending = pendingMovesRef.current
    if (pending.size === 0) return
    const commands: CanvasCommand[] = [...pending.entries()].map(([nodeId, position]) => ({
      type: 'moveNode',
      nodeId,
      position
    }))
    pending.clear()
    void onSendCommands(commands).catch(() => undefined)
  }, [onSendCommands])

  const handleNodesChange = useCallback(
    (changes: NodeChange[]) => {
      let dirty = false
      for (const change of changes) {
        if (change.type === 'position' && change.position && !change.dragging) {
          pendingMovesRef.current.set(change.id, change.position)
          dirty = true
        }
        if (change.type === 'remove') {
          void onSendCommands([{ type: 'removeNode', nodeId: change.id }]).catch(
            () => undefined
          )
        }
      }
      if (dirty) {
        if (moveTimerRef.current) clearTimeout(moveTimerRef.current)
        moveTimerRef.current = setTimeout(flushMoves, 300)
      }
    },
    [flushMoves, onSendCommands]
  )

  const handleConnect: OnConnect = useCallback(
    (connection) => {
      if (!connection.source || !connection.target) return
      void onSendCommands([
        {
          type: 'connect',
          edge: {
            id: `e-${connection.source}-${connection.target}-${Date.now()}`,
            source: connection.source,
            target: connection.target,
            sourceHandle: connection.sourceHandle ?? undefined,
            targetHandle: connection.targetHandle ?? undefined
          }
        }
      ]).catch(() => undefined)
    },
    [onSendCommands]
  )

  const handleAddKind = useCallback(
    (kind: string) => {
      setAddMenuOpen(false)
      const center = flow.screenToFlowPosition({
        x: window.innerWidth / 2,
        y: window.innerHeight / 2
      })
      const id = `${kind}-${Date.now()}`
      void onSendCommands([
        {
          type: 'addNode',
          node: {
            id,
            type: 'cine',
            position: center,
            data: { kind, title: '新节点', status: 'idle' }
          } as never
        }
      ]).catch(() => undefined)
    },
    [flow, onSendCommands]
  )

  const handleSaveAndRun = useCallback(async () => {
    if (!selectedNode) return
    setDrawerBusy(true)
    setDrawerError(null)
    try {
      let parsed: Record<string, unknown> = {}
      if (paramsDraft.trim()) {
        try {
          parsed = JSON.parse(paramsDraft) as Record<string, unknown>
        } catch {
          throw new Error('参数 JSON 格式不正确')
        }
      }
      await onSendCommands([
        { type: 'updateTitle', nodeId: selectedNode.id, title: titleDraft },
        { type: 'updatePrompt', nodeId: selectedNode.id, prompt: promptDraft },
        {
          type: 'updateNodeData',
          nodeId: selectedNode.id,
          data: { params: parsed, ...(modelKey ? { modelKey } : {}) }
        }
      ])
      await onRun(selectedNode.id)
    } catch (error) {
      setDrawerError(error instanceof Error ? error.message : String(error))
    } finally {
      setDrawerBusy(false)
    }
  }, [selectedNode, titleDraft, promptDraft, paramsDraft, modelKey, onSendCommands, onRun])

  const searchResults = useMemo(() => {
    if (!state || !keyword.trim()) return []
    const kw = keyword.trim().toLowerCase()
    return state.nodes
      .filter((node) => nodeTitleOf(node).toLowerCase().includes(kw))
      .slice(0, 30)
  }, [state, keyword])

  const handleSearchPick = useCallback(
    (node: PushNode) => {
      onSelect(node.id)
      setSearchOpen(false)
      flow.setCenter(node.position.x, node.position.y, { zoom: 1, duration: 300 })
    },
    [flow, onSelect]
  )

  useEffect(() => {
    return () => {
      if (moveTimerRef.current) clearTimeout(moveTimerRef.current)
    }
  }, [])

  if (!state) {
    return (
      <div style={{ padding: 24, color: 'var(--text-2)' }}>
        正在同步桌面端画布…若长时间无内容，请确认桌面端已打开项目。
      </div>
    )
  }

  const kindModels = selectedNode
    ? models.filter((m) => !m.kind || m.kind === nodeKindOf(selectedNode) || m.kind === 'image')
    : models

  return (
    <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', position: 'relative' }}>
      <div style={{ flex: 1, minHeight: 0, position: 'relative' }}>
        <ReactFlow
          nodes={nodes}
          edges={edges}
          nodeTypes={nodeTypes}
          onNodesChange={handleNodesChange}
          onConnect={handleConnect}
          onNodeClick={(_event, node) => onSelect(node.id)}
          onPaneClick={() => onSelect(null)}
          minZoom={0.05}
          maxZoom={2.5}
          proOptions={{ hideAttribution: true }}
        >
          <Background />
        </ReactFlow>

        {addMenuOpen ? (
          <div className="cm-menu">
            {ADD_KINDS.map((item) => (
              <button key={item.kind} type="button" onClick={() => handleAddKind(item.kind)}>
                {item.label}
              </button>
            ))}
          </div>
        ) : null}

        {searchOpen ? (
          <div
            style={{
              position: 'absolute',
              top: 12,
              left: 12,
              right: 12,
              zIndex: 302,
              background: 'var(--surface-raised)',
              border: '1px solid var(--border)',
              borderRadius: 12,
              boxShadow: 'var(--shadow-float)',
              padding: 10,
              display: 'flex',
              flexDirection: 'column',
              gap: 8
            }}
          >
            <input
              className="cm-input"
              placeholder="搜索节点标题"
              value={keyword}
              onChange={(event) => setKeyword(event.target.value)}
            />
            <div style={{ maxHeight: 220, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 4 }}>
              {searchResults.map((node) => (
                <button
                  key={node.id}
                  type="button"
                  onClick={() => handleSearchPick(node)}
                  style={{
                    textAlign: 'left',
                    background: 'var(--surface)',
                    color: 'var(--text-1)',
                    border: '1px solid var(--border)',
                    borderRadius: 8,
                    padding: '8px 10px',
                    font: 'inherit',
                    fontSize: 13
                  }}
                >
                  {nodeTitleOf(node)}
                </button>
              ))}
            </div>
          </div>
        ) : null}

        {selectedNode && selectedOps.length > 0 ? (
          <div className="cm-opbar">
            {selectedOps.map((opId) => (
              <button
                key={opId}
                type="button"
                onClick={() => void onRun(selectedNode.id, opId).catch(() => undefined)}
              >
                {beautifyOp(opId)}
              </button>
            ))}
          </div>
        ) : null}

        <div className="cm-bottombar">
          <button
            type="button"
            data-primary="true"
            aria-label="添加节点"
            onClick={() => setAddMenuOpen((v) => !v)}
          >
            +
          </button>
          <button
            type="button"
            aria-label="搜索节点"
            onClick={() => setSearchOpen((v) => !v)}
          >
            搜索
          </button>
          <button
            type="button"
            aria-label="节点参数"
            disabled={!selectedNode}
            onClick={() => setDrawerOpen((v) => !v)}
          >
            参数
          </button>
        </div>
      </div>

      {drawerOpen && selectedNode ? (
        <div className="cm-drawer">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <strong style={{ fontSize: 14 }}>{nodeTitleOf(selectedNode)}</strong>
            <button type="button" className="cm-btn" onClick={() => setDrawerOpen(false)}>
              收起
            </button>
          </div>
          <label style={{ fontSize: 13, color: 'var(--text-2)' }}>
            标题
            <input
              className="cm-input"
              style={{ marginTop: 4 }}
              value={titleDraft}
              onChange={(event) => setTitleDraft(event.target.value)}
            />
          </label>
          <label style={{ fontSize: 13, color: 'var(--text-2)' }}>
            提示词
            <textarea
              className="cm-input"
              style={{ marginTop: 4 }}
              rows={3}
              value={promptDraft}
              onChange={(event) => setPromptDraft(event.target.value)}
            />
          </label>
          {kindModels.length > 0 ? (
            <label style={{ fontSize: 13, color: 'var(--text-2)' }}>
              模型
              <select
                className="cm-input"
                style={{ marginTop: 4 }}
                value={modelKey}
                onChange={(event) => setModelKey(event.target.value)}
              >
                <option value="">（节点已存模型）</option>
                {kindModels.map((model) => (
                  <option key={model.key} value={model.key}>
                    {model.label}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          <label style={{ fontSize: 13, color: 'var(--text-2)' }}>
            参数（JSON）
            <textarea
              className="cm-input"
              style={{ marginTop: 4, fontFamily: 'ui-monospace, monospace' }}
              rows={4}
              value={paramsDraft}
              onChange={(event) => setParamsDraft(event.target.value)}
            />
          </label>
          {drawerError ? (
            <p style={{ color: 'var(--danger)', fontSize: 13, margin: 0 }}>{drawerError}</p>
          ) : null}
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="cm-btn cm-btn-primary"
              disabled={drawerBusy}
              onClick={() => void handleSaveAndRun()}
            >
              保存并生成
            </button>
            <button
              type="button"
              className="cm-btn cm-btn-danger"
              disabled={drawerBusy}
              onClick={() =>
                void onSendCommands([{ type: 'removeNode', nodeId: selectedNode.id }]).catch(
                  () => undefined
                )
              }
            >
              删除节点
            </button>
          </div>
        </div>
      ) : null}
    </div>
  )
}

export function MobileCanvas(props: MobileCanvasProps) {
  return (
    <ReactFlowProvider>
      <CanvasInner {...props} />
    </ReactFlowProvider>
  )
}

export function mobileNodeTitle(node: PushNode): string {
  return nodeTitleOf(node)
}

