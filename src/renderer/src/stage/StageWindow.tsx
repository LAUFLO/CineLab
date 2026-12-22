import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { createPortal } from 'react-dom'
import type { StageVec3 } from '@shared/stage-schema'
import { Icon } from '../components/Icon'
import { isStageNode, nodeSize, useCanvasStore } from '../stores/canvas'
import { useSettingsStore } from '../stores/settings'
import { selectedNodeOutput } from '../stores/canvas-model'
import { generateStageFromScene } from './stage-from-scene'
import { assetUrl } from '../lib/asset-url'
import { useUIStore } from '../stores/ui'
import { StageInspector, TYPE_LABEL_KEYS } from './StageInspector'
import { StageTopBar } from './StageTopBar'
import {
  LIST_ITEM_CLASS,
  MINI_BUTTON_CLASS,
  TRANSFORM_TOOL_CLASS
} from './stageStyles'
import { StageBeginnerGuide } from './StageBeginnerGuide'
import { StageTimeline } from './StageTimeline'
import { StageViewport } from './StageViewport'
import { useStageAutosave } from './useStageAutosave'
import { useStageShortcuts } from './useStageShortcuts'
import { useStageModelEdgeSync } from './stage-model-edge-sync'
import { buildProgramTimeline } from '@shared/stage-program'
import { useStageStore } from './stageStore'
import { projectStagePathPoint } from './stage-path-bridge'
import { exportStagePreviewToCanvas } from './preview-runner'
import {
  StageExportDialog,
  type StageExportSettings
} from './StageExportDialog'
import {
  Button,
  Dialog,
  Input,
  LAYER,
  WindowDragStrip
} from '../components/ui'
import {
  builtinObjectPresets,
  presetDisplayName
} from '@shared/scene-object-presets'
import type { AssetScope } from '@shared/asset-schema'
import {
  applyLightingPreset,
  resolveStageLightingPreset
} from '@shared/stage-lighting'
import { modelInputs } from '@shared/provider-schema'

const PRESET_LIST = builtinObjectPresets().filter(
  (preset) =>
    !['human', 'crowd', 'box', 'sphere', 'plane'].includes(preset.name)
)

const OBJECT_OPTIONS = [
  { type: 'human', labelKey: 'window.objectHuman' },
  { type: 'box', labelKey: 'window.objectBox' },
  { type: 'sphere', labelKey: 'window.objectSphere' },
  { type: 'plane', labelKey: 'window.objectPlane' },
  { type: 'gltf', labelKey: 'window.objectGltf' },
  { type: 'crowd', labelKey: 'window.objectCrowd' }
] as const

const LEFT_TABS = [
  { id: 'objects', labelKey: 'window.objects' },
  { id: 'cameras', labelKey: 'window.cameras' },
  { id: 'shots', labelKey: 'window.shots' }
] as const

type LeftTab = (typeof LEFT_TABS)[number]['id']

const TRANSFORM_OPTIONS = [
  { mode: 'translate', labelKey: 'window.translate' },
  { mode: 'rotate', labelKey: 'window.rotate' },
  { mode: 'scale', labelKey: 'window.scale' }
] as const

export function StageWindow() {
  const { t, i18n } = useTranslation('stage')
  const open = useStageStore((state) => state.open)
  const nodeId = useStageStore((state) => state.nodeId)
  const doc = useStageStore((state) => state.doc)
  const viewMode = useStageStore((state) => state.viewMode)
  const selectedCameraId = useStageStore((state) => state.selectedCameraId)
  const selectedObjectId = useStageStore((state) => state.selectedObjectId)
  const selectedShotId = useStageStore((state) => state.selectedShotId)
  const playbackScope = useStageStore((state) => state.playbackScope)
  const setPlaybackScope = useStageStore((state) => state.setPlaybackScope)
  const transformMode = useStageStore((state) => state.transformMode)
  const playing = useStageStore((state) => state.playing)
  const loading = useStageStore((state) => state.loading)
  const saving = useStageStore((state) => state.saving)
  const dirty = useStageStore((state) => state.dirty)
  const saveState = useStageStore((state) => state.saveState)
  const retrySave = useStageStore((state) => state.retrySave)
  const error = useStageStore((state) => state.error)
  const closeStage = useStageStore((state) => state.closeStage)
  const setViewMode = useStageStore((state) => state.setViewMode)
  const selectObject = useStageStore((state) => state.selectObject)
  const selectCamera = useStageStore((state) => state.selectCamera)
  const selectShot = useStageStore((state) => state.selectShot)
  const undo = useStageStore((state) => state.undo)
  const redo = useStageStore((state) => state.redo)
  const clearError = useStageStore((state) => state.clearError)
  const capture = useStageStore((state) => state.capture)
  const addObject = useStageStore((state) => state.addObject)
  const addPresetObject = useStageStore((state) => state.addPresetObject)
  const [presetQuery, setPresetQuery] = useState('')
  const filteredPresets = useMemo(() => {
    const query = presetQuery.trim().toLowerCase()
    if (!query) return PRESET_LIST
    return PRESET_LIST.filter(
      (preset) =>
        preset.name.toLowerCase().includes(query) ||
        preset.aliases.some((alias) => alias.toLowerCase().includes(query))
    )
  }, [presetQuery])
  const filteredBaseOptions = useMemo(() => {
    const query = presetQuery.trim().toLowerCase()
    if (!query) return OBJECT_OPTIONS
    return OBJECT_OPTIONS.filter((option) => {
      const label = t(option.labelKey).toLowerCase()
      return label.includes(query) || option.type.toLowerCase().includes(query)
    })
  }, [presetQuery, t])
  const addCamera = useStageStore((state) => state.addCamera)
  const addShot = useStageStore((state) => state.addShot)
  const setTransformMode = useStageStore((state) => state.setTransformMode)
  useStageModelEdgeSync()
  const [leftTab, setLeftTab] = useState<LeftTab>('objects')
  const leftPrevSelectionRef = useRef<{
    objectId: string | null
    cameraId: string | null
    shotId: string | null
    stageId: string | null
  }>({ objectId: null, cameraId: null, shotId: null, stageId: null })

  const [capturing, setCapturing] = useState(false)
  const exporting = useStageStore((state) => state.exporting)
  const [exportProgress, setExportProgress] = useState(0)
  const [exportConfirmOpen, setExportConfirmOpen] = useState(false)
  const [exportDialogOpen, setExportDialogOpen] = useState(false)
  const [pendingExport, setPendingExport] = useState<StageExportSettings | null>(
    null
  )
  const [addObjectOpen, setAddObjectOpen] = useState(false)
  const lightingPreset = resolveStageLightingPreset(doc)?.id ?? ''
  const [generatingScene, setGeneratingScene] = useState(false)
  const [importing, setImporting] = useState(false)
  const [privacyOpen, setPrivacyOpen] = useState(false)
  const [sceneModelKey, setSceneModelKey] = useState('')
  const [guideDismissed, setGuideDismissed] = useState(
    () => window.localStorage.getItem('cinelab.stage.guide.v1') === '1'
  )
  const providers = useSettingsStore((state) => state.providers)
  const sceneModelOptions = useMemo(() => {
    const options: Array<{ value: string; label: string }> = []
    for (const provider of providers) {
      if (!provider.hasKey) continue
      for (const model of provider.models) {
        if (model.capability !== 'text.chat') continue
        if (!modelInputs(model).includes('image')) continue
        options.push({
          value: `${provider.id}/${model.id}`,
          label: `${provider.name} · ${model.name}`
        })
      }
    }
    return options
  }, [providers])
  const [selectedForGroup, setSelectedForGroup] = useState<string[]>([])
  const drawMode = useStageStore((state) => state.drawMode)
  const setDrawMode = useStageStore((state) => state.setDrawMode)
  const addPath = useStageStore((state) => state.addPath)
  const [drawPoints, setDrawPoints] = useState<Array<{ x: number; y: number }>>([])
  const drawingRef = useRef(false)
  const drawRectRef = useRef<DOMRect | null>(null)
  const objectPanelRef = useRef<HTMLDivElement>(null)

  // 自动保存：500ms 防抖 + 状态机（由 stageStore.saveNow 维护）
  useStageAutosave(open, doc, dirty)
  // 快捷键：播放/变换/视角/聚焦/保存/删除/切机位与镜头
  useStageShortcuts(open, closeStage)

  // 左侧 tab 跟随选中联动；切换场景时重置为对象 tab
  useEffect(() => {
    const stageId = doc?.stageId ?? null
    const prev = leftPrevSelectionRef.current
    if (prev.stageId !== stageId) {
      leftPrevSelectionRef.current = {
        objectId: selectedObjectId,
        cameraId: selectedCameraId,
        shotId: selectedShotId,
        stageId
      }
      setLeftTab('objects')
      return
    }
    const objectChanged =
      selectedObjectId !== prev.objectId && Boolean(selectedObjectId)
    const cameraChanged =
      selectedCameraId !== prev.cameraId && Boolean(selectedCameraId)
    const shotChanged = selectedShotId !== prev.shotId && Boolean(selectedShotId)
    leftPrevSelectionRef.current = {
      objectId: selectedObjectId,
      cameraId: selectedCameraId,
      shotId: selectedShotId,
      stageId
    }
    if (objectChanged) {
      setLeftTab('objects')
      setAddObjectOpen(false)
    } else if (cameraChanged) {
      setLeftTab('cameras')
      setAddObjectOpen(false)
    } else if (shotChanged) {
      setLeftTab('shots')
      setAddObjectOpen(false)
    }
  }, [doc?.stageId, selectedObjectId, selectedCameraId, selectedShotId])

  // 添加对象面板：Esc 或点击面板外收起，返回对象列表
  useEffect(() => {
    if (!open || !addObjectOpen) return
    const closePanel = (): void => {
      setAddObjectOpen(false)
      setPresetQuery('')
    }
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      event.stopPropagation()
      closePanel()
    }
    const onPointerDown = (event: PointerEvent): void => {
      const panel = objectPanelRef.current
      if (
        panel &&
        event.target instanceof Node &&
        !panel.contains(event.target)
      ) {
        closePanel()
      }
    }
    window.addEventListener('keydown', onKeyDown, true)
    document.addEventListener('pointerdown', onPointerDown)
    return () => {
      window.removeEventListener('keydown', onKeyDown, true)
      document.removeEventListener('pointerdown', onPointerDown)
    }
  }, [open, addObjectOpen])

  useEffect(() => {
    return window.api.stage.onExportProgress((progress) => {
      const current = useStageStore.getState()
      if (current.doc?.stageId !== progress.stageId) return
      setExportProgress(
        progress.total > 0 ? progress.frame / progress.total : 0
      )
    })
  }, [])

  const drawPlaneY = useMemo(() => {
    const object = doc?.objects.find((item) => item.id === selectedObjectId)
    if (object) return object.transform.position[1]
    const cameraId =
      selectedCameraId ?? doc?.activeCameraId ?? doc?.cameras[0]?.id
    const camera = doc?.cameras.find((item) => item.id === cameraId)
    if (!camera) return 0
    const targetY = camera.target[1]
    return Math.abs(camera.position[1] - targetY) < 0.2 ? 0 : targetY
  }, [doc, selectedObjectId, selectedCameraId])

  useEffect(() => {
    if (drawMode === 'off') return
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      if (drawingRef.current) {
        drawingRef.current = false
        setDrawPoints([])
        return
      }
      setDrawMode('off')
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [drawMode, setDrawMode])

  if (!open) return null

  const activeCameraId = selectedCameraId ?? doc?.activeCameraId ?? null
  const activeCamera = doc?.cameras.find(
    (camera) => camera.id === activeCameraId
  )

  const exportDurationMs = (settings: StageExportSettings): number => {
    const state = useStageStore.getState()
    if (!state.doc) return 0
    const total =
      settings.scope === 'program'
        ? buildProgramTimeline(state.doc).durationMs
        : (state.doc.shots.find((item) => item.id === state.selectedShotId)
            ?.durationMs ?? 0)
    if (!settings.useRange) return total
    const start = Math.max(
      0,
      Math.min(settings.rangeStartSec * 1000, total)
    )
    const endSec =
      settings.rangeEndSec > 0 ? settings.rangeEndSec : total / 1000
    const end = Math.max(start, Math.min(endSec * 1000, total))
    return end - start
  }

  const openExportDialog = (): void => {
    if (exporting) return
    const state = useStageStore.getState()
    if (!state.doc) {
      useStageStore.setState({ error: t('window.errorOpenScene') })
      return
    }
    setExportDialogOpen(true)
  }

  const handleExportRequest = (settings: StageExportSettings): void => {
    setExportDialogOpen(false)
    const seconds = exportDurationMs(settings) / 1000
    if (seconds > 1800) {
      useStageStore.setState({
        error: t('window.errorTooLong')
      })
      return
    }
    if (seconds > 300) {
      setPendingExport(settings)
      setExportConfirmOpen(true)
      return
    }
    void doExport(settings)
  }

  const doExport = async (settings: StageExportSettings): Promise<void> => {
    if (exporting) return
    const state = useStageStore.getState()
    if (!state.doc || !state.nodeId) {
      useStageStore.setState({ error: t('window.errorOpenScene') })
      return
    }
    const scope = settings.scope
    if (scope === 'shot' && !state.selectedShotId) {
      useStageStore.setState({ error: t('window.errorNoShot') })
      return
    }
    if (
      scope === 'program' &&
      buildProgramTimeline(state.doc).durationMs <= 0
    ) {
      useStageStore.setState({ error: t('window.errorNoProgramShots') })
      return
    }

    const stageNode = useCanvasStore
      .getState()
      .nodes.find((node) => node.id === state.nodeId)
    if (!stageNode || !isStageNode(stageNode)) return

    const shot =
      scope === 'shot'
        ? state.doc.shots.find((item) => item.id === state.selectedShotId)
        : undefined
    const shotName = shot
      ? shot.name?.trim() || `镜头 ${state.doc.shots.indexOf(shot) + 1}`
      : undefined
    const startMs = settings.useRange
      ? Math.round(settings.rangeStartSec * 1000)
      : undefined
    const endMs =
      settings.useRange && settings.rangeEndSec > 0
        ? Math.round(settings.rangeEndSec * 1000)
        : undefined
    const withExtras = scope === 'program' && !settings.useRange

    useStageStore.getState().setExporting(true)
    setExportProgress(0)
    useUIStore
      .getState()
      .showToast(t('window.exportingToast'))
    try {
      const result = await exportStagePreviewToCanvas({
        stageNodeId: stageNode.id,
        stageId: state.doc.stageId,
        scope,
        ...(scope === 'shot'
          ? { shotId: state.selectedShotId ?? undefined }
          : {}),
        ...(shotName ? { shotName } : {}),
        stageName: state.doc.name,
        resolution: settings.resolution,
        fps: settings.fps,
        quality: settings.quality,
        hardware: settings.hardware,
        ...(withExtras
          ? {
              items: settings.items,
              frameDensity: settings.frameDensity
            }
          : {}),
        ...(startMs !== undefined ? { startMs } : {}),
        ...(endMs !== undefined ? { endMs } : {})
      })

      const firstNodeId = result.nodeIds[0]
      const message =
        result.nodeIds.length > 0
          ? scope === 'program'
            ? t('window.exportProgramDone')
            : t('window.exportShotDone')
          : t('window.exportDone')
      useUIStore.getState().showToast(
        message,
        'info',
        firstNodeId
          ? {
              label: t('window.viewNode'),
              onClick: () => {
                const canvas = useCanvasStore.getState()
                canvas.clearSelection()
                canvas.onNodesChange([
                  { id: firstNodeId, type: 'select', selected: true }
                ])
                useUIStore.getState().requestFitView()
              }
            }
          : undefined
      )
    } catch (exportError) {
      const message =
        exportError instanceof Error
          ? exportError.message
          : t('window.exportFailed')
      // 主进程取消导出时抛出中文「导出已取消」，按原文匹配，不做翻译
      if (message.includes('取消')) {
        useUIStore.getState().showToast(t('window.exportCanceled'))
      } else {
        useStageStore.setState({ error: message })
      }
    } finally {
      useStageStore.getState().setExporting(false)
    }
  }

  const stageReferenceImage = (): ReturnType<typeof selectedNodeOutput> => {
    if (!nodeId) return null
    const canvas = useCanvasStore.getState()
    for (const edge of canvas.edges) {
      if (edge.target !== nodeId) continue
      const source = canvas.nodes.find((item) => item.id === edge.source)
      const output = source ? selectedNodeOutput(source) : null
      if (output?.kind === 'image') return output
    }
    return null
  }

  const panoramaCandidates = (): Array<{ id: string; label: string; url: string }> => {
    const canvas = useCanvasStore.getState()
    const list: Array<{ id: string; label: string; url: string }> = []
    for (const node of canvas.nodes) {
      if (node.type !== 'cine' && node.type !== 'film' && node.type !== 'studio') continue
      const output = selectedNodeOutput(node)
      if (!output || output.kind !== 'image') continue
      if (node.data.kind !== 'image') continue
      list.push({
        id: node.id,
        label: node.data.title || t('window.panoramaImage'),
        url: assetUrl(output.path, output.scope)
      })
    }
    return list
  }

  const handlePanoramaBackground = (url: string): void => {
    const state = useStageStore.getState()
    if (!state.doc) return
    state.applyCommands([
      { type: 'setBackground', background: { kind: 'panorama', value: url } }
    ])
  }

  const handleGroupSelected = (): void => {
    const chosen = selectedForGroup
    if (chosen.length < 2) return
    const parent = chosen[0]
    const state = useStageStore.getState()
    state.applyCommands(
      chosen.slice(1).map((id) => ({
        type: 'setParent' as const,
        objectId: id,
        parentId: parent
      }))
    )
    setSelectedForGroup([])
  }

  const handleObjectClick = (objectId: string, additive: boolean): void => {
    selectObject(objectId)
    if (!additive) {
      setSelectedForGroup([objectId])
      return
    }
    setSelectedForGroup((ids) =>
      ids.includes(objectId)
        ? ids.filter((id) => id !== objectId)
        : [...ids, objectId]
    )
  }

  const drawHint =
    drawMode === 'camera'
      ? t('window.drawHintCamera')
      : drawMode === 'object'
        ? t('window.drawHintObject', {
            name:
              doc?.objects.find((item) => item.id === selectedObjectId)?.name ??
              t('window.objectFallback')
          })
        : drawMode === 'follow'
          ? t('window.drawHintFollow')
          : ''

  const cancelDraw = (): void => {
    drawingRef.current = false
    setDrawPoints([])
  }

  const finishDraw = (): void => {
    const rect = drawRectRef.current
    const points = drawPoints
    drawingRef.current = false
    drawRectRef.current = null
    setDrawPoints([])
    if (drawMode === 'off' || !rect || points.length < 2) return
    const projected = points
      .map((point) =>
        projectStagePathPoint(
          rect.left + point.x,
          rect.top + point.y,
          drawPlaneY
        )
      )
      .filter((point): point is StageVec3 => Boolean(point))
    if (projected.length < 2) return
    const cameraId =
      selectedCameraId ?? doc?.activeCameraId ?? doc?.cameras[0]?.id
    const camera = doc?.cameras.find((item) => item.id === cameraId)
    addPath({
      kind: drawMode,
      ...(selectedObjectId ? { objectId: selectedObjectId } : {}),
      ...(drawMode === 'camera' && camera
        ? { height: camera.position[1] - drawPlaneY }
        : {}),
      points: projected
    })
  }

  const handleLightingPreset = (presetId: string): void => {
    const state = useStageStore.getState()
    if (!state.doc) return
    const next = applyLightingPreset(state.doc, presetId)
    state.applyCommands([{ type: 'setLighting', lighting: next.lighting }])
  }

  const runGenerateFromScene = async (
    asset?: { path: string; scope?: AssetScope }
  ): Promise<void> => {
    const output = asset ?? stageReferenceImage()
    if (!output) return
    setGeneratingScene(true)
    try {
      const generated = await generateStageFromScene({
        imagePath: output.path,
        imageScope: output.scope,
        modelKey: sceneModelKey || undefined
      })
      if (generated.warnings?.length) {
        useStageStore.setState({ error: generated.warnings.join('；') })
      }
    } catch (error) {
      useStageStore.setState({
        error: error instanceof Error ? error.message : String(error)
      })
    } finally {
      setGeneratingScene(false)
    }
  }

  const guideVisible = Boolean(
    !loading &&
      doc &&
      !guideDismissed &&
      doc.objects.length === 0 &&
      doc.cameras.length === 0 &&
      doc.shots.length === 0
  )
  const dismissGuide = (): void => {
    setGuideDismissed(true)
    window.localStorage.setItem('cinelab.stage.guide.v1', '1')
  }

  const handleGenerateFromScene = (): void => {
    if (
      window.localStorage.getItem('cinelab.scenePrivacyAcknowledged') !== '1'
    ) {
      setPrivacyOpen(true)
      return
    }
    void runGenerateFromScene()
  }

  const handleImportReference = async (): Promise<void> => {
    if (!doc || importing || generatingScene) return
    const state = useStageStore.getState()
    if (!state.nodeId) return
    const canvas = useCanvasStore.getState()
    const stageNode = canvas.nodes.find((node) => node.id === state.nodeId)
    if (!stageNode || !isStageNode(stageNode)) {
      useStageStore.setState({ error: t('window.errorNoStageNode') })
      return
    }

    setImporting(true)
    try {
      const asset = await window.api.scene.pickImage()
      if (!asset) return

      const size = nodeSize(stageNode)
      const ids = canvas.addAssetNodes(
        'image',
        {
          x: stageNode.position.x - Math.max(320, size.width + 80),
          y: stageNode.position.y
        },
        [asset],
        '参考图',
        undefined,
        undefined,
        true
      )
      const imageId = ids[0]
      if (!imageId) throw new Error(t('window.errorReferenceNode'))

      useCanvasStore.getState().onConnect({
        source: imageId,
        target: stageNode.id
      })

      const latest = useCanvasStore.getState()
      const oldImageEdges = latest.edges.filter((edge) => {
        if (edge.target !== stageNode.id || edge.source === imageId) return false
        const source = latest.nodes.find((node) => node.id === edge.source)
        return source ? selectedNodeOutput(source)?.kind === 'image' : false
      })
      if (oldImageEdges.length > 0) {
        latest.removeEdges(oldImageEdges.map((edge) => edge.id))
      }

      useUIStore
        .getState()
        .showToast(t('window.importReferenceDone'))
    } catch (error) {
      useStageStore.setState({
        error: error instanceof Error ? error.message : String(error)
      })
    } finally {
      setImporting(false)
    }
  }

  const handleImportModel = async (): Promise<void> => {
    if (!doc || importing || generatingScene) return
    setImporting(true)
    try {
      const asset = await window.api.scene.pickModel()
      if (!asset) return
      addObject('gltf', asset.path)
    } catch (error) {
      useStageStore.setState({
        error: error instanceof Error ? error.message : String(error)
      })
    } finally {
      setImporting(false)
    }
  }

  const handleCapture = async (): Promise<void> => {
    if (capturing) return
    const dataUrl = capture()
    if (!dataUrl) {
      useStageStore.setState({ error: t('window.errorCaptureViewport') })
      return
    }

    const state = useStageStore.getState()
    if (!state.doc || !state.nodeId) return
    const canvas = useCanvasStore.getState()
    const stageNode = canvas.nodes.find((node) => node.id === state.nodeId)
    if (!stageNode || !isStageNode(stageNode)) return

    setCapturing(true)
    try {
      const asset = await window.api.stage.capture({
        stageId: state.doc.stageId,
        dataUrl
      })
      const size = nodeSize(stageNode)
      const ids = canvas.addAssetNodes(
        'image',
        {
          x: stageNode.position.x + size.width + 80,
          y: stageNode.position.y
        },
        [asset],
        '导演台截图',
        stageNode.id,
        undefined,
        true
      )
      useUIStore
        .getState()
        .showToast(
          ids.length > 0 ? t('window.captureAdded') : t('window.captureSaved')
        )
    } catch (captureError) {
      useStageStore.setState({
        error:
          captureError instanceof Error
            ? captureError.message
            : t('window.captureFailed')
      })
    } finally {
      setCapturing(false)
    }
  }

  const handleExportAction = (): void => {
    if (exporting) {
      const stageId = doc?.stageId
      if (stageId) void window.api.stage.cancelExport(stageId)
      return
    }
    openExportDialog()
  }

  const saveLabels = {
    saved: t('window.saveSaved'),
    dirty: t('window.saveDirty'),
    saving: loading ? t('window.saveLoading') : t('window.saveSaving'),
    error: t('window.saveError')
  }

  return createPortal(
    <div
      className="fixed inset-0 flex animate-[workspace-in_220ms_ease-out] bg-overlay px-4 pt-12 pb-4 backdrop-blur-[4px] [-webkit-app-region:no-drag] max-[720px]:px-2 max-[720px]:pt-11 max-[720px]:pb-2"
      style={{ zIndex: LAYER.workbenchWindow }}
      role="dialog"
      aria-label={t('window.title')}
      data-scope="stage"
    >
      <WindowDragStrip />
      <div data-window="stage" className="grid min-h-0 min-w-0 flex-1 gap-1.5 overflow-hidden rounded-panel border border-border bg-canvas p-1.5 text-fg shadow-float [grid-template-areas:'top_top_top'_'left_viewport_right'_'timeline_timeline_timeline'] [grid-template-columns:240px_minmax(0,1fr)_280px] [grid-template-rows:48px_minmax(0,1fr)_168px] max-[900px]:[grid-template-columns:190px_minmax(0,1fr)_220px] max-[900px]:[grid-template-rows:48px_minmax(0,1fr)_150px] max-[720px]:[grid-template-areas:'top'_'viewport'_'timeline'] max-[720px]:[grid-template-columns:minmax(0,1fr)] max-[720px]:[grid-template-rows:48px_minmax(0,1fr)_150px]">
        <StageTopBar
          doc={doc}
          loading={loading}
          saveState={saveState}
          saveLabels={saveLabels}
          onRetrySave={() => void retrySave()}
          onClose={closeStage}
          viewMode={viewMode}
          onSetViewMode={setViewMode}
          playbackScope={playbackScope}
          onSetPlaybackScope={setPlaybackScope}
          activeCamera={activeCamera}
          lightingPreset={lightingPreset}
          onLightingPreset={handleLightingPreset}
          importing={importing}
          generatingScene={generatingScene}
          onImportReference={() => void handleImportReference()}
          onImportModel={() => void handleImportModel()}
          drawMode={drawMode}
          onSetDrawMode={setDrawMode}
          canGenerate={Boolean(stageReferenceImage())}
          onGenerate={handleGenerateFromScene}
          sceneModelKey={sceneModelKey}
          onSceneModelKey={setSceneModelKey}
          sceneModelOptions={sceneModelOptions}
          exporting={exporting}
          exportProgress={exportProgress}
          onExportAction={handleExportAction}
          capturing={capturing}
          onCapture={() => void handleCapture()}
          panoramaCandidates={panoramaCandidates()}
          onPanoramaSelect={handlePanoramaBackground}
        />

        <aside className="flex min-h-0 flex-col gap-1.5 overflow-hidden rounded-card border border-border bg-surface p-2 [grid-area:left] max-[720px]:hidden">
          <div
            className="flex shrink-0 items-center gap-1 rounded-md border border-border bg-surface-hover p-1"
            role="tablist"
          >
            {LEFT_TABS.map((tab) => {
              const active = leftTab === tab.id
              const count =
                tab.id === 'objects'
                  ? (doc?.objects.length ?? 0)
                  : tab.id === 'cameras'
                    ? (doc?.cameras.length ?? 0)
                    : (doc?.shots.length ?? 0)
              return (
                <Button
                  key={tab.id}
                  type="button"
                  variant="ghost"
                  size="xs"
                  role="tab"
                  aria-selected={active}
                  className={`min-w-0 flex-1 !justify-center gap-1 !font-normal ${
                    active
                      ? '!bg-[var(--ctl-selected-bg)] !font-semibold !text-accent'
                      : '!text-fg-subtle'
                  }`}
                  onClick={() => {
                    setLeftTab(tab.id)
                    if (tab.id !== 'objects') {
                      setAddObjectOpen(false)
                      setPresetQuery('')
                    }
                  }}
                >
                  <span className="truncate">{t(tab.labelKey)}</span>
                  <span className="shrink-0 text-[10px] font-normal opacity-70">
                    {count}
                  </span>
                </Button>
              )
            })}
          </div>

          <div
            ref={objectPanelRef}
            className="flex min-h-0 flex-1 flex-col overflow-hidden"
          >
            {leftTab === 'objects' ? (
              <>
                <div className="flex shrink-0 items-center justify-end gap-1.5 px-1 pb-1.5">
                  <Button
                    type="button"
                    variant="ghost"
                    size="none"
                    className={MINI_BUTTON_CLASS}
                    title={t('window.groupTitle')}
                    disabled={selectedForGroup.length < 2}
                    onClick={handleGroupSelected}
                  >
                    {t('window.group')}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="none"
                    className={MINI_BUTTON_CLASS}
                    title={
                      addObjectOpen
                        ? t('window.collapseAddObject')
                        : t('window.addObject')
                    }
                    data-active={addObjectOpen ? '' : undefined}
                    onClick={() => {
                      if (addObjectOpen) setPresetQuery('')
                      setAddObjectOpen(!addObjectOpen)
                    }}
                  >
                    {addObjectOpen ? '×' : '+'}
                  </Button>
                </div>
                {addObjectOpen ? (
                  <div className="mb-1.5 flex min-h-0 flex-1 flex-col gap-1.5 overflow-hidden rounded-md border border-border bg-surface-hover p-1.5">
                    <Input
                      size="sm"
                      className="shrink-0 text-[11px]"
                      placeholder={t('window.presetSearch')}
                      value={presetQuery}
                      onChange={(event) => setPresetQuery(event.target.value)}
                    />
                    <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto pr-0.5">
                      {filteredBaseOptions.length > 0 ? (
                        <div className="flex flex-col gap-1">
                          <span className="px-1 text-[10px] font-semibold text-fg-subtle">
                            {t('window.baseObjects')}
                          </span>
                          <div className="grid grid-cols-2 gap-1">
                            {filteredBaseOptions.map((option) => (
                              <Button
                                key={option.type}
                                type="button"
                                variant="secondary"
                                size="sm"
                                className="justify-start text-[11px] !font-normal"
                                onClick={() => {
                                  addObject(option.type)
                                  setAddObjectOpen(false)
                                  setPresetQuery('')
                                }}
                              >
                                {t(option.labelKey)}
                              </Button>
                            ))}
                          </div>
                        </div>
                      ) : null}
                      {filteredPresets.length > 0 ? (
                        <div className="flex flex-col gap-1">
                          <span className="px-1 text-[10px] font-semibold text-fg-subtle">
                            {t('window.propPresets')}
                          </span>
                          <div className="grid grid-cols-2 gap-1">
                            {filteredPresets.map((preset) => (
                              <Button
                                key={preset.name}
                                type="button"
                                variant="secondary"
                                size="sm"
                                className="min-w-0 justify-start overflow-hidden text-[11px] !font-normal"
                                title={preset.name}
                                onClick={() => {
                                  addPresetObject(preset)
                                  setAddObjectOpen(false)
                                  setPresetQuery('')
                                }}
                              >
                                <span className="truncate">
                                  {presetDisplayName(preset, i18n.language)}
                                </span>
                              </Button>
                            ))}
                          </div>
                        </div>
                      ) : null}
                      {filteredBaseOptions.length === 0 &&
                      filteredPresets.length === 0 ? (
                        <span className="px-1 py-1 text-[10px] text-fg-subtle">
                          {t('window.presetEmpty')}
                        </span>
                      ) : null}
                    </div>
                  </div>
                ) : (
                  <div className="flex min-h-0 flex-1 flex-col gap-[3px] overflow-y-auto pr-1">
                    {doc?.objects.length ? (
                      doc.objects.map((object) => (
                        <Button
                          key={object.id}
                          type="button"
                          variant="ghost"
                          size="none"
                          className={LIST_ITEM_CLASS}
                          data-active={
                            object.id === selectedObjectId ? '' : undefined
                          }
                          onClick={(event) =>
                            handleObjectClick(
                              object.id,
                              event.ctrlKey || event.metaKey || event.shiftKey
                            )
                          }
                        >
                          <Icon name="grid" size={13} />
                          <span className="min-w-0 flex-1 overflow-hidden text-ellipsis whitespace-nowrap">
                            {object.name}
                          </span>
                          <small className="text-[10px] text-fg-subtle">
                            {t(TYPE_LABEL_KEYS[object.type])}
                          </small>
                        </Button>
                      ))
                    ) : (
                      <div className="px-1.5 py-2 text-[11px] text-fg-subtle">
                        {t('window.emptyObjects')}
                      </div>
                    )}
                  </div>
                )}
              </>
            ) : null}

            {leftTab === 'cameras' ? (
              <>
                <div className="flex shrink-0 items-center justify-end gap-1.5 px-1 pb-1.5">
                  <Button
                    type="button"
                    variant="ghost"
                    size="none"
                    className={MINI_BUTTON_CLASS}
                    title={t('window.addCamera')}
                    onClick={() => addCamera()}
                  >
                    +
                  </Button>
                </div>
                <div className="flex min-h-0 flex-1 flex-col gap-[3px] overflow-y-auto pr-1">
                  {doc?.cameras.length ? (
                    doc.cameras.map((camera) => (
                      <Button
                        key={camera.id}
                        type="button"
                        variant="ghost"
                        size="none"
                        className={LIST_ITEM_CLASS}
                        data-active={
                          camera.id === activeCameraId ? '' : undefined
                        }
                        title={t('window.cameraItemTitle')}
                        onClick={() => selectCamera(camera.id)}
                        onDoubleClick={() => {
                          selectCamera(camera.id)
                          setViewMode('camera')
                        }}
                      >
                        <Icon name="frame" size={13} />
                        <span className="min-w-0 flex-1 overflow-hidden text-ellipsis whitespace-nowrap">
                          {camera.name}
                        </span>
                        <small className="text-[10px] text-fg-subtle">
                          {camera.fov}°
                        </small>
                      </Button>
                    ))
                  ) : (
                    <div className="px-1.5 py-2 text-[11px] text-fg-subtle">
                      {t('window.emptyCameras')}
                    </div>
                  )}
                </div>
              </>
            ) : null}

            {leftTab === 'shots' ? (
              <>
                <div className="flex shrink-0 items-center justify-end gap-1.5 px-1 pb-1.5">
                  <Button
                    type="button"
                    variant="ghost"
                    size="none"
                    className={MINI_BUTTON_CLASS}
                    title={t('timeline.addShot')}
                    onClick={() => addShot()}
                  >
                    +
                  </Button>
                </div>
                <div className="flex min-h-0 flex-1 flex-col gap-[3px] overflow-y-auto pr-1">
                  {doc?.shots.length ? (
                    doc.shots.map((shot) => (
                      <Button
                        key={shot.id}
                        type="button"
                        variant="ghost"
                        size="none"
                        className={LIST_ITEM_CLASS}
                        data-active={
                          shot.id === selectedShotId ? '' : undefined
                        }
                        onClick={() => selectShot(shot.id)}
                      >
                        <Icon name="video" size={13} />
                        <span className="min-w-0 flex-1 overflow-hidden text-ellipsis whitespace-nowrap">
                          {shot.name ?? shot.id}
                        </span>
                        <small className="text-[10px] text-fg-subtle">
                          {Math.round(shot.durationMs / 1000)}s
                        </small>
                      </Button>
                    ))
                  ) : (
                    <div className="px-1.5 py-2 text-[11px] text-fg-subtle">
                      {t('window.emptyShots')}
                    </div>
                  )}
                </div>
              </>
            ) : null}
          </div>
        </aside>

        <main className="relative min-h-0 min-w-0 overflow-hidden rounded-card border border-border bg-media-bg [grid-area:viewport]">
          <StageViewport />
          {drawMode !== 'off' ? (
            <div
              className="absolute inset-0 z-[3] cursor-crosshair"
              onPointerDown={(event) => {
                if (event.button !== 0) return
                const rect = event.currentTarget.getBoundingClientRect()
                drawRectRef.current = rect
                drawingRef.current = true
                setDrawPoints([
                  {
                    x: event.clientX - rect.left,
                    y: event.clientY - rect.top
                  }
                ])
                event.currentTarget.setPointerCapture(event.pointerId)
              }}
              onPointerMove={(event) => {
                if (!drawingRef.current) return
                const rect = event.currentTarget.getBoundingClientRect()
                const next = {
                  x: event.clientX - rect.left,
                  y: event.clientY - rect.top
                }
                setDrawPoints((current) => {
                  const previous = current[current.length - 1]
                  if (
                    previous &&
                    Math.hypot(next.x - previous.x, next.y - previous.y) < 4
                  ) {
                    return current
                  }
                  return [...current, next]
                })
              }}
              onPointerUp={() => finishDraw()}
              onPointerCancel={cancelDraw}
              onContextMenu={(event) => {
                event.preventDefault()
                cancelDraw()
              }}
            >
              {drawPoints.length > 1 ? (
                <svg className="pointer-events-none absolute inset-0 h-full w-full">
                  <polyline
                    points={drawPoints
                      .map((point) => `${point.x},${point.y}`)
                      .join(' ')}
                    fill="none"
                    stroke={
                      drawMode === 'camera'
                        ? '#60a5fa'
                        : drawMode === 'object'
                          ? '#4ade80'
                          : '#f59e0b'
                    }
                    strokeWidth={2}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              ) : null}
              <div className="pointer-events-none absolute top-2 left-1/2 -translate-x-1/2 rounded-md bg-[var(--media-scrim)] px-2 py-1 text-[10px] text-media-text/80">
                {drawHint}
              </div>
            </div>
          ) : null}
          {viewMode === 'director' && (selectedObjectId || selectedCameraId) ? (
            <div
              className="absolute top-2.5 left-1/2 flex -translate-x-1/2 overflow-hidden rounded-md border border-border bg-[color-mix(in_srgb,var(--surface)_92%,transparent)] shadow-float"
              role="group"
              aria-label={t('window.transformTools')}
            >
              {TRANSFORM_OPTIONS.map((option) => {
                const cameraLocked =
                  Boolean(selectedCameraId) &&
                  !selectedObjectId &&
                  option.mode !== 'translate'
                return (
                  <Button
                    key={option.mode}
                    type="button"
                    variant="ghost"
                    size="none"
                    className={TRANSFORM_TOOL_CLASS}
                    data-active={transformMode === option.mode ? '' : undefined}
                    disabled={cameraLocked}
                    title={
                      cameraLocked ? t('window.cameraLockedHint') : undefined
                    }
                    onClick={() => setTransformMode(option.mode)}
                  >
                    {t(option.labelKey)}
                  </Button>
                )
              })}
            </div>
          ) : null}
          {loading ? (
            <div className="pointer-events-none absolute top-1/2 left-1/2 max-w-[320px] -translate-x-1/2 -translate-y-1/2 rounded-card border border-border bg-[color-mix(in_srgb,var(--surface)_88%,transparent)] px-3.5 py-2.5 text-center text-xs leading-relaxed text-fg-muted">
              {t('window.loadingScene')}
            </div>
          ) : null}
          {guideVisible ? (
            <StageBeginnerGuide
              canGenerateFromScene={Boolean(stageReferenceImage())}
              onImportReference={() => void handleImportReference()}
              onGenerateFromScene={() => handleGenerateFromScene()}
              onDone={dismissGuide}
            />
          ) : !loading && doc && doc.objects.length === 0 ? (
            <div className="pointer-events-none absolute bottom-4 left-1/2 max-w-[320px] -translate-x-1/2 rounded-card border border-border bg-[color-mix(in_srgb,var(--surface)_88%,transparent)] px-3.5 py-2.5 text-center text-xs leading-relaxed text-fg-muted">
              {t('window.emptyScene')}
            </div>
          ) : null}
          <div className="pointer-events-none absolute right-2.5 bottom-2 rounded-md bg-[var(--media-chip-bg-soft)] px-1.5 py-0.5 text-[10px] text-media-text/80">
            {t('window.viewportHint')}
          </div>
        </main>

        <aside className="flex min-h-0 flex-col gap-1.5 overflow-hidden rounded-card border border-border bg-surface p-2.5 [grid-area:right] max-[720px]:hidden">
          <StageInspector />
        </aside>

        <StageTimeline />

        {error ? (
          <div
            className="absolute right-5 bottom-5 left-5 flex items-center justify-between gap-2 rounded-card border border-border bg-[color-mix(in_srgb,var(--danger)_14%,var(--surface))] px-3 py-2 text-[11px] text-danger shadow-float"
            role="status"
          >
            <span>{error}</span>
            <Button
              type="button"
              variant="ghost"
              size="none"
              className="shrink-0 border border-border bg-transparent px-2 py-[2px] !rounded-md text-[10px] !font-normal !text-danger hover:!bg-transparent hover:!text-danger"
              onClick={clearError}
            >
              {t('window.dismissError')}
            </Button>
          </div>
        ) : null}
      </div>
      <Dialog
        open={privacyOpen}
        onClose={() => setPrivacyOpen(false)}
        title={t('window.privacyTitle')}
        size="sm"
        footer={
          <div className="flex items-center justify-end gap-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setPrivacyOpen(false)}
            >
              {t('window.cancel')}
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={() => {
                window.localStorage.setItem(
                  'cinelab.scenePrivacyAcknowledged',
                  '1'
                )
                setPrivacyOpen(false)
                void runGenerateFromScene()
              }}
            >
              {t('window.continue')}
            </Button>
          </div>
        }
      >
        <p className="text-xs leading-relaxed text-fg-muted">
          {t('window.privacyBody')}
        </p>
      </Dialog>
      <Dialog
        open={exportConfirmOpen}
        onClose={() => setExportConfirmOpen(false)}
        title={t('window.exportLongTitle')}
        size="sm"
        footer={
          <div className="flex items-center justify-end gap-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setExportConfirmOpen(false)}
            >
              {t('window.cancel')}
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={() => {
                setExportConfirmOpen(false)
                const settings = pendingExport
                setPendingExport(null)
                if (settings) void doExport(settings)
              }}
            >
              {t('window.continueExport')}
            </Button>
          </div>
        }
      >
        <p className="text-xs leading-relaxed text-fg-muted">
          {t('window.exportLongBody')}
        </p>
      </Dialog>
      <StageExportDialog
        open={exportDialogOpen}
        onClose={() => setExportDialogOpen(false)}
        defaultScope={playbackScope}
        shotAvailable={Boolean(selectedShotId)}
        programAvailable={Boolean(
          doc && buildProgramTimeline(doc).durationMs > 0
        )}
        maxDurationSec={
          doc
            ? playbackScope === 'program'
              ? buildProgramTimeline(doc).durationMs / 1000
              : (doc.shots.find((item) => item.id === selectedShotId)
                  ?.durationMs ?? 0) / 1000
            : 0
        }
        onExport={handleExportRequest}
      />
    </div>,
    document.body
  )
}
