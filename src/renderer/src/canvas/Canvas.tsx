import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties
} from 'react'
import { useTranslation } from 'react-i18next'
import {
  Background,
  BackgroundVariant,
  ConnectionMode,
  MiniMap,
  ReactFlow,
  ReactFlowProvider,
  SelectionMode,
  useReactFlow,
  type Edge,
  type FinalConnectionState
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import {
  NODE_META,
  TITLE_HEIGHT,
  mediaFrameNodeSize,
  mediaFramePixels,
  type NodeKind
} from '@shared/canvas-schema'
import { Icon } from '../components/Icon'
import { isGroupNode, nodeSize, useCanvasStore, type CanvasNode } from '../stores/canvas'
import { activeStageNodeId } from '../stage/stage-active'
import { useUIStore } from '../stores/ui'
import { usePreferencesStore } from '../stores/preferences'
import { studioOpen } from '../studio/scope'
import { shortcutMatches } from '../shortcuts/useShortcut'
import { AddNodeMenu } from './AddNodeMenu'
import { AlignmentGuides, type AlignmentGuide } from './AlignmentGuides'
import { computeAlignment } from './alignment'
import { CanvasContextMenu } from './CanvasContextMenu'
import { EdgeContextMenu } from './EdgeContextMenu'
import { NodeContextMenu } from './NodeContextMenu'
import { copySelection, pasteAt } from './context-actions'
import { requestDeleteSelection } from './delete-actions'
import { FlowEdge } from './edges/FlowEdge'
import { GroupToolbar } from './GroupToolbar'
import { MultiSelectBar } from './MultiSelectBar'
import { StoryboardToolbar } from './StoryboardToolbar'
import { CineNodeView } from './nodes/CineNodeView'
import { FilmNodeView } from './nodes/FilmNodeView'
import { GroupNodeView } from './nodes/GroupNodeView'
import { StudioNodeView } from './nodes/StudioNodeView'
import { StageNodeView } from './nodes/StageNodeView'
import { VideoOpNodeView } from './nodes/VideoOpNodeView'
import { PromptBar } from './PromptBar'
import { UpstreamWatcher } from './UpstreamWatcher'
import { HistoryPanel } from '../panels/HistoryPanel'
import { NodeSearch } from '../panels/NodeSearch'
import { ShortcutPanel } from '../panels/ShortcutPanel'
import { Button } from '../components/ui'

type Theme = 'light' | 'dark'

const nodeTypes = {
  cine: CineNodeView,
  group: GroupNodeView,
  studio: StudioNodeView,
  stage: StageNodeView,
  film: FilmNodeView,
  'video-op': VideoOpNodeView
}
const edgeTypes = { flow: FlowEdge }

function EmptyState({ onCreate }: { onCreate: (kind: NodeKind) => void }) {
  const { t } = useTranslation('canvas-menu')

  return (
    <div className="pointer-events-none absolute left-1/2 top-1/2 z-[5] flex -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-5">
      <div className="flex items-center gap-2 text-[13px] text-fg-muted">
        <Icon name="cursor" size={14} />
        {t('canvas.emptyHint')}
      </div>
      <div className="pointer-events-auto flex gap-2.5">
        <Button
          type="button"
          variant="secondary"
          size="none"
          className="h-11 gap-2 !rounded-card bg-surface px-4 text-[13px] !font-normal hover:bg-surface-hover"
          onClick={() => onCreate('image')}
        >
          <Icon name="image" size={18} />
          {t('canvas.generateImage')}
        </Button>
        <Button
          type="button"
          variant="secondary"
          size="none"
          className="h-11 gap-2 !rounded-card bg-surface px-4 text-[13px] !font-normal hover:bg-surface-hover"
          onClick={() => onCreate('video')}
        >
          <Icon name="video" size={18} />
          {t('canvas.generateVideo')}
        </Button>
        <Button
          type="button"
          variant="secondary"
          size="none"
          className="h-11 gap-2 !rounded-card bg-surface px-4 text-[13px] !font-normal hover:bg-surface-hover"
          onClick={() => onCreate('audio')}
        >
          <Icon name="audio" size={18} />
          {t('canvas.generateAudio')}
        </Button>
        <Button
          type="button"
          variant="secondary"
          size="none"
          className="h-11 gap-2 !rounded-card bg-surface px-4 text-[13px] !font-normal hover:bg-surface-hover"
          onClick={() => onCreate('text')}
        >
          <Icon name="text" size={18} />
          {t('canvas.generateScript')}
        </Button>
      </div>
    </div>
  )
}

function CanvasInner({ theme }: { theme: Theme }) {
  const { t } = useTranslation('canvas-menu')
  const nodes = useCanvasStore((state) => state.nodes)
  const edges = useCanvasStore((state) => state.edges)
  const onNodesChange = useCanvasStore((state) => state.onNodesChange)
  const onEdgesChange = useCanvasStore((state) => state.onEdgesChange)
  const onConnect = useCanvasStore((state) => state.onConnect)
  const addNode = useCanvasStore((state) => state.addNode)
  const viewport = useCanvasStore((state) => state.viewport)
  const setViewport = useCanvasStore((state) => state.setViewport)
  const arrangeNodes = useCanvasStore((state) => state.arrangeNodes)
  const setBoxSelecting = useCanvasStore((state) => state.setBoxSelecting)
  const tool = useUIStore((state) => state.tool)
  const setTool = useUIStore((state) => state.setTool)
  const addMenuToken = useUIStore((state) => state.addMenuToken)
  const addMenuAnchor = useUIStore((state) => state.addMenuAnchor)
  const openSearch = useUIStore((state) => state.openSearch)
  const closeMenu = useUIStore((state) => state.closeMenu)
  const openMenu = useUIStore((state) => state.openMenu)
  const openContextMenu = useUIStore((state) => state.openContextMenu)
  const closeContextMenu = useUIStore((state) => state.closeContextMenu)
  const openNodeContextMenu = useUIStore((state) => state.openNodeContextMenu)
  const openEdgeContextMenu = useUIStore((state) => state.openEdgeContextMenu)
  const snapToGrid = useUIStore((state) => state.snapToGrid)
  const edgesVisible = useUIStore((state) => state.edgesVisible)
  const minimapVisible = useUIStore((state) => state.minimapVisible)
  const canvasPreferences = usePreferencesStore(
    (state) => state.preferences.canvas
  )
  const fitViewToken = useUIStore((state) => state.fitViewToken)
  const arrangeToken = useUIStore((state) => state.arrangeToken)
  const focusNodeId = useUIStore((state) => state.focusNodeId)
  const focusNodeToken = useUIStore((state) => state.focusNodeToken)
  const {
    screenToFlowPosition,
    fitView,
    getNodes,
    setNodes,
    setCenter,
    flowToScreenPosition,
    getZoom
  } = useReactFlow()

  const connectStart = useRef<{ x: number; y: number } | null>(null)
  const addMenuHandled = useRef(0)
  const [guides, setGuides] = useState<AlignmentGuide[]>([])
  const [spaceHeld, setSpaceHeld] = useState(false)

  const handMode = tool === 'hand' || spaceHeld
  const selectedNodes = nodes.filter((node) => node.selected)
  const singleGroupSelected =
    selectedNodes.length === 1 && isGroupNode(selectedNodes[0])
  const selectedNodeIdSet = useMemo(
    () => new Set(nodes.filter((node) => node.selected).map((node) => node.id)),
    [nodes]
  )
  // 连线隐藏时仍保留数据：选中节点后只显示与它直接相连的左右两侧连线
  const displayEdges = useMemo(() => {
    if (edgesVisible) return edges
    if (selectedNodeIdSet.size === 0) {
      return edges.map((edge) => ({ ...edge, hidden: true }))
    }
    return edges.map((edge) => ({
      ...edge,
      hidden:
        !selectedNodeIdSet.has(edge.source) &&
        !selectedNodeIdSet.has(edge.target)
    }))
  }, [edges, edgesVisible, selectedNodeIdSet])

  useEffect(() => {
    if (addMenuToken === 0 || addMenuToken === addMenuHandled.current) return
    addMenuHandled.current = addMenuToken

    const center = { x: window.innerWidth / 2, y: window.innerHeight / 2 }
    openMenu({
      screen: addMenuAnchor ?? center,
      flow: screenToFlowPosition(center),
      placement: addMenuAnchor ? 'above' : 'cursor'
    })
  }, [addMenuAnchor, addMenuToken, openMenu, screenToFlowPosition])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (studioOpen()) return
      if (!shortcutMatches(event, 'canvas.tool.tempHand')) return
      event.preventDefault()
      setSpaceHeld(true)
    }
    const onKeyUp = (event: KeyboardEvent): void => {
      if (
        event.code === 'Space' ||
        shortcutMatches(event, 'canvas.tool.tempHand')
      ) {
        setSpaceHeld(false)
      }
    }
    const onBlur = (): void => setSpaceHeld(false)

    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    window.addEventListener('blur', onBlur)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
      window.removeEventListener('blur', onBlur)
    }
  }, [])

  useEffect(() => {
    if (fitViewToken === 0) return
    void fitView({ padding: '8%', duration: 300 })
  }, [fitViewToken, fitView])

  useEffect(() => {
    if (arrangeToken === 0) return
    arrangeNodes()
    window.setTimeout(() => void fitView({ padding: '8%', duration: 300 }), 50)
  }, [arrangeToken, arrangeNodes, fitView])

  useEffect(() => {
    if (focusNodeToken === 0 || !focusNodeId) return
    const nodes = getNodes()
    const target = nodes.find((node) => node.id === focusNodeId)
    if (!target) return
    const byId = new Map(nodes.map((node) => [node.id, node]))
    let x = target.position.x
    let y = target.position.y
    let parentId = target.parentId
    while (parentId) {
      const parent = byId.get(parentId)
      if (!parent) break
      x += parent.position.x
      y += parent.position.y
      parentId = parent.parentId
    }
    const width =
      target.measured?.width ?? Number(target.style?.width ?? 260)
    const height =
      target.measured?.height ?? Number(target.style?.height ?? 220)
    // 场组较大时自动退远，单镜保持 2 倍聚焦
    const zoom = Math.min(
      2,
      Math.max(0.5, 1400 / Math.max(width, height))
    )
    void setCenter(x + width / 2, y + height / 2, {
      zoom,
      duration: 300
    })
  }, [focusNodeToken, focusNodeId, setCenter, getNodes])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (studioOpen()) return

      if (shortcutMatches(event, 'canvas.arrange')) {
        event.preventDefault()
        useUIStore.getState().requestArrange()
        return
      }

      if (shortcutMatches(event, 'canvas.delete')) {
        const state = useCanvasStore.getState()
        const selectedEdges = state.edges.filter((edge) => edge.selected)
        if (selectedEdges.length > 0) {
          event.preventDefault()
          state.removeEdges(selectedEdges.map((edge) => edge.id))
          return
        }
        if (!state.nodes.some((node) => node.selected)) return

        event.preventDefault()
        requestDeleteSelection()
        return
      }

      if (shortcutMatches(event, 'canvas.tool.select')) {
        event.preventDefault()
        setTool('select')
        return
      }
      if (shortcutMatches(event, 'canvas.tool.hand')) {
        event.preventDefault()
        setTool('hand')
        return
      }
      if (shortcutMatches(event, 'canvas.search')) {
        event.preventDefault()
        openSearch()
        return
      }
      if (shortcutMatches(event, 'canvas.undo')) {
        event.preventDefault()
        useCanvasStore.getState().undo()
        return
      }
      if (shortcutMatches(event, 'canvas.redo')) {
        event.preventDefault()
        useCanvasStore.getState().redo()
        return
      }
      if (shortcutMatches(event, 'canvas.copy')) {
        if (!useCanvasStore.getState().nodes.some((node) => node.selected))
          return
        event.preventDefault()
        copySelection()
        return
      }
      if (shortcutMatches(event, 'canvas.paste')) {
        event.preventDefault()
        void pasteAt()
      }
    }

    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [openSearch, setTool])

  const handleConnectStart = useCallback((event: MouseEvent | TouchEvent) => {
    const point = 'changedTouches' in event ? event.changedTouches[0] : event
    connectStart.current = { x: point.clientX, y: point.clientY }
  }, [])

  const handleConnectEnd = useCallback(
    (event: MouseEvent | TouchEvent, state: FinalConnectionState) => {
      const point = 'changedTouches' in event ? event.changedTouches[0] : event
      const start = connectStart.current
      connectStart.current = null

      if (!start) return
      const moved =
        Math.hypot(point.clientX - start.x, point.clientY - start.y) > 6
      if (!moved || state.toNode || !state.fromNode) return
      if (state.fromHandle?.type !== 'source') return

      openMenu({
        screen: { x: point.clientX, y: point.clientY },
        flow: screenToFlowPosition({ x: point.clientX, y: point.clientY }),
        source: {
          nodeId: state.fromNode.id,
          handle: 'source'
        }
      })
    },
    [screenToFlowPosition, openMenu]
  )

  const handleDrop = useCallback(
    async (event: React.DragEvent): Promise<void> => {
      event.preventDefault()
      const files = Array.from(event.dataTransfer.files).filter((file) =>
        file.type.startsWith('image/')
      )
      if (files.length === 0) return
      const flow = screenToFlowPosition({
        x: event.clientX,
        y: event.clientY
      })
      const stageNodeId = activeStageNodeId()
      for (let index = 0; index < files.length; index += 1) {
        const file = files[index]
        try {
          const data = await file.arrayBuffer()
          const asset = await window.api.scene.uploadImage({
            name: file.name,
            mime: file.type || 'image/png',
            data
          })
          const store = useCanvasStore.getState()
          const width = NODE_META.image.width
          const height = NODE_META.image.height
          const id = store.addNode('image', {
            x: flow.x - width / 2 + index * 40,
            y: flow.y - height / 2 + index * 40
          })
          store.patchNodeData(id, {
            assetOnly: true,
            status: 'done',
            outputs: [
              {
                id: asset.id,
                path: asset.path,
                kind: asset.kind,
                createdAt: asset.createdAt,
                model: asset.model,
                width: asset.width,
                height: asset.height
              }
            ],
            selectedOutputId: asset.id
          })
          if (asset.width && asset.height) {
            const size = mediaFrameNodeSize(
              asset.width,
              asset.height,
              mediaFramePixels('standard')
            )
            store.resizeNode(id, size.height, size.width)
          }
          if (stageNodeId) {
            store.onConnect({ source: id, target: stageNodeId })
          }
        } catch (error) {
          useUIStore.getState().showToast(
            error instanceof Error ? error.message : String(error),
            'error'
          )
        }
      }
    },
    [screenToFlowPosition]
  )

  const handleDoubleClick = useCallback(
    (event: React.MouseEvent) => {
      const target = event.target as HTMLElement
      if (!target.closest('.react-flow__pane')) return
      if (target.closest('.react-flow__node')) return

      openMenu({
        screen: { x: event.clientX, y: event.clientY },
        flow: screenToFlowPosition({ x: event.clientX, y: event.clientY })
      })
    },
    [screenToFlowPosition, openMenu]
  )

  const handlePaneContextMenu = useCallback(
    (event: MouseEvent | React.MouseEvent) => {
      event.preventDefault()
      closeMenu()
      openContextMenu({
        screen: { x: event.clientX, y: event.clientY },
        flow: screenToFlowPosition({ x: event.clientX, y: event.clientY })
      })
    },
    [closeMenu, openContextMenu, screenToFlowPosition]
  )

  const handleNodeContextMenu = useCallback(
    (event: MouseEvent | React.MouseEvent, node: CanvasNode) => {
      event.preventDefault()
      closeMenu()
      closeContextMenu()
      setNodes((nodes) =>
        nodes.map((item) => ({ ...item, selected: item.id === node.id }))
      )
      openNodeContextMenu({
        screen: { x: event.clientX, y: event.clientY },
        nodeId: node.id
      })
    },
    [closeContextMenu, closeMenu, openNodeContextMenu, setNodes]
  )

  const handleEdgeContextMenu = useCallback(
    (event: MouseEvent | React.MouseEvent, edge: Edge) => {
      event.preventDefault()
      closeMenu()
      closeContextMenu()
      openEdgeContextMenu({
        screen: { x: event.clientX, y: event.clientY },
        edgeId: edge.id
      })
    },
    [closeContextMenu, closeMenu, openEdgeContextMenu]
  )

  const handleNodeDragStart = useCallback(() => {
    document.body.dataset.nodeDragging = 'true'
    useCanvasStore.getState().pushHistory()
    useUIStore.getState().setAttachTarget(null)
    setGuides([])
  }, [])

  const findAttachTarget = useCallback((node: CanvasNode): CanvasNode | null => {
    if (node.type !== 'cine') return null
    const output = (node.data.outputs ?? []).find((entry) => entry.detachedFrom)
    if (!output?.detachedFrom) return null
    const source = useCanvasStore
      .getState()
      .nodes.find((entry) => entry.id === output.detachedFrom?.nodeId)
    if (!source || source.type !== 'cine') return null
    const sourceSize = nodeSize(source)
    const draggedSize = nodeSize(node)
    const center = {
      x: node.position.x + draggedSize.width / 2,
      y: node.position.y + draggedSize.height / 2
    }
    const inside =
      center.x >= source.position.x &&
      center.x <= source.position.x + sourceSize.width &&
      center.y >= source.position.y &&
      center.y <= source.position.y + sourceSize.height
    return inside ? source : null
  }, [])

  const alignmentContext = useCallback(
    (draggedNodes: CanvasNode[]) => {
      const draggedIds = new Set(draggedNodes.map((node) => node.id))
      const others = (getNodes() as CanvasNode[]).filter(
        (node) => !draggedIds.has(node.id) && !node.hidden && !isGroupNode(node)
      )

      return { draggedIds, others }
    },
    [getNodes]
  )

  const handleNodeDrag = useCallback(
    (
      event: MouseEvent | TouchEvent,
      _node: CanvasNode,
      draggedNodes: CanvasNode[]
    ): void => {
      const attachTarget = findAttachTarget(_node)
      useUIStore.getState().setAttachTarget(attachTarget?.id ?? null)

      const altKey = 'altKey' in event ? event.altKey : false
      if (
        altKey ||
        draggedNodes.length === 0 ||
        draggedNodes.some(isGroupNode)
      ) {
        setGuides([])
        return
      }

      const { others } = alignmentContext(draggedNodes)
      if (others.length === 0) {
        setGuides([])
        return
      }

      const result = computeAlignment(
        draggedNodes,
        others,
        getZoom(),
        snapToGrid ? 16 : 0
      )
      const nextGuides: AlignmentGuide[] = []

      if (result.vertical) {
        nextGuides.push({
          orientation: 'vertical',
          position: flowToScreenPosition({ x: result.vertical.value, y: 0 }).x
        })
      }

      if (result.horizontal) {
        nextGuides.push({
          orientation: 'horizontal',
          position: flowToScreenPosition({ x: 0, y: result.horizontal.value }).y
        })
      }

      setGuides(nextGuides)
    },
    [alignmentContext, findAttachTarget, flowToScreenPosition, getZoom, snapToGrid]
  )

  const handleNodeDragStop = useCallback(
    (
      event: MouseEvent | TouchEvent,
      _node: CanvasNode,
      draggedNodes: CanvasNode[]
    ): void => {
      delete document.body.dataset.nodeDragging
      setGuides([])
      const attachTarget = findAttachTarget(_node)
      useUIStore.getState().setAttachTarget(null)
      if (attachTarget) {
        try {
          useCanvasStore.getState().attachLayer(attachTarget.id, _node.id)
          useUIStore.getState().showToast(t('canvas.layerReturned'))
        } catch (error) {
          useUIStore
            .getState()
            .showToast(
              error instanceof Error ? error.message : String(error),
              'error'
            )
        }
        return
      }

      const draggedIds = new Set(draggedNodes.map((node) => node.id))
      for (const node of draggedNodes) {
        if (!node.parentId || draggedIds.has(node.parentId)) continue
        useCanvasStore.getState().detachNode(node.id)
      }

      const altKey = 'altKey' in event ? event.altKey : false
      if (
        altKey ||
        draggedNodes.length === 0 ||
        draggedNodes.some(isGroupNode)
      ) {
        return
      }

      const context = alignmentContext(draggedNodes)
      const others = context.others
      if (others.length === 0) return

      const { dx, dy } = computeAlignment(
        draggedNodes,
        others,
        getZoom(),
        snapToGrid ? 16 : 0
      )
      if (dx === 0 && dy === 0) return

      setNodes(
        getNodes().map((node) => {
          if (!draggedIds.has(node.id)) return node
          const current = draggedNodes.find((item) => item.id === node.id)
          if (!current) return node

          return {
            ...node,
            position: {
              x: current.position.x + dx,
              y: current.position.y + dy
            }
          }
        })
      )
    },
    [alignmentContext, findAttachTarget, getNodes, setNodes, getZoom, snapToGrid]
  )

  useEffect(() => {
    return () => {
      delete document.body.dataset.nodeDragging
    }
  }, [])

  const handleNodeDoubleClick = useCallback(
    (_event: React.MouseEvent, targetNode: CanvasNode) => {
      if (isGroupNode(targetNode)) return
      void fitView({
        nodes: [targetNode],
        padding: '19%',
        duration: 300,
        maxZoom: 2
      })
    },
    [fitView]
  )

  const createAtCenter = useCallback(
    (kind: NodeKind) => {
      const center = screenToFlowPosition({
        x: window.innerWidth / 2,
        y: window.innerHeight / 2
      })
      const meta = NODE_META[kind]

      addNode(kind, {
        x: center.x - meta.width / 2,
        y: center.y - (meta.height + TITLE_HEIGHT) / 2
      })
    },
    [screenToFlowPosition, addNode]
  )

  const dotColor =
    theme === 'light' ? 'rgba(0,0,0,0.22)' : 'rgba(255,255,255,0.24)'

  return (
    <>
      <ReactFlow
        nodes={nodes}
        edges={displayEdges}
        onlyRenderVisibleElements
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onConnect={onConnect}
        onDrop={(event) => void handleDrop(event)}
        onDragOver={(event) => event.preventDefault()}
        onConnectStart={handleConnectStart}
        onConnectEnd={handleConnectEnd}
        onPaneClick={closeMenu}
        onPaneContextMenu={handlePaneContextMenu}
        onNodeContextMenu={handleNodeContextMenu}
        onEdgeContextMenu={handleEdgeContextMenu}
        onEdgeDoubleClick={(event, edge) => {
          event.stopPropagation()
          useCanvasStore.getState().removeEdges([edge.id])
        }}
        onNodeDragStart={handleNodeDragStart}
        onNodeDrag={handleNodeDrag}
        onNodeDragStop={handleNodeDragStop}
        onDoubleClick={handleDoubleClick}
        onNodeDoubleClick={handleNodeDoubleClick}
        minZoom={0.1}
        maxZoom={4}
        defaultViewport={viewport}
        onMove={(_event, next) => setViewport(next)}
        data-hand-tool={handMode || undefined}
        data-single-group={singleGroupSelected || undefined}
        style={
          {
            '--canvas-zoom': viewport.zoom,
            '--canvas-zoom-inverse': 1 / (viewport.zoom || 1),
            '--node-toolbar-offset': `${10 / (viewport.zoom || 1)}px`
          } as CSSProperties
        }
        panOnScroll={canvasPreferences.scrollMode === 'pan'}
        zoomOnScroll={canvasPreferences.scrollMode === 'zoom'}
        panOnDrag={handMode ? true : [1]}
        nodesDraggable={!handMode}
        snapToGrid={snapToGrid}
        snapGrid={[16, 16] as [number, number]}
        connectionMode={ConnectionMode.Strict}
        connectionRadius={60}
        selectionOnDrag={!handMode}
        selectionMode={SelectionMode.Partial}
        autoPanOnSelection={false}
        onSelectionStart={() => setBoxSelecting(true)}
        onSelectionEnd={() => setBoxSelecting(false)}
        zoomOnDoubleClick={canvasPreferences.zoomOnDoubleClick}
        deleteKeyCode={null}
      >
        {canvasPreferences.gridStyle === 'none' ? null : (
          <Background
            variant={
              canvasPreferences.gridStyle === 'lines'
                ? BackgroundVariant.Lines
                : BackgroundVariant.Dots
            }
            gap={20}
            size={1.2}
            color={dotColor}
          />
        )}
        {minimapVisible ? (
          <MiniMap
            position="bottom-left"
            pannable
            zoomable
            nodeColor={() =>
              theme === 'dark' ? 'rgba(255,255,255,0.35)' : 'rgba(0,0,0,0.35)'
            }
            maskColor={
              theme === 'dark' ? 'rgba(0,0,0,0.55)' : 'rgba(0,0,0,0.08)'
            }
            style={{
              left: 16,
              bottom: 72,
              width: 200,
              height: 120,
              background: 'var(--surface)',
              border: '1px solid var(--border)',
              borderRadius: 10
            }}
          />
        ) : null}
      </ReactFlow>

      {nodes.length === 0 ? <EmptyState onCreate={createAtCenter} /> : null}

      <AlignmentGuides guides={guides} />
      <UpstreamWatcher />
      <PromptBar />
      <MultiSelectBar />
      <GroupToolbar />
      <StoryboardToolbar />
      <AddNodeMenu />
      <CanvasContextMenu />
      <EdgeContextMenu />
      <NodeContextMenu />
      <ShortcutPanel />
      <HistoryPanel />
      <NodeSearch />
    </>
  )
}

export function Canvas({ theme }: { theme: Theme }) {
  return (
    <div className="absolute inset-0 bg-canvas">
      <ReactFlowProvider>
        <CanvasInner theme={theme} />
      </ReactFlowProvider>
    </div>
  )
}
