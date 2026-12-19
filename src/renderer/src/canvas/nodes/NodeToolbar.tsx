import { useEffect, useRef, useState, type RefObject } from 'react'
import { useTranslation } from 'react-i18next'
import { createPortal } from 'react-dom'
import { NODE_META, type NodeKind, type OutputRef } from '@shared/canvas-schema'
import type { ModelDef } from '@shared/provider-schema'
import { outpaintRatioOf, planOutpaint } from '@shared/outpaint'
import { OPERATION_MODEL_PRESETS } from '@shared/operation-model-presets'
import { Icon } from '../../components/Icon'
import {
  Button,
  LAYER,
  MenuItem,
  useLayerStackZ
} from '../../components/ui'
import i18n from '../../i18n'
import { assetUrl } from '../../lib/asset-url'
import { isMobileWeb } from '../../lib/mobile-web'
import {
  absolutePosition,
  isGroupNode,
  useCanvasStore
} from '../../stores/canvas'
import { useMobileCanvasStore } from '../../stores/mobile-canvas'
import { MobileNodeToolsBar } from '../mobile/MobileNodeToolsBar'
import { useGenerationStore } from '../../stores/generation'
import {
  TOOLBAR_MAX_PRIMARY,
  useToolbarStore
} from '../../stores/toolbar'
import { useUIStore } from '../../stores/ui'
import { useSettingsStore } from '../../stores/settings'
import { useStudioStore } from '../../stores/studio'
import { trackDepthTask } from '../../stores/depth-tasks'
import { trackVisionTask } from '../../stores/vision-tasks'
import { createStudioFromNode } from '../../studio/nodes'
import { AiOperationDialog } from './AiOperationDialog'
import { CropDialog } from './CropDialog'
import { MaskEditorDialog } from './MaskEditorDialog'
import { SphereDialog } from './SphereDialog'
import { SubtitleDialog } from './SubtitleDialog'
import { TrimDialog } from './TrimDialog'
import { VideoCropDialog } from './VideoCropDialog'
import { DepthCaptureDialog } from './DepthCaptureDialog'
import { LayerSplitOverlay } from './LayerSplitOverlay'
import { normalizeModel3dCaptureBg } from '@shared/model3d-capture'
import { NodeInlineEditorHost } from './NodeInlineEditorHost'
import { PortraitOverlay } from '../portrait/PortraitOverlay'
import { EmotionOverlay } from '../emotion/EmotionOverlay'
import {
  OPERATION_SECTION_KEYS,
  buildOperationPrompt,
  defaultPrimaryForKind,
  operationsForKind,
  type NodeOperation,
  type OperationContext,
  type OperationMenuItem,
  type OperationRequires,
  type OperationSection
} from './node-operations'
import {
  executeNodeOperation,
  type NodeOperationUiEffect
} from './node-operation-runner'

const nt = i18n.getFixedT(null, 'node-operations') as unknown as (
  key: string,
  options?: Record<string, unknown>
) => string

interface NodeToolbarProps {
  nodeId: string
  kind: NodeKind
  current: OutputRef
  align?: 'left' | 'center' | 'right'
  cardRef: RefObject<HTMLDivElement | null>
  onDownload: () => void
  onExpand: () => void
  onEdit?: () => void
  onAudioTrim?: () => void
  onAudioSpeed?: () => void
  libraryAction?: {
    label: string
    title: string
    onClick: () => void
  }
}

const SECTION_ORDER: OperationSection[] = ['generate', 'stage', 'edit', 'video', 'audio']
const MAX_PRIMARY = TOOLBAR_MAX_PRIMARY
const TOOLBAR_BTN = '!h-7 gap-[3px] !rounded-md !px-[5px] !text-xs !font-normal'
const TOOLBAR_MENU_ITEM =
  '!min-h-8 !rounded-md !px-2 !py-0 !text-xs !text-fg-muted hover:!text-fg'
const TOOLBAR_MENU_ITEM_DISABLED =
  '!text-fg-subtle hover:!bg-transparent hover:!text-fg-subtle cursor-not-allowed'

function defaultParams(model: ModelDef): Record<string, unknown> {
  const values: Record<string, unknown> = {}
  for (const param of model.params) {
    if (param.defaultValue !== undefined) values[param.key] = param.defaultValue
  }
  return values
}

export function NodeToolbar({
  nodeId,
  kind,
  current,
  align = 'center',
  cardRef,
  onDownload,
  onExpand,
  onEdit,
  onAudioTrim,
  onAudioSpeed,
  libraryAction
}: NodeToolbarProps) {
  const { t } = useTranslation('canvas')
  const mobile = isMobileWeb()
  const mobileSheet = useMobileCanvasStore((state) => state.sheet)
  const mobileSheetNodeId = useMobileCanvasStore((state) => state.sheetNodeId)
  const closeMobileSheet = useMobileCanvasStore((state) => state.closeSheet)
  const mobileToolsOpen =
    mobile && mobileSheet === 'tools' && mobileSheetNodeId === nodeId
  useEffect(() => {
    if (!mobile || !mobileToolsOpen) return
    return () => {
      const state = useMobileCanvasStore.getState()
      if (state.sheet === 'tools' && state.sheetNodeId === nodeId) {
        state.closeSheet()
      }
    }
  }, [mobile, mobileToolsOpen, nodeId])
  const pinned = useToolbarStore((state) => state.pinned)
  const openSettings = useToolbarStore((state) => state.openSettings)
  const showToast = useUIStore((state) => state.showToast)
  const nodeCommand = useUIStore((state) => state.nodeCommand)
  const consumeNodeCommand = useUIStore((state) => state.consumeNodeCommand)
  const inlineEditor = useUIStore((state) => state.inlineEditor)
  const inlineActive = inlineEditor?.nodeId === nodeId
  const nodeModelKey = useCanvasStore((state) => {
    const found = state.nodes.find((entry) => entry.id === nodeId)
    return found && found.type === 'cine' ? found.data.modelKey : undefined
  })
  const portraitSettings = useCanvasStore((state) => {
    const found = state.nodes.find((entry) => entry.id === nodeId)
    return found && found.type === 'cine'
      ? found.data.portraitTexture
      : undefined
  })

  const [openId, setOpenId] = useState<string | null>(null)
  const [moreSub, setMoreSub] = useState<{
    opId: string
    top: number
    left: number
  } | null>(null)
  const moreSubCloseTimer = useRef<number | null>(null)
  const submenuZ = useLayerStackZ(Boolean(moreSub && openId === 'more'))
  const lastCommandRef = useRef(0)
  const [running, setRunning] = useState(false)
  const [trimOpen, setTrimOpen] = useState(false)
  const [videoCropDialog, setVideoCropDialog] = useState<{
    defaultRatio: string
  } | null>(null)
  const [depthDialog, setDepthDialog] = useState<{ duration: number } | null>(
    null
  )
  const [trimDuration, setTrimDuration] = useState(0)
  const [aiDialog, setAiDialog] = useState<{
    op: NodeOperation
    item?: OperationMenuItem
    prompt: string
    mask?: string
  } | null>(null)
  const [maskDialog, setMaskDialog] = useState<{
    op: NodeOperation
    item?: OperationMenuItem
    prompt: string
  } | null>(null)
  const [layerDialog, setLayerDialog] = useState<{
    op: NodeOperation
    src: string
    width: number
    height: number
  } | null>(null)
  const [portraitDialog, setPortraitDialog] = useState<{
    src: string
    width: number
    height: number
  } | null>(null)
  const [emotionDialog, setEmotionDialog] = useState<{
    src: string
    width: number
    height: number
  } | null>(null)
  const [cropDialog, setCropDialog] = useState<{
    purpose: 'crop' | 'cutout'
    src: string
    width: number
    height: number
  } | null>(null)
  const [subtitleDialog, setSubtitleDialog] = useState<{
    src: string
    width: number
    height: number
  } | null>(null)

  const [subtitleMode, setSubtitleMode] = useState<'delogo' | 'vision'>(
    'delogo'
  )
  const [subtitleTitle, setSubtitleTitle] = useState(t('nodeToolbar.subtitle'))
  const [sphereDialog, setSphereDialog] = useState<'light' | 'camera' | null>(
    null
  )

  const ctx: OperationContext = {
    kind,
    hasOutput: true,
    hasAudio: current.hasAudio,
    modelKey: nodeModelKey
  }

  // 操作定义保留中文 label 作为 Agent 与旧数据回退，界面优先用 labelKey
  const opLabel = (op: NodeOperation): string =>
    op.labelKey ? nt(op.labelKey) : op.label
  const itemLabel = (item?: OperationMenuItem): string =>
    item ? (item.labelKey ? nt(item.labelKey) : item.label) : ''
  const itemHint = (item: OperationMenuItem): string | undefined =>
    item.hintKey ? nt(item.hintKey) : item.hint
  const opHint = (op: NodeOperation): string | undefined =>
    op.hintKey ? nt(op.hintKey) : op.hint
  const requiresLabel = (requires: OperationRequires): string =>
    requires.labelKey ? nt(requires.labelKey) : requires.label
  const disabledReasonOf = (op: NodeOperation): string | null => {
    const reason = op.disabledReason?.(ctx) ?? null
    if (!reason) return null
    return op.disabledReasonKey ? nt(op.disabledReasonKey) : reason
  }

  const model3dCaptureBg = useCanvasStore((state) => {
    const found = state.nodes.find((entry) => entry.id === nodeId)
    return found && found.type === 'cine' ? found.data.model3dCaptureBg : undefined
  })
  const ops = operationsForKind(kind)
  const visibleOps = ops.filter((op) => !op.uiHidden)
  const defaultIds = defaultPrimaryForKind(kind)
  const pinnedIds = pinned?.[kind] ?? defaultIds
  const primaryOps = visibleOps
    .filter((op) => pinnedIds.includes(op.id))
    .slice(0, MAX_PRIMARY)
  // 超出主区上限的默认操作也应该出现在「更多」里，避免被静默隐藏
  const primaryIds = new Set(primaryOps.map((op) => op.id))
  const moreOps = visibleOps.filter((op) => !primaryIds.has(op.id))

  const moreGroups = SECTION_ORDER.map((section) => ({
    section,
    items: moreOps.filter((op) => (op.section ?? 'edit') === section)
  })).filter((group) => group.items.length > 0)

  useEffect(() => {
    if (!openId) return
    document.body.dataset.nodeMenuOpen = ''
    return () => {
      delete document.body.dataset.nodeMenuOpen
    }
  }, [openId])

  const cancelSubClose = (): void => {
    if (moreSubCloseTimer.current === null) return
    window.clearTimeout(moreSubCloseTimer.current)
    moreSubCloseTimer.current = null
  }

  const scheduleSubClose = (): void => {
    cancelSubClose()
    moreSubCloseTimer.current = window.setTimeout(() => {
      moreSubCloseTimer.current = null
      setMoreSub(null)
    }, 140)
  }

  const openSubMenu = (op: NodeOperation, element: HTMLElement): void => {
    cancelSubClose()
    const rect = element.getBoundingClientRect()
    const estimatedHeight = Math.min(360, (op.menu?.length ?? 1) * 34 + 8)
    const left = Math.min(rect.right + 6, window.innerWidth - 196)
    const top = Math.max(
      8,
      Math.min(rect.top, window.innerHeight - estimatedHeight - 8)
    )
    setMoreSub({ opId: op.id, top, left })
  }

  useEffect(() => {
    return () => {
      if (moreSubCloseTimer.current !== null) {
        window.clearTimeout(moreSubCloseTimer.current)
      }
    }
  }, [])

  useEffect(() => {
    if (!openId) {
      setMoreSub(null)
      return
    }

    const onPointerDown = (event: PointerEvent): void => {
      const target = event.target
      if (!(target instanceof Element)) return
      if (target.closest('[data-toolbar-item]')) return
      if (target.closest('[data-toolbar-submenu]')) return
      setOpenId(null)
      setMoreSub(null)
    }

    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        setOpenId(null)
        setMoreSub(null)
      }
    }

    const onScrollOrResize = (): void => {
      setMoreSub(null)
    }

    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    window.addEventListener('scroll', onScrollOrResize, true)
    window.addEventListener('resize', onScrollOrResize)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('scroll', onScrollOrResize, true)
      window.removeEventListener('resize', onScrollOrResize)
    }
  }, [openId])

  const closeMenus = (): void => {
    cancelSubClose()
    setOpenId(null)
    setMoreSub(null)
  }

  const openStudioFromNode = (): void => {
    const studioId = createStudioFromNode(nodeId)
    if (studioId) useStudioStore.getState().openStudio(studioId)
  }

  const sourceNode = (): {
    title: string
    origin: { x: number; y: number }
  } | null => {
    const nodes = useCanvasStore.getState().nodes
    const found = nodes.find((entry) => entry.id === nodeId)
    const node = found && !isGroupNode(found) ? found : undefined
    if (!node) return null
    const width = node.measured?.width ?? NODE_META[node.data.kind].width
    const base = absolutePosition(node, nodes)
    return {
      title: node.data.title,
      origin: { x: base.x + width + 48, y: base.y }
    }
  }

  const createOutputNode = (
    op: NodeOperation,
    label: string
  ): string | null => {
    const source = sourceNode()
    if (!source) return null
    const targetKind: NodeKind = op.kinds.includes('video') ? 'video' : 'image'
    return (
      useCanvasStore
        .getState()
        .addPendingNodes(
          targetKind,
          source.origin,
          1,
          `${source.title} · ${label}`,
          nodeId
        )[0] ?? null
    )
  }

  const markFailed = (id: string, error: unknown): void => {
    useCanvasStore.getState().patchNodeData(id, {
      status: 'error',
      error: error instanceof Error ? error.message : String(error)
    })
  }

  const visionReady = async (): Promise<boolean> => {
    try {
      const status = await window.api.components.status()
      return (
        status.find((item) => item.kind === 'depth-runtime')?.state ===
          'installed' &&
        status.find((item) => item.kind === 'vision-models')?.state ===
          'installed'
      )
    } catch {
      return false
    }
  }

  const ensureVision = async (): Promise<boolean> => {
    if (await visionReady()) return true
    showToast(
      t('nodeToolbar.installRuntime'),
      'error'
    )
    useSettingsStore.getState().openPanel('components')
    return false
  }

  const startVisionTask = async (
    request: Parameters<typeof window.api.media.startVisionTask>[0],
    meta: Parameters<typeof trackVisionTask>[1]
  ): Promise<void> => {
    try {
      const { taskId } = await window.api.media.startVisionTask({
        ...request,
        ...(current.scope ? { scope: current.scope } : {})
      })
      trackVisionTask(taskId, meta)
    } catch (error) {
      meta.pendingIds.forEach((id) => markFailed(id, error))
      showToast(error instanceof Error ? error.message : String(error), 'error')
    }
  }

  const executeVisionRepair = async (
    rect: { x: number; y: number; width: number; height: number },
    title: string,
    maskMode: 'rect' | 'subtitle' = 'rect'
  ): Promise<void> => {
    const source = sourceNode()
    if (!source || !(await ensureVision())) return

    const pendingIds = useCanvasStore
      .getState()
      .addPendingNodes(
        'video',
        source.origin,
        1,
        `${source.title} · ${title}`,
        nodeId,
        {
          localTask: {
            kind: 'vision',
            op: 'subtitle',
            itemId: 'box',
            sourceNodeId: nodeId
          }
        }
      )

    showToast(t('nodeToolbar.started', { title }))
    await startVisionTask(
      { kind: 'repair-video', path: current.path, maskMode, rect },
      {
        mode: 'pending',
        nodeId,
        pendingIds,
        op: title,
        title
      }
    )
  }

  const executeCropRect = async (rect: {
    x: number
    y: number
    width: number
    height: number
  }): Promise<void> => {
    setCropDialog(null)
    const source = sourceNode()
    if (!source) return
    const pendingId = useCanvasStore
      .getState()
      .addPendingNodes(
        'image',
        source.origin,
        1,
        `${source.title} · ${t('nodeToolbar.crop')}`,
        nodeId
      )[0]
    setRunning(true)
    showToast(t('nodeToolbar.cropping'))

    try {
      const result = await window.api.media.cropImageRect({
        path: current.path,
        ...rect
      })
      useCanvasStore
        .getState()
        .applyOutput(pendingId, result.asset, 'crop-free')
      showToast(
        t('nodeToolbar.cropDone', {
        width: result.asset.width ?? 0,
        height: result.asset.height ?? 0
      })
      )
    } catch (error) {
      markFailed(pendingId, error)
      showToast(error instanceof Error ? error.message : String(error), 'error')
    } finally {
      setRunning(false)
    }
  }

  const executeBoxOperation = async (
    purpose: 'cutout',
    rect: { x: number; y: number; width: number; height: number }
  ): Promise<void> => {
    setCropDialog(null)
    const source = sourceNode()
    if (!source || !(await ensureVision())) return

    const label = t('nodeToolbar.cutout')
    const pendingIds = useCanvasStore
      .getState()
      .addPendingNodes(
        'image',
        source.origin,
        1,
        `${source.title} · ${label}`,
        nodeId,
        {
          localTask: {
            kind: 'vision',
            op: 'cutout',
            itemId: 'box',
            sourceNodeId: nodeId
          }
        }
      )

    showToast(t('nodeToolbar.started', { label }))
    await startVisionTask(
      {
        kind: 'matte-image',
        path: current.path,
        rect
      },
      {
        mode: 'pending',
        nodeId,
        pendingIds,
        op: 'cutout',
        title: label
      }
    )
  }

  const executeSubtitleBox = async (
    rect: {
      x: number
      y: number
      width: number
      height: number
    },
    mode: 'delogo' | 'vision' = subtitleMode
  ): Promise<void> => {
    if (mode === 'vision') {
      setSubtitleDialog(null)
      void executeVisionRepair(rect, subtitleTitle, 'subtitle')
      return
    }

    setSubtitleDialog(null)
    const source = sourceNode()
    if (!source) return
    const pendingId = useCanvasStore
      .getState()
      .addPendingNodes(
        'video',
        source.origin,
        1,
        `${source.title} · ${subtitleTitle}`,
        nodeId
      )[0]
    setRunning(true)
    showToast(t('nodeToolbar.subtitleRunning'))

    try {
      const result = await window.api.media.removeSubtitles({
        path: current.path,
        ...rect
      })
      useCanvasStore
        .getState()
        .applyOutput(pendingId, result.asset, 'subtitle-box')
      showToast(t('nodeToolbar.subtitleDone'))
    } catch (error) {
      markFailed(pendingId, error)
      showToast(error instanceof Error ? error.message : String(error), 'error')
    } finally {
      setRunning(false)
    }
  }

  const executeTrim = async (start: number, end: number): Promise<void> => {
    setTrimOpen(false)
    const source = sourceNode()
    if (!source) return
    const pendingId = useCanvasStore
      .getState()
      .addPendingNodes(
        'video',
        source.origin,
        1,
        `${source.title} · ${t('nodeToolbar.trim')}`,
        nodeId
      )[0]
    setRunning(true)
    showToast(t('nodeToolbar.trimRunning'))

    try {
      const result = await window.api.media.trimVideo({
        path: current.path,
        start,
        end
      })
      useCanvasStore.getState().applyOutput(pendingId, result.asset, 'trim')
      showToast(
        t('nodeToolbar.trimDone', {
        seconds: (result.asset.duration ?? end - start).toFixed(1)
      })
      )
    } catch (error) {
      markFailed(pendingId, error)
      showToast(error instanceof Error ? error.message : String(error), 'error')
    } finally {
      setRunning(false)
    }
  }

  const handleLayerConfirm = (input: {
    rects: Array<{ x: number; y: number; width: number; height: number }>
    prompt: string
    modelKey: string
    model: ModelDef
    mode: string
    maxImages: number
  }): void => {
    const dialog = layerDialog
    if (!dialog) return
    const pendingId = createOutputNode(dialog.op, opLabel(dialog.op))
    if (!pendingId) return

    const params: Record<string, unknown> = {
      ...defaultParams(input.model),
      watermark: false,
      layer_decomposition: true,
      layer_max_images: input.maxImages
    }
    if (input.model.params.some((param) => param.key === 'output_format')) {
      params.output_format = 'png'
    }
    if (input.model.params.some((param) => param.key === 'text_recognition')) {
      params.text_recognition = false
    }
    const sizeParam = input.model.params.find((param) => param.key === 'size')
    if (sizeParam?.options?.some((option) => option.value === '2K')) {
      params.size = '2K'
    }

    setLayerDialog(null)
    showToast(t('nodeToolbar.layerSplitSubmitted'))
    const state = useCanvasStore.getState()
    state.clearSelection()
    state.onNodesChange([{ type: 'select', id: pendingId, selected: true }])
    void useGenerationStore
      .getState()
      .run({
        nodeId: pendingId,
        modelKey: input.modelKey,
        prompt: input.prompt,
        params,
        refs: [
          {
            path: current.path,
            role: 'reference',
            media: 'image',
            ...(current.scope ? { scope: current.scope } : {})
          }
        ],
        op: 'layer-split'
      })
      .catch((error: unknown) => {
        markFailed(pendingId, error)
        showToast(
          error instanceof Error ? error.message : String(error),
          'error'
        )
      })
  }

  const handleAiConfirm = (
    prompt: string,
    modelKey: string,
    model: ModelDef,
    mask?: string
  ): void => {
    if (!aiDialog) return

    const label = itemLabel(aiDialog.item) || opLabel(aiDialog.op)
    const opId = aiDialog.op.id

    if (opId === 'reverse-prompt') {
      const source = sourceNode()
      if (!source) return
      const targetId = useCanvasStore
        .getState()
        .addPendingNodes(
          'text',
          source.origin,
          1,
          `${source.title} · ${t('nodeToolbar.prompt')}`,
          nodeId
        )[0]
      setAiDialog(null)
      if (!targetId) return
      showToast(t('nodeToolbar.promptSubmitted'))

      void useGenerationStore.getState().run({
        nodeId: targetId,
        modelKey,
        prompt,
        params: { ...defaultParams(model), watermark: false },
        refs: [
          {
            path: current.path,
            role: 'reference',
            media: 'image',
            ...(current.scope ? { scope: current.scope } : {})
          }
        ],
        op: opId
      })
      return
    }

    const targetRatio =
      opId === 'outpaint' ? outpaintRatioOf(aiDialog.item?.id) : undefined
    const preset = OPERATION_MODEL_PRESETS[opId]
    const baseParams: Record<string, unknown> = {
      ...defaultParams(model),
      watermark: false,
      ...(preset ? { ratio: preset.ratio } : {})
    }
    let params: Record<string, unknown> = baseParams
    let finalPrompt = prompt
    let approximateNote: string | undefined
    if (targetRatio) {
      const plan = planOutpaint(model, prompt, targetRatio, baseParams)
      if (!plan.supported) {
        showToast(plan.reason ?? t('nodeToolbar.outpaintUnsupported'), 'error')
        return
      }
      params = plan.params
      finalPrompt = plan.prompt
      if (plan.exact === false) approximateNote = plan.effective
    }

    const targetNodeId =
      aiDialog.op.outputTarget === 'new-node'
        ? createOutputNode(aiDialog.op, label)
        : nodeId
    setAiDialog(null)
    if (!targetNodeId) return
    showToast(
      approximateNote
        ? t('nodeToolbar.submittedApprox', { label, note: approximateNote })
        : t('nodeToolbar.submitted', { label })
    )

    void useGenerationStore.getState().run({
      nodeId: targetNodeId,
      modelKey,
      prompt: finalPrompt,
      params,
      refs: [
        {
          path: current.path,
          role: 'reference',
          ...(current.scope ? { scope: current.scope } : {})
        }
      ],
      ...(mask ? { mask } : {}),
      op: opId
    })
  }

  const handleSphereConfirm = (
    prompt: string,
    modelKey: string,
    model: ModelDef
  ): void => {
    const label =
      sphereDialog === 'light'
        ? t('nodeToolbar.customLight')
        : t('nodeToolbar.customCamera')
    const targetOp =
      sphereDialog === 'camera'
        ? ops.find((entry) => entry.id === 'multi-angle')
        : ops.find((entry) => entry.id === 'relight')
    const targetNodeId = targetOp ? createOutputNode(targetOp, label) : nodeId
    setSphereDialog(null)
    if (!targetNodeId) return
    showToast(t('nodeToolbar.submitted', { label }))

    void useGenerationStore.getState().run({
      nodeId: targetNodeId,
      modelKey,
      prompt,
      params: { ...defaultParams(model), watermark: false },
      refs: [
        {
          path: current.path,
          role: 'reference',
          ...(current.scope ? { scope: current.scope } : {})
        }
      ],
      ...(targetOp ? { op: targetOp.id } : {})
    })
  }

  const confirmDepthCapture = async (
    quality: 'fast' | 'standard' | 'long',
    fps: number
  ): Promise<void> => {
    if (!depthDialog) return
    setDepthDialog(null)

    const source = sourceNode()
    if (!source) return

    const pendingId = useCanvasStore
      .getState()
      .addPendingNodes(
        'video',
        source.origin,
        1,
        `${source.title} · ${t('nodeToolbar.depth')}`,
        nodeId,
        {
          localTask: {
            kind: 'depth',
            op: 'motion-capture',
            sourceNodeId: nodeId
          }
        }
      )[0]

    try {
      const { taskId } = await window.api.media.startDepthCapture({
        path: current.path,
        quality,
        fps
      })
      trackDepthTask(taskId, {
        nodeId,
        pendingNodeId: pendingId,
        title: source.title
      })
      showToast(t('nodeToolbar.depthStarted'))
    } catch (error) {
      markFailed(pendingId, error)
      showToast(error instanceof Error ? error.message : String(error), 'error')
    }
  }

  const applyUiEffect = (effect: NodeOperationUiEffect): void => {
    if (effect.type === 'crop-dialog') {
      useUIStore.getState().openInlineEditor({
        nodeId,
        operationId: 'crop',
        itemId: 'free',
        mode: 'box'
      })
      return
    }
    if (effect.type === 'box-dialog') {
      useUIStore.getState().openInlineEditor({
        nodeId,
        operationId: effect.purpose,
        itemId: 'box',
        mode: 'box'
      })
      return
    }
    if (effect.type === 'trim-dialog') {
      useUIStore.getState().openInlineEditor({
        nodeId,
        operationId: 'clip-trim',
        mode: 'timeline'
      })
      return
    }
    if (effect.type === 'video-crop-dialog') {
      useUIStore.getState().openInlineEditor({
        nodeId,
        operationId: 'video-crop',
        itemId: 'custom',
        mode: 'box',
        ratio: effect.defaultRatio
      })
      return
    }
    if (effect.type === 'mask-dialog') {
      useUIStore.getState().openInlineEditor({
        nodeId,
        operationId: effect.op.id,
        ...(effect.item ? { itemId: effect.item.id } : {}),
        mode: 'mask',
        prompt: effect.prompt
      })
      return
    }
    if (effect.type === 'ai-dialog') {
      if (
        effect.op.id === 'panorama' ||
        effect.op.id === 'time-shift' ||
        effect.op.id === 'grid-generate'
      ) {
        useUIStore.getState().openInlineEditor({
          nodeId,
          operationId: effect.op.id,
          ...(effect.item ? { itemId: effect.item.id } : {}),
          mode: 'prompt',
          prompt: effect.prompt
        })
        return
      }
      if (effect.op.id === 'outpaint') {
        useUIStore.getState().openInlineEditor({
          nodeId,
          operationId: 'outpaint',
          ...(effect.item ? { itemId: effect.item.id } : {}),
          mode: 'outpaint',
          ratio: effect.item?.id,
          prompt: effect.prompt
        })
        return
      }
      if (effect.op.id === 'color-grade' || effect.op.id === 'portrait') {
        useUIStore.getState().openInlineEditor({
          nodeId,
          operationId: effect.op.id,
          ...(effect.item ? { itemId: effect.item.id } : {}),
          mode: 'panel',
          prompt: effect.prompt
        })
        return
      }
      setAiDialog({
        op: effect.op,
        ...(effect.item ? { item: effect.item } : {}),
        prompt: effect.prompt
      })
      return
    }
    if (effect.type === 'subtitle-dialog') {
      setSubtitleMode(effect.mode)
      setSubtitleTitle(effect.title)
      setSubtitleDialog({
        src: assetUrl(effect.path, effect.scope),
        width: effect.width ?? 1,
        height: effect.height ?? 1
      })
      return
    }
    if (effect.type === 'subject-dialog') {
      useUIStore.getState().openInlineEditor({
        nodeId,
        operationId: 'object-remove',
        mode: 'subject',
        subjectMode: effect.mode
      })
      return
    }
    if (effect.type === 'depth-dialog') {
      useUIStore.getState().openInlineEditor({
        nodeId,
        operationId: 'motion-capture',
        mode: 'panel'
      })
      return
    }
    if (effect.type === 'sphere-dialog') {
      useUIStore.getState().openInlineEditor({
        nodeId,
        operationId: effect.kind === 'light' ? 'relight' : 'multi-angle',
        mode: 'sphere'
      })
      return
    }
    showToast(effect.message, 'error')
    useSettingsStore.getState().openPanel(effect.panel)
  }

  const confirmVideoCrop = (ratio: string): void => {
    setVideoCropDialog(null)
    void executeNodeOperation(
      {
        nodeId,
        operationId: 'video-crop',
        itemId: 'custom',
        params: { ratio }
      },
      {
        effect: applyUiEffect,
        toast: showToast,
        setRunning
      }
    ).then((result) => {
      if (result.ok || result.needsUi || result.needsGeneration) return
      if (result.error) showToast(result.error, 'error')
    })
  }

  const activate = (op: NodeOperation, item?: OperationMenuItem): void => {
    if (running) return

    const reason = disabledReasonOf(op)
    if (reason) {
      showToast(reason, 'error')
      return
    }
    if (item?.disabled) return

    closeMenus()

    if (op.id === 'model3d-retexture') {
      useUIStore.getState().openInlineEditor({
        nodeId,
        operationId: 'model3d-retexture',
        mode: 'retexture'
      })
      return
    }

    if (op.id === 'crop') {
      useUIStore.getState().openInlineEditor({
        nodeId,
        operationId: 'crop',
        itemId: item?.id ?? 'free',
        mode: 'box',
        ratio: item?.id && item.id !== 'free' ? item.id : undefined
      })
      return
    }

    if (op.id === 'image-element-edit') {
      const subjectMode =
        item?.id === 'modify' ? 'modify' : item?.id === 'replace' ? 'replace' : 'remove'
      useUIStore.getState().openInlineEditor({
        nodeId,
        operationId: 'image-element-edit',
        ...(item ? { itemId: item.id } : {}),
        mode: 'image-subject',
        subjectMode
      })
      return
    }

    if (op.id === 'inpaint' || op.id === 'erase' || op.id === 'element-edit') {
      useUIStore.getState().openInlineEditor({
        nodeId,
        operationId: op.id,
        ...(item ? { itemId: item.id } : {}),
        mode: 'mask',
        prompt: buildOperationPrompt(op, item)
      })
      return
    }

    if (op.id === 'outpaint') {
      useUIStore.getState().openInlineEditor({
        nodeId,
        operationId: 'outpaint',
        itemId: item?.id,
        mode: 'outpaint',
        ratio: item?.id,
        prompt: buildOperationPrompt(op, item)
      })
      return
    }

    if (op.id === 'relight' || op.id === 'multi-angle') {
      useUIStore.getState().openInlineEditor({
        nodeId,
        operationId: op.id,
        itemId: item?.id,
        mode: 'sphere',
        prompt: buildOperationPrompt(op, item)
      })
      return
    }

    if (op.id === 'color-grade') {
      useUIStore.getState().openInlineEditor({
        nodeId,
        operationId: op.id,
        itemId: item?.id,
        mode: 'panel',
        prompt: buildOperationPrompt(op, item)
      })
      return
    }

    if (op.id === 'portrait-texture') {
      const dialog = {
        src: assetUrl(current.path, current.scope),
        width: current.width ?? 1024,
        height: current.height ?? 1024
      }
      if (item?.id === 'emotion') setEmotionDialog(dialog)
      else setPortraitDialog(dialog)
      return
    }

    if (op.id === 'portrait') {
      setPortraitDialog({
        src: assetUrl(current.path, current.scope),
        width: current.width ?? 1024,
        height: current.height ?? 1024
      })
      return
    }

    if (op.id === 'emotion') {
      setEmotionDialog({
        src: assetUrl(current.path, current.scope),
        width: current.width ?? 1024,
        height: current.height ?? 1024
      })
      return
    }

    if (op.id === 'clip-trim') {
      useUIStore.getState().openInlineEditor({
        nodeId,
        operationId: 'clip-trim',
        mode: 'timeline'
      })
      return
    }

    if (op.id === 'grid-split') {
      useUIStore.getState().openInlineEditor({
        nodeId,
        operationId: 'grid-split',
        itemId: item?.id,
        mode: 'grid'
      })
      return
    }

    if (op.id === 'motion-capture') {
      useUIStore.getState().openInlineEditor({
        nodeId,
        operationId: 'motion-capture',
        mode: 'panel'
      })
      return
    }

    if (op.id === 'cutout' && item?.id === 'box') {
      useUIStore.getState().openInlineEditor({
        nodeId,
        operationId: 'cutout',
        itemId: 'box',
        mode: 'box'
      })
      return
    }

    if (op.id === 'subtitle' && item?.id === 'box') {
      useUIStore.getState().openInlineEditor({
        nodeId,
        operationId: 'subtitle',
        itemId: 'box',
        mode: 'box'
      })
      return
    }

    if (op.id === 'video-crop') {
      useUIStore.getState().openInlineEditor({
        nodeId,
        operationId: 'video-crop',
        itemId: item?.id ?? 'custom',
        mode: 'box',
        ratio: item?.id && item.id !== 'custom' ? item.id : '16:9'
      })
      return
    }

    if (op.id === 'layer-split') {
      setLayerDialog({
        op,
        src: assetUrl(current.path, current.scope),
        width: current.width ?? 1024,
        height: current.height ?? 1024
      })
      return
    }

    if (!op.implemented) {
      const label = itemLabel(item) || opLabel(op)
      if (op.requires) {
        showToast(`《${label}》${requiresLabel(op.requires)}`, 'error')
        if (op.requires.panel) {
          useSettingsStore.getState().openPanel(op.requires.panel)
        }
      } else {
        showToast(t('nodeToolbar.unavailable', { label }), 'error')
      }
      return
    }

    void executeNodeOperation(
      {
        nodeId,
        operationId: op.id,
        ...(item ? { itemId: item.id } : {})
      },
      {
        effect: applyUiEffect,
        toast: showToast,
        setRunning,
        getCurrentTime: () => {
          const video = document.querySelector<HTMLVideoElement>(
            `.react-flow__node[data-id="${nodeId}"] video`
          )
          return video?.currentTime
        }
      }
    ).then((result) => {
      if (result.ok || result.needsUi || result.needsGeneration) return
      if (result.error) showToast(result.error, 'error')
    })
  }

  const togglePrimaryMenu = (op: NodeOperation): void => {
    const reason = disabledReasonOf(op)
    if (reason) {
      showToast(reason, 'error')
      return
    }
    setMoreSub(null)
    setOpenId((currentId) => (currentId === op.id ? null : op.id))
  }

  useEffect(() => {
    if (!nodeCommand || nodeCommand.nodeId !== nodeId) return
    if (lastCommandRef.current === nodeCommand.nonce) return
    lastCommandRef.current = nodeCommand.nonce
    consumeNodeCommand()

    if (nodeCommand.action === 'expand') {
      onExpand()
      return
    }
    if (nodeCommand.action === 'download') {
      onDownload()
      return
    }
    if (nodeCommand.action === 'library') {
      libraryAction?.onClick()
      return
    }
    if (nodeCommand.action === 'operation' && nodeCommand.opId) {
      const op = ops.find((entry) => entry.id === nodeCommand.opId)
      if (!op) return
      const item = nodeCommand.itemId
        ? op.menu?.find((entry) => entry.id === nodeCommand.itemId)
        : undefined
      activate(op, item)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nodeCommand, nodeId])

  const cropPurpose = cropDialog?.purpose ?? 'crop'
  const preferredLayerModelKey = (() => {
    const found = useCanvasStore
      .getState()
      .nodes.find((entry) => entry.id === nodeId)
    return found && found.type === 'cine' ? found.data.modelKey : undefined
  })()

  return (
    <>
      {mobile ? (
        <MobileNodeToolsBar
          open={mobileToolsOpen}
          onClose={closeMobileSheet}
          kind={kind}
          ops={[...primaryOps, ...moreOps]}
          opLabel={opLabel}
          itemLabel={itemLabel}
          itemHint={itemHint}
          disabledReasonOf={disabledReasonOf}
          onActivate={(op, item) => {
            closeMobileSheet()
            activate(op, item)
          }}
          running={running}
          onDownload={() => {
            closeMobileSheet()
            onDownload()
          }}
          onExpand={() => {
            closeMobileSheet()
            onExpand()
          }}
          onEdit={
            onEdit
              ? () => {
                  closeMobileSheet()
                  onEdit()
                }
              : undefined
          }
          onAudioTrim={
            onAudioTrim
              ? () => {
                  closeMobileSheet()
                  onAudioTrim()
                }
              : undefined
          }
          onAudioSpeed={
            onAudioSpeed
              ? () => {
                  closeMobileSheet()
                  onAudioSpeed()
                }
              : undefined
          }
          libraryAction={
            libraryAction
              ? {
                  label: libraryAction.label,
                  title: libraryAction.title,
                  onClick: () => {
                    closeMobileSheet()
                    libraryAction.onClick()
                  }
                }
              : undefined
          }
        />
      ) : null}
      {mobile ? null : (
        <>
      <div
        data-node-chrome
        data-slot="node-toolbar"
        style={
          layerDialog || portraitDialog || emotionDialog || inlineActive
            ? { display: 'none' }
            : undefined
        }
        className={`nodrag nopan [-webkit-app-region:no-drag] absolute bottom-[calc(100%+var(--node-toolbar-offset,10px))] z-10 flex h-9 items-center gap-px rounded-card border border-border bg-surface px-[5px] text-fg whitespace-nowrap shadow-float ${
          align === 'left'
            ? 'left-0'
            : align === 'right'
              ? 'right-0 left-auto'
              : 'left-1/2 [translate:-50%_0] [transform:scale(var(--canvas-zoom-inverse,1))] [transform-origin:bottom_center]'
        }`}
      >
        {primaryOps.map((op) => {
          const reason = disabledReasonOf(op)
          const hasMenu = Boolean(op.menu)
          const isCapture = op.id === 'model3d-capture'
          const currentBg = normalizeModel3dCaptureBg(model3dCaptureBg)
          const currentBgLabel = nt('op.model3dBg.menu.' + currentBg)
          const title = reason
            ? reason
            : isCapture
              ? nt('op.model3dCapture.withBg', { bg: currentBgLabel })
              : opLabel(op)

          return (
            <div
              data-toolbar-item
              className="relative flex"
              key={`${nodeId}-${op.id}`}
            >
              <Button
                type="button"
                variant="ghost"
                size="none"
                className={`${TOOLBAR_BTN} ${
                  openId === op.id ? 'bg-surface-hover !text-fg' : ''
                } ${
                  reason
                    ? '!text-fg-subtle cursor-not-allowed hover:!bg-transparent hover:!text-fg-subtle'
                    : ''
                }`}
                title={title}
                aria-disabled={Boolean(reason)}
                aria-haspopup={hasMenu ? 'menu' : undefined}
                aria-expanded={hasMenu ? openId === op.id : undefined}
                onClick={(event) => {
                  event.stopPropagation()
                  if (hasMenu) togglePrimaryMenu(op)
                  else activate(op)
                }}
              >
                <Icon name={op.icon} size={14} />
                <span>{opLabel(op)}</span>
                {hasMenu ? <Icon name="chevron-down" size={10} /> : null}
              </Button>

              {openId === op.id && op.menu ? (
                <div style={{ zIndex: LAYER.nodeToolbarMenu }} className="absolute top-[calc(100%+8px)] bottom-auto left-0 max-h-[min(360px,55vh)] min-w-[220px] overflow-y-auto rounded-card border border-border bg-surface-raised p-1 whitespace-normal shadow-float">
                  {isCapture ? (
                    <div className="px-2 pt-1 pb-1 text-[11px] text-fg-subtle">
                      {nt('op.model3dCapture.menuTitle')}
                    </div>
                  ) : null}
                  {op.menu.map((item) => {
                    const active = isCapture && item.id === currentBg
                    const swatchClass =
                      item.id === 'transparent'
                        ? 'transparent-checker border border-border'
                        : 'border border-border'
                    const swatchStyle =
                      isCapture && item.id === 'dark'
                        ? { backgroundColor: 'var(--capture-bg-dark)' }
                        : isCapture && item.id === 'white'
                          ? { backgroundColor: 'var(--capture-bg-white)' }
                          : undefined
                    return (
                      <MenuItem
                        key={item.id}
                        active={active}
                        className={TOOLBAR_MENU_ITEM}
                        onSelect={() => activate(op, item)}
                        icon={
                          isCapture ? (
                            <span
                              className={`inline-block h-3 w-3 shrink-0 rounded-[3px] ${swatchClass}`}
                              style={swatchStyle}
                            />
                          ) : undefined
                        }
                        trailing={
                          <span className="flex items-center gap-1.5">
                            {itemHint(item) ? (
                              <span className="block max-w-[118px] truncate text-[11px]">
                                {itemHint(item)}
                              </span>
                            ) : null}
                            {active ? <Icon name="check" size={12} /> : null}
                          </span>
                        }
                      >
                        {itemLabel(item)}
                      </MenuItem>
                    )
                  })}
                </div>
              ) : null}
            </div>
          )
        })}

        {moreOps.length > 0 ? (
          <div data-toolbar-item className="relative flex">
            <Button
              type="button"
              variant="ghost"
              size="none"
              className={`${TOOLBAR_BTN} ${
                openId === 'more' ? 'bg-surface-hover !text-fg' : ''
              }`}
              onClick={(event) => {
                event.stopPropagation()
                setMoreSub(null)
                setOpenId((currentId) => (currentId === 'more' ? null : 'more'))
              }}
            >
              <Icon name="more" size={14} />
              <span>{t('nodeToolbar.more')}</span>
              <Icon name="chevron-down" size={10} />
            </Button>

            {openId === 'more' ? (
              <div style={{ zIndex: LAYER.nodeToolbarMenu }} className="absolute top-[calc(100%+8px)] bottom-auto right-0 left-auto max-h-[min(360px,55vh)] min-w-[232px] overflow-y-auto rounded-card border border-border bg-surface-raised p-1 whitespace-normal shadow-float">
                {moreGroups.map((group) => (
                  <div key={group.section}>
                    <div className="px-2 pt-1.5 pb-1 text-[11px] text-fg-subtle">
                      {nt(OPERATION_SECTION_KEYS[group.section])}
                    </div>

                    {group.items.map((op) => {
                      const reason = disabledReasonOf(op)
                      const hasMenu = Boolean(op.menu)

                      return (
                        <div key={op.id}>
                          <MenuItem
                            icon={<Icon name={op.icon} size={14} />}
                            title={reason ?? opLabel(op)}
                            className={`${TOOLBAR_MENU_ITEM} ${
                              reason ? TOOLBAR_MENU_ITEM_DISABLED : ''
                            }`}
                            onSelect={(event) => {
                              if (reason) {
                                showToast(reason, 'error')
                                return
                              }
                              if (hasMenu) {
                                if (moreSub?.opId === op.id) {
                                  setMoreSub(null)
                                } else {
                                  openSubMenu(op, event.currentTarget)
                                }
                                return
                              }
                              activate(op)
                            }}
                            onMouseEnter={(event) => {
                              if (reason || !hasMenu) {
                                scheduleSubClose()
                                return
                              }
                              openSubMenu(op, event.currentTarget)
                            }}
                            onMouseLeave={
                              hasMenu ? scheduleSubClose : undefined
                            }
                            trailing={
                              <>
                                {opHint(op) ? (
                                  <span className="block max-w-[118px] truncate text-[11px]">
                                    {opHint(op)}
                                  </span>
                                ) : null}
                                {hasMenu ? (
                                  <Icon name="chevron-right" size={11} />
                                ) : null}
                              </>
                            }
                          >
                            {opLabel(op)}
                          </MenuItem>
                        </div>
                      )
                    })}
                  </div>
                ))}

                <div className="mt-1 border-t border-divider pt-1">
                  <MenuItem
                    className={TOOLBAR_MENU_ITEM}
                    icon={<Icon name="settings" size={14} />}
                    trailing={<Icon name="chevron-right" size={11} />}
                    onSelect={() => {
                      closeMenus()
                      openSettings(kind)
                    }}
                  >
                    {t('nodeToolbar.customToolbar')}
                  </MenuItem>
                </div>
              </div>
            ) : null}
          </div>
        ) : null}

        {primaryOps.length > 0 || moreOps.length > 0 ? (
          <span className="mx-1 h-5 w-px bg-divider" />
        ) : null}

        {onEdit ? (
          <>
            <Button
              type="button"
              variant="ghost"
              size="none"
              className={TOOLBAR_BTN}
              title={t('nodeToolbar.editText')}
              onClick={(event) => {
                event.stopPropagation()
                onEdit()
              }}
            >
              <Icon name="edit" size={14} />
              <span>{t('nodeToolbar.edit')}</span>
            </Button>
            <span className="mx-1 h-5 w-px bg-divider" />
          </>
        ) : null}

        {kind === 'audio' ? (
          <>
            <Button
              type="button"
              variant="ghost"
              size="none"
              className={TOOLBAR_BTN}
              title={t('nodeToolbar.trimAudio')}
              onClick={(event) => {
                event.stopPropagation()
                onAudioTrim?.()
              }}
            >
              <Icon name="scissors" size={14} />
              <span>{t('nodeToolbar.trim')}</span>
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="none"
              className={TOOLBAR_BTN}
              title={t('nodeToolbar.speedTitle')}
              onClick={(event) => {
                event.stopPropagation()
                onAudioSpeed?.()
              }}
            >
              <Icon name="audio" size={14} />
              <span>{t('nodeToolbar.speed')}</span>
            </Button>
            <span className="mx-1 h-5 w-px bg-divider" />
          </>
        ) : null}

        <Button
          type="button"
          variant="ghost"
          size="none"
          className={`${TOOLBAR_BTN} cm-desktop-only`}
          title={t('nodeToolbar.studioTitle')}
          onClick={(event) => {
            event.stopPropagation()
            openStudioFromNode()
          }}
        >
          <Icon name="film" size={14} />
          <span>{t('nodeToolbar.studio')}</span>
        </Button>

        <Button
          type="button"
          variant="ghost"
          size="none"
          className={TOOLBAR_BTN}
          title={t('nodeToolbar.download')}
          aria-label={t('nodeToolbar.download')}
          onClick={(event) => {
            event.stopPropagation()
            onDownload()
          }}
        >
          <Icon name="download" size={14} />
        </Button>

        {kind !== 'audio' ? (
          <Button
            type="button"
            variant="ghost"
            size="none"
            className={TOOLBAR_BTN}
            title={kind === 'text' ? t('nodeToolbar.zoom') : t('nodeToolbar.viewLarge')}
            aria-label={kind === 'text' ? t('nodeToolbar.zoom') : t('nodeToolbar.viewLarge')}
            onClick={(event) => {
              event.stopPropagation()
              onExpand()
            }}
          >
            <Icon name="expand" size={14} />
          </Button>
        ) : null}

        {libraryAction ? (
          <Button
            type="button"
            variant="ghost"
            size="none"
            className={TOOLBAR_BTN}
            title={libraryAction.title ?? libraryAction.label}
            aria-label={libraryAction.label}
            onClick={(event) => {
              event.stopPropagation()
              libraryAction.onClick()
            }}
          >
            <Icon name="folder" size={14} />
          </Button>
        ) : null}
      </div>

      {moreSub && openId === 'more'
        ? createPortal(
            <div
              data-toolbar-submenu
              className="fixed max-h-[60vh] min-w-[176px] overflow-y-auto rounded-card border border-border bg-surface-raised p-1 whitespace-normal shadow-float"
              style={{ zIndex: submenuZ, top: moreSub.top, left: moreSub.left }}
              onMouseEnter={cancelSubClose}
              onMouseLeave={scheduleSubClose}
            >
              {ops
                .find((entry) => entry.id === moreSub.opId)
                ?.menu?.map((item) => (
                  <MenuItem
                    key={item.id}
                    className={TOOLBAR_MENU_ITEM}
                    onSelect={() => {
                      const op = ops.find((entry) => entry.id === moreSub.opId)
                      if (op) activate(op, item)
                    }}
                    trailing={
                      itemHint(item) ? (
                        <span className="block max-w-[118px] truncate text-[11px]">
                          {itemHint(item)}
                        </span>
                      ) : undefined
                    }
                  >
                    {itemLabel(item)}
                  </MenuItem>
                ))}
            </div>,
            document.body
          )
        : null}
        </>
      )}

      <DepthCaptureDialog
        open={Boolean(depthDialog)}
        duration={depthDialog?.duration ?? 0}
        onClose={() => setDepthDialog(null)}
        onConfirm={(quality, fps) => void confirmDepthCapture(quality, fps)}
      />

      <TrimDialog
        open={trimOpen}
        duration={trimDuration}
        busy={running}
        onClose={() => setTrimOpen(false)}
        onConfirm={(start, end) => void executeTrim(start, end)}
      />

      <VideoCropDialog
        open={Boolean(videoCropDialog)}
        defaultRatio={videoCropDialog?.defaultRatio ?? '16:9'}
        busy={running}
        onClose={() => setVideoCropDialog(null)}
        onConfirm={confirmVideoCrop}
      />

      <AiOperationDialog
        open={Boolean(aiDialog)}
        title={
          aiDialog
            ? `${opLabel(aiDialog.op)}${
                aiDialog.item ? ` · ${itemLabel(aiDialog.item)}` : ''
              }`
            : ''
        }
        initialPrompt={aiDialog?.prompt ?? ''}
        busy={running}
        masked={Boolean(aiDialog?.mask)}
        createsNode={
          aiDialog?.op.outputTarget === 'new-node' ||
          aiDialog?.op.id === 'reverse-prompt'
        }
        modelKind={aiDialog?.op.id === 'reverse-prompt' ? 'text' : 'image'}
        operationKey={
          aiDialog
            ? `${aiDialog.op.id}:${aiDialog.item?.id ?? 'default'}`
            : undefined
        }
        outpaintRatio={
          aiDialog?.op.id === 'outpaint'
            ? outpaintRatioOf(aiDialog.item?.id)
            : undefined
        }
        preferredModelKey={
          aiDialog?.op.id === 'outpaint' ? nodeModelKey : undefined
        }
        onClose={() => setAiDialog(null)}
        onConfirm={(prompt, key, model) =>
          handleAiConfirm(prompt, key, model, aiDialog?.mask)
        }
      />

      <MaskEditorDialog
        open={Boolean(maskDialog)}
        title={
          maskDialog
            ? `${opLabel(maskDialog.op)}${
                maskDialog.item ? ` · ${itemLabel(maskDialog.item)}` : ''
              }`
            : ''
        }
        subtitle={
          maskDialog?.op.id === 'erase'
            ? t('nodeToolbar.removeObjectHint')
            : maskDialog?.op.id === 'element-edit'
              ? t('nodeToolbar.editElementHint')
              : t('nodeToolbar.repaintHint')
        }
        src={assetUrl(current.path, current.scope)}
        imageWidth={current.width ?? 1024}
        imageHeight={current.height ?? 1024}
        busy={running}
        onClose={() => setMaskDialog(null)}
        onConfirm={(mask) => {
          if (!maskDialog) return
          const pending = maskDialog
          setMaskDialog(null)
          setAiDialog({ ...pending, mask })
        }}
      />

      <CropDialog
        open={Boolean(cropDialog)}
        src={cropDialog?.src ?? ''}
        imageWidth={cropDialog?.width ?? 1}
        imageHeight={cropDialog?.height ?? 1}
        busy={running}
        title={cropPurpose === 'cutout' ? t('nodeToolbar.cutout') : undefined}
        subtitle={
          cropPurpose === 'cutout' ? t('nodeToolbar.cutoutHint') : undefined
        }
        confirmLabel={cropPurpose === 'cutout' ? t('nodeToolbar.startCutout') : undefined}
        busyLabel={cropPurpose === 'crop' ? undefined : t('nodeToolbar.processing')}
        sizeLabel={cropPurpose === 'crop' ? undefined : t('nodeToolbar.selectionSize')}
        onClose={() => setCropDialog(null)}
        onConfirm={(rect) => {
          if (cropPurpose === 'crop') {
            void executeCropRect(rect)
            return
          }
          void executeBoxOperation(cropPurpose, rect)
        }}
      />

      <SubtitleDialog
        open={Boolean(subtitleDialog)}
        title={subtitleTitle}
        src={subtitleDialog?.src ?? ''}
        videoWidth={subtitleDialog?.width ?? 1}
        videoHeight={subtitleDialog?.height ?? 1}
        busy={running}
        mode={subtitleMode}
        onModeChange={setSubtitleMode}
        onClose={() => setSubtitleDialog(null)}
        onConfirm={(rect, mode) => void executeSubtitleBox(rect, mode)}
      />

      <SphereDialog
        open={Boolean(sphereDialog)}
        mode={sphereDialog ?? 'light'}
        busy={running}
        onClose={() => setSphereDialog(null)}
        onConfirm={handleSphereConfirm}
      />

      <LayerSplitOverlay
        open={Boolean(layerDialog)}
        nodeId={nodeId}
        src={layerDialog?.src ?? ''}
        imageWidth={layerDialog?.width ?? 1}
        imageHeight={layerDialog?.height ?? 1}
        cardRef={cardRef}
        preferredModelKey={preferredLayerModelKey}
        onClose={() => setLayerDialog(null)}
        onConfirm={handleLayerConfirm}
      />

      <PortraitOverlay
        open={Boolean(portraitDialog)}
        nodeId={nodeId}
        current={current}
        src={portraitDialog?.src ?? ''}
        cardRef={cardRef}
        initialSettings={portraitSettings}
        onClose={() => setPortraitDialog(null)}
      />

      <EmotionOverlay
        open={Boolean(emotionDialog)}
        nodeId={nodeId}
        current={current}
        src={emotionDialog?.src ?? ''}
        cardRef={cardRef}
        onClose={() => setEmotionDialog(null)}
      />

      <NodeInlineEditorHost
        nodeId={nodeId}
        current={current}
        cardRef={cardRef}
      />
    </>
  )
}
