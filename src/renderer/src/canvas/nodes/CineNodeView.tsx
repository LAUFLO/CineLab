import {
  memo,
  useEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent
} from 'react'
import { useTranslation } from 'react-i18next'
import { createPortal } from 'react-dom'
import {
  Handle,
  Position,
  useReactFlow,
  useViewport,
  useViewportStore,
  type NodeProps
} from '@xyflow/react'
import { useShallow } from 'zustand/react/shallow'
import {
  NODE_META,
  TITLE_HEIGHT,
  mediaFrameNodeSize,
  mediaFramePixels,
  type NodeKind,
  type OutputRef
} from '@shared/canvas-schema'
import { Icon, type IconName } from '../../components/Icon'
import { findModelPreset } from '@shared/provider-schema'
import {
  absolutePosition,
  nodeSize,
  useCanvasStore,
  type CanvasNode,
  type CineNode
} from '../../stores/canvas'
import { useGenerationStore } from '../../stores/generation'
import { useGenerationHistoryStore } from '../../stores/generation-history'
import { syncNodeSizeToMedia } from '../media-size'
import { consumeNodeJustCreated, motionDuration } from '../node-motion'
import { useStageStore } from '../../stage/stageStore'
import { cancelStemTaskFromNode, retryStemTask } from '../../stores/stem-tasks'
import { cancelVisionTaskFromNode } from '../../stores/vision-tasks'
import { useUIStore } from '../../stores/ui'
import { useProjectStore } from '../../stores/project'
import { useTeamStore } from '../../stores/team'
import { useLibraryStore } from '../../stores/library'
import { useStudioStore } from '../../stores/studio'
import { useSettingsStore } from '../../stores/settings'
import { classifyCapabilityError, mergeProfileOverride } from '@shared/output'
import { TextEditorDialog } from './TextEditorDialog'
import { ShotplanLocatorDialog } from './ShotplanLocatorDialog'
import { parseShotPlanMarkdown } from '@shared/shotplan-schema'
import type { ShotPlanRow } from '@shared/shotplan-types'
import type { CanvasDocKind } from '@shared/canvas-schema'
import { MARKDOWN_CLASS, renderMarkdown } from './text-markdown'
import { createStudioFromNode } from '../../studio/nodes'
import { colorForPresence } from '../RemotePresenceOverlay'
import { assetUrl } from '../../lib/asset-url'
import { isMobileWeb } from '../../lib/mobile-web'
import { AudioPlayer, timeLabel } from './AudioPlayer'
import {
  AudioActionBar,
  type AudioActionBarProps,
  type AudioActionMode
} from './AudioActionBar'
import { NodeToolbar } from './NodeToolbar'
import {
  defaultPrimaryForKind,
  operationsForKind,
  type NodeOperation,
  type OperationMenuItem
} from './node-operations'
import { MobileNodeToolsBar } from '../mobile/MobileNodeToolsBar'
import { useMobileCanvasStore } from '../../stores/mobile-canvas'
import { TOOLBAR_MAX_PRIMARY, useToolbarStore } from '../../stores/toolbar'
import i18n from '../../i18n'
import { executeNodeOperation } from './node-operation-runner'
import { PanoramaViewer } from './PanoramaViewer'
import { VideoPlayer } from './VideoPlayer'
import { SubjectEditOverlay } from './SubjectEditOverlay'
import { VideoPreview } from './VideoPreview'
import { StudyNodeCard } from './StudyNodeCard'
import { NodeErrorPanel } from './NodeErrorPanel'
import { LayerEditorOverlay } from './LayerEditorOverlay'
import { LayerEditorPanel } from './LayerEditorPanel'
import { Model3dNodeBody } from './Model3dNodeBody'
import { resolveLayerGroup } from './layer-compose'
import {
  Button,
  Dialog,
  IconButton,
  Input,
  useLayerStackZ
} from '../../components/ui'

const nt = i18n.getFixedT(null, 'node-operations') as unknown as (
  key: string,
  options?: Record<string, unknown>
) => string

const NODE_ICON: Record<NodeKind, IconName> = {
  text: 'text',
  image: 'image',
  video: 'video',
  audio: 'audio',
  study: 'film',
  model3d: 'model3d'
}

const VERSION_BTN_CLASS =
  '!h-5 !w-5 shrink-0 !rounded-md !p-0 !text-fg-muted enabled:hover:!bg-surface-hover enabled:hover:!text-fg disabled:!cursor-default disabled:!opacity-25'

type AudioActionBarHostProps = Omit<AudioActionBarProps, 'anchor'> & {
  node: CanvasNode
  parent?: CanvasNode
  width: number
  height: number
}

/** 只有音频节点打开操作条时才订阅视口，避免所有节点随平移重渲染。 */
function AudioActionBarHost({
  node,
  parent,
  width,
  height,
  ...props
}: AudioActionBarHostProps) {
  const viewport = useViewport()
  const absolute = absolutePosition(node, parent ? [node, parent] : [node])
  return (
    <AudioActionBar
      {...props}
      anchor={{
        left: absolute.x * viewport.zoom + viewport.x,
        top: absolute.y * viewport.zoom + viewport.y,
        width: width * viewport.zoom,
        height: height * viewport.zoom
      }}
    />
  )
}

function CineNodeViewInner({ id, data, selected }: NodeProps<CineNode>) {
  const readOnly = useProjectStore((state) => state.readOnly)
  const assetSyncPending = useTeamStore((state) => state.assetSyncPending)
  const assetSyncFailed = useTeamStore((state) => state.assetSyncFailed)
  const presenceUsers = useTeamStore((state) => state.presenceUsers)
  const selfUserId = useTeamStore((state) => state.user?.id)
  const remoteEditor = presenceUsers.find(
    (user) => user.userId !== selfUserId && user.editingNodeId === id
  )
  const { t } = useTranslation('canvas')
  const { t: tn } = useTranslation('canvas-node-runner')
  const { t: tAssetSync } = useTranslation('canvas-overlays')
  const { t: tDoc } = useTranslation('canvas-doc')
  const { t: tCommon } = useTranslation('common')
  const meta = NODE_META[data.kind]
  const { screenToFlowPosition, fitView } = useReactFlow()
  const openMenu = useUIStore((state) => state.openMenu)
  const showToast = useUIStore((state) => state.showToast)
  const providers = useSettingsStore((state) => state.providers)
  const attachTargetNodeId = useUIStore((state) => state.attachTargetNodeId)
  const activeNodeEditor = useUIStore((state) => state.activeNodeEditor)
  const nodeEditorActive = activeNodeEditor !== null
  const inlineEditor = useUIStore((state) => state.inlineEditor)
  const inlineActive = inlineEditor?.nodeId === id
  const subjectEditor =
    inlineActive && inlineEditor?.mode === 'subject' ? inlineEditor : null
  const patchNodeData = useCanvasStore((state) => state.patchNodeData)
  const applyOutput = useCanvasStore((state) => state.applyOutput)
  const resizeNode = useCanvasStore((state) => state.resizeNode)
  // 只订阅当前节点和父节点；不要订阅全量 nodes，否则拖动任意节点都会让所有节点重渲染。
  const { currentNode, parentNode } = useCanvasStore(
    useShallow((state) => {
      const self = state.nodes.find((entry) => entry.id === id)
      const parent = self?.parentId
        ? state.nodes.find((entry) => entry.id === self.parentId)
        : undefined
      return { currentNode: self, parentNode: parent }
    })
  )
  const multiSelected = useUIStore((state) => state.selectedCount > 1)
  const selectionSource = useCanvasStore((state) => state.selectionSource)
  const removing = useCanvasStore((state) => state.removingIds.has(id))
  // 低于 30% 缩放时简化节点内容与合成效果；图片/视频仍保留缩略图或首帧预览。
  // 选中的 3D 模型节点保持完整查看器，否则低缩放时工具栏的截图/环拍/导演台机位拿不到相机姿态。
  const zoom = useViewportStore((state) => state.transform[2])
  const lowDetail = zoom < 0.3 && !(data.kind === 'model3d' && selected)
  const storyboardIndex = useCanvasStore((state) => {
    if (
      !parentNode ||
      parentNode.type !== 'group' ||
      parentNode.data.mode !== 'storyboard' ||
      parentNode.data.showIndex === false
    ) {
      return 0
    }
    const siblings = state.nodes.filter(
      (node) => node.parentId === parentNode.id
    )
    return siblings.findIndex((node) => node.id === id) + 1
  })
  const cancelGeneration = useGenerationStore((state) => state.cancel)
  const [enterAnimation] = useState(() => consumeNodeJustCreated(id))
  const runningRunId = useGenerationStore((state) => state.running[id])
  const openLibraryPicker = useLibraryStore((state) => state.openPicker)
  const nodeWidth = currentNode ? nodeSize(currentNode).width : meta.width
  const nodeHeight = currentNode
    ? nodeSize(currentNode).height
    : meta.height + TITLE_HEIGHT
  const absolute = currentNode
    ? absolutePosition(
        currentNode,
        parentNode ? [currentNode, parentNode] : [currentNode]
      )
    : null
  const toolbarAlign = 'center' as const
  const [editingTitle, setEditingTitle] = useState(false)
  const [titleDraft, setTitleDraft] = useState(data.title)
  const [previewOpen, setPreviewOpen] = useState(false)
  const previewOverlayRef = useRef<HTMLDivElement>(null)
  const previewZ = useLayerStackZ(previewOpen)
  const previewRequest = useUIStore((state) => state.previewRequest)
  const clearNodePreviewRequest = useUIStore(
    (state) => state.clearNodePreviewRequest
  )
  const pinnedToolbar = useToolbarStore((state) => state.pinned)
  const previewOpenTimer = useRef<number | null>(null)
  useEffect(
    () => () => {
      if (previewOpenTimer.current !== null) {
        window.clearTimeout(previewOpenTimer.current)
      }
    },
    []
  )
  useEffect(() => {
    if (previewRequest?.nodeId !== id) return
    clearNodePreviewRequest()
    // 移动端发起的预览先选中并聚焦该节点（与客户端双击一致），聚焦完成再打开预览
    const store = useCanvasStore.getState()
    store.onNodesChange(
      store.nodes.map((entry) => ({
        type: 'select' as const,
        id: entry.id,
        selected: entry.id === id
      }))
    )
    store.setSelectionSource(null)
    void fitView({
      nodes: currentNode ? [currentNode] : [{ id }],
      padding: '19%',
      duration: motionDuration(300),
      maxZoom: 2
    })
    if (previewOpenTimer.current !== null) {
      window.clearTimeout(previewOpenTimer.current)
    }
    previewOpenTimer.current = window.setTimeout(() => {
      previewOpenTimer.current = null
      setPreviewOpen(true)
    }, motionDuration(300) + 30)
    // 只在新的预览请求到达时处理：currentNode/fitView 取请求到达那次渲染的闭包值；
    // 清空请求与选中态变化都会触发重渲染，但不应取消这次打开（不能用 cleanup 清 timer）
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [previewRequest, id, clearNodePreviewRequest])
  const [panoramaOpen, setPanoramaOpen] = useState(false)
  const [ocrOpen, setOcrOpen] = useState(false)
  const textEditorOpen = useUIStore((state) => state.textEditorNodeId === id)
  const [shotplanLocatorOpen, setShotplanLocatorOpen] = useState(false)
  const [errorDetailOpen, setErrorDetailOpen] = useState(false)

  const shotplanRows = useMemo(() => {
    if (data.doc?.kind !== 'shotplan') return []
    const structured = data.doc.structured as
      { rows?: ShotPlanRow[] } | undefined
    if (structured?.rows) return structured.rows
    return parseShotPlanMarkdown(data.text ?? '').plan.rows
  }, [data.doc, data.text])

  const locateShot = (shotId: string): void => {
    setShotplanLocatorOpen(false)
    const target = useCanvasStore
      .getState()
      .nodes.find(
        (node) =>
          node.type === 'cine' &&
          node.data.kind === 'video' &&
          Array.isArray(node.data.shotIds) &&
          (node.data.shotIds as string[]).includes(shotId)
      )
    if (target) {
      void fitView({
        nodes: [target],
        padding: '19%',
        duration: motionDuration(300),
        maxZoom: 2
      })
    }
  }

  const handleShotplanRowDoubleClick = (event: MouseEvent): void => {
    if (data.doc?.kind !== 'shotplan') return
    const row = (event.target as HTMLElement | null)?.closest('tr')
    if (!row) return
    const table = row.closest('table')
    if (!table) return
    const rows = Array.from(table.querySelectorAll('tbody tr'))
    const index = rows.indexOf(row)
    const shot = shotplanRows[index]
    if (!shot) return
    event.stopPropagation()
    locateShot(shot.id)
  }

  const closeTextEditor = useUIStore((state) => state.closeTextEditor)
  const [previewRatio, setPreviewRatio] = useState<number | null>(null)
  const [audioMode, setAudioMode] = useState<AudioActionMode | null>(null)
  const [audioSelection, setAudioSelection] = useState({ start: 0, end: 0 })
  const [audioRate, setAudioRate] = useState(1)
  const [audioBusy, setAudioBusy] = useState(false)
  const [layerMerging, setLayerMerging] = useState(false)
  const [layerPanelOpen, setLayerPanelOpen] = useState(false)
  const [layerActiveId, setLayerActiveId] = useState<string | null>(null)
  const cardRef = useRef<HTMLDivElement>(null)

  const submitTitle = (): void => {
    const next = titleDraft.trim()
    setEditingTitle(false)
    if (next && next !== data.title) patchNodeData(id, { title: next })
  }

  const openTextEditor = (event?: React.MouseEvent): void => {
    event?.stopPropagation()
    useUIStore.getState().openTextEditor(id)
  }

  const saveText = (text: string, docKind: CanvasDocKind): void => {
    const nextKind = docKind ?? data.doc?.kind ?? 'note'
    useCanvasStore
      .getState()
      .applyCommands([
        nextKind !== (data.doc?.kind ?? 'note')
          ? { type: 'updateDocKind', nodeId: id, docKind: nextKind, text }
          : { type: 'updateText', nodeId: id, text }
      ])
    patchNodeData(id, { status: 'done' })
    closeTextEditor()
  }

  const uploadPlaceholderAsset = (): void => {
    const kind = data.kind
    if (kind !== 'image' && kind !== 'video' && kind !== 'audio') {
      showToast(t('node.uploadUnsupported'), 'error')
      return
    }

    const input = document.createElement('input')
    input.type = 'file'
    input.accept =
      kind === 'image' ? 'image/*' : kind === 'video' ? 'video/*' : 'audio/*'
    input.onchange = () => {
      const file = input.files?.[0]
      if (!file) return
      void (async () => {
        try {
          const asset = await window.api.scene.uploadAsset({
            kind,
            mime:
              file.type ||
              (kind === 'image'
                ? 'image/png'
                : kind === 'video'
                  ? 'video/mp4'
                  : 'audio/mpeg'),
            data: await file.arrayBuffer()
          })
          const output = {
            id: asset.id,
            path: asset.path,
            kind: asset.kind,
            createdAt: asset.createdAt,
            model: asset.model,
            width: asset.width,
            height: asset.height,
            duration: asset.duration,
            fps: asset.fps,
            hasAudio: asset.hasAudio
          }
          patchNodeData(id, {
            status: 'done',
            assetOnly: true,
            outputs: [output],
            selectedOutputId: output.id,
            workflowSlot: undefined
          })
          useUIStore.getState().requestFitView()
          showToast(t('node.uploaded'))
        } catch (error) {
          showToast(
            error instanceof Error ? error.message : String(error),
            'error'
          )
        }
      })()
    }
    input.click()
  }

  const retryGeneration = (): void => {
    const entry = useGenerationHistoryStore
      .getState()
      .entries.find((item) => item.nodeId === id)
    if (!entry) {
      showToast(t('node.paramsMissing'), 'error')
      return
    }
    patchNodeData(id, {
      status: 'queued',
      progress: 0,
      error: undefined,
      errorDetail: undefined
    })
    void useGenerationStore.getState().run(entry.request)
  }

  const localTask = data.localTask
  const rerunLocalTask = async (): Promise<void> => {
    if (!localTask) return
    const state = useCanvasStore.getState()
    const source = state.nodes.find(
      (node) => node.id === localTask.sourceNodeId
    )
    if (!source) {
      showToast(tn('nodeRunner.localTaskSourceMissing'), 'error')
      return
    }
    const result = await executeNodeOperation({
      nodeId: localTask.sourceNodeId,
      operationId: localTask.op,
      ...(localTask.itemId ? { itemId: localTask.itemId } : {})
    })
    if (!result.ok) {
      showToast(
        result.needsUi
          ? tn('nodeRunner.localTaskRerunFromSource')
          : (result.error ?? t('node.generateFailed')),
        'error'
      )
      return
    }
    useCanvasStore.getState().removeNodesByIds([id])
  }

  const outputs = data.outputs ?? []
  const selectedIndex = outputs.findIndex(
    (item) => item.id === data.selectedOutputId
  )
  const currentIndex = selectedIndex >= 0 ? selectedIndex : 0
  const current = outputs[currentIndex] ?? null
  const assetSyncPendingForCurrent = current
    ? assetSyncPending.includes(current.path)
    : false
  const assetSyncFailedForCurrent = current
    ? assetSyncFailed.includes(current.path)
    : false

  const assetSrc = current
    ? assetUrl(current.path, current.scope)
    : data.outputUrl
  const [imageThumbFailed, setImageThumbFailed] = useState(false)
  const [imageLoaded, setImageLoaded] = useState(false)
  // 画布缩放 <60% 时加载 512px 缩略图；≥60% 加载原图，保证放大后清晰。
  // 旧资产没有 thumbPath 时按 assets/img/<hash> 推导，缩略图缺失则在 onError 回退原图。
  // 预览/图层编辑始终使用原图。
  const derivedThumbPath =
    current?.kind === 'image'
      ? (current.thumbPath ??
        current.path.replace(
          /^assets\/img\/([^/]+)\.[^.]+$/,
          'assets/thumb/$1.png'
        ))
      : undefined
  const imageSrc =
    derivedThumbPath && !imageThumbFailed && zoom < 0.6
      ? assetUrl(derivedThumbPath, current?.scope ?? 'project')
      : assetSrc
  useEffect(() => {
    setImageThumbFailed(false)
  }, [current?.id, current?.thumbPath])
  useEffect(() => {
    setImageLoaded(false)
  }, [imageSrc])
  const layerGroup = current?.layerGroupId
    ? resolveLayerGroup(outputs, current.id)
    : null
  const showLayerComposite = Boolean(
    layerGroup && current?.op !== 'layer-merge'
  )
  const hasAttachedLayer = Boolean(
    layerGroup?.layers.some(
      (layer) => layer.layerAttached !== false && layer.layerVisible !== false
    )
  )
  const layerGroups = (() => {
    const map = new Map<string, OutputRef>()
    for (const output of outputs) {
      if (!output.layerGroupId || !output.layer) continue
      if (output.layer.zIndex === 0) map.set(output.layerGroupId, output)
    }
    return [...map.entries()].map(([groupId, base], index) => ({
      id: groupId,
      label:
        base.layer?.name?.trim() || t('node.layerGroup', { index: index + 1 })
    }))
  })()
  const activeLayer =
    layerGroup?.layers.find((layer) => layer.id === layerActiveId) ?? null
  const visibleLayerCount =
    layerGroup?.layers.filter(
      (layer) => layer.layerAttached !== false && layer.layerVisible !== false
    ).length ?? 0
  const detachedLayers = layerGroup
    ? outputs.filter(
        (output) =>
          output.layerGroupId === layerGroup.groupId &&
          output.layer &&
          output.layerAttached === false
      )
    : []
  const stemMode =
    data.stemMode === 'vocal' || data.stemMode === 'background'
      ? data.stemMode
      : null

  const activeProviderModel = useMemo(() => {
    const key = data.modelKey
    if (!key) return null
    const slash = key.indexOf('/')
    if (slash <= 0) return null
    const provider = providers.find((item) => item.id === key.slice(0, slash))
    const model = provider?.models.find(
      (item) => item.id === key.slice(slash + 1)
    )
    return provider && model ? { provider, model } : null
  }, [providers, data.modelKey])

  const capabilitySuggestion = useMemo(() => {
    if (localTask || stemMode || !activeProviderModel) return null
    const message = `${data.error ?? ''}\n${data.errorDetail ?? ''}`.trim()
    if (!message) return null
    return classifyCapabilityError({
      message,
      model: activeProviderModel.model
    })
  }, [activeProviderModel, data.error, data.errorDetail, localTask, stemMode])

  const suggestionText = capabilitySuggestion
    ? (() => {
        const options = {
          param: capabilitySuggestion.paramKey ?? '',
          mode: capabilitySuggestion.modeId ?? ''
        }
        switch (capabilitySuggestion.kind) {
          case 'parameter':
            return capabilitySuggestion.paramKey
              ? t('node.suggestionParameter', options)
              : t('node.suggestionParameterUnknown')
          case 'size':
            return t('node.suggestionSize')
          case 'ratio':
            return t('node.suggestionRatio')
          case 'mode':
            return t('node.suggestionMode', options)
          case 'auth':
            return t('node.suggestionAuth')
          case 'quota':
            return t('node.suggestionQuota')
        }
      })()
    : ''

  const canApplySuggestion =
    Boolean(capabilitySuggestion?.override) &&
    !stemMode &&
    !localTask &&
    !/^(local|sidecar|declarative):/.test(
      activeProviderModel?.provider.id ?? ''
    )

  const applyCapabilitySuggestion = async (): Promise<void> => {
    const target = activeProviderModel
    const override = capabilitySuggestion?.override
    if (!target || !override) return
    if (/^(local|sidecar|declarative):/.test(target.provider.id)) {
      showToast(t('node.suggestionLocal'), 'error')
      return
    }
    try {
      await useSettingsStore.getState().save({
        id: target.provider.id,
        type: target.provider.type,
        name: target.provider.name,
        baseUrl: target.provider.baseUrl,
        ...(target.provider.headers
          ? { headers: target.provider.headers }
          : {}),
        models: target.provider.models.map((model) =>
          model.id === target.model.id
            ? {
                ...model,
                profileOverrides: mergeProfileOverride(
                  model.profileOverrides ??
                    (model.preset
                      ? findModelPreset(model.preset)?.profileOverrides
                      : undefined),
                  override
                )
              }
            : model
        )
      })
      showToast(t('node.suggestionApplied'))
    } catch (error) {
      showToast(error instanceof Error ? error.message : String(error), 'error')
    }
  }

  const localTaskBusy = Boolean(localTask || stemMode)
  const statusBusy = data.status === 'queued' || data.status === 'running'
  // 运行中的节点一律显示「生成中」；只有真正的 error 才显示「失败」。
  // 本地任务（抠像/去字幕/分离/拉片）不走 runId，不能据此判中断。
  const isBusy = statusBusy && (Boolean(runningRunId) || localTaskBusy)
  const prevStatusBusyRef = useRef(statusBusy)
  const busyBaselineRef = useRef(current)
  useEffect(() => {
    const wasBusy = prevStatusBusyRef.current
    prevStatusBusyRef.current = statusBusy
    if (statusBusy) {
      busyBaselineRef.current = current
      return
    }
    if (!wasBusy || data.status !== 'idle') return
    if (!current || current === busyBaselineRef.current) return
    const el = cardRef.current
    if (!el) return
    el.classList.add('node-connect-pulse')
    const timer = window.setTimeout(
      () => el.classList.remove('node-connect-pulse'),
      380
    )
    return () => window.clearTimeout(timer)
  }, [statusBusy, data.status, current])
  const openErrorCheck = (): void => {
    useSettingsStore
      .getState()
      .openPanel(stemMode || localTask ? 'components' : 'models')
  }
  const retryFailed = (): void => {
    if (stemMode) void retryStemTask(id)
    else if (localTask) void rerunLocalTask()
    else retryGeneration()
  }
  const taskProgress =
    typeof data.progress === 'number' ? Math.round(data.progress) : null
  const busyLabel =
    data.status === 'queued'
      ? `${t('node.queued')}${
          typeof data.stemQueuePosition === 'number'
            ? ` · ${t('node.queuePosition', { position: data.stemQueuePosition })}`
            : '…'
        }`
      : stemMode
        ? `${t('node.separating')}${taskProgress !== null ? ` ${taskProgress}%` : '…'}`
        : localTaskBusy
          ? `${tn('nodeRunner.localTaskRunning')}${taskProgress !== null ? ` ${taskProgress}%` : '…'}`
          : null
  const cancelBusy = (): void => {
    if (cancelStemTaskFromNode(id)) return
    if (cancelVisionTaskFromNode(id)) return
    void cancelGeneration(id)
  }
  const mergeLayers = async (): Promise<void> => {
    if (!layerGroup || layerMerging) return
    setLayerMerging(true)
    try {
      await useCanvasStore.getState().mergeLayerGroup(id, layerGroup.groupId)
      showToast(t('node.merged'))
    } catch (error) {
      showToast(error instanceof Error ? error.message : String(error), 'error')
    } finally {
      setLayerMerging(false)
    }
  }
  const canPanorama = Boolean(
    current &&
    current.kind === 'image' &&
    (current.op === 'panorama' ||
      (previewRatio !== null && previewRatio >= 1.8))
  )

  const selectOutput = (output: OutputRef): void => {
    patchNodeData(id, { selectedOutputId: output.id })
    if (
      (data.kind === 'image' || data.kind === 'video') &&
      output.width &&
      output.height
    ) {
      const frame = data.mediaFrame ?? 'standard'
      const size = mediaFrameNodeSize(
        output.width,
        output.height,
        mediaFramePixels(frame)
      )
      resizeNode(id, size.height, size.width)
      if (currentNode?.parentId) {
        useCanvasStore.getState().syncGroupBounds(currentNode.parentId)
      }
    }
  }

  const shiftVersion = (delta: number): void => {
    const next = outputs[currentIndex + delta]
    if (next) selectOutput(next)
  }

  const saveMarkdown = async (): Promise<void> => {
    if (!data.text) return
    const result = await window.api.export.saveText(data.title, data.text)
    if (result.ok) {
      showToast(t('node.exported', { path: result.path ?? '' }))
    } else if (!result.canceled) {
      showToast(result.error ?? t('node.exportFailed'), 'error')
    }
  }

  const exportCurrent = async (): Promise<void> => {
    if (data.kind === 'text') {
      await saveMarkdown()
      return
    }
    if (!current) return
    const result = await window.api.export.asset(
      current.path,
      data.title,
      current.scope
    )
    if (result.ok) {
      showToast(t('node.exported', { path: result.path ?? '' }))
    } else if (!result.canceled) {
      showToast(result.error ?? t('node.exportFailed'), 'error')
    }
  }

  const openAudioTrim = (): void => {
    if (!current) return
    const duration = current.duration ?? 0
    if (!duration) {
      showToast(t('node.audioDurationFailed'), 'error')
      return
    }
    setAudioSelection({ start: 0, end: duration })
    setAudioRate(1)
    setAudioBusy(false)
    setAudioMode('trim')
  }

  const openAudioSpeed = (): void => {
    if (!current) return
    setAudioRate(1)
    setAudioBusy(false)
    setAudioMode('speed')
  }

  const submitAudio = async (): Promise<void> => {
    if (!current || !audioMode || audioBusy || !absolute) return

    if (
      audioMode === 'trim' &&
      audioSelection.end - audioSelection.start < 0.1
    ) {
      showToast(t('node.trimTooShort'), 'error')
      return
    }

    const label =
      audioMode === 'trim'
        ? t('node.trim')
        : t('node.speed', { rate: audioRate.toFixed(2) })
    const targetId = useCanvasStore
      .getState()
      .addPendingNodes(
        'audio',
        { x: absolute.x + nodeWidth + 48, y: absolute.y },
        1,
        `${data.title} · ${label}`,
        id
      )[0]

    setAudioBusy(true)

    try {
      if (audioMode === 'trim') {
        const { asset } = await window.api.media.trimAudio({
          path: current.path,
          ...(current.scope ? { scope: current.scope } : {}),
          start: audioSelection.start,
          end: audioSelection.end
        })
        applyOutput(targetId, asset, 'audio-trim')
        showToast(
          t('node.trimmed', {
            duration: timeLabel(audioSelection.end - audioSelection.start)
          })
        )
      } else {
        const { asset } = await window.api.media.audioSpeed({
          path: current.path,
          ...(current.scope ? { scope: current.scope } : {}),
          rate: audioRate
        })
        applyOutput(targetId, asset, 'audio-speed')
        showToast(t('node.speedChanged', { rate: audioRate.toFixed(2) }))
      }
      setAudioMode(null)
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      patchNodeData(targetId, { status: 'error', error: message })
      showToast(message, 'error')
    } finally {
      setAudioBusy(false)
    }
  }

  const openFromHandle = (event: React.MouseEvent): void => {
    event.stopPropagation()
    const rect = (event.currentTarget as HTMLElement).getBoundingClientRect()
    const center = {
      x: rect.left + rect.width / 2,
      y: rect.top + rect.height / 2
    }

    openMenu({
      screen: { x: rect.right + 10, y: rect.top - 6 },
      flow: screenToFlowPosition(center),
      source: { nodeId: id, handle: 'source' }
    })
  }

  const createStudio = (event: React.MouseEvent): void => {
    event.stopPropagation()
    const studioId = createStudioFromNode(id)
    if (studioId) useStudioStore.getState().openStudio(studioId)
  }

  useEffect(() => {
    if (!selected) setAudioMode(null)
  }, [selected])

  useEffect(() => {
    if (data.status !== 'error') setErrorDetailOpen(false)
  }, [data.status])

  useEffect(() => {
    if (!previewOpen) return
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') setPreviewOpen(false)
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [previewOpen])

  // 预览底部 dock：复用节点工具栏的主操作，经 NodeToolbar 的命令通道执行；
  // 带二级菜单的操作在移动端转既有移动工具表，桌面端由 activate 默认流程处理
  const previewVisibleOps = current
    ? operationsForKind(data.kind).filter((op) => !op.uiHidden)
    : []
  const previewPinnedIds =
    pinnedToolbar?.[data.kind] ?? defaultPrimaryForKind(data.kind)
  const previewPrimaryOps = previewVisibleOps
    .filter((op) => previewPinnedIds.includes(op.id))
    .slice(0, TOOLBAR_MAX_PRIMARY)
  const previewOpCtx = {
    kind: data.kind,
    hasOutput: true,
    hasAudio: current?.hasAudio,
    modelKey: data.modelKey
  }
  const previewOpLabel = (op: NodeOperation): string =>
    op.labelKey ? nt(op.labelKey) : op.label
  const previewItemLabel = (item?: OperationMenuItem): string =>
    item ? (item.labelKey ? nt(item.labelKey) : item.label) : ''
  const previewItemHint = (item: OperationMenuItem): string | undefined =>
    item.hintKey ? nt(item.hintKey) : item.hint
  const previewOpReason = (op: NodeOperation): string | null => {
    const reason = op.disabledReason?.(previewOpCtx) ?? null
    if (!reason) return null
    return op.disabledReasonKey ? nt(op.disabledReasonKey) : reason
  }
  const selectOnlyPreviewNode = (): void => {
    const store = useCanvasStore.getState()
    store.onNodesChange(
      store.nodes.map((entry) => ({
        type: 'select' as const,
        id: entry.id,
        selected: entry.id === id
      }))
    )
    store.setSelectionSource(null)
  }
  const activatePreviewOp = (op: NodeOperation): void => {
    const reason = previewOpReason(op)
    if (reason) {
      showToast(reason, 'error')
      return
    }
    setPreviewOpen(false)
    selectOnlyPreviewNode()
    if (op.menu?.length && isMobileWeb()) {
      useMobileCanvasStore.getState().openSheet('tools', id)
      return
    }
    useUIStore
      .getState()
      .runNodeCommand({ nodeId: id, action: 'operation', opId: op.id })
  }
  const openPreviewMoreTools = (): void => {
    setPreviewOpen(false)
    selectOnlyPreviewNode()
    if (isMobileWeb()) {
      useMobileCanvasStore.getState().openSheet('tools', id)
    }
  }

  return (
    <>
      <div
        data-cnode
        data-selected={selected || undefined}
        data-low-detail={lowDetail || undefined}
        className="group relative flex h-full w-full flex-col"
        onDoubleClick={(event) => {
          const target = event.target as HTMLElement
          if (target.closest('button, input, textarea, a')) return
          event.stopPropagation()
          if (data.doc?.kind === 'shotplan') {
            setShotplanLocatorOpen(true)
            return
          }
          void fitView({
            nodes: currentNode ? [currentNode] : [{ id }],
            padding: '19%',
            duration: motionDuration(300),
            maxZoom: 2
          })
        }}
      >
        {selected &&
        !multiSelected &&
        selectionSource !== 'box' &&
        !readOnly &&
        current &&
        !isBusy &&
        !subjectEditor &&
        data.kind !== 'study' ? (
          <NodeToolbar
            nodeId={id}
            kind={data.kind}
            current={current}
            align={toolbarAlign}
            cardRef={cardRef}
            onDownload={() => void exportCurrent()}
            onExpand={() => {
              if (data.kind === 'text') openTextEditor()
              else setPreviewOpen(true)
            }}
            onEdit={data.kind === 'text' ? () => openTextEditor() : undefined}
            onAudioTrim={data.kind === 'audio' ? openAudioTrim : undefined}
            onAudioSpeed={data.kind === 'audio' ? openAudioSpeed : undefined}
            libraryAction={
              current.kind !== 'text'
                ? {
                    label:
                      current.scope === 'global'
                        ? t('node.inLibrary')
                        : t('node.addToLibrary'),
                    title:
                      current.scope === 'global'
                        ? t('node.alreadyInLibrary')
                        : t('node.addToLibraryHint'),
                    onClick: () =>
                      openLibraryPicker([
                        {
                          sourcePath: current.path,
                          scope: current.scope ?? 'project',
                          name: data.title
                        }
                      ])
                  }
                : undefined
            }
          />
        ) : null}

        {selected &&
        !multiSelected &&
        selectionSource !== 'box' &&
        !current &&
        !isBusy &&
        !isMobileWeb() ? (
          <div
            data-node-chrome
            className="nodrag nopan [-webkit-app-region:no-drag] absolute bottom-[calc(100%+var(--node-toolbar-offset,10px))] left-1/2 z-10 flex h-9 items-center gap-px rounded-card border border-border bg-surface px-1.5 text-fg whitespace-nowrap shadow-float [translate:-50%_0] [transform:scale(var(--canvas-zoom-inverse,1))] [transform-origin:bottom_center]"
          >
            {data.kind === 'text' ? (
              <>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="gap-[3px] !rounded-md !px-[5px] !text-xs !font-normal"
                  title={t('node.editText')}
                  onClick={(event) => {
                    event.stopPropagation()
                    openTextEditor()
                  }}
                >
                  <Icon name="edit" size={14} />
                  <span>{t('node.edit')}</span>
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="gap-[3px] !rounded-md !px-[5px] !text-xs !font-normal"
                  title={t('node.downloadMarkdown')}
                  disabled={!data.text}
                  onClick={(event) => {
                    event.stopPropagation()
                    void saveMarkdown()
                  }}
                >
                  <Icon name="download" size={14} />
                  <span>{t('node.download')}</span>
                </Button>
              </>
            ) : null}
            {!readOnly ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="gap-[3px] !rounded-md !px-[5px] !text-xs !font-normal"
                title={t('node.createStudio')}
                onClick={createStudio}
              >
                <Icon name="film" size={14} />
                <span>{t('node.studio')}</span>
              </Button>
            ) : null}
          </div>
        ) : null}

        <div
          className="flex h-7 shrink-0 items-center gap-[5px] overflow-hidden pl-1 text-xs whitespace-nowrap text-fg-muted group-data-[selected]:text-fg"
          onDoubleClick={(event) => {
            event.stopPropagation()
            setTitleDraft(data.title)
            setEditingTitle(true)
          }}
        >
          <Icon name={NODE_ICON[data.kind]} size={12} />
          {editingTitle ? (
            <Input
              className="nodrag nopan !h-5 !w-[140px] !rounded-md !border-border-strong !bg-surface-hover !px-1.5 !text-xs"
              value={titleDraft}
              autoFocus
              onChange={(event) => setTitleDraft(event.target.value)}
              onBlur={submitTitle}
              onKeyDown={(event) => {
                if (event.key === 'Enter') submitTitle()
                if (event.key === 'Escape') setEditingTitle(false)
              }}
              onClick={(event) => event.stopPropagation()}
            />
          ) : (
            <span className="min-w-0 truncate">{data.title}</span>
          )}
          {remoteEditor ? (
            <span
              className="ml-1.5 flex shrink-0 items-center gap-1 rounded-pill bg-surface-hover px-1.5 py-px text-[10px] leading-[14px] text-fg-subtle"
              title={t('node.editingBy', { name: remoteEditor.name })}
            >
              <span
                className="h-1.5 w-1.5 rounded-full"
                style={{
                  backgroundColor: colorForPresence(remoteEditor.userId)
                }}
              />
              {t('node.editingBy', { name: remoteEditor.name })}
            </span>
          ) : null}
          {data.doc ? (
            <span
              className={`ml-1.5 shrink-0 rounded-pill px-1.5 py-px text-[10px] leading-[14px] ${
                data.doc.parseError
                  ? 'bg-[color-mix(in_srgb,var(--warning)_14%,transparent)] text-warning'
                  : 'bg-surface-hover text-fg-subtle'
              }`}
            >
              {tDoc(`kind.${data.doc.kind}`)}
            </span>
          ) : null}
          {data.doc &&
          (data.doc.kind === 'script' || data.doc.kind === 'shotplan') ? (
            <Button
              type="button"
              variant="ghost"
              size="none"
              className={`nodrag nopan ml-1 shrink-0 !h-auto !min-h-0 !rounded-pill !px-1.5 !py-px !text-[10px] !font-normal leading-[14px] ${
                data.doc.confirmedAt
                  ? 'bg-[color-mix(in_srgb,var(--success)_14%,transparent)] text-success'
                  : 'bg-surface-hover text-fg-subtle hover:text-fg'
              }`}
              title={tDoc('confirmHint')}
              onClick={(event) => {
                event.stopPropagation()
                if (!data.doc || data.doc.parseError) return
                useCanvasStore.getState().applyCommands([
                  {
                    type: 'updateNodeData',
                    nodeId: id,
                    data: {
                      doc: {
                        ...data.doc,
                        confirmedAt: new Date().toISOString()
                      }
                    }
                  }
                ])
              }}
            >
              {data.doc.confirmedAt ? tDoc('confirmed') : tDoc('confirm')}
            </Button>
          ) : null}
          {data.doc?.parseError ? (
            <span
              className="ml-1 shrink-0 text-[10px] text-warning"
              title={tDoc('parseErrorAt', {
                line: data.doc.parseError.line,
                code: tDoc(`issue.${data.doc.parseError.code}` as never)
              })}
            >
              {tDoc('parseError')}
            </span>
          ) : null}
          {data.pipelineStale ? (
            <span className="ml-1 shrink-0 text-[10px] text-warning">
              {tDoc('stale')}
            </span>
          ) : null}
          {data.pipelineWaiting ? (
            <span className="ml-1 shrink-0 text-[10px] text-fg-subtle">
              {tDoc('waiting')}
            </span>
          ) : null}
          {data.kind !== 'audio' && data.status === 'done' ? (
            <span className="ml-1.5 shrink-0 text-[10px] text-success">
              {t('node.completed')}
            </span>
          ) : null}
          {statusBusy ? (
            <span className="ml-1.5 shrink-0 text-[10px] text-fg-subtle">
              {t('node.generating')}
            </span>
          ) : null}
          {data.status === 'error' ? (
            <span className="ml-1.5 shrink-0 text-[10px] text-danger">
              {t('node.failed')}
            </span>
          ) : null}
          {current && assetSyncFailedForCurrent ? (
            <span className="ml-1.5 flex shrink-0 items-center gap-1 rounded-pill bg-[color-mix(in_srgb,var(--danger)_14%,transparent)] px-1.5 py-px text-[10px] leading-[14px] text-danger">
              <span>{tAssetSync('assetSync.failed')}</span>
              <Button
                type="button"
                variant="ghost"
                size="none"
                className="nodrag nopan !h-auto !min-h-0 !rounded-pill !bg-transparent !px-1 !py-px !text-[10px] !font-normal leading-[14px] text-danger hover:!bg-[color-mix(in_srgb,var(--danger)_12%,transparent)] hover:!text-danger"
                title={tAssetSync('assetSync.retry')}
                onClick={(event) => {
                  event.stopPropagation()
                  void window.api.team.retryAssetUploads?.()
                }}
              >
                <Icon name="refresh" size={10} />
                <span className="ml-0.5">{tAssetSync('assetSync.retry')}</span>
              </Button>
            </span>
          ) : current && assetSyncPendingForCurrent ? (
            <span className="ml-1.5 shrink-0 rounded-pill bg-surface-hover px-1.5 py-px text-[10px] leading-[14px] text-fg-subtle">
              {tAssetSync('assetSync.pending')}
            </span>
          ) : null}
          <div className="ml-auto flex shrink-0 items-center gap-1 pl-1">
            {data.kind === 'audio' && current?.duration ? (
              <span className="pr-0.5 text-[11px] tabular-nums text-fg-subtle">
                {timeLabel(current.duration, false)}
              </span>
            ) : null}
            {outputs.length > 1 && !isBusy ? (
              <div
                className="nodrag nopan flex items-center gap-0.5"
                onDoubleClick={(event) => event.stopPropagation()}
              >
                <Button
                  type="button"
                  variant="ghost"
                  size="none"
                  className={VERSION_BTN_CLASS}
                  title={t('node.earlierVersions')}
                  disabled={currentIndex >= outputs.length - 1}
                  onClick={() => shiftVersion(1)}
                >
                  <Icon name="chevron-left" size={11} />
                </Button>
                <span className="min-w-[24px] text-center text-[11px] leading-none tabular-nums text-fg-subtle">
                  {outputs.length - currentIndex}/{outputs.length}
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="none"
                  className={VERSION_BTN_CLASS}
                  title={t('node.laterVersions')}
                  disabled={currentIndex <= 0}
                  onClick={() => shiftVersion(-1)}
                >
                  <Icon name="chevron-right" size={11} />
                </Button>
              </div>
            ) : null}
          </div>
        </div>

        <div
          ref={cardRef}
          data-node-card
          className={`relative flex min-h-0 flex-1 flex-col rounded-card bg-surface-raised shadow-node transition-colors duration-[120ms] ${
            showLayerComposite ? 'overflow-visible' : 'overflow-hidden'
          } ${
            selected && !nodeEditorActive
              ? 'border-[1.5px] border-border-selected'
              : 'border border-border group-hover:border-border-strong'
          } ${attachTargetNodeId === id ? 'ring-2 ring-accent ring-offset-2 ring-offset-canvas' : ''}${enterAnimation ? ' node-enter' : ''}${removing ? ' animate-[node-out_160ms_ease-in_forwards]' : ''}`}
        >
          <div
            className={`relative flex min-h-0 flex-1 ${
              showLayerComposite ? 'overflow-visible' : 'overflow-hidden'
            } ${
              data.kind === 'study' || data.kind === 'audio'
                ? 'items-stretch justify-start'
                : 'items-center justify-center'
            } ${data.kind === 'study' ? 'px-[10px] pt-2 pb-[10px]' : ''}`}
          >
            {lowDetail ? (
              data.kind === 'study' ? (
                <div className="flex h-full w-full flex-col justify-center gap-1 p-2 text-[10px] leading-[1.4] text-fg-subtle">
                  <span className="truncate">{t('studyNode.filmStudy')}</span>
                  {data.studySummary ? (
                    <span className="truncate">
                      {t('studyNode.shotCount', {
                        count:
                          data.studySummary.shotCount ??
                          data.studySummary.segmentCount
                      })}
                    </span>
                  ) : null}
                </div>
              ) : data.kind === 'audio' ? (
                <div className="flex h-full w-full items-center justify-center text-[11px] tabular-nums text-fg-subtle">
                  {timeLabel(current?.duration ?? 0, false)}
                </div>
              ) : data.kind === 'model3d' ? (
                <div className="flex h-full w-full items-center justify-center text-fg-subtle">
                  <Icon name="model3d" size={20} />
                </div>
              ) : current?.kind === 'video' || data.kind === 'video' ? (
                <VideoPreview
                  src={assetSrc ?? null}
                  path={current?.path}
                  fps={current?.fps}
                  nodeWidth={nodeWidth}
                  alpha={Boolean(current?.model?.includes('视频抠像'))}
                />
              ) : imageSrc ? (
                <img
                  src={imageSrc}
                  alt=""
                  className={`transparent-checker h-full w-full object-cover transition-opacity duration-200 ${imageLoaded ? 'opacity-100' : 'opacity-0'}`}
                  loading="lazy"
                  decoding="async"
                  onLoad={() => setImageLoaded(true)}
                  onError={() => {
                    if (imageSrc !== assetSrc) setImageThumbFailed(true)
                  }}
                />
              ) : data.kind === 'text' && data.text ? (
                <div className="line-clamp-4 whitespace-pre-wrap p-2 text-[10px] leading-[1.4] text-fg-subtle">
                  {data.text}
                </div>
              ) : (
                <div className="h-full w-full bg-surface-hover" />
              )
            ) : data.status === 'error' &&
              outputs.length === 0 &&
              data.kind !== 'study' ? (
              <NodeErrorPanel
                title={data.title}
                error={data.error ?? t('node.generateFailed')}
                detail={data.errorDetail}
                model={data.modelKey}
                suggestion={
                  capabilitySuggestion
                    ? {
                        text: suggestionText,
                        canApply: canApplySuggestion
                      }
                    : undefined
                }
                onApplySuggestion={() => void applyCapabilitySuggestion()}
                local={Boolean(stemMode || localTask)}
                compact={data.kind === 'audio'}
                onCheck={openErrorCheck}
                onRetry={retryFailed}
              />
            ) : data.kind === 'study' ? (
              <StudyNodeCard nodeId={id} data={data} />
            ) : data.kind === 'model3d' ? (
              <Model3dNodeBody nodeId={id} data={data} current={current} />
            ) : (
              <>
                {data.kind === 'audio' ? (
                  <AudioPlayer
                    src={assetSrc ?? null}
                    path={current?.path}
                    scope={current?.scope}
                    busy={isBusy}
                    busyProgress={stemMode ? taskProgress : null}
                    busyLabel={busyLabel ?? undefined}
                    onCancel={cancelBusy}
                    selecting={audioMode === 'trim'}
                    selection={audioMode === 'trim' ? audioSelection : null}
                    onSelect={(start, end) => setAudioSelection({ start, end })}
                  />
                ) : assetSrc && current?.kind === 'text' ? (
                  <div
                    className={MARKDOWN_CLASS}
                    onDoubleClick={handleShotplanRowDoubleClick}
                    dangerouslySetInnerHTML={{
                      __html: renderMarkdown(
                        data.text ?? t('node.textGenerated')
                      )
                    }}
                  />
                ) : assetSrc &&
                  (current?.kind === 'video' || data.kind === 'video') ? (
                  subjectEditor && current ? (
                    <SubjectEditOverlay
                      nodeId={id}
                      current={current}
                      src={assetSrc}
                      mode={subjectEditor.subjectMode ?? 'remove'}
                      cardRef={cardRef}
                      onClose={() => useUIStore.getState().closeInlineEditor()}
                    />
                  ) : (
                    <VideoPreview
                      src={assetSrc}
                      path={current?.path}
                      fps={current?.fps}
                      nodeWidth={nodeWidth}
                      alpha={Boolean(current?.model?.includes('视频抠像'))}
                      onMediaSize={(width, height) =>
                        syncNodeSizeToMedia(id, width, height)
                      }
                    />
                  )
                ) : assetSrc ? (
                  showLayerComposite && layerGroup && !nodeEditorActive ? (
                    <LayerEditorOverlay
                      nodeId={id}
                      group={layerGroup}
                      activeLayerId={layerActiveId}
                      onActiveLayerChange={setLayerActiveId}
                      cardRef={cardRef}
                    />
                  ) : (
                    <img
                      src={imageSrc}
                      alt=""
                      className={`transparent-checker h-full w-full object-cover transition-opacity duration-200 ${imageLoaded ? 'opacity-100' : 'opacity-0'}`}
                      loading="lazy"
                      decoding="async"
                      onLoad={(event) => {
                        setImageLoaded(true)
                        syncNodeSizeToMedia(
                          id,
                          event.currentTarget.naturalWidth,
                          event.currentTarget.naturalHeight
                        )
                      }}
                      onError={() => {
                        if (imageSrc !== assetSrc) setImageThumbFailed(true)
                      }}
                    />
                  )
                ) : data.workflowSlot === 'upload' ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="none"
                    className="nodrag nopan flex flex-col items-center gap-2 rounded-md border border-dashed border-border-strong px-4 py-3 !text-[11px] !font-normal text-fg-subtle transition-colors hover:border-link hover:text-fg"
                    onClick={(event) => {
                      event.stopPropagation()
                      uploadPlaceholderAsset()
                    }}
                  >
                    <Icon name="plus" size={20} />
                    <span>{t('node.clickUpload')}</span>
                  </Button>
                ) : data.workflowSlot === 'generate' ? (
                  <div className="flex flex-col items-center gap-1.5 text-[11px] text-fg-subtle">
                    <Icon name="image" size={28} />
                    <span>{t('node.pending')}</span>
                  </div>
                ) : data.kind === 'text' && data.text ? null : (
                  <Icon
                    name={NODE_ICON[data.kind]}
                    size={data.kind === 'text' ? 44 : 40}
                    className="shrink-0 text-fg-subtle"
                  />
                )}

                {!assetSrc && data.kind === 'text' && data.text ? (
                  <div
                    className={MARKDOWN_CLASS}
                    onDoubleClick={handleShotplanRowDoubleClick}
                    dangerouslySetInnerHTML={{
                      __html: renderMarkdown(data.text)
                    }}
                  />
                ) : null}

                {!nodeEditorActive && !inlineActive && showLayerComposite ? (
                  <span
                    data-node-chrome
                    className="nodrag nopan pointer-events-none absolute left-2 top-2 z-[4] max-w-[calc(100%-16px)] truncate rounded-pill bg-[var(--media-chip-bg)] px-2 py-0.5 text-[10px] leading-4 whitespace-nowrap text-media-text backdrop-blur-[4px]"
                  >
                    {t('node.backgroundLocked')}
                  </span>
                ) : !nodeEditorActive &&
                  !inlineActive &&
                  current?.layer &&
                  !current.detachedFrom ? (
                  <span
                    data-node-chrome
                    className="nodrag nopan pointer-events-none absolute top-2 left-2 z-[4] max-w-[calc(100%-16px)] truncate rounded-pill bg-[var(--media-chip-bg)] px-2 py-0.5 text-[10px] leading-4 whitespace-nowrap text-media-text backdrop-blur-[4px]"
                  >
                    {current.layer.zIndex === 0
                      ? t('node.baseImage')
                      : current.layer.name?.trim() ||
                        t('node.layerIndex', { index: current.layer.zIndex })}
                  </span>
                ) : null}

                {!inlineActive && current?.textRecognition?.text ? (
                  <Button
                    type="button"
                    data-node-chrome
                    variant="ghost"
                    size="none"
                    className="nodrag nopan !absolute top-2 right-2 z-[5] !h-[22px] !rounded-pill !bg-[var(--media-chip-bg)] !px-2 !text-[10px] !font-normal !tracking-[0.04em] !text-media-text backdrop-blur-[4px] hover:!bg-[var(--media-chip-bg-strong)] hover:!text-media-text"
                    title={t('node.viewOcr')}
                    onClick={(event) => {
                      event.stopPropagation()
                      setOcrOpen(true)
                    }}
                  >
                    OCR
                  </Button>
                ) : null}

                {isBusy && data.kind !== 'audio' ? (
                  <div className="absolute inset-0 z-[2] flex flex-col items-center justify-center bg-surface-raised">
                    <div className="rounded-card border border-border bg-canvas px-3.5 py-2 text-xs text-fg">
                      {busyLabel ?? t('node.generating')}
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="none"
                      className="nodrag nopan absolute bottom-3.5 left-1/2 -translate-x-1/2 !text-[11px] !font-normal !text-fg-subtle hover:!bg-transparent hover:!text-fg"
                      onClick={(event) => {
                        event.stopPropagation()
                        cancelBusy()
                      }}
                    >
                      {t('node.cancelTask')}
                    </Button>
                    <div className="pointer-events-none absolute inset-x-0 bottom-0 h-[3px] overflow-hidden bg-link/15">
                      {taskProgress !== null ? (
                        <div
                          className="h-full w-full origin-left bg-accent transition-transform duration-300 ease-out"
                          style={{
                            transform: `scaleX(${taskProgress / 100})`
                          }}
                        />
                      ) : (
                        <div className="node-busy-bar h-full w-1/3 bg-accent/70 [animation:busy-slide_1.4s_ease-in-out_infinite]" />
                      )}
                    </div>
                  </div>
                ) : null}

                {data.status === 'error' &&
                errorDetailOpen &&
                outputs.length > 0 ? (
                  <NodeErrorPanel
                    overlay
                    compact={data.kind === 'audio'}
                    title={data.title}
                    error={data.error ?? t('node.generateFailed')}
                    detail={data.errorDetail}
                    model={data.modelKey}
                    suggestion={
                      capabilitySuggestion
                        ? {
                            text: suggestionText,
                            canApply: canApplySuggestion
                          }
                        : undefined
                    }
                    onApplySuggestion={() => void applyCapabilitySuggestion()}
                    local={Boolean(stemMode || localTask)}
                    onClose={() => setErrorDetailOpen(false)}
                    onCheck={openErrorCheck}
                    onRetry={retryFailed}
                  />
                ) : null}

                {data.status === 'error' &&
                (lowDetail || outputs.length > 0) ? (
                  <div className="absolute right-2 bottom-2 left-2 flex max-w-[520px] flex-col gap-1 rounded-md bg-[color-mix(in_srgb,var(--danger)_14%,transparent)] px-2 py-1.5 text-[11px] leading-[1.5] text-danger">
                    <span className="line-clamp-2 min-w-0">
                      {data.error ?? t('node.generateFailed')}
                    </span>
                    <div className="flex items-center justify-end gap-1.5">
                      {outputs.length > 0 ? (
                        <Button
                          type="button"
                          variant="ghost"
                          size="none"
                          className="nodrag nopan !h-6 shrink-0 !rounded-md !bg-transparent !px-1.5 !text-[11px] !font-normal !text-danger hover:!bg-[color-mix(in_srgb,var(--danger)_12%,transparent)] hover:!text-danger"
                          onClick={(event) => {
                            event.stopPropagation()
                            setErrorDetailOpen(true)
                          }}
                        >
                          <Icon name="chevron-down" size={12} />
                          <span className="ml-1">
                            {t('node.errorDetailShort')}
                          </span>
                        </Button>
                      ) : null}
                      {stemMode || localTask ? (
                        <Button
                          type="button"
                          variant="ghost"
                          size="none"
                          className="nodrag nopan !h-6 shrink-0 !rounded-md !border !border-[color-mix(in_srgb,var(--danger)_45%,transparent)] !bg-transparent !px-2 !text-[11px] !font-normal !text-danger hover:!bg-[color-mix(in_srgb,var(--danger)_12%,transparent)] hover:!text-danger"
                          onClick={(event) => {
                            event.stopPropagation()
                            openErrorCheck()
                          }}
                        >
                          {t('node.checkComponents')}
                        </Button>
                      ) : (
                        <Button
                          type="button"
                          variant="ghost"
                          size="none"
                          className="nodrag nopan !h-6 shrink-0 !rounded-md !border !border-[color-mix(in_srgb,var(--danger)_45%,transparent)] !bg-transparent !px-2 !text-[11px] !font-normal !text-danger hover:!bg-[color-mix(in_srgb,var(--danger)_12%,transparent)] hover:!text-danger"
                          onClick={(event) => {
                            event.stopPropagation()
                            openErrorCheck()
                          }}
                        >
                          {t('node.checkModelConfig')}
                        </Button>
                      )}
                      <Button
                        type="button"
                        variant="ghost"
                        size="none"
                        className="nodrag nopan !h-6 shrink-0 !rounded-md !border !border-[color-mix(in_srgb,var(--danger)_45%,transparent)] !bg-transparent !px-2 !text-[11px] !font-normal !text-danger hover:!bg-[color-mix(in_srgb,var(--danger)_12%,transparent)] hover:!text-danger"
                        onClick={(event) => {
                          event.stopPropagation()
                          retryFailed()
                        }}
                      >
                        {stemMode
                          ? t('node.retrySeparate')
                          : localTask
                            ? tn('nodeRunner.rerunLocalTask')
                            : t('node.regenerate')}
                      </Button>
                    </div>
                  </div>
                ) : null}
              </>
            )}
          </div>

          {attachTargetNodeId === id ? (
            <div className="pointer-events-none absolute inset-x-0 top-3 z-[13] flex justify-center">
              <div className="rounded-pill bg-accent px-3 py-1 text-[11px] text-accent-text shadow-float">
                {t('node.dropToRestore')}
              </div>
            </div>
          ) : null}

          {storyboardIndex > 0 ? (
            <span className="pointer-events-none absolute bottom-2.5 left-2.5 z-[2] text-xl leading-none font-semibold text-media-text/[0.92] [text-shadow:var(--media-text-shadow)]">
              {String(storyboardIndex).padStart(2, '0')}
            </span>
          ) : null}
        </div>

        {!nodeEditorActive &&
        !inlineActive &&
        showLayerComposite &&
        hasAttachedLayer ? (
          <div
            data-node-chrome
            className="nodrag nopan absolute left-1/2 top-[calc(100%+6px)] z-[12] w-max max-w-[calc(100vw-32px)] [translate:-50%_0] [transform:scale(var(--canvas-zoom-inverse,1))] [transform-origin:top_center]"
          >
            {layerPanelOpen && layerGroup ? (
              <div className="absolute bottom-full left-0 mb-2 w-[260px] max-w-[calc(100vw-24px)]">
                <LayerEditorPanel
                  group={layerGroup}
                  groups={layerGroups}
                  detachedLayers={detachedLayers}
                  activeLayerId={layerActiveId}
                  onSelectGroup={(groupId) => {
                    const base = outputs.find(
                      (output) =>
                        output.layerGroupId === groupId &&
                        output.layer?.zIndex === 0
                    )
                    if (base) selectOutput(base)
                  }}
                  onActiveLayerChange={setLayerActiveId}
                  onUpdateLayer={(layerId, patch) =>
                    useCanvasStore
                      .getState()
                      .updateOutputLayer(id, layerId, patch)
                  }
                  onRestore={(output) => {
                    try {
                      useCanvasStore
                        .getState()
                        .restoreDetachedLayer(id, output.id)
                      showToast(t('node.layerRestored'))
                    } catch (error) {
                      showToast(
                        error instanceof Error ? error.message : String(error),
                        'error'
                      )
                    }
                  }}
                />
              </div>
            ) : null}

            <div className="flex items-center gap-1.5 rounded-card border border-border bg-surface-raised px-2 py-1 shadow-float">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                className="shrink-0 !rounded-md !px-2 !text-[10.5px]"
                onClick={(event) => {
                  event.stopPropagation()
                  setLayerPanelOpen((value) => !value)
                }}
              >
                <Icon name="layers" size={12} />
                <span className="ml-1">
                  {t('node.layerCount', { count: visibleLayerCount })}
                </span>
              </Button>
              {activeLayer ? (
                <span className="max-w-[180px] min-w-0 truncate text-[10px] text-fg-subtle">
                  {activeLayer.layer?.name?.trim() ||
                    t('node.layerIndex', {
                      index: activeLayer.layer?.zIndex ?? ''
                    })}
                </span>
              ) : (
                <span className="max-w-[180px] min-w-0 truncate text-[10px] text-fg-subtle">
                  {t('node.adjustLayer')}
                </span>
              )}
              {detachedLayers.length > 0 ? (
                <span className="shrink-0 rounded-pill bg-surface-hover px-1.5 py-0.5 text-[10px] text-fg-muted">
                  {t('node.detached', { count: detachedLayers.length })}
                </span>
              ) : null}
              <Button
                type="button"
                variant="primary"
                size="sm"
                className="shrink-0 !rounded-md !px-3 !text-[11px]"
                disabled={layerMerging}
                onClick={(event) => {
                  event.stopPropagation()
                  void mergeLayers()
                }}
              >
                {layerMerging ? t('node.merging') : t('node.merge')}
              </Button>
            </div>
          </div>
        ) : null}

        {data.kind === 'audio' &&
        audioMode &&
        selected &&
        currentNode?.type === 'cine' ? (
          <AudioActionBarHost
            node={currentNode}
            parent={parentNode}
            width={nodeWidth}
            height={nodeHeight}
            mode={audioMode}
            duration={current?.duration ?? 0}
            selection={audioSelection}
            rate={audioRate}
            busy={audioBusy}
            onSelectionChange={(start, end) =>
              setAudioSelection({ start, end })
            }
            onRateChange={setAudioRate}
            onClose={() => setAudioMode(null)}
            onSubmit={() => void submitAudio()}
          />
        ) : null}

        <Handle
          type="target"
          position={Position.Left}
          data-handle="left"
          title={t('node.receiveUpstream')}
        >
          <Icon name="plus" size={12} />
        </Handle>

        <Handle
          type="source"
          position={Position.Right}
          data-handle="right"
          title={t('node.createDownstream')}
          onClick={openFromHandle}
        >
          <Icon name="plus" size={12} />
        </Handle>
      </div>
      <TextEditorDialog
        open={textEditorOpen}
        title={data.title}
        initialText={data.text ?? ''}
        docKind={data.doc?.kind}
        editingNodeId={id}
        onClose={closeTextEditor}
        onSave={saveText}
      />
      <ShotplanLocatorDialog
        open={shotplanLocatorOpen}
        rows={shotplanRows}
        onClose={() => setShotplanLocatorOpen(false)}
        onLocate={locateShot}
      />
      <Dialog
        open={ocrOpen}
        onClose={() => setOcrOpen(false)}
        title={t('node.ocrResult')}
        size="md"
      >
        <div className="max-h-[50vh] overflow-y-auto text-[13px] leading-[1.8] break-words whitespace-pre-wrap text-fg">
          {current?.textRecognition?.text ?? ''}
        </div>
      </Dialog>
      {previewOpen &&
      current &&
      (current.kind === 'image' || current.kind === 'video')
        ? createPortal(
            <div
              ref={previewOverlayRef}
              className="cm-mobile-media-overlay fixed inset-0 flex flex-col bg-overlay"
              style={{ zIndex: previewZ }}
              onPointerDown={() => setPreviewOpen(false)}
            >
              <div
                className="flex h-12 shrink-0 items-center justify-between gap-3 px-4"
                onPointerDown={(event) => event.stopPropagation()}
              >
                <div className="min-w-0 truncate text-sm font-medium text-media-text">
                  {data.title}
                </div>
                <IconButton
                  label={tCommon('actions.close')}
                  size="sm"
                  className="!bg-[var(--media-chip-bg)] !text-media-text backdrop-blur-[8px] hover:!bg-[var(--media-chip-hover)] hover:!text-media-text"
                  onClick={() => setPreviewOpen(false)}
                >
                  <Icon name="close" size={16} />
                </IconButton>
              </div>

              <div
                className="relative flex min-h-0 flex-1 items-center justify-center px-3 pb-3"
                onPointerDown={() => setPreviewOpen(false)}
              >
              {canPanorama ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="none"
                  className="absolute top-2 right-3 z-[2] !h-[34px] !rounded-md !border !border-[var(--media-border)] !bg-[var(--media-scrim)] !px-3.5 !text-xs !font-normal !text-media-text backdrop-blur-[8px] [-webkit-app-region:no-drag] hover:!bg-[var(--media-chip-hover)] hover:!text-media-text"
                  onPointerDown={(event) => event.stopPropagation()}
                  onClick={() => {
                    setPreviewOpen(false)
                    setPanoramaOpen(true)
                  }}
                >
                  {t('node.panorama')}
                </Button>
              ) : null}
              {current.kind === 'image' ? (
                <img
                  src={assetUrl(current.path, current.scope)}
                  alt=""
                  className="max-h-full max-w-full object-contain shadow-float"
                  onLoad={(event) => {
                    const image = event.currentTarget
                    setPreviewRatio(
                      image.naturalHeight > 0
                        ? image.naturalWidth / image.naturalHeight
                        : null
                    )
                  }}
                  onPointerDown={(event) => event.stopPropagation()}
                />
              ) : (
                <div
                  className="max-h-full max-w-full overflow-hidden bg-media-bg shadow-float"
                  style={{
                    aspectRatio:
                      current.width && current.height
                        ? `${current.width} / ${current.height}`
                        : '16 / 9',
                    width: `min(1280px, calc(100vw - 24px), calc((100dvh - 215px) * ${
                      current.width && current.height
                        ? current.width / current.height
                        : 16 / 9
                    }))`
                  }}
                  onPointerDown={(event) => event.stopPropagation()}
                >
                  <VideoPlayer
                    src={assetUrl(current.path, current.scope)}
                    path={current.path}
                    fps={current.fps}
                  />
                </div>
              )}
              </div>

              <div
                className="flex shrink-0 justify-center px-3 pt-1 pb-[max(12px,env(safe-area-inset-bottom))]"
                onPointerDown={(event) => event.stopPropagation()}
              >
                {isMobileWeb() ? (
                  <MobileNodeToolsBar
                    inline
                    showBack={false}
                    hideExpand
                    open
                    onClose={() => setPreviewOpen(false)}
                    popoverPortalTargetRef={previewOverlayRef}
                    kind={data.kind}
                    ops={previewVisibleOps}
                    opLabel={previewOpLabel}
                    itemLabel={previewItemLabel}
                    itemHint={previewItemHint}
                    disabledReasonOf={previewOpReason}
                    running={isBusy}
                    onActivate={(op, item) => {
                      setPreviewOpen(false)
                      selectOnlyPreviewNode()
                      useUIStore.getState().runNodeCommand({
                        nodeId: id,
                        action: 'operation',
                        opId: op.id,
                        ...(item ? { itemId: item.id } : {})
                      })
                    }}
                  />
                ) : (
                  <div className="flex h-9 max-w-full items-center gap-px overflow-x-auto rounded-card border border-border bg-surface px-1.5 shadow-float">
                    {previewPrimaryOps.map((op) => {
                      const reason = previewOpReason(op)
                      const disabled = Boolean(reason) || isBusy || readOnly
                      return (
                        <Button
                          key={op.id}
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="gap-[3px] !rounded-md !px-[5px] !text-xs !font-normal"
                          disabled={disabled}
                          title={reason ?? previewOpLabel(op)}
                          aria-haspopup={op.menu?.length ? 'menu' : undefined}
                          onClick={() => activatePreviewOp(op)}
                        >
                          <Icon name={op.icon} size={13} />
                          {previewOpLabel(op)}
                          {op.menu?.length ? (
                            <Icon name="chevron-down" size={10} />
                          ) : null}
                        </Button>
                      )
                    })}
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="gap-[3px] !rounded-md !px-[5px] !text-xs !font-normal"
                      title={t('nodeToolbar.more')}
                      onClick={openPreviewMoreTools}
                    >
                      <Icon name="more" size={13} />
                      {t('nodeToolbar.more')}
                    </Button>
                  </div>
                )}
              </div>
            </div>,
            document.body
          )
        : null}

      <PanoramaViewer
        open={panoramaOpen && Boolean(current)}
        src={current ? assetUrl(current.path, current.scope) : ''}
        onClose={() => setPanoramaOpen(false)}
        onUseInStage={
          current
            ? () => {
                const state = useStageStore.getState()
                if (!state.doc) {
                  useUIStore
                    .getState()
                    .showToast(t('node.openStageFirst'), 'error')
                  return
                }
                state.applyCommands([
                  {
                    type: 'setBackground',
                    background: {
                      kind: 'panorama',
                      value: assetUrl(current.path, current.scope)
                    }
                  }
                ])
                setPanoramaOpen(false)
                useUIStore.getState().showToast(t('node.setStageBackground'))
              }
            : undefined
        }
      />
    </>
  )
}

export const CineNodeView = memo(
  CineNodeViewInner,
  (prev, next) =>
    prev.id === next.id &&
    prev.selected === next.selected &&
    prev.data === next.data
)
