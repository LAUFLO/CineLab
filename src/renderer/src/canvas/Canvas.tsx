import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties
} from 'react'
import { useTranslation } from 'react-i18next'
import i18n from '../i18n'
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
  type FinalConnectionState,
  type Viewport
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
import {
  isGroupNode,
  nodeSize,
  useCanvasStore,
  type CanvasNode
} from '../stores/canvas'
import { activeStageNodeId } from '../stage/stage-active'
import type { PoseRef } from '@shared/pose-schema'
import { useUIStore } from '../stores/ui'
import { usePreferencesStore } from '../stores/preferences'
import { useProjectStore } from '../stores/project'
import { useTeamStore } from '../stores/team'
import { useAnnotationStore } from '../stores/annotations'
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
import { ConnectionLine } from './edges/ConnectionLine'
import { motionDuration } from './node-motion'
import { GroupToolbar } from './GroupToolbar'
import { MultiSelectBar } from './MultiSelectBar'
import { AnnotationComposer } from './AnnotationComposer'
import { AnnotationDetailDialog } from './AnnotationDetailDialog'
import { AnnotationSelectionBar } from './AnnotationSelectionBar'
import { CanvasAnnotationLayer } from './CanvasAnnotationLayer'
import { RemotePresenceOverlay } from './RemotePresenceOverlay'
import { StoryboardToolbar } from './StoryboardToolbar'
import { CineNodeView } from './nodes/CineNodeView'
import { FilmNodeView } from './nodes/FilmNodeView'
import { GroupNodeView } from './nodes/GroupNodeView'
import { StudioNodeView } from './nodes/StudioNodeView'
import { StageNodeView } from './nodes/StageNodeView'
import { VideoOpNodeView } from './nodes/VideoOpNodeView'
import { PromptBar } from './PromptBar'
import { MobileCanvasDock } from './mobile/MobileCanvasDock'
import { UpstreamWatcher } from './UpstreamWatcher'
import { HistoryPanel } from '../panels/HistoryPanel'
import { NodeSearch } from '../panels/NodeSearch'
import { ShortcutPanel } from '../panels/ShortcutPanel'
import { Button, LAYER } from '../components/ui'
import { nodesIntersectingRegion } from './annotation-model'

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
      <div
        data-slot="canvas-empty-actions"
        className="pointer-events-auto flex gap-2.5"
      >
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
  const readOnly = useProjectStore((state) => state.readOnly)
  const projectPath = useProjectStore((state) => state.path)
  const projectCanvasId = useProjectStore((state) => state.canvasId)
  const remote = useProjectStore((state) => state.remote)
  const loadAnnotations = useAnnotationStore((state) => state.loadLocal)
  const openAnnotationComposer = useAnnotationStore(
    (state) => state.openComposer
  )
  const addNode = useCanvasStore((state) => state.addNode)
  // 视口高频变化不写 React state；初始值只取一次，移动时直接写 CSS 变量。
  const initialViewport = useRef(useCanvasStore.getState().viewport).current
  const setViewport = useCanvasStore((state) => state.setViewport)
  const reportCursor = useTeamStore((state) => state.sendCursor)
  const containerRef = useRef<HTMLDivElement>(null)
  const arrangeNodes = useCanvasStore((state) => state.arrangeNodes)
  const arrangeSelection = useCanvasStore((state) => state.arrangeSelection)
  const setBoxSelecting = useCanvasStore((state) => state.setBoxSelecting)
  const setSelectionSource = useCanvasStore((state) => state.setSelectionSource)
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
  const showToast = useUIStore((state) => state.showToast)
  const snapToGrid = useUIStore((state) => state.snapToGrid)
  const edgesVisible = useUIStore((state) => state.edgesVisible)
  const minimapVisible = useUIStore((state) => state.minimapVisible)
  const canvasPreferences = usePreferencesStore(
    (state) => state.preferences.canvas
  )
  const fitViewToken = useUIStore((state) => state.fitViewToken)
  const arrangeToken = useUIStore((state) => state.arrangeToken)
  const selectionArrangeToken = useUIStore(
    (state) => state.selectionArrangeToken
  )
  const focusNodeId = useUIStore((state) => state.focusNodeId)
  const focusNodeToken = useUIStore((state) => state.focusNodeToken)
  const checkedPoseRefs = useRef('')

  useEffect(() => {
    const refs = nodes.flatMap((node) =>
      node.type === 'cine' && Array.isArray(node.data.poseRefs)
        ? (node.data.poseRefs as PoseRef[])
        : []
    )
    if (refs.length === 0) {
      checkedPoseRefs.current = ''
      return
    }
    const key = refs
      .map((ref) => `${ref.scope ?? 'project'}:${ref.path}`)
      .sort()
      .join('|')
    if (checkedPoseRefs.current === key) return
    checkedPoseRefs.current = key
    void window.api.library
      .checkPoseRefs(refs)
      .then((missing) => {
        if (missing.length > 0) {
          showToast(t('poseRefsMissing', { count: missing.length }), 'error')
        }
      })
      .catch(() => undefined)
  }, [nodes, showToast, t])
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
  const lastPointerFlow = useRef<{ x: number; y: number } | null>(null)
  const [guides, setGuides] = useState<AlignmentGuide[]>([])
  const [spaceHeld, setSpaceHeld] = useState(false)
  const [fileDragActive, setFileDragActive] = useState(false)
  const fileDragCounterRef = useRef(0)

  const handMode = tool === 'hand' || spaceHeld
  const selectedNodes = nodes.filter((node) => node.selected)
  useEffect(() => {
    useUIStore.getState().setSelectedCount(selectedNodes.length)
  }, [selectedNodes.length])

  useEffect(() => {
    if (remote) {
      void useTeamStore.getState().loadUsers(remote.serverId)
      void useTeamStore.getState().loadComments(remote.projectId)
      return
    }
    if (projectPath && projectCanvasId) void loadAnnotations(true)
  }, [loadAnnotations, projectCanvasId, projectPath, remote])

  useEffect(() => {
    useAnnotationStore.setState({
      composer: null,
      detailId: null,
      selectedId: null,
      highlightId: null,
      listOpen: false
    })
  }, [projectCanvasId, projectPath, remote?.projectId])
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
    void fitView({ padding: '8%', duration: motionDuration(300) })
  }, [fitViewToken, fitView])

  useEffect(() => {
    if (arrangeToken === 0) return
    arrangeNodes()
    window.setTimeout(() => void fitView({ padding: '8%', duration: motionDuration(300) }), 50)
  }, [arrangeToken, arrangeNodes, fitView])

  useEffect(() => {
    if (selectionArrangeToken === 0) return
    const ids = arrangeSelection()
    if (ids.length === 0) return
    window.setTimeout(
      () =>
        void fitView({
          nodes: ids.map((id) => ({ id })),
          padding: '12%',
          duration: motionDuration(300)
        }),
      50
    )
  }, [selectionArrangeToken, arrangeSelection, fitView])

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
    const width = target.measured?.width ?? Number(target.style?.width ?? 260)
    const height =
      target.measured?.height ?? Number(target.style?.height ?? 220)
    // 场组较大时自动退远，单镜保持 2 倍聚焦
    const zoom = Math.min(2, Math.max(0.5, 1400 / Math.max(width, height)))
    void setCenter(x + width / 2, y + height / 2, {
      zoom,
      duration: motionDuration(300)
    })
  }, [focusNodeToken, focusNodeId, setCenter, getNodes])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (studioOpen()) return

      if (shortcutMatches(event, 'canvas.annotate')) {
        event.preventDefault()
        if (
          useAnnotationStore.getState().composer ||
          useUIStore.getState().projectCenterOpen
        ) {
          return
        }
        const point =
          lastPointerFlow.current ??
          screenToFlowPosition({
            x: window.innerWidth / 2,
            y: window.innerHeight / 2
          })
        const region = {
          x: point.x - 240,
          y: point.y - 140,
          width: 480,
          height: 280
        }
        openAnnotationComposer({
          anchorType: 'area',
          region,
          nodeIds: nodesIntersectingRegion(
            region,
            useCanvasStore.getState().nodes
          )
        })
        return
      }

      if (shortcutMatches(event, 'canvas.arrange')) {
        event.preventDefault()
        useUIStore.getState().requestArrange()
        return
      }

      if (shortcutMatches(event, 'canvas.delete')) {
        const state = useCanvasStore.getState()
        // 框选节点时相连的边也会被选中；节点优先，删除节点会同时清理相连边。
        if (state.nodes.some((node) => node.selected)) {
          event.preventDefault()
          requestDeleteSelection()
          return
        }
        const selectedEdges = state.edges.filter((edge) => edge.selected)
        if (selectedEdges.length > 0) {
          event.preventDefault()
          state.removeEdges(selectedEdges.map((edge) => edge.id))
          return
        }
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
  }, [openAnnotationComposer, openSearch, screenToFlowPosition, setTool])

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
      const files = Array.from(event.dataTransfer.files)
      if (files.length === 0) return
      const flow = screenToFlowPosition({
        x: event.clientX,
        y: event.clientY
      })
      const stageNodeId = activeStageNodeId()
      for (let index = 0; index < files.length; index += 1) {
        const file = files[index]
        const ext = file.name.toLowerCase().split('.').pop() ?? ''
        const isImage = file.type.startsWith('image/')
        const isModel = ext === 'glb' || ext === 'gltf' || ext === 'obj'
        if (!isImage && !isModel) {
          if (['usd', 'usdz', 'fbx', 'stl'].includes(ext)) {
            useUIStore
              .getState()
              .showToast(
                i18n.t('model3d.dropUnsupported', { ns: 'canvas-model3d' }),
                'error'
              )
          }
          continue
        }
        try {
          const data = await file.arrayBuffer()
          const store = useCanvasStore.getState()
          if (isModel) {
            const asset = await window.api.scene.uploadAsset({
              kind: 'model',
              mime:
                ext === 'gltf'
                  ? 'model/gltf+json'
                  : ext === 'obj'
                    ? 'model/obj'
                    : 'model/gltf-binary',
              data
            })
            const width = NODE_META.model3d.width
            const height = NODE_META.model3d.height
            const id = store.addNode('model3d', {
              x: flow.x - width / 2 + index * 40,
              y: flow.y - height / 2 + index * 40
            })
            store.patchNodeData(id, {
              title: file.name,
              assetOnly: true,
              model3dSource: 'file',
              status: 'done',
              outputs: [
                {
                  id: asset.id,
                  path: asset.path,
                  kind: asset.kind,
                  createdAt: asset.createdAt,
                  model: asset.model
                }
              ],
              selectedOutputId: asset.id
            })
            if (stageNodeId) {
              store.onConnect({ source: id, target: stageNodeId })
            }
            continue
          }
          const asset = await window.api.scene.uploadImage({
            name: file.name,
            mime: file.type || 'image/png',
            data
          })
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
          useUIStore
            .getState()
            .showToast(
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
      if (document.body.dataset.picking !== undefined) return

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

  const findAttachTarget = useCallback(
    (node: CanvasNode): CanvasNode | null => {
      if (node.type !== 'cine') return null
      const output = (node.data.outputs ?? []).find(
        (entry) => entry.detachedFrom
      )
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
    },
    []
  )

  const alignmentContext = useCallback(
    (draggedNodes: CanvasNode[]) => {
      const draggedIds = new Set(draggedNodes.map((node) => node.id))
      // 只保留拖动节点附近的节点参与对齐，避免每帧对全画布做 O(n) 计算。
      const margin = 2000
      const minX = Math.min(...draggedNodes.map((node) => node.position.x))
      const maxX = Math.max(
        ...draggedNodes.map((node) => node.position.x + nodeSize(node).width)
      )
      const minY = Math.min(...draggedNodes.map((node) => node.position.y))
      const maxY = Math.max(
        ...draggedNodes.map((node) => node.position.y + nodeSize(node).height)
      )
      const others = (getNodes() as CanvasNode[]).filter((node) => {
        if (draggedIds.has(node.id) || node.hidden || isGroupNode(node)) {
          return false
        }
        const size = nodeSize(node)
        return (
          node.position.x + size.width >= minX - margin &&
          node.position.x <= maxX + margin &&
          node.position.y + size.height >= minY - margin &&
          node.position.y <= maxY + margin
        )
      })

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

      setGuides((prev) =>
        prev.length === nextGuides.length &&
        prev.every(
          (guide, index) =>
            guide.orientation === nextGuides[index].orientation &&
            guide.position === nextGuides[index].position
        )
          ? prev
          : nextGuides
      )
    },
    [
      alignmentContext,
      findAttachTarget,
      flowToScreenPosition,
      getZoom,
      snapToGrid
    ]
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
    [
      alignmentContext,
      findAttachTarget,
      getNodes,
      setNodes,
      getZoom,
      snapToGrid
    ]
  )

  const handleMove = useCallback(
    (_event: MouseEvent | TouchEvent | null, next: Viewport) => {
      const el = containerRef.current
      if (!el) return
      el.style.setProperty('--canvas-zoom', String(next.zoom))
      el.style.setProperty(
        '--canvas-zoom-inverse',
        String(1 / (next.zoom || 1))
      )
      el.style.setProperty(
        '--node-toolbar-offset',
        `${10 / (next.zoom || 1)}px`
      )
    },
    []
  )

  const handleMoveEnd = useCallback(
    (event: MouseEvent | TouchEvent | null, next: Viewport) => {
      handleMove(event, next)
      setViewport(next)
    },
    [handleMove, setViewport]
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
        duration: motionDuration(300),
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
    <div
      ref={containerRef}
      className="absolute inset-0"
      onPointerMove={(event) => {
        const point = screenToFlowPosition({
          x: event.clientX,
          y: event.clientY
        })
        lastPointerFlow.current = point
        reportCursor(point)
      }}
      onPointerLeave={() => reportCursor(null)}
      style={
        {
          '--canvas-zoom': initialViewport.zoom,
          '--canvas-zoom-inverse': 1 / (initialViewport.zoom || 1),
          '--node-toolbar-offset': `${10 / (initialViewport.zoom || 1)}px`,
          '--layer-react-flow-raised': String(LAYER.reactFlowRaised)
        } as CSSProperties
      }
    >
      {fileDragActive ? (
        <div
          className="pointer-events-none absolute inset-0"
          style={{ zIndex: LAYER.canvasFileDrop }}
        >
          <div className="absolute inset-4 rounded-panel border-2 border-dashed border-accent bg-accent/5" />
          <div className="absolute inset-0 flex items-center justify-center">
            <span className="rounded-card border border-border bg-surface-raised px-4 py-2 text-sm text-fg shadow-float">
              {t('canvas.dropFilesHint')}
            </span>
          </div>
        </div>
      ) : null}
      <ReactFlow
        nodes={nodes}
        edges={displayEdges}
        onlyRenderVisibleElements
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onConnect={readOnly ? undefined : onConnect}
        onDrop={
          readOnly
            ? undefined
            : (event) => {
                fileDragCounterRef.current = 0
                setFileDragActive(false)
                void handleDrop(event)
              }
        }
        onDragEnter={(event) => {
          if (readOnly || !event.dataTransfer?.types.includes('Files')) return
          fileDragCounterRef.current += 1
          setFileDragActive(true)
        }}
        onDragLeave={(event) => {
          if (!event.dataTransfer?.types.includes('Files')) return
          fileDragCounterRef.current = Math.max(
            0,
            fileDragCounterRef.current - 1
          )
          if (fileDragCounterRef.current === 0) setFileDragActive(false)
        }}
        onDragOver={(event) => {
          event.preventDefault()
          if (!readOnly && event.dataTransfer?.types.includes('Files')) {
            setFileDragActive(true)
          }
        }}
        connectionLineComponent={ConnectionLine}
        onConnectStart={handleConnectStart}
        onConnectEnd={handleConnectEnd}
        onPaneClick={() => {
          closeMenu()
          if (useCanvasStore.getState().nodes.every((node) => !node.selected)) {
            setSelectionSource(null)
          }
        }}
        onPaneContextMenu={handlePaneContextMenu}
        onNodeContextMenu={handleNodeContextMenu}
        onEdgeContextMenu={handleEdgeContextMenu}
        onEdgeDoubleClick={(event, edge) => {
          event.stopPropagation()
          if (readOnly) return
          useCanvasStore.getState().removeEdges([edge.id])
        }}
        onNodeDragStart={handleNodeDragStart}
        onNodeDrag={handleNodeDrag}
        onNodeDragStop={handleNodeDragStop}
        onDoubleClick={handleDoubleClick}
        onNodeDoubleClick={handleNodeDoubleClick}
        minZoom={0.1}
        maxZoom={4}
        defaultViewport={initialViewport}
        onMove={handleMove}
        onMoveEnd={handleMoveEnd}
        data-hand-tool={handMode || undefined}
        data-single-group={singleGroupSelected || undefined}
        panOnScroll={canvasPreferences.scrollMode === 'pan'}
        zoomOnScroll={canvasPreferences.scrollMode === 'zoom'}
        panOnDrag={handMode ? true : [1]}
        nodesDraggable={!handMode && !readOnly}
        nodesConnectable={!readOnly}
        snapToGrid={snapToGrid}
        snapGrid={[16, 16] as [number, number]}
        connectionMode={ConnectionMode.Strict}
        connectionRadius={60}
        selectionOnDrag={!handMode}
        selectionMode={SelectionMode.Partial}
        autoPanOnSelection={false}
        onSelectionStart={() => {
          setBoxSelecting(true)
          setSelectionSource('box')
        }}
        onSelectionEnd={() => setBoxSelecting(false)}
        onNodeClick={() => setSelectionSource('click')}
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

      <RemotePresenceOverlay />

      {nodes.length === 0 && !readOnly ? (
        <EmptyState onCreate={createAtCenter} />
      ) : null}

      <AlignmentGuides guides={guides} />
      <UpstreamWatcher />
      <CanvasAnnotationLayer />
      <AnnotationComposer />
      <AnnotationDetailDialog />
      <AnnotationSelectionBar />
      <MultiSelectBar />
      <MobileCanvasDock />
      {readOnly ? (
        <CanvasContextMenu />
      ) : (
        <>
          <PromptBar />
          <GroupToolbar />
          <StoryboardToolbar />
          <AddNodeMenu />
          <CanvasContextMenu />
          <EdgeContextMenu />
          <NodeContextMenu />
        </>
      )}
      <ShortcutPanel />
      <HistoryPanel />
      <NodeSearch />
    </div>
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
