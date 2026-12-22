import { SCENE_FOLDER } from '@shared/library-schema'
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  type ReactNode
} from 'react'
import { useTranslation } from 'react-i18next'
import { createPortal } from 'react-dom'
import { useReactFlow, useViewport } from '@xyflow/react'
import { NODE_META, TITLE_HEIGHT, type NodeKind } from '@shared/canvas-schema'
import {
  inferActiveMode,
  mediaInputText,
  modelSupportsMode,
  type Capability,
  type MediaInput,
  type ModeContext,
  type ParamDef
} from '@shared/provider-schema'
import { effectiveCapabilities } from '@shared/capabilities'
import { normalizeParamKeys } from '@shared/param-path'
import { isResultOutput } from '@shared/node-operation-specs'
import { referenceInputErrors } from '@shared/reference-inputs'
import { applyParamConstraints } from '@shared/param-constraints'
import {
  getModelModeDefinition,
  modelModeLabel,
  slotLabelText,
  type ModelModeId
} from '@shared/model-modes'
import type { Model3dViewRole, ReferenceInput, ReferenceRole } from '@shared/generation'
import { Icon } from '../components/Icon'
import { fitNodeToMedia, probeMediaSize } from './media-size'
import { motionDuration } from './node-motion'
import {
  IconButton,
  LAYER,
  Popover,
  Select,
  Switch,
  Button,
  Textarea
} from '../components/ui'
import {
  absolutePosition,
  isGroupNode,
  nodeOutputs,
  selectedNodeOutput,
  useCanvasStore
} from '../stores/canvas'
import { useGenerationStore } from '../stores/generation'
import { useAnnotationStore } from '../stores/annotations'
import { useLibraryStore } from '../stores/library'
import { usePreferencesStore } from '../stores/preferences'
import { useSettingsStore } from '../stores/settings'
import { useTeamStore } from '../stores/team'
import { useUIStore } from '../stores/ui'
import { useMobileCanvasStore } from '../stores/mobile-canvas'
import { assetUrl } from '../lib/asset-url'
import { isMobileWeb } from '../lib/mobile-web'
import appI18n from '../i18n'
import {
  effectiveModel3dViewRole,
  normalizeModel3dRefViews,
  supportsModel3dViewRoles
} from './nodes/model3d-roles'
import { isTeamPoseGroup } from '../lib/team-library-map'
import { studioOpen } from '../studio/scope'
import { MentionMenu } from './promptbar/MentionMenu'
import { ModelMenu } from './promptbar/ModelMenu'
import { ParamPanel } from './promptbar/ParamPanel'
import { SlotViewRole } from './promptbar/SlotViewRole'
import { UploadMenu } from './promptbar/UploadMenu'
import { readableAssetName } from './promptbar/asset-name'
import { StyleLibraryDialog } from './StyleLibraryDialog'
import { PaletteLibraryDialog } from './PaletteLibraryDialog'
import { PoseLibraryDialog } from './PoseLibraryDialog'
import { PresetPromptDialog } from './PresetPromptDialog'
import { buildStyledPrompt } from '@shared/style-prompt'
import {
  poseMention,
  type PoseGroup,
  type PoseRef,
  type PoseView
} from '@shared/pose-schema'
import {
  hasPoseMention,
  removePoseMention,
  stripPoseMentions
} from '@shared/pose-mention'
import { expandPresetTokens, findPresetTokens } from '@shared/prompt-preset'
import type { PresetToken } from '@shared/prompt-preset'
import type { PromptTemplate } from '@shared/library-schema'
import type { StyleCard } from '@shared/style-schema'
import type { PaletteCard } from '@shared/palette-schema'

import {
  WIDTH,
  ModelOption,
  defaultParams,
  paramLabel,
  RefKind,
  PickedRef,
  MentionItem,
  MentionKind,
  TextContext,
  buildPromptWithContext,
  paramGroupName,
  placeholderFor,
  MENTION_GROUPS,
  dedupeMentionItems,
  normalizedMentionName,
  matchTitleSpans,
  renderPromptText
} from './promptbar-model'

interface ModeSlotView {
  id: string
  label: string
  ref: PickedRef | null
  role: ReferenceRole
}

/** 打开 @ 菜单时补取团队资产远程缩略图直链（失败记空串防重复请求）。 */
function useTeamThumbUrls(
  open: boolean,
  serverId: string | null,
  assets: Array<{ id: string; kind: string }>
): Record<string, string> {
  const [urls, setUrls] = useState<Record<string, string>>({})
  useEffect(() => {
    if (!open || !serverId) return
    const pending = assets.filter(
      (asset) =>
        (asset.kind === 'image' || asset.kind === 'video') && !(asset.id in urls)
    )
    if (pending.length === 0) return
    let cancelled = false
    void Promise.all(
      pending.map(async (asset) => {
        try {
          return [
            asset.id,
            await window.api.team.libraryFileUrl(serverId, asset.id)
          ] as const
        } catch {
          return [asset.id, ''] as const
        }
      })
    ).then((entries) => {
      if (!cancelled) {
        setUrls((prev) => ({ ...prev, ...Object.fromEntries(entries) }))
      }
    })
    return () => {
      cancelled = true
    }
  }, [open, serverId, assets, urls])
  return urls
}

const TOOL_CLASS =
  'inline-flex h-6 shrink-0 items-center gap-[5px] whitespace-nowrap !rounded-md px-[7px] text-xs !font-normal transition-colors'
const TOOL_ACTIVE_CLASS =
  'bg-accent !text-accent-text hover:!bg-accent-hover hover:!text-accent-text'

const CHIP_CLASS =
  'inline-flex h-[26px] items-center gap-1 whitespace-nowrap !rounded-md px-2 text-xs !font-normal'
const CHIP_IDLE_CLASS = 'bg-surface-hover'
const CHIP_WARN_CLASS =
  'bg-[color-mix(in_srgb,var(--danger)_12%,var(--surface-hover))] !text-danger hover:!text-danger'

const SLOT_FRAME_CLASS =
  '!flex h-10 w-10 overflow-hidden !rounded-md border border-border p-0'
const SLOT_THUMB_CLASS = `${SLOT_FRAME_CLASS} bg-surface-hover`
const SLOT_MEDIA_CLASS = 'block h-full w-full object-cover'
const SLOT_EMPTY_CLASS =
  'flex h-10 w-10 items-center justify-center overflow-hidden rounded-md border border-border bg-surface-hover text-[10px] text-fg-subtle'
const SLOT_REMOVE_CLASS =
  'absolute right-0.5 top-0.5 z-[3] !flex h-3 w-3 items-center justify-center !rounded-full border border-border bg-surface p-0 !font-normal text-fg-muted hover:!border-danger hover:!bg-danger hover:!text-media-text'

// textarea 透明文字与 mirror 叠层对齐：滚动条槽位与长词换行必须一致
const MIRROR_CLASS =
  'pointer-events-none absolute inset-0 h-full w-full overflow-hidden whitespace-pre-wrap break-words bg-transparent px-1.5 py-2 text-sm leading-5 text-fg [word-break:break-word] [scrollbar-gutter:stable]'
const INPUT_CLASS =
  'absolute inset-0 h-full w-full !min-h-0 !resize-none !rounded-none !border-0 !bg-transparent !px-1.5 py-2 !text-transparent caret-fg text-sm leading-5 outline-none !shadow-none overflow-y-auto break-words placeholder:text-fg-subtle [text-indent:var(--style-indent,0px)] [word-break:break-word] [scrollbar-gutter:stable]'

const SEND_CLASS = '!rounded-full'
const SEND_IDLE_CLASS = 'bg-surface-hover !text-fg-subtle'
const SEND_READY_CLASS =
  'bg-accent !text-accent-text hover:!bg-accent-hover hover:!text-accent-text'
const SEND_STOP_CLASS =
  'bg-danger !text-media-text hover:!bg-danger hover:!text-media-text'
const PICK_ACTION_CLASS =
  '!h-[26px] shrink-0 gap-1 !rounded-md !px-2.5 !py-0 text-xs !font-normal'

function readViewportSize(): { width: number; height: number } {
  if (typeof window === 'undefined') return { width: 1280, height: 800 }
  return {
    width: window.innerWidth,
    height: window.visualViewport?.height ?? window.innerHeight
  }
}

const m3 = appI18n.getFixedT(null, 'canvas-model3d') as unknown as (
  key: string,
  options?: Record<string, unknown>
) => string

export function PromptBar() {
  const { t, i18n } = useTranslation('canvas')
  const { t: tMenu } = useTranslation('canvas-menu')
  const { t: tCommon } = useTranslation('common')
  const mobile = isMobileWeb()
  const mobileSheet = useMobileCanvasStore((state) => state.sheet)
  const mobileSheetNodeId = useMobileCanvasStore((state) => state.sheetNodeId)
  const closeMobileSheet = useMobileCanvasStore((state) => state.closeSheet)
  const nodes = useCanvasStore((state) => state.nodes)
  const edges = useCanvasStore((state) => state.edges)
  const onConnect = useCanvasStore((state) => state.onConnect)
  const onEdgesChange = useCanvasStore((state) => state.onEdgesChange)
  const { flowToScreenPosition, fitView, setCenter } = useReactFlow()
  const viewport = useViewport()

  const providers = useSettingsStore((state) => state.providers)
  const openSettings = useSettingsStore((state) => state.openPanel)
  const openLibrary = useLibraryStore((state) => state.openPanel)
  const characters = useLibraryStore((state) => state.characters)
  const materials = useLibraryStore((state) => state.allAssets)
  const loadLibrary = useLibraryStore((state) => state.refresh)
  const teamAssets = useTeamStore((state) => state.libraryAssets)
  const teamActiveServerId = useTeamStore((state) => state.activeServerId)
  const loadTeamLibrary = useTeamStore((state) => state.loadLibrary)
  const preferredModels = usePreferencesStore(
    (state) => state.preferences.generation.defaultModels
  )
  const autoLinkPreference = usePreferencesStore(
    (state) => state.preferences.generation.autoLink
  )
  const watermarkPreference = usePreferencesStore(
    (state) => state.preferences.generation.watermark
  )
  const setDefaultModel = usePreferencesStore((state) => state.setDefaultModel)
  const updateGeneration = usePreferencesStore(
    (state) => state.updateGeneration
  )
  const pendingPrompt = useUIStore((state) => state.pendingPrompt)
  const clearPendingPrompt = useUIStore((state) => state.clearPendingPrompt)
  const pendingInsertPrompt = useUIStore((state) => state.pendingInsertPrompt)
  const clearPendingInsertPrompt = useUIStore(
    (state) => state.clearPendingInsertPrompt
  )
  const activeNodeEditor = useUIStore((state) => state.activeNodeEditor)
  const inlineEditor = useUIStore((state) => state.inlineEditor)
  const composerOpen = useAnnotationStore((state) => state.composer !== null)
  const templates = useLibraryStore((state) => state.templates)
  // 团队提示词模板并入预设数据源（连接团队服务器时）：同名时团队优先，
  // 插入 token 时另写 presetRefs 按 id 解析，同名冲突只影响无索引的历史文本
  const teamTemplates = useTeamStore((state) => state.teamTemplates)
  const loadTeamTemplates = useTeamStore((state) => state.loadTeamTemplates)
  useEffect(() => {
    if (teamActiveServerId) void loadTeamTemplates()
  }, [teamActiveServerId, loadTeamTemplates])
  const allTemplates = useMemo(
    () =>
      teamActiveServerId
        ? [...teamTemplates, ...templates]
        : templates,
    [teamActiveServerId, teamTemplates, templates]
  )

  const runGeneration = useGenerationStore((state) => state.run)
  const cancelGeneration = useGenerationStore((state) => state.cancel)

  const [modelKey, setModelKey] = useState<string | null>(null)
  const hydratedNodeRef = useRef<string | null>(null)
  const paramSaveTimerRef = useRef<number | null>(null)
  const [menuOpen, setMenuOpen] = useState(false)
  const [paramValues, setParamValues] = useState<Record<string, unknown>>({})
  const [inputMode, setInputMode] = useState<ModelModeId | null>(null)
  const [draggedSlot, setDraggedSlot] = useState<string | null>(null)
  const [customParamKeys, setCustomParamKeys] = useState<Set<string>>(new Set())
  const [promptText, setPromptText] = useState('')
  const [paramMenuKey, setParamMenuKey] = useState<string | null>(null)
  const [pickedRefs, setPickedRefs] = useState<PickedRef[]>([])
  const [picking, setPicking] = useState(false)
  const [pickHint, setPickHint] = useState<string | null>(null)
  const [autoLink, setAutoLink] = useState(autoLinkPreference)
  /** 用户手动删除的自动引用；提示词变化后重新允许匹配 */
  const [dismissedAutoRefs, setDismissedAutoRefs] = useState<Set<string>>(
    new Set()
  )
  const [advancedOpen, setAdvancedOpen] = useState(false)
  const [watermark, setWatermark] = useState(watermarkPreference)
  const [expanded, setExpanded] = useState(false)
  // 移动端面板跟手拖拽关闭（仅头部 grab 区；键盘弹起时禁用）
  const [sheetDrag, setSheetDrag] = useState(0)
  const [sheetDragAnim, setSheetDragAnim] = useState(false)
  const sheetDragStart = useRef<{ y: number; t: number } | null>(null)
  const sheetDragDy = useRef(0)
  const sheetFlickTimer = useRef<number | null>(null)
  useEffect(
    () => () => {
      if (sheetFlickTimer.current !== null) {
        window.clearTimeout(sheetFlickTimer.current)
      }
    },
    []
  )
  const onSheetHeadPointerDown = (
    event: ReactPointerEvent<HTMLDivElement>
  ): void => {
    if (event.button !== 0) return
    if ((event.target as HTMLElement).closest('button')) return
    const inset = Number.parseFloat(
      getComputedStyle(document.documentElement).getPropertyValue(
        '--keyboard-inset'
      )
    )
    if (Number.isFinite(inset) && inset > 0) return
    sheetDragStart.current = { y: event.clientY, t: performance.now() }
    sheetDragDy.current = 0
    setSheetDragAnim(false)
    try {
      event.currentTarget.setPointerCapture(event.pointerId)
    } catch {
      // 指针已释放时忽略，move 仍在头区时可继续跟随
    }
  }
  const onSheetHeadPointerMove = (
    event: ReactPointerEvent<HTMLDivElement>
  ): void => {
    const start = sheetDragStart.current
    if (!start) return
    const dy = Math.max(0, event.clientY - start.y)
    sheetDragDy.current = dy
    setSheetDrag(dy)
  }
  const finishSheetDrag = (): void => {
    const start = sheetDragStart.current
    if (!start) return
    sheetDragStart.current = null
    const dy = sheetDragDy.current
    const velocity = dy / Math.max(1, performance.now() - start.t)
    setSheetDragAnim(true)
    if (dy > 90 || (dy > 36 && velocity > 0.45)) {
      setSheetDrag(window.innerHeight)
      sheetFlickTimer.current = window.setTimeout(() => {
        sheetFlickTimer.current = null
        closeMobileSheet()
      }, 170)
    } else {
      setSheetDrag(0)
    }
  }
  const [viewportSize, setViewportSize] = useState(() => readViewportSize())
  const [uploadMenuOpen, setUploadMenuOpen] = useState(false)
  const [styleOpen, setStyleOpen] = useState(false)
  const [paletteOpen, setPaletteOpen] = useState(false)
  const [selectedPalette, setSelectedPalette] = useState<PaletteCard | null>(
    null
  )
  const paletteLabel =
    selectedPalette &&
    i18n.language.startsWith('en') &&
    selectedPalette.nameEn
      ? selectedPalette.nameEn
      : (selectedPalette?.name ?? '')
  const [poseOpen, setPoseOpen] = useState(false)
  const [presetOpen, setPresetOpen] = useState(false)
  const [selectedStyle, setSelectedStyle] = useState<StyleCard | null>(null)
  const [selectedPoses, setSelectedPoses] = useState<PoseRef[]>([])
  const [styleChipWidth, setStyleChipWidth] = useState(0)
  const [mentionOpen, setMentionOpen] = useState(false)
  const [mentionQuery, setMentionQuery] = useState('')
  const [mentionStart, setMentionStart] = useState<number | null>(null)
  const [mentionIndex, setMentionIndex] = useState(0)
  const [refPreview, setRefPreview] = useState<{
    path: string
    kind: RefKind
    scope?: ReferenceInput['scope']
    x: number
    y: number
  } | null>(null)
  const suppressClickRef = useRef(false)
  const uploadRef = useRef<HTMLDivElement>(null)
  const modelRef = useRef<HTMLDivElement>(null)
  const paramRef = useRef<HTMLButtonElement>(null)
  const advancedRef = useRef<HTMLButtonElement>(null)
  const mentionRef = useRef<HTMLDivElement>(null)
  const barRef = useRef<HTMLDivElement>(null)
  const refClickTimer = useRef<number | null>(null)
  const promptRef = useRef('')
  const promptSaveTimer = useRef<number | null>(null)
  const composingRef = useRef(false)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const mirrorRef = useRef<HTMLDivElement>(null)
  const styleChipRef = useRef<HTMLSpanElement>(null)
  const presetCursorRef = useRef<number | null>(null)
  const poseHydratedRef = useRef<string | null>(null)
  const showToast = useUIStore((state) => state.showToast)

  useLayoutEffect(() => {
    const element = styleChipRef.current
    if (!selectedStyle || !element) {
      setStyleChipWidth(0)
      return
    }
    const update = (): void => setStyleChipWidth(element.offsetWidth)
    update()
    const observer = new ResizeObserver(update)
    observer.observe(element)
    return () => observer.disconnect()
  }, [selectedStyle])

  const selectedNodes = nodes.filter((item) => item.selected)
  const single = selectedNodes.length === 1 ? selectedNodes[0] : undefined
  const isStudyNode = single?.type === 'cine' && single.data.kind === 'study'
  const pureAsset =
    single?.type === 'cine' &&
    !isStudyNode &&
    (single.data.assetOnly === true ||
      single.data.outputs?.some((output) => isResultOutput(output)) === true ||
      (!single.data.prompt &&
        (single.data.outputs?.length ?? 0) === 1 &&
        // model 是持久化字段，落盘值固定为中文，不能用翻译后的文案比对
        ['本地上传', '资产库'].includes(single.data.outputs?.[0]?.model ?? '')))
  const node =
    single && single.type === 'cine' && !isStudyNode && !pureAsset
      ? single
      : undefined
  const mobileOpen =
    mobile &&
    Boolean(node) &&
    mobileSheet === 'prompt' &&
    mobileSheetNodeId === node?.id
  const kind: NodeKind = node?.data.kind ?? 'image'
  const presetRefs = node?.data.presetRefs
  const runningMap = useGenerationStore((state) => state.running)
  const runningRunId = node ? runningMap[node.id] : undefined

  useEffect(() => {
    if (!node || hydratedNodeRef.current !== node.id) return

    const storedKey = node.data.modelKey ?? null
    const nextKey = modelKey ?? null
    const storedParams = JSON.stringify(node.data.params ?? {})
    const nextParams = JSON.stringify(paramValues)
    if (nextKey === storedKey && nextParams === storedParams) return

    if (paramSaveTimerRef.current) {
      window.clearTimeout(paramSaveTimerRef.current)
    }
    paramSaveTimerRef.current = window.setTimeout(() => {
      useCanvasStore.getState().patchNodeData(node.id, {
        modelKey: nextKey ?? undefined,
        params: paramValues
      })
    }, 250)

    return () => {
      if (paramSaveTimerRef.current) {
        window.clearTimeout(paramSaveTimerRef.current)
        paramSaveTimerRef.current = null
      }
    }
  }, [node?.id, modelKey, paramValues, node?.data.modelKey, node?.data.params])

  useEffect(() => {
    const currentId = node?.id
    const nextPrompt = node?.data.prompt ?? ''
    if (isMobileWeb()) useMobileCanvasStore.getState().closeSheet()
    setPromptText(nextPrompt)
    promptRef.current = nextPrompt
    setMenuOpen(false)
    setPickedRefs([])
    setPicking(false)
    setPickHint(null)
    setParamMenuKey(null)
    setExpanded(false)
    setMentionOpen(false)
    setMentionQuery('')
    setMentionStart(null)
    setMentionIndex(0)
    setRefPreview(null)
    setInputMode(node?.data.inputMode ?? null)
    setModelKey(node?.data.modelKey ?? null)
    setParamValues(node?.data.params ?? {})
    hydratedNodeRef.current = node?.id ?? null

    return () => {
      if (!currentId) return
      if (promptSaveTimer.current) {
        window.clearTimeout(promptSaveTimer.current)
        promptSaveTimer.current = null
      }
      useCanvasStore.getState().patchNodeData(currentId, {
        prompt: promptRef.current
      })
      if (useCanvasStore.getState().focusedPromptNodeId === currentId) {
        useCanvasStore.setState({ focusedPromptNodeId: null })
      }
    }
  }, [node?.id])

  useEffect(() => {
    if (!pendingPrompt) return
    setPromptText(pendingPrompt)
    clearPendingPrompt()
  }, [pendingPrompt, clearPendingPrompt])

  useEffect(() => {
    if (!node) return
    const nextPrompt = node.data.prompt ?? ''
    if (promptRef.current === nextPrompt) return
    // 聚焦/输入法组合中不接受远端文本覆盖草稿（会打断组字并重置光标）；失焦时由 onBlur flush 后收敛
    if (composingRef.current || document.activeElement === inputRef.current) return
    setPromptText(nextPrompt)
    promptRef.current = nextPrompt
  }, [node?.id, node?.data.prompt])

  useEffect(() => {
    setSelectedStyle(node?.data.style ?? null)
  }, [node?.id, node?.data.style])

  const applyStyle = (style: StyleCard | null): void => {
    setSelectedStyle(style)
    if (!node) return
    useCanvasStore.getState().patchNodeData(node.id, {
      style: style ?? undefined
    })
  }

  useEffect(() => {
    setSelectedPalette(node?.data.palette ?? null)
  }, [node?.id, node?.data.palette])

  const applyPalette = (palette: PaletteCard | null): void => {
    setSelectedPalette(palette)
    if (!node) return
    useCanvasStore.getState().patchNodeData(node.id, {
      palette: palette ?? undefined,
      paletteRef: undefined
    })
  }

  useEffect(() => {
    if (!node) return
    const stored = node.data.poseRefs ?? []
    let prompt = node.data.prompt ?? ''
    let changed = false
    const refs = stored.map((ref) => {
      const mention = poseMention(ref.name, ref.angle)
      const mentionEn = ref.nameEn
        ? poseMention(ref.nameEn, ref.angle)
        : undefined
      if (mention === ref.mention && mentionEn === ref.mentionEn) return ref
      changed = true
      if (ref.mention && ref.mention !== mention) {
        prompt = prompt
          .split(`@${ref.mention}`)
          .join(`@${mention}`)
      }
      if (ref.mentionEn && mentionEn !== ref.mentionEn) {
        prompt = prompt
          .split(`@${ref.mentionEn}`)
          .join(mentionEn ? `@${mentionEn}` : '')
      }
      return { ...ref, mention, mentionEn }
    })
    setSelectedPoses(refs)
    if (changed) {
      useCanvasStore.getState().patchNodeData(node.id, {
        poseRefs: refs,
        prompt
      })
      promptRef.current = prompt
      setPromptText(prompt)
    }
    poseHydratedRef.current = node.id
  }, [node?.id, node?.data.poseRefs])

  useEffect(() => {
    if (!node || poseHydratedRef.current !== node.id) return
    if (promptRef.current !== promptText) return
    const kept = selectedPoses.filter((ref) => hasPoseMention(promptText, ref))
    if (kept.length === selectedPoses.length) return
    setSelectedPoses(kept)
    useCanvasStore.getState().patchNodeData(node.id, {
      poseRefs: kept.length > 0 ? kept : undefined
    })
  }, [promptText, node?.id, selectedPoses])

  const addPoseRef = (ref: PoseRef): void => {
    const next = [
      ...selectedPoses.filter((item) => item.poseId !== ref.poseId),
      ref
    ]
    setSelectedPoses(next)
    if (node) {
      useCanvasStore.getState().patchNodeData(node.id, { poseRefs: next })
    }
  }

  useEffect(() => {
    setAutoLink(autoLinkPreference)
  }, [autoLinkPreference])

  useEffect(() => {
    setWatermark(watermarkPreference)
  }, [watermarkPreference])

  useEffect(() => {
    void loadLibrary()
    // 团队资产供 @ 菜单引用：有活跃服务器时顺带拉一次（store 内部已兜底初始化）
    void loadTeamLibrary()
  }, [loadLibrary, loadTeamLibrary])

  // 团队资产远程缩略图：打开 @ 菜单时补取直链（失败记空串防重复请求）
  const teamThumbUrls = useTeamThumbUrls(mentionOpen, teamActiveServerId, teamAssets)

  useEffect(() => {
    if (!expanded) return

    const onPointerDown = (event: PointerEvent): void => {
      const target = event.target
      if (!(target instanceof Element)) return
      if (target.closest('.promptbar')) return
      setExpanded(false)
    }
    const onKeyDown = (event: KeyboardEvent): void => {
      if (studioOpen()) return
      if (event.key === 'Escape') setExpanded(false)
    }

    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [expanded])

  useEffect(() => {
    if (!pickHint) return
    const timer = window.setTimeout(() => setPickHint(null), 2600)
    return () => window.clearTimeout(timer)
  }, [pickHint])

  useEffect(() => {
    if (!mentionOpen) return

    const onPointerDown = (event: PointerEvent): void => {
      const target = event.target
      if (!(target instanceof Element)) return
      if (target.closest('.mention-menu')) return
      if (target.closest('[data-promptbar-input]')) return
      setMentionOpen(false)
    }

    document.addEventListener('pointerdown', onPointerDown)
    return () => document.removeEventListener('pointerdown', onPointerDown)
  }, [mentionOpen])

  useEffect(() => {
    if (!mentionOpen) return
    const active = document.querySelector('.mention-menu__item.is-active')
    active?.scrollIntoView({ block: 'nearest' })
  }, [mentionIndex, mentionOpen])

  useEffect(() => {
    if (!paramMenuKey && !advancedOpen) return

    const onPointerDown = (event: PointerEvent): void => {
      const target = event.target
      if (!(target instanceof Element)) return
      if (paramMenuKey && !target.closest('.param-picker'))
        setParamMenuKey(null)
      if (
        advancedOpen &&
        !target.closest('[data-promptbar-advanced]') &&
        !target.closest('[data-promptbar-advanced-trigger]')
      ) {
        setAdvancedOpen(false)
      }
    }

    document.addEventListener('pointerdown', onPointerDown)
    return () => document.removeEventListener('pointerdown', onPointerDown)
  }, [paramMenuKey, advancedOpen])

  useEffect(() => {
    const onClick = (event: MouseEvent): void => {
      if (!suppressClickRef.current) return
      const target = event.target as HTMLElement
      if (target.closest('.promptbar') || target.closest('.canvas-pick-bar')) {
        return
      }
      suppressClickRef.current = false
      event.preventDefault()
      event.stopPropagation()
    }

    document.addEventListener('click', onClick, true)
    return () => document.removeEventListener('click', onClick, true)
  }, [])

  useEffect(() => {
    if (!picking || !node) return

    document.body.dataset.picking = ''

    const onPointerDown = (event: PointerEvent): void => {
      const target = event.target
      if (!(target instanceof Element)) return
      if (target.closest('.promptbar')) return
      if (target.closest('.canvas-pick-bar')) return

      const nodeEl = target.closest('.react-flow__node') as HTMLElement | null
      // 移动端参考选择中允许拖动画布寻找目标节点：空白处放行给画布手势，不退出选择
      if (mobile && !nodeEl) return

      event.preventDefault()
      event.stopPropagation()
      suppressClickRef.current = true
      window.setTimeout(() => {
        suppressClickRef.current = false
      }, 900)

      const sourceId = nodeEl?.dataset.id
      if (!sourceId) {
        setPicking(false)
        return
      }

      const source = nodes.find((item) => item.id === sourceId)
      if (!source || isGroupNode(source)) {
        setPicking(false)
        return
      }

      // 文本节点按文本上下文引用，不依赖 outputs，和直接连线逻辑一致
      if (source.type === 'cine' && source.data.kind === 'text') {
        if (!source.data.text?.trim()) {
          setPickHint(t('promptBar.noText'))
          return
        }
        onConnect({ source: sourceId, target: node.id })
        return
      }

      const output = selectedNodeOutput(source)

      if (!output) {
        setPickHint(t('promptBar.noOutput'))
        return
      }
      if (output.kind === 'audio') {
        if (kind !== 'video') {
          setPickHint(t('promptBar.audioFromVideoOnly'))
          return
        }
      } else if (output.kind === 'video') {
        if (kind !== 'video') {
          setPickHint(t('promptBar.videoFromVideoOnly'))
          return
        }
      } else if (output.kind !== 'image') {
        setPickHint(t('promptBar.outputUnsupported'))
        return
      }

      const refKind: RefKind = output.kind
      onConnect({ source: sourceId, target: node.id })
      setPickedRefs((prev) =>
        prev.some(
          (ref) =>
            ref.path === output.path &&
            (ref.scope ?? 'project') === (output.scope ?? 'project')
        )
          ? prev
          : [
              ...prev,
              {
                path: output.path,
                role: 'reference',
                scope: output.scope,
                kind: refKind
              }
            ]
      )
    }

    const onKeyDown = (event: KeyboardEvent): void => {
      if (studioOpen()) return
      if (event.key === 'Escape') setPicking(false)
    }

    document.addEventListener('pointerdown', onPointerDown, true)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      delete document.body.dataset.picking
      document.removeEventListener('pointerdown', onPointerDown, true)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [picking, mobile, nodes, node?.id, kind, onConnect])

  const models = useMemo<ModelOption[]>(() => {
    const model3dHasImage = (() => {
      if (kind !== 'model3d' || !node) return false
      if (
        pickedRefs.some((ref) => ref.kind === 'image' && ref.role !== 'mask')
      ) {
        return true
      }
      if (selectedPoses.length > 0) return true
      for (const edge of edges) {
        if (edge.target !== node.id) continue
        const source = nodes.find((item) => item.id === edge.source)
        if (!source) continue
        const entries = isGroupNode(source)
          ? nodes.filter((item) => item.parentId === source.id)
          : [source]
        for (const entry of entries) {
          if (isGroupNode(entry)) continue
          if (selectedNodeOutput(entry)?.kind === 'image') return true
        }
      }
      return false
    })()
    const matches = (capability: Capability): boolean => {
      if (kind === 'study') return false
      if (kind === 'model3d') return capability === 'model3d.generate'
      if (kind === 'video') return capability === 'video.t2v'
      if (kind === 'image')
        return capability === 'image.t2i' || capability === 'image.i2i'
      if (kind === 'text') return capability === 'text.chat'
      if (kind === 'audio')
        return (
          capability === 'audio.tts' ||
          capability === 'audio.music' ||
          capability === 'audio.scene'
        )
      return true
    }

    return providers
      .flatMap((provider) =>
        provider.models.map((model) => ({
          key: `${provider.id}/${model.id}`,
          providerName: provider.name,
          model
        }))
      )
      .filter((item) => matches(item.model.capability))
      .filter(
        (item) =>
          kind !== 'model3d' ||
          modelSupportsMode(
            item.model,
            model3dHasImage ? 'image-to-3d' : 'text-to-3d'
          )
      )
  }, [providers, kind, edges, nodes, node?.id, pickedRefs, selectedPoses])

  const capabilityGroup = kind === 'study' ? 'image' : kind
  const active =
    models.find((item) => item.key === modelKey) ??
    models.find((item) => item.key === preferredModels[capabilityGroup]) ??
    models[0] ??
    null
  useEffect(() => {
    if (!active?.model) return
    setParamValues((current) => normalizeParamKeys(active.model, current))
  }, [active?.key, node?.id])

  const quickModeContext: ModeContext = (() => {
    const incoming = node ? edges.filter((edge) => edge.target === node.id) : []
    let imageCount = 0
    let videoCount = 0

    for (const edge of incoming) {
      const source = nodes.find((item) => item.id === edge.source)
      if (!source) continue
      const entries = isGroupNode(source)
        ? nodes.filter((item) => item.parentId === source.id)
        : [source]
      for (const entry of entries) {
        if (isGroupNode(entry)) continue
        const output = selectedNodeOutput(entry)
        if (!output) continue
        if (output.kind === 'video') videoCount += 1
        if (output.kind === 'image') imageCount += 1
      }
    }

    return {
      kind: kind === 'image' || kind === 'video' ? kind : kind === 'model3d' ? 'model3d' : null,
      imageCount,
      videoCount,
      hasFirstFrame: imageCount >= 1,
      hasLastFrame: imageCount >= 2
    }
  })()

  const effectiveInputMode: ModelModeId | null =
    kind === 'model3d'
      ? null
      : inputMode === 'layer'
        ? 'i2i'
        : inputMode

  const activeMode =
    effectiveInputMode ??
    (active && node
      ? inferActiveMode(active.model, quickModeContext)
      : undefined)
  const constrained = active
    ? applyParamConstraints(active.model.params, {
        mode: activeMode,
        values: { ...defaultParams(active.model), ...paramValues }
      })
    : { params: [] as ParamDef[], values: {} as Record<string, unknown> }
  const values = constrained.values
  const visibleParams = constrained.params

  useEffect(() => {
    setCustomParamKeys(new Set())
  }, [active?.key])

  const paramAllowsCustom = (param: ParamDef): boolean =>
    param.allowCustom === true ||
    (param.allowCustom === undefined &&
      ['ratio', 'aspect_ratio', 'size', 'resolution'].includes(param.key))

  const isParamCustom = (param: ParamDef): boolean => {
    if (!paramAllowsCustom(param)) return false
    if (customParamKeys.has(param.key)) return true
    const value = values[param.key]
    return (
      value !== undefined &&
      value !== null &&
      value !== '' &&
      !(param.options ?? []).some(
        (option) => String(option.value) === String(value)
      )
    )
  }

  const enableCustomParam = (param: ParamDef): void => {
    setCustomParamKeys((current) => {
      const next = new Set(current)
      next.add(param.key)
      return next
    })
    setParamValues((current) => ({
      ...current,
      [param.key]:
        current[param.key] ?? values[param.key] ?? param.defaultValue ?? ''
    }))
  }

  const selectPreset = (param: ParamDef, value: string): void => {
    setCustomParamKeys((current) => {
      const next = new Set(current)
      next.delete(param.key)
      return next
    })
    setParamValues((current) => ({ ...current, [param.key]: value }))
  }

  const paramGroups = useMemo(() => {
    if (!active) return []
    const groups = new Map<string, ParamDef[]>()
    for (const param of visibleParams) {
      const name = paramGroupName(param)
      const list = groups.get(name) ?? []
      list.push(param)
      groups.set(name, list)
    }
    return [...groups.entries()].map(([name, params]) => ({ name, params }))
  }, [active, visibleParams, i18n.language])

  const paramSummary = active
    ? visibleParams
        .map((param) => paramLabel(param, values[param.key]))
        .filter((label) => label.length > 0)
        .slice(0, 4)
        .join(' · ')
    : ''

  useEffect(() => {
    const onResize = (): void => setViewportSize(readViewportSize())
    window.addEventListener('resize', onResize)
    window.visualViewport?.addEventListener('resize', onResize)
    return () => {
      window.removeEventListener('resize', onResize)
      window.visualViewport?.removeEventListener('resize', onResize)
    }
  }, [])

  const layout = useMemo(() => {
    if (!node) return null

    const absolute = absolutePosition(node, nodes)
    const position = flowToScreenPosition(absolute)
    const width = node.measured?.width ?? NODE_META[node.data.kind].width
    const height =
      node.measured?.height ?? NODE_META[node.data.kind].height + TITLE_HEIGHT
    const zoom = viewport.zoom
    const viewportWidth = viewportSize.width
    const viewportHeight = viewportSize.height

    // 窄屏自适应：输入条不超出视口，左右至少保留 8px，并夹在视口内
    const barWidth = Math.min(WIDTH, Math.max(240, viewportWidth - 16))
    const centered = position.x + (width * zoom) / 2 - barWidth / 2
    const maxLeft = Math.max(8, viewportWidth - barWidth - 8)
    const left = Math.min(Math.max(centered, 8), maxLeft)
    let top = position.y + height * zoom + 16
    if (viewportWidth <= 720) {
      // 窄屏避免输入条超出底部（留出底部悬浮入口 76px）或顶到顶栏
      const maxTop = Math.max(64, viewportHeight - 196 - 76)
      top = Math.min(Math.max(top, 64), maxTop)
    }

    return { left, top, barWidth }
  }, [
    node,
    nodes,
    flowToScreenPosition,
    viewport.x,
    viewport.y,
    viewport.zoom,
    viewportSize
  ])

  const incomingImageCount = (() => {
    if (!node) return 0
    let count = 0
    for (const edge of edges) {
      if (edge.target !== node.id) continue
      const source = nodes.find((item) => item.id === edge.source)
      if (!source) continue
      const entries = isGroupNode(source)
        ? nodes.filter((item) => item.parentId === source.id)
        : [source]
      for (const entry of entries) {
        if (isGroupNode(entry)) continue
        const output = selectedNodeOutput(entry)
        if (output?.kind === 'image') count += 1
      }
    }
    return count
  })()

  useEffect(() => {
    if (kind !== 'video' || !inputMode) return
    const reset = (message: string): void => {
      setInputMode(null)
      if (node?.id) {
        useCanvasStore
          .getState()
          .patchNodeData(node.id, { inputMode: undefined })
      }
      showToast(message)
    }
    if (inputMode === 'first-frame' && incomingImageCount !== 1) {
      reset(
        incomingImageCount === 0
          ? t('promptBar.firstFrameNeedsOne')
          : t('promptBar.firstFrameOnlyOne')
      )
      return
    }
    if (inputMode === 'first-last' && incomingImageCount !== 2) {
      reset(
        incomingImageCount < 2
          ? t('promptBar.lastFrameNeedsTwo')
          : t('promptBar.lastFrameOnlyTwo')
      )
    }
  }, [kind, inputMode, incomingImageCount, showToast, node?.id])

  useEffect(() => {
    if (!inputMode || !active || !node) return
    if (effectiveCapabilities(active.model).modes.includes(inputMode)) return
    setInputMode(null)
    useCanvasStore.getState().patchNodeData(node.id, { inputMode: undefined })
  }, [active?.key, inputMode, node?.id])

  // 预设提示词插入与资产库待插入消费
  const updatePromptText = (value: string): void => {
    setPromptText(value)
    promptRef.current = value

    const id = node?.id
    if (!id) return
    if (promptSaveTimer.current) window.clearTimeout(promptSaveTimer.current)
    promptSaveTimer.current = window.setTimeout(() => {
      promptSaveTimer.current = null
      useCanvasStore.getState().patchNodeData(id, { prompt: value })
    }, 120)
  }

  /** 立即把草稿落库（失焦/组字上屏时调用），取消待触发的防抖。 */
  const flushPromptPatch = (id?: string): void => {
    if (!promptSaveTimer.current) return
    window.clearTimeout(promptSaveTimer.current)
    promptSaveTimer.current = null
    const target = id ?? node?.id
    if (target) {
      useCanvasStore.getState().patchNodeData(target, {
        prompt: promptRef.current
      })
    }
  }

  const presetTokens = findPresetTokens(promptText, allTemplates, presetRefs)

  const insertIntoPrompt = (text: string): number => {
    const textarea = inputRef.current
    const focused = document.activeElement === textarea
    const current = promptRef.current
    const fallback = presetCursorRef.current ?? current.length
    const start = focused && textarea ? textarea.selectionStart : fallback
    const end = focused && textarea ? textarea.selectionEnd : start
    const before = current.slice(0, start)
    const after = current.slice(end)
    const prefix = before && !/[\s\n]$/.test(before) ? ' ' : ''
    const suffix = after && !/^[\s\n]/.test(after) ? ' ' : ''
    const inserted = `${prefix}${text}${suffix}`
    const next = before + inserted + after
    const cursor = start + inserted.length

    presetCursorRef.current = cursor
    updatePromptText(next)
    return cursor
  }

  const insertPresetToken = (template: PromptTemplate): void => {
    insertIntoPrompt(`#${template.name}`)
    // 记录「名称 → 模板 id」索引：模板改名/同名多源时生成仍按 id 精准展开
    if (node) {
      useCanvasStore.getState().patchNodeData(node.id, {
        presetRefs: {
          ...(node.data.presetRefs ?? {}),
          [template.name]: template.id
        }
      })
    }
  }

  const applyPose = (group: PoseGroup, view: PoseView): void => {
    if (selectedPoses.some((item) => item.poseId === view.id)) return
    // 团队姿势：节点引用携带完整寻址（team:<serverId>:<assetId>），生成时下载落地
    const teamAssetId =
      isTeamPoseGroup(group) && view.image.startsWith('team:')
        ? view.image.slice('team:'.length)
        : null
    const ref: PoseRef = {
      poseId: view.id,
      groupId: group.id,
      mention: poseMention(group.name, view.angle),
      mentionEn: group.nameEn
        ? poseMention(group.nameEn, view.angle)
        : undefined,
      name: group.name,
      nameEn: group.nameEn || undefined,
      angle: view.angle,
      path:
        teamAssetId && teamActiveServerId
          ? `team:${teamActiveServerId}:${teamAssetId}`
          : view.image,
      scope:
        group.source === 'official'
          ? 'official'
          : teamAssetId && teamActiveServerId
            ? 'team'
            : 'global',
      ...(teamAssetId && teamActiveServerId
        ? { serverId: teamActiveServerId }
        : {}),
      cover: view.cover,
      source: group.source,
      series: group.series,
      category: group.category
    }
    addPoseRef(ref)
    const mentionText = `@${ref.mention}`
    const existingIndex = promptRef.current.indexOf(mentionText)
    const cursor =
      existingIndex >= 0
        ? existingIndex + mentionText.length
        : insertIntoPrompt(mentionText)
    presetCursorRef.current = cursor
    requestAnimationFrame(() => {
      inputRef.current?.setSelectionRange(cursor, cursor)
    })
  }

  const removePose = (ref: PoseRef): void => {
    const next = selectedPoses.filter((item) => item.poseId !== ref.poseId)
    setSelectedPoses(next)
    if (node) {
      useCanvasStore.getState().patchNodeData(node.id, {
        poseRefs: next.length > 0 ? next : undefined
      })
    }
    updatePromptText(removePoseMention(promptRef.current, ref))
  }

  const removePresetToken = (token: PresetToken): void => {
    const start =
      promptText[token.start - 1] === ' ' ? token.start - 1 : token.start
    const end =
      start === token.start && promptText[token.end] === ' '
        ? token.end + 1
        : token.end

    updatePromptText(promptText.slice(0, start) + promptText.slice(end))
    presetCursorRef.current = start
    requestAnimationFrame(() => {
      const textarea = inputRef.current
      textarea?.focus()
      textarea?.setSelectionRange(start, start)
    })
  }

  const closePresetDialog = (): void => {
    setPresetOpen(false)
    requestAnimationFrame(() => {
      const textarea = inputRef.current
      textarea?.focus()
      const cursor = presetCursorRef.current ?? promptRef.current.length
      textarea?.setSelectionRange(cursor, cursor)
    })
  }

  const openPresetDialog = (): void => {
    const textarea = inputRef.current
    if (textarea) {
      const active = document.activeElement === textarea
      if (active || textarea.selectionStart > 0) {
        presetCursorRef.current = textarea.selectionStart
      }
    }
    setPresetOpen(true)
  }

  // 浮窗需要约 520px 垂直空间；节点太靠上时，把它移到视口中心偏下。
  const ensureDialogSpace = (): void => {
    if (!node) return
    const absolute = absolutePosition(node, nodes)
    const position = flowToScreenPosition(absolute)
    const width = node.measured?.width ?? NODE_META[node.data.kind].width
    const height =
      node.measured?.height ?? NODE_META[node.data.kind].height + TITLE_HEIGHT
    const bottom = position.y + height * viewport.zoom + 16
    if (bottom >= 520) return
    const offsetY = (window.innerHeight * 0.08) / viewport.zoom
    void setCenter(absolute.x + width / 2, absolute.y + height / 2 - offsetY, {
      zoom: viewport.zoom,
      duration: motionDuration(180)
    })
  }

  const togglePresetDialog = (): void => {
    if (presetOpen) {
      closePresetDialog()
      return
    }
    setStyleOpen(false)
    ensureDialogSpace()
    openPresetDialog()
  }

  const toggleStyleDialog = (): void => {
    if (styleOpen) {
      setStyleOpen(false)
      return
    }
    setPresetOpen(false)
    ensureDialogSpace()
    setStyleOpen(true)
  }

  useEffect(() => {
    if (!pendingInsertPrompt) return
    const cursor = insertIntoPrompt(pendingInsertPrompt.text)
    clearPendingInsertPrompt()
    requestAnimationFrame(() => {
      const textarea = inputRef.current
      textarea?.focus()
      textarea?.setSelectionRange(cursor, cursor)
    })
  }, [pendingInsertPrompt, clearPendingInsertPrompt])

  // 提示词变化后重新允许 AutoLink 匹配已删除的引用。
  useEffect(() => {
    setDismissedAutoRefs(new Set())
  }, [promptText])

  // 移动端：切换节点 / 关闭浮窗时立即落库并退出聚焦态
  useEffect(() => {
    if (!mobile || mobileOpen) return
    if (promptSaveTimer.current) {
      window.clearTimeout(promptSaveTimer.current)
      promptSaveTimer.current = null
      if (node) {
        useCanvasStore.getState().patchNodeData(node.id, {
          prompt: promptRef.current
        })
      }
    }
    const state = useCanvasStore.getState()
    if (node && state.focusedPromptNodeId === node.id) {
      useCanvasStore.setState({ focusedPromptNodeId: null })
    }
  }, [mobile, mobileOpen, node?.id])

  useEffect(() => {
    if (!mobile) return
    return () => {
      useMobileCanvasStore.getState().closeSheet()
    }
  }, [mobile])

  if (activeNodeEditor || inlineEditor || composerOpen) return null
  if (!node || !layout) return null
  if (mobile && !mobileOpen) return null

  const handleLocalUpload = async (): Promise<void> => {
    setUploadMenuOpen(false)
    try {
      const imported = await window.api.project.importAssets()
      if (imported.length === 0) return

      const store = useCanvasStore.getState()
      const base = absolutePosition(node, nodes)
      const createdIds: string[] = []
      let offsetY = 0

      for (const { asset, name } of imported) {
        if (
          asset.kind !== 'image' &&
          asset.kind !== 'video' &&
          asset.kind !== 'audio'
        ) {
          continue
        }
        const kind: NodeKind =
          asset.kind === 'video'
            ? 'video'
            : asset.kind === 'audio'
              ? 'audio'
              : 'image'
        const meta = NODE_META[kind]
        const size =
          asset.width && asset.height
            ? { width: asset.width, height: asset.height }
            : await probeMediaSize(asset.path)
        const id = store.addNode(kind, {
          x: base.x - meta.width - 80,
          y: base.y + offsetY
        })
        createdIds.push(id)

        store.patchNodeData(id, {
          title: name,
          status: 'done',
          assetOnly: true,
          outputs: [
            {
              id: asset.id,
              path: asset.path,
              scope: 'project',
              kind: asset.kind,
              createdAt: asset.createdAt,
              model: asset.model,
              width: size?.width,
              height: size?.height,
              duration: asset.duration,
              fps: asset.fps,
              hasAudio: asset.hasAudio,
              ...(asset.thumbPath ? { thumbPath: asset.thumbPath } : {})
            }
          ],
          selectedOutputId: asset.id
        })

        store.onConnect({ source: id, target: node.id })
        const applied = fitNodeToMedia(id, size)
        offsetY += (applied ?? meta.height + TITLE_HEIGHT) + 24
      }

      if (createdIds.length >= 2) {
        const groupCount = useCanvasStore
          .getState()
          .nodes.filter(isGroupNode).length
        useCanvasStore.getState().createGroupFromNodes(createdIds, {
          columns: 1,
          title: tMenu('promptBar.materialGroup', { index: groupCount + 1 }),
          color: 'amber'
        })
      }

      useCanvasStore.setState({
        nodes: useCanvasStore.getState().nodes.map((entry) => ({
          ...entry,
          selected: entry.id === node.id
        }))
      })

      showToast(
        t('promptBar.uploadedConnected', { count: createdIds.length })
      )
    } catch (error) {
      showToast(error instanceof Error ? error.message : String(error), 'error')
    }
  }

  const handleRefDoubleClick = (ref: PickedRef): void => {
    if (refClickTimer.current) {
      clearTimeout(refClickTimer.current)
      refClickTimer.current = null
    }

    const target = nodes.find(
      (entry) =>
        !isGroupNode(entry) &&
        nodeOutputs(entry).some((output) => output.path === ref.path)
    )
    if (!target) return

    setRefPreview(null)
    void fitView({
      nodes: [target],
      padding: '22%',
      duration: motionDuration(300),
      maxZoom: 1.5
    })
  }

  const refsResult = (() => {
    const incoming = edges.filter((edge) => edge.target === node.id)
    const images: PickedRef[] = []
    const audios: PickedRef[] = []
    const videos: PickedRef[] = []
    let imageIndex = 0
    let droppedVideo = 0

    for (const edge of incoming) {
      const source = nodes.find((item) => item.id === edge.source)
      if (!source) continue

      const entries = isGroupNode(source)
        ? nodes.filter((item) => item.parentId === source.id)
        : [source]

      for (const entry of entries) {
        if (isGroupNode(entry)) continue

        const output = selectedNodeOutput(entry)
        if (!output) continue

        if (output.kind === 'video') {
          if (kind === 'video' && videos.length === 0) {
            videos.push({
              path: output.path,
              role: 'reference',
              scope: output.scope,
              kind: 'video'
            })
          } else if (kind === 'video') {
            droppedVideo += 1
          }
          continue
        }

        if (output.kind === 'audio') {
          if (kind === 'video') {
            audios.push({
              path: output.path,
              role: 'reference',
              scope: output.scope,
              kind: 'audio'
            })
          }
          continue
        }

        if (output.kind !== 'image') continue

        const role: ReferenceRole =
          kind === 'model3d'
            ? 'reference'
            : imageIndex === 0
              ? 'firstFrame'
              : imageIndex === 1
                ? 'lastFrame'
                : 'reference'
        images.push({
          path: output.path,
          role,
          scope: output.scope,
          kind: 'image'
        })
        imageIndex += 1
      }
    }

    return {
      list: [...images, ...audios, ...videos],
      droppedVideo
    }
  })()
  const refs = refsResult.list

  const promptValue = promptText.trim()
  const textTitles = (() => {
    const titles: string[] = []
    for (const entry of nodes) {
      if (entry.type !== 'cine' || entry.data.kind !== 'text') continue
      if (
        entry.data.doc?.kind === 'script' ||
        entry.data.doc?.kind === 'shotplan'
      ) {
        continue
      }
      if (!entry.data.text?.trim()) continue
      titles.push(entry.data.title)
    }
    return titles
  })()
  const explicitTextSpans = promptValue
    ? matchTitleSpans(promptValue, textTitles, { prefix: '@' })
    : []

  const autoRefs = (() => {
    if (!autoLink) return []
    const text = promptValue
    if (!text) return []

    const result: PickedRef[] = []

    const titleSpans = matchTitleSpans(
      text,
      [
        ...nodes
          .filter((entry) => entry.id !== node.id && !isGroupNode(entry))
          .map((entry) => entry.data.title),
        ...materials
          .filter(
            (material) => material.kind === 'image' || material.kind === 'video'
          )
          .map((material) => material.name),
        ...characters.map((card) => card.name)
      ],
      { occupied: explicitTextSpans }
    )
    const matchedTitles = new Set(titleSpans.map((span) => span.name))

    // 来源优先级收敛：与显式引用同规范化名的来源整条跳过；同名只认最高优先级来源
    // （画布节点 > 角色卡 > 本地素材），避免 AutoLink 把角色整卡与其余来源叠加成多槽位。
    const seenAutoNames = new Set([
      ...pickedRefs.map((ref) =>
        normalizedMentionName(ref.path.split('/').pop() ?? ref.path)
      ),
      // 文案里已显式 @ 的名字占位（落地文件名为哈希名，单靠路径对不上名）
      ...explicitTextSpans.map((span) => normalizedMentionName(span.name))
    ])
    const takeByName = (name: string): boolean => {
      const key = normalizedMentionName(name)
      if (!key || seenAutoNames.has(key)) return false
      seenAutoNames.add(key)
      return true
    }

    for (const item of nodes) {
      if (item.id === node.id || isGroupNode(item)) continue
      if (!matchedTitles.has(item.data.title)) continue
      const output = selectedNodeOutput(item)
      if (!output || !takeByName(item.data.title)) continue
      if (output?.kind === 'image') {
        result.push({
          path: output.path,
          role: 'reference',
          scope: output.scope,
          kind: 'image'
        })
      } else if (output?.kind === 'video' && kind === 'video') {
        result.push({
          path: output.path,
          role: 'reference',
          scope: output.scope,
          kind: 'video'
        })
      }
    }

    // 角色卡优先于本地素材：同名时只带入角色整卡，素材跳过
    for (const card of characters) {
      if (!matchedTitles.has(card.name)) continue
      if (!takeByName(card.name)) continue
      for (const path of card.referencePaths) {
        result.push({ path, role: 'reference', scope: 'global', kind: 'image' })
      }
    }

    for (const material of materials) {
      if (material.kind !== 'image' && material.kind !== 'video') continue
      if (material.kind === 'video' && kind !== 'video') continue
      if (!matchedTitles.has(material.name)) continue
      if (!takeByName(material.name)) continue
      result.push({
        path: material.path,
        role: 'reference',
        scope: 'global',
        kind: material.kind
      })
    }

    return result.filter(
      (item) =>
        !dismissedAutoRefs.has(`${item.scope ?? 'project'}:${item.path}`)
    )
  })()

  const posePickedRefs: PickedRef[] = selectedPoses.map((ref) => ({
    path: ref.path,
    role: 'reference',
    scope: ref.scope,
    kind: 'image',
    pose: ref
  }))

  const rawRefsResult = (() => {
    const seen = new Set<string>()
    const result: PickedRef[] = []
    let videoCount = 0
    let droppedVideo = 0

    // 显式引用（含文案中已写明的 @ 名）优先占位，AutoLink 同名条目不再叠加
    const pickedNames = new Set([
      ...pickedRefs.map((ref) =>
        normalizedMentionName(ref.path.split('/').pop() ?? ref.path)
      ),
      ...explicitTextSpans.map((span) => normalizedMentionName(span.name))
    ])
    const loopRefs = (list: PickedRef[], skipNames?: Set<string>): void => {
      for (const ref of list) {
        const key = `${ref.scope ?? 'project'}:${ref.path}`
        if (seen.has(key)) continue
        if (skipNames) {
          const displayName = normalizedMentionName(
            ref.path.split('/').pop() ?? ref.path
          )
          if (displayName && skipNames.has(displayName)) continue
        }
        if (ref.kind === 'video') {
          if (videoCount >= 1) {
            droppedVideo += 1
            continue
          }
          videoCount += 1
        }
        seen.add(key)
        result.push(ref)
      }
    }
    loopRefs(pickedRefs)
    loopRefs(autoRefs, pickedNames)
    loopRefs(refs)
    loopRefs(posePickedRefs)

    return { list: result, droppedVideo }
  })()
  const rawRefs = rawRefsResult.list
  const videoOverflow = refsResult.droppedVideo + rawRefsResult.droppedVideo

  const rawImageCount = rawRefs.filter((ref) => ref.kind === 'image').length
  const rawVideoCount = rawRefs.filter((ref) => ref.kind === 'video').length

  const inferModeContext: ModeContext = {
    kind: kind === 'image' || kind === 'video' ? kind : kind === 'model3d' ? 'model3d' : null,
    imageCount: rawImageCount,
    videoCount: rawVideoCount,
    hasFirstFrame: rawImageCount >= 1,
    hasLastFrame: rawImageCount >= 2
  }

  const slotMode: ModelModeId | undefined =
    effectiveInputMode ??
    (active ? inferActiveMode(active.model, inferModeContext) : undefined)

  const model3dAllowsImage = Boolean(
    active && effectiveCapabilities(active.model).media.includes('image')
  )
  const poseAvailable =
    kind === 'image' ||
    (kind === 'model3d' && model3dAllowsImage) ||
    (kind === 'video' && slotMode === 'reference')
  const poseDisabledReason =
    kind === 'model3d'
      ? t('promptBar.poseModel3dUnsupported')
      : t('promptBar.poseFirstLastDisabled')
  const paletteAvailable = kind === 'image' || kind === 'video'

  const togglePoseDialog = (): void => {
    if (poseOpen) {
      setPoseOpen(false)
      return
    }
    if (!poseAvailable) {
      showToast(poseDisabledReason, 'error')
      return
    }
    setStyleOpen(false)
    setPresetOpen(false)
    const textarea = inputRef.current
    presetCursorRef.current =
      textarea?.selectionStart ?? promptRef.current.length
    ensureDialogSpace()
    setPoseOpen(true)
  }

  const orderedRefs = (() => {
    const order = node?.data.refOrder ?? []
    if (order.length === 0) return rawRefs

    const keyOf = (ref: PickedRef): string =>
      `${ref.scope ?? 'project'}:${ref.path}`
    const remaining = new Map(rawRefs.map((ref) => [keyOf(ref), ref]))
    const result: PickedRef[] = []

    for (const key of order) {
      const ref = remaining.get(key)
      if (!ref) continue
      result.push(ref)
      remaining.delete(key)
    }
    for (const ref of remaining.values()) result.push(ref)
    return result
  })()

  const mergedRefs: PickedRef[] = (() => {
    let imageIndex = 0
    return orderedRefs.map((ref): PickedRef => {
      if (ref.kind === 'video') {
        return { ...ref, role: 'reference' as ReferenceRole }
      }
      if (ref.kind === 'audio') {
        return { ...ref, role: 'reference' as ReferenceRole }
      }

      const index = imageIndex
      imageIndex += 1

      if (kind !== 'video') {
        return { ...ref, role: 'reference' as ReferenceRole }
      }
      if (slotMode === 'first-frame') {
        return { ...ref, role: index === 0 ? 'firstFrame' : 'reference' }
      }
      if (slotMode === 'first-last') {
        const role: ReferenceRole =
          index === 0 ? 'firstFrame' : index === 1 ? 'lastFrame' : 'reference'
        return { ...ref, role }
      }
      return { ...ref, role: 'reference' as ReferenceRole }
    })
  })()
  const swapRefs = (fromKey: string, toKey: string): void => {
    if (!node || fromKey === toKey) return

    const keyOf = (ref: PickedRef): string =>
      `${ref.scope ?? 'project'}:${ref.path}`
    const current = orderedRefs.map(keyOf)
    const fromIndex = current.indexOf(fromKey)
    const toIndex = current.indexOf(toKey)
    if (fromIndex < 0 || toIndex < 0) return

    const next = [...current]
    next[fromIndex] = toKey
    next[toIndex] = fromKey
    useCanvasStore.getState().patchNodeData(node.id, { refOrder: next })
  }

  const removeSlotRef = (ref: PickedRef): void => {
    if (!node) return
    if (ref.pose) {
      removePose(ref.pose)
      setRefPreview(null)
      return
    }
    const key = `${ref.scope ?? 'project'}:${ref.path}`
    setPickedRefs((prev) =>
      prev.filter((item) => `${item.scope ?? 'project'}:${item.path}` !== key)
    )
    setDismissedAutoRefs((prev) => {
      if (prev.has(key)) return prev
      const next = new Set(prev)
      next.add(key)
      return next
    })
    setRefPreview(null)

    const store = useCanvasStore.getState()
    const removing: string[] = []
    for (const edge of store.edges) {
      if (edge.target !== node.id) continue
      const source = store.nodes.find((item) => item.id === edge.source)
      if (!source) continue
      const entries = isGroupNode(source)
        ? store.nodes.filter((item) => item.parentId === source.id)
        : [source]
      const matched = entries.some((entry) => {
        if (isGroupNode(entry)) return false
        return nodeOutputs(entry).some(
          (output) =>
            output.path === ref.path &&
            (output.scope ?? 'project') === (ref.scope ?? 'project')
        )
      })
      if (matched) removing.push(edge.id)
    }
    if (removing.length > 0) store.removeEdges(removing)

    const refOrder = node.data.refOrder ?? []
    if (refOrder.includes(key)) {
      store.patchNodeData(node.id, {
        refOrder: refOrder.filter((item) => item !== key)
      })
    }
  }

  const removeTextSlot = (sourceId: string): void => {
    if (!node) return
    const store = useCanvasStore.getState()
    const removing = store.edges
      .filter((edge) => edge.target === node.id && edge.source === sourceId)
      .map((edge) => edge.id)
    if (removing.length > 0) store.removeEdges(removing)
  }

  const textContexts = (() => {
    const result: TextContext[] = []
    const seen = new Set<string>()

    const collect = (entry: (typeof nodes)[number]): void => {
      if (entry.type !== 'cine' || entry.data.kind !== 'text') return
      if (
        entry.data.doc?.kind === 'script' ||
        entry.data.doc?.kind === 'shotplan'
      ) {
        return
      }
      if (seen.has(entry.id)) return
      const text = entry.data.text?.trim()
      if (!text) return
      seen.add(entry.id)
      result.push({ title: entry.data.title, text, nodeId: entry.id })
    }

    const incoming = edges.filter((edge) => edge.target === node.id)
    for (const edge of incoming) {
      const source = nodes.find((item) => item.id === edge.source)
      if (!source) continue
      const entries = isGroupNode(source)
        ? nodes.filter((item) => item.parentId === source.id)
        : [source]
      for (const entry of entries) {
        if (isGroupNode(entry)) continue
        collect(entry)
      }
    }

    const text = promptText.trim()
    if (text) {
      // @ 引用的文本节点不依赖“自动连线”开关；按最长标题匹配，避免命中更长标题的一部分。
      const explicitTitles = new Set(explicitTextSpans.map((span) => span.name))
      for (const item of nodes) {
        if (item.id === node.id || isGroupNode(item)) continue
        if (item.data.kind !== 'text') continue
        if (!explicitTitles.has(item.data.title)) continue
        collect(item)
      }

      if (autoLink) {
        const autoSpans = matchTitleSpans(text, textTitles, {
          occupied: explicitTextSpans
        })
        const autoTitles = new Set(autoSpans.map((span) => span.name))
        for (const item of nodes) {
          if (item.id === node.id || isGroupNode(item)) continue
          if (item.data.kind !== 'text') continue
          if (!autoTitles.has(item.data.title)) continue
          collect(item)
        }
      }
    }

    return result
  })()

  const textSlots = textContexts.filter(
    (context): context is TextContext & { nodeId: string } =>
      Boolean(context.nodeId)
  )

  const requiredInputs = (() => {
    if (kind === 'model3d') {
      const inputs: MediaInput[] = []
      if (mergedRefs.some((ref) => ref.kind === 'image')) inputs.push('image')
      else inputs.push('text')
      return inputs
    }
    const inputs: MediaInput[] = ['text']
    if (mergedRefs.some((ref) => ref.kind === 'image')) inputs.push('image')
    if (mergedRefs.some((ref) => ref.kind === 'video')) inputs.push('video')
    return inputs
  })()

  const capabilities = active ? effectiveCapabilities(active.model) : null

  const activeMissing =
    active && capabilities
      ? requiredInputs.filter((input) => !capabilities.media.includes(input))
      : []

  const availableModes = (() => {
    if (!active || !capabilities) {
      return [] as Array<{ id: ModelModeId; disabled: boolean; hint?: string }>
    }
    const supported = capabilities.modes
    const candidates: ModelModeId[] =
      kind === 'image'
        ? ['t2i', 'i2i']
        : kind === 'video'
          ? ['t2v', 'first-frame', 'first-last', 'reference']
          : []

    return candidates
      .filter((id) => supported.includes(id))
      .map((id) => {
        if (kind === 'video') {
          if (id === 't2v' && rawImageCount > 0) {
            return { id, disabled: true, hint: t('promptBar.imageConnectedTextVideoDisabled') }
          }
          if (id === 'first-frame' && rawImageCount !== 1) {
            return {
              id,
              disabled: true,
              hint:
                rawImageCount === 0
                  ? t('promptBar.needsOneImage')
                  : t('promptBar.connectedFirstFrameLimit', { count: rawImageCount })
            }
          }
          if (id === 'first-last' && rawImageCount !== 2) {
            return {
              id,
              disabled: true,
              hint:
                rawImageCount < 2
                  ? t('promptBar.needsTwoImages')
                  : t('promptBar.connectedLastFrameLimit', { count: rawImageCount })
            }
          }
        }
        if (kind === 'image') {
          if (id === 't2i' && rawImageCount > 0) {
            return { id, disabled: true, hint: t('promptBar.imageConnectedTextImageDisabled') }
          }
        }
        return { id, disabled: false }
      })
  })()

  const modeContext: ModeContext = {
    kind: kind === 'image' || kind === 'video' ? kind : kind === 'model3d' ? 'model3d' : null,
    imageCount: mergedRefs.filter((ref) => ref.kind === 'image').length,
    videoCount: mergedRefs.filter((ref) => ref.kind === 'video').length,
    hasFirstFrame: mergedRefs.some(
      (ref) => ref.kind === 'image' && ref.role === 'firstFrame'
    ),
    hasLastFrame: mergedRefs.some(
      (ref) => ref.kind === 'image' && ref.role === 'lastFrame'
    )
  }

  const modeSlots: ModeSlotView[] = (() => {
    if (!slotMode) {
      // {t('promptBar.noModel')}时没有固定槽位，仍把已连接的素材按通用参考槽展示
      const imageCount = mergedRefs.filter((ref) => ref.kind === 'image').length
      let imageIndex = 0
      return mergedRefs
        .filter((ref) => ref.role !== 'mask')
        .map((ref) => {
          const index = ref.kind === 'image' ? ++imageIndex : 0
          return {
            id: `unassigned-${ref.scope ?? 'project'}:${ref.path}`,
            label:
              ref.kind === 'video'
                ? t('promptBar.referenceVideo')
                : ref.kind === 'audio'
                  ? t('promptBar.referenceAudio')
                  : imageCount > 1
                    ? t('promptBar.imageN', { index })
                    : t('promptBar.referenceImage'),
            ref,
            role: 'reference' as ReferenceRole
          }
        })
    }
    const definition = getModelModeDefinition(slotMode)
    if (!definition) return []
    const slots = definition.slots
    const images = mergedRefs.filter(
      (ref) => ref.kind === 'image' && ref.role !== 'mask'
    )
    const videos = mergedRefs.filter((ref) => ref.kind === 'video')
    const audios = mergedRefs.filter((ref) => ref.kind === 'audio')
    let imageIndex = 0

    const roleOf = (role: (typeof slots)[number]['role']): ReferenceRole => {
      if (
        role === 'firstFrame' ||
        role === 'lastFrame' ||
        role === 'reference' ||
        role === 'mask' ||
        role === 'subject' ||
        role === 'source'
      ) {
        return role
      }
      return 'reference'
    }

    const list = slots.flatMap<ModeSlotView>((slot) => {
      if (slot.media === 'text') return []
      if (slot.media === 'video') {
        if (videos.length === 0 || !capabilities?.media.includes('video')) {
          return []
        }
        return [
          {
            id: slot.id,
            label: slotLabelText(slot),
            ref: videos[0],
            role: 'reference' as ReferenceRole
          }
        ]
      }
      if (slot.media === 'audio') {
        if (audios.length === 0 || !capabilities?.media.includes('audio')) {
          return []
        }
        return audios.map((ref, index) => ({
          id: `${slot.id}-${index}`,
          label: audios.length > 1 ? String(index + 1) : slotLabelText(slot),
          ref,
          role: 'reference' as ReferenceRole
        }))
      }
      if (slot.role === 'mask') return []
      if (slot.role === 'reference') {
        const refs = images.filter((ref) => ref.role === 'reference')
        if (refs.length === 0) return []
        return refs.map((ref, index) => ({
          id: `${slot.id}-${index}`,
          label: ref.pose
            ? `${ref.pose.name}·${ref.pose.angle}`
            : refs.length > 1
              ? String(index + 1)
              : slotLabelText(slot),
          ref,
          role: 'reference' as ReferenceRole
        }))
      }
      const ref = images[imageIndex++] ?? null
      return [
        {
          id: slot.id,
          label: slotLabelText(slot),
          ref,
          role: roleOf(slot.role)
        }
      ]
    })

    // 固定槽位之外的素材也留在槽位条里，避免「连了图但看不见」
    const keyOf = (ref: PickedRef): string =>
      `${ref.scope ?? 'project'}:${ref.path}`
    const used = new Set<string>()
    for (const slot of list) {
      if (slot.ref) used.add(keyOf(slot.ref))
    }
    for (const ref of mergedRefs) {
      if (ref.role === 'mask') continue
      if (used.has(keyOf(ref))) continue
      // 能力表不支持的媒体不进入槽位条，由模型芯片提示
      if (ref.kind === 'video' && !capabilities?.media.includes('video')) {
        continue
      }
      if (ref.kind === 'audio' && !capabilities?.media.includes('audio')) {
        continue
      }
      used.add(keyOf(ref))
      list.push({
        id: `extra-${keyOf(ref)}`,
        label: ref.pose
          ? `${ref.pose.name}·${ref.pose.angle}`
          : ref.kind === 'video'
            ? t('promptBar.unassignedVideo')
            : ref.kind === 'audio'
              ? t('promptBar.unassignedAudio')
              : t('promptBar.unassigned'),
        ref,
        role: ref.role
      })
    }

    return list
  })()

  const inputLabel = (inputs: MediaInput[]): string =>
    inputs.map((input) => mediaInputText(input)).join('、')

  const refKey = (ref: Pick<ReferenceInput, 'path' | 'scope'>): string =>
    `${ref.scope ?? 'project'}:${ref.path}`

  const model3dImageRefs = mergedRefs.filter(
    (ref) => ref.kind === 'image' && ref.role !== 'mask'
  )
  const showModel3dViewRoles =
    kind === 'model3d' &&
    Boolean(active) &&
    model3dImageRefs.length > 1 &&
    supportsModel3dViewRoles(active.model)
  const model3dImageIndex = new Map(
    model3dImageRefs.map((ref, index) => [refKey(ref), index])
  )

  const mentionItems = (() => {
    if (!node) return [] as MentionItem[]

    const referenced = new Set(mergedRefs.map(refKey))
    const items: MentionItem[] = []
    const seen = new Set<string>()

    const push = (item: MentionItem): void => {
      if (seen.has(item.key)) return
      seen.add(item.key)
      items.push(item)
    }

    // 同一份输出可能同时出现在画布和资产库；资产文件名是哈希时优先用画布标题。
    const canvasTitles = new Map<string, string>()
    for (const entry of nodes) {
      const output = selectedNodeOutput(entry)
      const title = entry.data.title?.trim()
      if (!output || !title) continue
      canvasTitles.set(refKey(output), title)
    }

    const fallbackCounts = new Map<MentionKind, number>()
    const fallbackName = (itemKind: MentionKind): string => {
      const index = (fallbackCounts.get(itemKind) ?? 0) + 1
      fallbackCounts.set(itemKind, index)
      if (itemKind === 'video') return t('promptBar.videoN', { index })
      if (itemKind === 'audio') return t('promptBar.audioN', { index })
      if (itemKind === 'text') return t('promptBar.textN', { index })
      return t('promptBar.imageN', { index })
    }

    for (const entry of nodes) {
      if (entry.id === node.id || isGroupNode(entry)) continue
      if (entry.data.kind !== 'text') continue
      if (
        entry.data.doc?.kind === 'script' ||
        entry.data.doc?.kind === 'shotplan'
      ) {
        continue
      }
      if (!entry.data.text?.trim()) continue
      push({
        key: `text:${entry.id}`,
        name: readableAssetName(entry.data.title, fallbackName('text')),
        group: textContexts.some((context) => context.nodeId === entry.id)
          ? '已引用'
          : '画布',
        kind: 'text',
        nodeId: entry.id
      })
    }

    for (const entry of nodes) {
      if (entry.id === node.id || isGroupNode(entry)) continue
      const output = selectedNodeOutput(entry)
      if (!output || (output.kind !== 'image' && output.kind !== 'video'))
        continue
      if (output.kind === 'video' && kind !== 'video') continue

      push({
        key: `node:${entry.id}`,
        name: readableAssetName(
          entry.data.title,
          fallbackName(output.kind)
        ),
        group: referenced.has(refKey(output)) ? '已引用' : '画布',
        path: output.path,
        scope: output.scope,
        thumb: output.path,
        kind: output.kind
      })
    }

    for (const material of materials) {
      if (
        material.kind !== 'image' &&
        material.kind !== 'video' &&
        material.kind !== 'template'
      ) {
        continue
      }
      if (material.kind === 'video' && kind !== 'video') continue

      const ref = { path: material.path, scope: 'global' as const }
      const linkedTitle = canvasTitles.get(refKey(ref))
      const materialKind: MentionKind =
        material.kind === 'video' ? 'video' : 'image'
      push({
        key: `asset:${material.path}`,
        name: readableAssetName(
          material.name,
          readableAssetName(linkedTitle, fallbackName(materialKind))
        ),
        group: referenced.has(refKey(ref)) ? '已引用' : '资产库',
        path: material.path,
        scope: 'global',
        thumb: material.thumbnail ?? material.path,
        kind: materialKind
      })
    }

    // 团队资产：远程素材不直接引用，选中后先下载落地（见 applyMention）
    for (const asset of teamAssets) {
      if (asset.kind !== 'image' && asset.kind !== 'video') continue
      if (asset.kind === 'video' && kind !== 'video') continue
      push({
        key: `team:${asset.id}`,
        // 显示名与落地文件一致（去扩展名），保证菜单/插入文本/胶囊/AutoLink 四处同名对齐
        name: asset.name.replace(/\.[a-z0-9]+$/i, ''),
        group: '团队资产',
        teamAssetId: asset.id,
        thumb: teamThumbUrls[asset.id] || undefined,
        kind: asset.kind
      })
    }

    for (const card of characters) {
      if (card.referencePaths.length === 0) continue
      const refs = card.referencePaths.map((path) => ({
        path,
        role: 'reference' as const,
        scope: 'global' as const
      }))

      push({
        key: `character:${card.id}`,
        name: card.name,
        group: '角色',
        path: card.referencePaths[0],
        scope: 'global',
        thumb: card.avatarPath ?? card.referencePaths[0],
        refs,
        kind: 'image'
      })
    }

    for (const pose of selectedPoses) {
      push({
        key: `pose:${pose.poseId}`,
        name: `${pose.name}·${pose.angle}`,
        group: '已引用',
        path: pose.path,
        scope: pose.scope,
        thumb: pose.cover,
        kind: 'image',
        pose
      })
    }

    return dedupeMentionItems(items)
  })()

  const mentionFiltered = mentionItems.filter((item) =>
    mentionQuery
      ? item.name.toLowerCase().includes(mentionQuery.toLowerCase())
      : true
  )
  const mentionGroups = MENTION_GROUPS.map((name) => ({
    name,
    items: mentionFiltered.filter((item) => item.group === name)
  })).filter((group) => group.items.length > 0)
  const flatMentions = mentionGroups.flatMap((group) => group.items)
  const mentionNames = [
    ...new Set([
      ...mergedRefs
        .map(
          (ref) =>
            ref.label ??
            mentionItems.find(
              (item) =>
                item.path === ref.path ||
                item.refs?.some((entry) => entry.path === ref.path)
            )?.name
        )
        .filter((name): name is string => Boolean(name)),
      ...textContexts.map((context) => context.title)
    ])
  ].sort((a, b) => b.length - a.length)

  const poseMentionNames = selectedPoses
    .flatMap((ref) => [ref.mention, ref.mentionEn])
    .filter((name): name is string => Boolean(name))

  const addRefs = (nextRefs: PickedRef[]): void => {
    setPickedRefs((prev) => {
      const seen = new Set(prev.map(refKey))
      const added = nextRefs.filter((ref) => {
        const key = refKey(ref)
        if (seen.has(key)) return false
        seen.add(key)
        return true
      })
      return added.length > 0 ? [...prev, ...added] : prev
    })
  }

  const applyMention = (item: MentionItem): void => {
    if (
      item.pose &&
      selectedPoses.some((pose) => pose.poseId === item.pose?.poseId)
    ) {
      setMentionOpen(false)
      return
    }
    const textarea = inputRef.current
    const cursor = textarea?.selectionStart ?? promptText.length
    const start = mentionStart ?? cursor
    const insert = `@${item.name} `
    // 菜单顶部搜索框可独立输入，替换范围以 @ 后的词为准，而不是当前光标
    let end = start + 1
    while (end < promptText.length && !/\s/.test(promptText[end])) end += 1
    const next = promptText.slice(0, start) + insert + promptText.slice(end)

    updatePromptText(next)
    setMentionOpen(false)
    setMentionQuery('')
    setMentionStart(null)
    setMentionIndex(0)

    if (item.pose) {
      addPoseRef(item.pose)
    } else if (item.teamAssetId && teamActiveServerId) {
      const mediaKind: RefKind = item.kind === 'video' ? 'video' : 'image'
      const serverId = teamActiveServerId
      void window.api.team
        .downloadLibraryAsset(serverId, item.teamAssetId)
        .then((local) => {
          addRefs([
            {
              path: local.path,
              role: 'reference' as const,
              scope: 'global',
              kind: mediaKind,
              label: item.name
            }
          ])
        })
        .catch((reason) => {
          showToast(
            reason instanceof Error ? reason.message : String(reason),
            'error'
          )
        })
    } else if (item.kind !== 'text') {
      const mediaKind: RefKind = item.kind ?? 'image'
      const refsToAdd: PickedRef[] = item.refs
        ? item.refs.map((ref) => ({ ...ref, kind: mediaKind }))
        : item.path
          ? [
              {
                path: item.path,
                role: 'reference' as const,
                scope: item.scope,
                kind: mediaKind
              }
            ]
          : []
      if (refsToAdd.length > 0) addRefs(refsToAdd)
    }

    requestAnimationFrame(() => {
      const position = start + insert.length
      textarea?.focus()
      textarea?.setSelectionRange(position, position)
      if (textarea && mirrorRef.current) {
        mirrorRef.current.scrollTop = textarea.scrollTop
      }
    })
  }

  const handlePromptChange = (
    event: ChangeEvent<HTMLTextAreaElement>
  ): void => {
    const value = event.target.value
    updatePromptText(value)

    const cursor = event.target.selectionStart ?? value.length
    const before = value.slice(0, cursor)
    const match = /(?:^|\s)@([^\s@]*)$/.exec(before)

    if (match) {
      setMentionOpen(true)
      setMentionQuery(match[1])
      setMentionStart(cursor - match[1].length - 1)
      setMentionIndex(0)
    } else if (mentionOpen) {
      setMentionOpen(false)
    }
  }

  const isRunning = Boolean(runningRunId)
  const canSend =
    Boolean(active) &&
    (promptText.trim().length > 0 ||
      textContexts.length > 0 ||
      (kind === 'model3d' &&
        mergedRefs.some((ref) => ref.kind === 'image'))) &&
    !isRunning

  const handleSend = async (): Promise<void> => {
    if (!active || !canSend) return

    const videoRef = mergedRefs.find((ref) => ref.kind === 'video')
    if (videoRef && kind !== 'video') {
      showToast(t('promptBar.imageCannotReferenceVideo'), 'error')
      return
    }

    const refErrors = referenceInputErrors({
      isVideo: kind === 'video',
      mode: slotMode,
      model: active.model,
      capabilities: capabilities ?? undefined,
      imageCount: mergedRefs.filter(
        (ref) => ref.kind === 'image' && ref.role !== 'mask'
      ).length,
      audioCount: mergedRefs.filter((ref) => ref.kind === 'audio').length,
      hasSourceVideo: Boolean(videoRef),
      videoCount: mergedRefs.filter((ref) => ref.kind === 'video').length,
      hasVideoOperation: false,
      hasMask: false,
      hasKeyframe: slotMode === 'first-frame' || slotMode === 'first-last',
      firstFrameCount: mergedRefs.filter(
        (ref) => ref.kind === 'image' && ref.role === 'firstFrame'
      ).length,
      lastFrameCount: mergedRefs.filter(
        (ref) => ref.kind === 'image' && ref.role === 'lastFrame'
      ).length
    })
    if (refErrors.length > 0) {
      showToast(refErrors[0], 'error')
      return
    }

    const storedModel3dViewMap: Record<string, Model3dViewRole> =
      node.data.model3dRefViews ?? {}
    const model3dRefs = mergedRefs.filter(
      (ref) => ref.kind === 'image' && ref.role !== 'mask'
    )
    const model3dViewMap: Record<string, Model3dViewRole> =
      kind === 'model3d'
        ? normalizeModel3dRefViews(
            active.model,
            model3dRefs.map((ref) => ref.path),
            storedModel3dViewMap
          )
        : storedModel3dViewMap
    let model3dImageIndex = 0
    const mediaRefs: ReferenceInput[] = mergedRefs
      .filter(
        (ref) =>
          (kind !== 'model3d' || ref.kind === 'image') &&
          (ref.kind === 'image' || ref.kind === 'audio') &&
          ref.role !== 'mask'
      )
      .map((ref) => {
        const base: ReferenceInput = {
          path: ref.path,
          role: ref.role,
          scope: ref.scope,
          media: ref.kind
        }
        if (kind !== 'model3d') return base
        const index = model3dImageIndex
        model3dImageIndex += 1
        return {
          ...base,
          viewRole:
            model3dViewMap[ref.path] ??
            effectiveModel3dViewRole(
              active.model,
              ref.path,
              index,
              storedModel3dViewMap
            )
        }
      })

    void runGeneration({
      nodeId: node.id,
      modelKey: active.key,
      prompt: stripPoseMentions(
        buildStyledPrompt(
          expandPresetTokens(
            buildPromptWithContext(promptText.trim(), textContexts),
            allTemplates,
            presetRefs
          ),
          selectedStyle
        ),
        selectedPoses
      ),
      params: kind === 'model3d' ? { ...values } : { ...values, watermark },
      ...(mediaRefs.length > 0 ? { refs: mediaRefs } : {}),
      ...(selectedPalette && paletteAvailable
        ? { palette: selectedPalette }
        : {}),
      ...(videoRef
        ? {
            video: {
              path: videoRef.path,
              role: videoRef.role,
              scope: videoRef.scope
            }
          }
        : {})
    })
  }

  const focusActiveNode = (): void => {
    if (!node) return
    setPicking(false)
    setPickHint(null)
    const canvas = useCanvasStore.getState()
    canvas.onNodesChange(
      canvas.nodes.map((entry) => ({
        id: entry.id,
        type: 'select' as const,
        selected: entry.id === node.id
      }))
    )
    const absolute = absolutePosition(node, nodes)
    const width = node.measured?.width ?? NODE_META[node.data.kind].width
    const height =
      node.measured?.height ?? NODE_META[node.data.kind].height + TITLE_HEIGHT
    void setCenter(absolute.x + width / 2, absolute.y + height / 2, {
      zoom: 1.5,
      duration: 0
    })
  }

  return (
    <>
      {mobile && !picking ? (
        <div
          className="cm-mobile-fixed-backdrop"
          onPointerDown={(event) => {
            event.stopPropagation()
            closeMobileSheet()
          }}
        />
      ) : null}
      {picking ? (
        <div
          style={{
            zIndex: mobile
              ? Math.max(900, LAYER.promptBarPickBar)
              : LAYER.promptBarPickBar
          }}
          className={`canvas-pick-bar fixed left-1/2 top-16 flex h-10 items-center gap-2.5 whitespace-nowrap rounded-card bg-accent px-2 pl-3.5 text-[13px] text-accent-text shadow-float [-webkit-app-region:no-drag] ${
            mobile ? 'cm-mobile-pick-bar' : '-translate-x-1/2'
          }`}
        >
          <Icon name="frame" size={14} />
          <span>{t('promptBar.pickFromCanvas')}</span>
          <Button
            type="button"
            variant="secondary"
            size="none"
            className={PICK_ACTION_CLASS}
            onClick={(event) => {
              event.stopPropagation()
              focusActiveNode()
            }}
          >
            <Icon name="target" size={13} />
            {t('promptBar.backToNode')}
          </Button>
          <Button
            type="button"
            variant="secondary"
            size="none"
            className={PICK_ACTION_CLASS}
            onClick={(event) => {
              event.stopPropagation()
              setPicking(false)
            }}
          >
            {t('promptBar.cancel')}
          </Button>
        </div>
      ) : null}

      {mobile && picking ? null : (
      <div
        ref={barRef}
        data-slot="promptbar"
        data-node-chrome
        className={
          mobile
            ? `cm-mobile-sheet-panel cm-mobile-fixed-panel cm-mobile-prompt-sheet ${
                expanded ? 'is-expanded' : ''
              } flex flex-col border border-border px-2.5 pb-2 pt-1`
            : `flex flex-col rounded-panel border border-border bg-surface shadow-float ${
                expanded
                  ? 'fixed left-1/2 top-1/2 h-auto min-h-[320px] max-h-[calc(100vh-120px)] w-[min(920px,calc(100vw-96px))] -translate-x-1/2 -translate-y-1/2 px-3 pb-3 pt-2 max-[720px]:max-h-[calc(100dvh-100px)] max-[720px]:w-[calc(100vw-24px)]'
                  : 'absolute h-[196px] animate-[promptbar-in_180ms_ease-out] px-2.5 pb-2 pt-1'
              }`
        }
        style={
          mobile
            ? {
                ...(sheetDrag > 0
                  ? { transform: `translateY(${sheetDrag}px)` }
                  : {}),
                ...(sheetDragAnim
                  ? { transition: 'transform 180ms ease-out' }
                  : {})
              }
            : expanded
              ? { zIndex: LAYER.promptBarExpanded }
              : {
                  zIndex: LAYER.promptBar,
                  left: layout.left,
                  top: layout.top,
                  width: layout.barWidth
                }
        }
        onPointerDown={(event) => event.stopPropagation()}
      >
        {mobile ? (
          <div
            className="cm-mobile-prompt-head"
            style={{ touchAction: 'none' }}
            onPointerDown={onSheetHeadPointerDown}
            onPointerMove={onSheetHeadPointerMove}
            onPointerUp={finishSheetDrag}
            onPointerCancel={finishSheetDrag}
          >
            <div className="cm-mobile-sheet-grabber" aria-hidden />
            <div className="cm-mobile-prompt-head-row">
              <span className="cm-mobile-prompt-title">
                {node.data.title || tCommon('mobileWeb.promptEdit')}
              </span>
              <span className="flex shrink-0 items-center gap-1">
                <IconButton
                  label={
                    expanded
                      ? t('promptBar.collapseInput')
                      : t('promptBar.expandInput')
                  }
                  size="sm"
                  className="cm-mobile-sheet-close"
                  onClick={() => setExpanded((open) => !open)}
                >
                  <Icon name="expand" size={16} />
                </IconButton>
                <IconButton
                  label={tCommon('actions.close')}
                  size="sm"
                  className="cm-mobile-sheet-close"
                  onClick={closeMobileSheet}
                >
                  <Icon name="close" size={16} />
                </IconButton>
              </span>
            </div>
          </div>
        ) : null}
        {pickHint ? (
          <div className="pointer-events-none absolute bottom-[calc(100%+8px)] left-0 z-[5] whitespace-nowrap rounded-card bg-danger px-3 py-[7px] text-xs text-media-text">
            {pickHint}
          </div>
        ) : null}

        <div
          data-slot="prompt-toolbar"
          className="flex h-7 shrink-0 items-center gap-0.5 overflow-x-auto overflow-y-hidden [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          <div className="relative inline-flex shrink-0" ref={uploadRef}>
            <Button
              type="button"
              variant="ghost"
              size="none"
              className={`${TOOL_CLASS} ${
                uploadMenuOpen ? TOOL_ACTIVE_CLASS : ''
              }`}
              onClick={() => setUploadMenuOpen((open) => !open)}
            >
              <Icon name="plus" size={13} />
              {t('promptBar.upload')}
            </Button>

            <UploadMenu
              open={uploadMenuOpen}
              onClose={() => setUploadMenuOpen(false)}
              anchorRef={uploadRef}
              onLocalUpload={() => void handleLocalUpload()}
              onLibraryUpload={() => {
                setUploadMenuOpen(false)
                openLibrary(SCENE_FOLDER)
              }}
            />
          </div>
          <Button
            type="button"
            variant="ghost"
            size="none"
            className={`${TOOL_CLASS} ${picking ? TOOL_ACTIVE_CLASS : ''}`}
            onClick={() => {
              setPickHint(null)
              setPicking((open) => !open)
            }}
          >
            <Icon name="frame" size={13} />
            {t('promptBar.canvasReference')}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="none"
            className={`${TOOL_CLASS} ${
              selectedStyle ? TOOL_ACTIVE_CLASS : ''
            }`}
            onClick={toggleStyleDialog}
          >
            <Icon name="sparkles" size={13} />
            {t('promptBar.styleLibrary')}
          </Button>
          {paletteAvailable ? (
            <Button
              type="button"
              variant="ghost"
              size="none"
              className={`${TOOL_CLASS} ${
                selectedPalette ? TOOL_ACTIVE_CLASS : ''
              }`}
              onClick={() => {
                setStyleOpen(false)
                setPresetOpen(false)
                setPaletteOpen((open) => !open)
              }}
            >
              <Icon name="sparkles" size={13} />
              {t('promptBar.palette')}
            </Button>
          ) : null}
          <Button
            type="button"
            variant="ghost"
            size="none"
            className={`${TOOL_CLASS} ${
              selectedPoses.length > 0 ? TOOL_ACTIVE_CLASS : ''
            }`}
            disabled={!poseAvailable}
            title={poseAvailable ? undefined : poseDisabledReason}
            onClick={togglePoseDialog}
          >
            <Icon name="pose" size={13} />
            {t('promptBar.actionPoseLibrary')}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="none"
            className={`${TOOL_CLASS} ${
              presetTokens.length > 0 ? TOOL_ACTIVE_CLASS : ''
            }`}
            onClick={togglePresetDialog}
          >
            <Icon name="text" size={13} />
            {t('promptBar.presetPrompts')}
          </Button>
          <div className="flex-1" />
          {autoRefs.length > 0 ? (
            <span
              className="inline-flex h-5 shrink-0 items-center gap-[3px] whitespace-nowrap rounded-full border border-dashed border-[color-mix(in_srgb,var(--link)_55%,transparent)] px-[7px] text-[10.5px] text-link"
              title={t('promptBar.autoLinkHint')}
            >
              <Icon name="sparkles" size={10} />
              AutoLink {autoRefs.length}
            </span>
          ) : null}
          {mobile ? null : (
            <IconButton
              label={expanded ? t('promptBar.collapseInput') : t('promptBar.expandInput')}
              size="xs"
              className="shrink-0 rounded-md"
              onClick={() => setExpanded((open) => !open)}
            >
              <Icon name="expand" size={13} />
            </IconButton>
          )}
        </div>

        {textSlots.length > 0 ||
        modeSlots.length > 0 ||
        (paletteAvailable && selectedPalette) ? (
          <div
            data-testid="promptbar-slots"
            className="flex gap-2 overflow-x-auto overflow-y-hidden px-2.5 pt-2"
          >
            {textSlots.map((slot) => (
              <div
                className="relative h-10 w-10 shrink-0"
                key={`text:${slot.nodeId}`}
                data-slot-kind="text"
              >
                <span className="pointer-events-none absolute left-0.5 top-0.5 z-[1] max-w-[calc(100%-16px)] truncate rounded-[2px] bg-[color-mix(in_srgb,var(--surface)_82%,transparent)] px-[3px] text-[8px] leading-3 text-fg">
                  {slot.title}
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="none"
                  className={SLOT_THUMB_CLASS}
                  title={t('promptBar.slotTitle', { title: slot.title })}
                  onDoubleClick={(event) => {
                    event.preventDefault()
                    event.stopPropagation()
                    void fitView({
                      nodes: [{ id: slot.nodeId }],
                      padding: '19%',
                      duration: motionDuration(300),
                      maxZoom: 2
                    })
                  }}
                >
                  <span className="flex h-full w-full items-center justify-center text-fg-muted">
                    <Icon name="text" size={16} />
                  </span>
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="none"
                  className={SLOT_REMOVE_CLASS}
                  title={t('promptBar.deleteReference')}
                  onClick={(event) => {
                    event.preventDefault()
                    event.stopPropagation()
                    removeTextSlot(slot.nodeId)
                  }}
                >
                  <Icon name="close" size={8} />
                </Button>
              </div>
            ))}
            {modeSlots.map((slot) => {
              const slotRef = slot.ref
              const roleActive =
                showModel3dViewRoles &&
                slotRef?.kind === 'image' &&
                slotRef.role !== 'mask' &&
                Boolean(active)
              const roleIndex =
                roleActive && slotRef
                  ? (model3dImageIndex.get(refKey(slotRef)) ?? 0)
                  : 0
              const currentRole =
                roleActive && slotRef && active
                  ? effectiveModel3dViewRole(
                      active.model,
                      slotRef.path,
                      roleIndex,
                      node?.data.model3dRefViews
                    )
                  : null
              return (
              <div
                className="relative h-10 w-10 shrink-0"
                key={slot.id}
                data-slot-kind={slot.ref?.kind ?? 'empty'}
              >
                  {roleActive && currentRole && active ? (
                    <SlotViewRole
                      role={currentRole}
                      model={active.model}
                      onSelect={(nextRole) => {
                        if (!node?.id || !slotRef) return
                        const viewMap = node.data.model3dRefViews ?? {}
                        useCanvasStore.getState().patchNodeData(node.id, {
                          model3dRefViews: { ...viewMap, [slotRef.path]: nextRole }
                        })
                      }}
                    />
                  ) : (
                                        <span
                      className={`pointer-events-none absolute left-0.5 top-0.5 z-[1] truncate rounded-[2px] bg-[color-mix(in_srgb,var(--surface)_82%,transparent)] px-[3px] text-[8px] leading-3 text-fg ${
                        slot.ref
                          ? 'max-w-[calc(100%-16px)]'
                          : 'max-w-[calc(100%-4px)]'
                      }`}
                    >
                      {slot.label}
                    </span>
                  )}
                {slot.ref ? (
                  <>
                    <Button
                      type="button"
                      variant="ghost"
                      size="none"
                      className={SLOT_THUMB_CLASS}
                      aria-label={t('promptBar.dragToSwap')}
                      draggable
                      onDragStart={() => {
                        if (!slot.ref) return
                        setDraggedSlot(
                          `${slot.ref.scope ?? 'project'}:${slot.ref.path}`
                        )
                      }}
                      onDragEnd={() => setDraggedSlot(null)}
                      onDragOver={(event) => event.preventDefault()}
                      onDrop={(event) => {
                        event.preventDefault()
                        if (!slot.ref) return
                        const toKey = `${slot.ref.scope ?? 'project'}:${slot.ref.path}`
                        if (draggedSlot) swapRefs(draggedSlot, toKey)
                        setDraggedSlot(null)
                      }}
                      onPointerEnter={(event) => {
                        if (!slot.ref) return
                        const rect = event.currentTarget.getBoundingClientRect()
                        setRefPreview({
                          path: slot.ref.path,
                          kind: slot.ref.kind,
                          scope: slot.ref.scope,
                          x: rect.left + rect.width / 2,
                          y: rect.top - 8
                        })
                      }}
                      onPointerLeave={() => setRefPreview(null)}
                      onDoubleClick={(event) => {
                        event.preventDefault()
                        event.stopPropagation()
                        if (slot.ref) handleRefDoubleClick(slot.ref)
                      }}
                    >
                      {slot.ref.kind === 'video' ? (
                        <video
                          className={SLOT_MEDIA_CLASS}
                          src={`${assetUrl(slot.ref.path, slot.ref.scope)}#t=0.1`}
                          muted
                          playsInline
                          preload="metadata"
                        />
                      ) : slot.ref.kind === 'audio' ? (
                        <span
                          className="flex h-full w-full items-center justify-center text-fg-muted"
                          title={slot.ref.path.split(/[\\/]/).pop()}
                        >
                          <Icon name="audio" size={16} />
                        </span>
                      ) : (
                        <img
                          className={SLOT_MEDIA_CLASS}
                          src={assetUrl(slot.ref.path, slot.ref.scope)}
                          alt=""
                        />
                      )}
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="none"
                      className={SLOT_REMOVE_CLASS}
                      title={t('promptBar.deleteReference')}
                      onClick={(event) => {
                        event.preventDefault()
                        event.stopPropagation()
                        if (slot.ref) removeSlotRef(slot.ref)
                      }}
                    >
                      <Icon name="close" size={8} />
                    </Button>
                  </>
                ) : (
                  <div className={SLOT_EMPTY_CLASS}>{t('promptBar.empty')}</div>
                )}
              </div>
              )
            })}

            {paletteAvailable && selectedPalette ? (
              <div
                className="relative h-10 w-[120px] shrink-0"
                data-slot-kind="palette"
              >
                <span className="pointer-events-none absolute left-0.5 top-0.5 z-[1] max-w-[calc(100%-16px)] truncate rounded-[2px] bg-[color-mix(in_srgb,var(--surface)_82%,transparent)] px-[3px] text-[8px] leading-3 text-fg">
                  {paletteLabel}
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="none"
                  className="!flex h-10 w-[120px] overflow-hidden !rounded-md border border-border p-0"
                  title={`${paletteLabel} · ${selectedPalette.colors.length}`}
                  onClick={() => {
                    setStyleOpen(false)
                    setPresetOpen(false)
                    setPaletteOpen(true)
                  }}
                >
                  <span className="flex h-full w-full">
                    {selectedPalette.colors.map((color, index) => (
                      <span
                        key={`${color}-${index}`}
                        className="h-full min-w-0 flex-1"
                        style={{ backgroundColor: color }}
                      />
                    ))}
                  </span>
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="none"
                  className={SLOT_REMOVE_CLASS}
                  title={t('promptBar.deleteReference')}
                  onClick={(event) => {
                    event.preventDefault()
                    event.stopPropagation()
                    applyPalette(null)
                  }}
                >
                  <Icon name="close" size={8} />
                </Button>
              </div>
            ) : null}
            {videoOverflow > 0 ? (
              <span
                className="inline-flex h-10 shrink-0 items-center rounded-md border border-dashed border-border px-2 text-[10px] text-fg-subtle"
                title={t('promptBar.singleVideoOnly')}
              >
                {t('promptBar.singleVideoHint')}
              </span>
            ) : null}
          </div>
        ) : null}

        {/* data-promptbar-input：提及菜单用 closest 判定点击是否在输入区内 */}
        <div
          ref={mentionRef}
          data-promptbar-input
          className={`relative flex-1 ${expanded ? 'min-h-[200px]' : 'min-h-0'}`}
          style={
            {
              '--style-indent': selectedStyle
                ? `${styleChipWidth + 6}px`
                : '0px'
            } as CSSProperties
          }
        >
          <div
            className={`${MIRROR_CLASS} ${
              mobile ? 'text-[16px] leading-6' : ''
            }`}
            ref={mirrorRef}
            aria-hidden
          >
            {selectedStyle ? (
              <span
                ref={styleChipRef}
                className="pointer-events-auto relative z-[2] mr-1.5 inline-flex h-5 max-w-[180px] items-center gap-1 rounded-full border border-accent/50 bg-accent/10 pl-2 pr-2.5 align-middle text-[11px] text-fg"
              >
                <Icon name="sparkles" size={10} />
                <span className="truncate">{selectedStyle.name}</span>
                <IconButton
                  label={t('promptBar.removeStyle')}
                  unstyled
                  className="absolute -right-1 -top-1 z-[1] flex h-3 w-3 items-center justify-center rounded-full border border-border bg-surface text-fg-muted hover:border-danger hover:text-danger"
                  onClick={() => applyStyle(null)}
                >
                  <Icon name="close" size={7} />
                </IconButton>
              </span>
            ) : null}
            {renderPromptText(
              promptText,
              mentionNames,
              allTemplates,
              removePresetToken,
              poseMentionNames,
              presetRefs
            )}
            {'\u200b'}
          </div>

          <Textarea
            ref={inputRef}
            className={`${INPUT_CLASS} ${
              mobile ? '!text-[16px] !leading-6' : ''
            }`}
            style={{
              fontSize: mobile ? 16 : 14,
              lineHeight: mobile ? '24px' : '20px'
            }}
            placeholder={placeholderFor(kind)}
            rows={2}
            value={promptText}
            onChange={handlePromptChange}
            onScroll={(event) => {
              if (mirrorRef.current) {
                mirrorRef.current.scrollTop = event.currentTarget.scrollTop
                mirrorRef.current.scrollLeft = event.currentTarget.scrollLeft
              }
            }}
            onSelect={(event) => {
              presetCursorRef.current = event.currentTarget.selectionStart
            }}
            onFocus={(event) => {
              presetCursorRef.current = event.currentTarget.selectionStart
              if (node) {
                useCanvasStore.setState({ focusedPromptNodeId: node.id })
              }
            }}
            onBlur={() => {
              const id = node?.id
              flushPromptPatch(id)
              if (
                id &&
                useCanvasStore.getState().focusedPromptNodeId === id
              ) {
                useCanvasStore.setState({ focusedPromptNodeId: null })
              }
            }}
            onCompositionStart={() => {
              composingRef.current = true
            }}
            onCompositionEnd={() => {
              composingRef.current = false
              const id = node?.id
              // 组字上屏后立即落库发送；延 30ms 等提交后的 onChange 更新草稿再冲刷
              window.setTimeout(() => flushPromptPatch(id), 30)
            }}
            onKeyDown={(event) => {
              if (
                (event.key === 'Backspace' || event.key === 'Delete') &&
                !event.nativeEvent.isComposing
              ) {
                const textarea = event.currentTarget
                if (textarea.selectionStart === textarea.selectionEnd) {
                  const position = textarea.selectionStart
                  const hit = presetTokens.find((token) =>
                    event.key === 'Backspace'
                      ? position > token.start && position <= token.end
                      : position >= token.start && position < token.end
                  )
                  if (hit) {
                    event.preventDefault()
                    const start =
                      promptText[hit.start - 1] === ' '
                        ? hit.start - 1
                        : hit.start
                    const end =
                      start === hit.start && promptText[hit.end] === ' '
                        ? hit.end + 1
                        : hit.end
                    updatePromptText(
                      promptText.slice(0, start) + promptText.slice(end)
                    )
                    presetCursorRef.current = start
                    requestAnimationFrame(() => {
                      textarea.setSelectionRange(start, start)
                    })
                    return
                  }
                }
              }

              if (mentionOpen) {
                if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                  if (flatMentions.length === 0) return
                  event.preventDefault()
                  setMentionIndex((current) => {
                    const delta = event.key === 'ArrowDown' ? 1 : -1
                    return (
                      (current + delta + flatMentions.length) %
                      flatMentions.length
                    )
                  })
                  return
                }

                if (event.key === 'Enter') {
                  if (event.nativeEvent.isComposing) return
                  event.preventDefault()
                  const item =
                    flatMentions[
                      Math.min(mentionIndex, flatMentions.length - 1)
                    ]
                  if (item) {
                    applyMention(item)
                  } else {
                    setMentionOpen(false)
                  }
                  return
                }

                if (event.key === 'Escape') {
                  event.preventDefault()
                  setMentionOpen(false)
                  return
                }
              }

              if (event.key === 'Enter' && !event.shiftKey) {
                if (event.nativeEvent.isComposing) return
                event.preventDefault()
                void handleSend()
              }
            }}
          />

          <MentionMenu
            open={mentionOpen}
            onClose={() => setMentionOpen(false)}
            anchorRef={mentionRef}
            query={mentionQuery}
            groups={mentionGroups}
            flat={flatMentions}
            activeIndex={mentionIndex}
            onHover={setMentionIndex}
            onSelect={applyMention}
            onQueryChange={(value) => {
              setMentionQuery(value)
              setMentionIndex(0)
            }}
            onMove={(delta) => {
              if (flatMentions.length === 0) return
              setMentionIndex(
                (current) =>
                  (current + delta + flatMentions.length) % flatMentions.length
              )
            }}
            onCommit={() => {
              const item =
                flatMentions[Math.min(mentionIndex, flatMentions.length - 1)]
              if (item) applyMention(item)
              else setMentionOpen(false)
            }}
          />
        </div>

        <div
          data-slot="prompt-footer"
          className="relative z-[2] flex h-8 shrink-0 items-center gap-2"
        >
          <div className={mobile ? 'cm-mobile-prompt-options' : 'contents'}>
          {availableModes.length > 0 && slotMode ? (
            <div className="flex shrink-0">
              <Select
                className="!w-28 !min-w-0 !rounded-md !border-0 !bg-surface-hover !px-2 !text-xs !text-fg-muted hover:!text-fg"
                value={slotMode}
                options={availableModes.map((option) => ({
                  value: option.id,
                  label: modelModeLabel(option.id),
                  disabled: option.disabled,
                  hint: option.hint
                }))}
                menuWidth="trigger"
                onChange={(value) => {
                  setInputMode(value)
                  if (node?.id) {
                    useCanvasStore
                      .getState()
                      .patchNodeData(node.id, { inputMode: value })
                  }
                }}
              />
            </div>
          ) : null}
          {models.length === 0 ? (
            mobile ? (
              <span className={`${CHIP_CLASS} ${CHIP_IDLE_CLASS}`}>
                {t('promptBar.noModel')}
              </span>
            ) : (
              <Button
                type="button"
                variant="ghost"
                size="none"
                className={`${CHIP_CLASS} ${CHIP_IDLE_CLASS}`}
                onClick={() => openSettings('models')}
              >
                {t('promptBar.noModel')}
                <Icon name="chevron-down" size={11} />
              </Button>
            )
          ) : (
            <div className="relative" ref={modelRef}>
              <Button
                type="button"
                variant="ghost"
                size="none"
                className={`${CHIP_CLASS} ${
                  activeMissing.length > 0 ? CHIP_WARN_CLASS : CHIP_IDLE_CLASS
                }`}
                title={
                  activeMissing.length > 0
                    ? t('promptBar.modelInputUnsupported', {
          input: inputLabel(activeMissing)
        })
                    : undefined
                }
                onClick={() => setMenuOpen((open) => !open)}
              >
                {active?.model.name ?? t('promptBar.selectModel')}
                {activeMissing.length > 0 ? (
                  <span className="rounded-md bg-[color-mix(in_srgb,var(--danger)_14%,transparent)] px-1 py-px text-[10px] text-danger">
                    {t('promptBar.inputUnsupported', { input: inputLabel(activeMissing) })}
                  </span>
                ) : null}
                <Icon name="chevron-down" size={11} />
              </Button>

              <ModelMenu
                open={menuOpen}
                onClose={() => setMenuOpen(false)}
                anchorRef={modelRef}
                models={models}
                activeKey={active?.key}
                requiredInputs={requiredInputs}
                modeContext={modeContext}
                onSelect={(item, missing, unavailable, reason) => {
                  if (unavailable) {
                    showToast(
                      reason ??
            t('promptBar.modelDoesNotSupportInput', { model: item.model.name }),
                      'error'
                    )
                    return
                  }

                  setModelKey(item.key)
                  setParamValues({})
                  setMenuOpen(false)
                  void setDefaultModel(capabilityGroup, item.key)
                }}
              />
            </div>
          )}

          {active ? (
            <div className="flex min-w-0 items-center gap-1 overflow-visible">
              <div className="param-picker relative">
                <Button
                  ref={paramRef}
                  type="button"
                  variant="ghost"
                  size="none"
                  className={`${CHIP_CLASS} ${CHIP_IDLE_CLASS} !gap-1.5`}
                  onClick={() =>
                    setParamMenuKey((open) =>
                      open === '__all__' ? null : '__all__'
                    )
                  }
                  title={t('promptBar.generationSettings')}
                >
                  <span className="max-w-[320px] overflow-hidden text-ellipsis whitespace-nowrap">
                    {paramSummary || t('promptBar.generationSettings')}
                  </span>
                  <Icon name="chevron-down" size={10} />
                </Button>

                {paramMenuKey === '__all__' ? (
                  <ParamPanel
                    onClose={() => setParamMenuKey(null)}
                    anchorRef={paramRef}
                    groups={paramGroups}
                    values={values}
                    watermark={watermark}
                    showWatermark={kind !== 'model3d'}
                    isCustom={isParamCustom}
                    allowsCustom={paramAllowsCustom}
                    onSelectPreset={selectPreset}
                    onEnableCustom={enableCustomParam}
                    onChangeValue={(key, value) =>
                      setParamValues((current) => ({
                        ...current,
                        [key]: value
                      }))
                    }
                    onWatermarkChange={(next) => {
                      setWatermark(next)
                      void updateGeneration({ watermark: next })
                    }}
                  />
                ) : null}
              </div>
            </div>
          ) : (
            <span className="overflow-hidden text-ellipsis whitespace-nowrap text-xs text-fg-subtle">
              {t('promptBar.paramsHint')}
            </span>
          )}
          </div>

          {mobile ? null : <div className="flex-1" />}
          <div className={mobile ? 'cm-mobile-prompt-actions' : 'contents'}>
          <IconButton
            ref={advancedRef}
            label={t('promptBar.advancedSettings')}
            size="sm"
            className={advancedOpen ? 'bg-surface-hover text-fg' : undefined}
            onClick={() => setAdvancedOpen((open) => !open)}
          >
            <Icon name="settings" size={16} />
          </IconButton>

          {isRunning ? (
            <IconButton
              label={t('promptBar.stopGeneration')}
              size="sm"
              className={`${SEND_CLASS} ${SEND_STOP_CLASS}`}
              onClick={() => void cancelGeneration(node.id)}
            >
              <span className="h-3 w-3 rounded-[2px] bg-current" />
            </IconButton>
          ) : (
            <IconButton
              label={t('promptBar.generate')}
              size="sm"
              className={`${SEND_CLASS} ${
                canSend ? SEND_READY_CLASS : SEND_IDLE_CLASS
              }`}
              disabled={!canSend}
              onClick={() => void handleSend()}
            >
              <Icon name="arrow-up" size={15} />
            </IconButton>
          )}
          </div>
        </div>

        {advancedOpen ? (
          <Popover
            open={advancedOpen}
            onClose={() => setAdvancedOpen(false)}
            anchorRef={advancedRef}
            align="end"
            width={268}
            className="!p-3"
          >
            <div className="mb-2.5 text-xs text-fg-muted">{t('promptBar.advancedSettings')}</div>
            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="text-[13px] text-fg">{t('promptBar.autoLink')}</div>
                <div className="mt-[3px] text-[11px] leading-normal text-fg-subtle">
                  {t('promptBar.autoLinkDescription')}
                </div>
              </div>
              <Switch
                label={t('promptBar.autoLink')}
                size="sm"
                checked={autoLink}
                onChange={(next) => {
                  setAutoLink(next)
                  void updateGeneration({ autoLink: next })
                }}
              />
            </div>
          </Popover>
        ) : null}
      </div>
      )}

      {refPreview &&
      mergedRefs.some(
        (ref) =>
          ref.path === refPreview.path &&
          (ref.scope ?? 'project') === (refPreview.scope ?? 'project')
      )
        ? createPortal(
            <div
              data-ref-preview
              className="pointer-events-none fixed -translate-x-1/2 -translate-y-full rounded-card border border-border bg-surface-raised p-1 shadow-float"
              style={{
                zIndex: LAYER.promptBarRefPreview,
                left: refPreview.x,
                top: refPreview.y
              }}
            >
              {refPreview.kind === 'video' ? (
                <video
                  className="block max-h-[160px] w-auto max-w-[240px] rounded-md object-contain"
                  src={`${assetUrl(refPreview.path, refPreview.scope)}#t=0.1`}
                  muted
                  playsInline
                  autoPlay
                  loop
                  preload="metadata"
                />
              ) : refPreview.kind === 'audio' ? (
                <div className="flex items-center gap-2 rounded-md px-3 py-2 text-xs text-fg-muted">
                  <Icon name="audio" size={16} />
                  <span className="max-w-[180px] truncate">
                    {refPreview.path.split(/[\\/]/).pop()}
                  </span>
                </div>
              ) : (
                <img
                  className="block max-h-[160px] w-auto max-w-[240px] rounded-md object-contain"
                  src={assetUrl(refPreview.path, refPreview.scope)}
                  alt=""
                />
              )}
              <div className="px-1 pt-1 text-center text-[10px] leading-[1.4] text-fg-muted">
                {t('promptBar.dragToSwapShort')}
              </div>
            </div>,
            document.body
          )
        : null}

      <StyleLibraryDialog
        open={styleOpen}
        anchorRef={barRef}
        avoidRef={mentionRef}
        onClose={() => setStyleOpen(false)}
        onSelect={applyStyle}
      />

      <PaletteLibraryDialog
        open={paletteOpen}
        anchorRef={barRef}
        avoidRef={mentionRef}
        onClose={() => setPaletteOpen(false)}
        onSelect={applyPalette}
      />

      <PoseLibraryDialog
        open={poseOpen}
        anchorRef={barRef}
        avoidRef={mentionRef}
        selectedIds={selectedPoses.map((pose) => pose.poseId)}
        onClose={() => setPoseOpen(false)}
        onSelect={applyPose}
      />

      <PresetPromptDialog
        open={presetOpen}
        kind={kind}
        anchorRef={barRef}
        avoidRef={mentionRef}
        onClose={closePresetDialog}
        onInsert={insertPresetToken}
      />
    </>
  )
}
