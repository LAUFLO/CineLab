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
import { shortcutMatches } from '../shortcuts/useShortcut'
import { StageInspector } from './StageInspector'
import { StageBeginnerGuide } from './StageBeginnerGuide'
import { StageTimeline } from './StageTimeline'
import { StageViewport } from './StageViewport'
import { useStageModelEdgeSync } from './stage-model-edge-sync'
import { buildProgramTimeline } from '@shared/stage-program'
import { useStageStore, type StageDrawMode } from './stageStore'
import { projectStagePathPoint } from './stage-path-bridge'
import { exportStagePreviewToCanvas } from './preview-runner'
import {
  Button,
  Dialog,
  LAYER,
  Menu,
  MenuItem,
  MenuSeparator,
  WindowDragStrip
} from '../components/ui'
import type { AssetScope } from '@shared/asset-schema'
import {
  applyLightingPreset,
  STAGE_LIGHTING_PRESETS
} from '@shared/stage-lighting'
import { modelInputs } from '@shared/provider-schema'

const OBJECT_OPTIONS = [
  { type: 'human', labelKey: 'window.objectHuman' },
  { type: 'box', labelKey: 'window.objectBox' },
  { type: 'sphere', labelKey: 'window.objectSphere' },
  { type: 'plane', labelKey: 'window.objectPlane' },
  { type: 'gltf', labelKey: 'window.objectGltf' },
  { type: 'crowd', labelKey: 'window.objectCrowd' }
] as const

const TRANSFORM_OPTIONS = [
  { mode: 'translate', labelKey: 'window.translate' },
  { mode: 'rotate', labelKey: 'window.rotate' },
  { mode: 'scale', labelKey: 'window.scale' }
] as const

const ICON_BUTTON_CLASS =
  'size-7 shrink-0 border border-transparent p-0 !rounded-md text-fg-muted hover:border-border hover:bg-surface-hover hover:text-fg'

const TEXT_BUTTON_CLASS =
  'h-7 gap-[5px] !rounded-md bg-surface px-2.5 text-[11px] !font-normal !text-fg hover:!border-border hover:bg-surface-hover hover:!text-fg'

const MINI_BUTTON_CLASS =
  'size-[18px] shrink-0 border border-border p-0 !rounded-md text-[13px] leading-none !font-normal text-fg-muted hover:bg-surface-hover hover:text-fg'

const LIST_ITEM_CLASS =
  'flex w-full min-w-0 !justify-start items-center gap-[7px] border border-transparent px-[7px] py-1.5 !rounded-md text-left text-[11px] !font-normal text-fg-muted hover:bg-surface-hover data-[active]:border-border-strong data-[active]:bg-surface-hover data-[active]:text-fg'

const VIEW_SWITCH_CLASS =
  '!rounded-none border-0 bg-transparent px-2.5 py-1 text-[11px] !font-normal text-fg-subtle hover:bg-surface-hover hover:text-fg data-[active]:bg-surface-hover data-[active]:text-fg disabled:cursor-default disabled:!opacity-40'

const STAGE_MENU_ITEM_CLASS = '!px-2 !py-1 !text-[11px]'

const TRANSFORM_TOOL_CLASS =
  '!rounded-none border-0 bg-transparent px-2.5 py-[5px] text-[11px] !font-normal text-fg-subtle hover:bg-surface-hover hover:text-fg data-[active]:bg-surface-hover data-[active]:text-fg'

export function StageWindow() {
  const { t } = useTranslation('stage')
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
  const addCamera = useStageStore((state) => state.addCamera)
  const setTransformMode = useStageStore((state) => state.setTransformMode)
  useStageModelEdgeSync()

  const [capturing, setCapturing] = useState(false)
  const exporting = useStageStore((state) => state.exporting)
  const [exportProgress, setExportProgress] = useState(0)
  const [exportConfirmOpen, setExportConfirmOpen] = useState(false)
  const [addObjectOpen, setAddObjectOpen] = useState(false)
  const [lightingPreset, setLightingPreset] = useState('')
  const [generatingScene, setGeneratingScene] = useState(false)
  const [importing, setImporting] = useState(false)
  const [privacyOpen, setPrivacyOpen] = useState(false)
  const [panoramaMenuOpen, setPanoramaMenuOpen] = useState(false)
  const [panoramaMenuPosition, setPanoramaMenuPosition] = useState({ x: 0, y: 0 })
  const [importMenuOpen, setImportMenuOpen] = useState(false)
  const [importMenuPosition, setImportMenuPosition] = useState({ x: 0, y: 0 })
  const [modelMenuOpen, setModelMenuOpen] = useState(false)
  const [modelMenuPosition, setModelMenuPosition] = useState({ x: 0, y: 0 })
  const [pathMenuOpen, setPathMenuOpen] = useState(false)
  const [pathMenuPosition, setPathMenuPosition] = useState({ x: 0, y: 0 })
  const [outputMenuOpen, setOutputMenuOpen] = useState(false)
  const [outputMenuPosition, setOutputMenuPosition] = useState({ x: 0, y: 0 })
  const [lightingMenuOpen, setLightingMenuOpen] = useState(false)
  const [lightingMenuPosition, setLightingMenuPosition] = useState({
    x: 0,
    y: 0
  })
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

  useEffect(() => {
    if (!playing) return
    let last = performance.now()
    let raf = 0

    const tick = (now: number): void => {
      const state = useStageStore.getState()
      if (state.playbackScope === 'program') {
        if (!state.doc) {
          state.pause()
          return
        }
        const timeline = buildProgramTimeline(state.doc)
        if (timeline.durationMs <= 0) {
          state.pause()
          return
        }

        const next = state.programMs + (now - last)
        last = now
        if (next >= timeline.durationMs) {
          state.seekProgram(timeline.durationMs)
          state.pause()
          return
        }
        state.seekProgram(next)
        raf = requestAnimationFrame(tick)
        return
      }

      const shot = state.doc?.shots.find(
        (item) => item.id === state.selectedShotId
      )
      if (!shot) {
        state.pause()
        return
      }

      const next = state.playbackMs + (now - last)
      last = now
      if (next >= shot.durationMs) {
        state.seek(shot.durationMs)
        state.pause()
        return
      }
      state.seek(next)
      raf = requestAnimationFrame(tick)
    }

    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [playing])

  useEffect(() => {
    if (!open || !doc || !dirty) return
    const snapshot = doc
    const timer = window.setTimeout(() => {
      useStageStore.setState({ saving: true })
      void window.api.stage
        .save(snapshot)
        .then(() => {
          const current = useStageStore.getState()
          useStageStore.setState({
            saving: false,
            ...(current.doc === snapshot ? { dirty: false } : {})
          })
        })
        .catch((saveError: unknown) => {
          useStageStore.setState({
            saving: false,
            error:
              saveError instanceof Error
                ? saveError.message
                : t('window.errorSaveScene')
          })
        })
    }, 500)
    return () => window.clearTimeout(timer)
  }, [open, doc, dirty, t])

  useEffect(() => {
    return window.api.stage.onExportProgress((progress) => {
      const current = useStageStore.getState()
      if (current.doc?.stageId !== progress.stageId) return
      setExportProgress(
        progress.total > 0 ? progress.frame / progress.total : 0
      )
    })
  }, [])

  useEffect(() => {
    if (!open) return
    const onKeyDown = (event: KeyboardEvent): void => {
      const target = event.target
      if (
        target instanceof Element &&
        target.closest('input, textarea, [contenteditable="true"]')
      ) {
        return
      }

      if (event.key === 'Escape') {
        event.preventDefault()
        closeStage()
        return
      }
      if (shortcutMatches(event, 'stage.undo')) {
        event.preventDefault()
        undo()
        return
      }
      if (shortcutMatches(event, 'stage.redo')) {
        event.preventDefault()
        redo()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open, closeStage, redo, undo])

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

  const handleExportPreview = (): void => {
    if (exporting) return
    const state = useStageStore.getState()
    if (!state.doc) {
      useStageStore.setState({ error: t('window.errorOpenScene') })
      return
    }
    const durationMs =
      state.playbackScope === 'program'
        ? buildProgramTimeline(state.doc).durationMs
        : (state.doc.shots.find((item) => item.id === state.selectedShotId)
            ?.durationMs ?? 0)
    const seconds = durationMs / 1000
    if (seconds > 1800) {
      useStageStore.setState({
        error: t('window.errorTooLong')
      })
      return
    }
    if (seconds > 300) {
      setExportConfirmOpen(true)
      return
    }
    void doExport()
  }

  const doExport = async (): Promise<void> => {
    if (exporting) return
    const state = useStageStore.getState()
    if (!state.doc || !state.nodeId) {
      useStageStore.setState({ error: t('window.errorOpenScene') })
      return
    }
    const scope = state.playbackScope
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
        resolution: '720p',
        fps: 24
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
    setPanoramaMenuOpen(false)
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
    setLightingPreset(presetId)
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

  const saveLabel = loading
    ? t('window.saveLoading')
    : saving
      ? t('window.saveSaving')
      : dirty
        ? t('window.saveDirty')
        : t('window.saveSaved')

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
        <header className="flex min-w-0 items-center gap-2 rounded-card border border-border bg-surface px-2.5 [grid-area:top]">
          <div className="flex min-w-0 shrink-0 items-baseline gap-1.5">
            <span className="max-w-[180px] truncate text-[13px] font-semibold">
              {doc?.name ?? t('window.title')}
            </span>
            <small className="shrink-0 text-[10px] text-fg-subtle">
              {saveLabel}
            </small>
          </div>

          <div className="flex min-w-0 flex-1 items-center justify-center gap-2">
            <div
              className="flex overflow-hidden rounded-md border border-border"
              role="group"
              aria-label={t('window.viewGroup')}
            >
              <Button
                type="button"
                variant="ghost"
                size="none"
                className={VIEW_SWITCH_CLASS}
                data-active={viewMode === 'director' ? '' : undefined}
                onClick={() => setViewMode('director')}
              >
                {t('window.directorView')}
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="none"
                className={VIEW_SWITCH_CLASS}
                data-active={viewMode === 'camera' ? '' : undefined}
                onClick={() => setViewMode('camera')}
                disabled={!doc || doc.cameras.length === 0}
              >
                {t('window.cameraView')}
              </Button>
            </div>
            <div
              className="flex overflow-hidden rounded-md border border-border"
              role="group"
              aria-label={t('window.playbackScope')}
            >
              <Button
                type="button"
                variant="ghost"
                size="none"
                className={VIEW_SWITCH_CLASS}
                data-active={playbackScope === 'shot' ? '' : undefined}
                onClick={() => {
                  useStageStore.getState().pause()
                  setPlaybackScope('shot')
                }}
              >
                {t('window.scopeShot')}
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="none"
                className={VIEW_SWITCH_CLASS}
                data-active={playbackScope === 'program' ? '' : undefined}
                onClick={() => {
                  useStageStore.getState().pause()
                  setPlaybackScope('program')
                }}
                disabled={!doc}
              >
                {t('window.scopeProgram')}
              </Button>
            </div>
            <span className="hidden max-w-[160px] truncate text-[11px] text-fg-subtle min-[1100px]:inline">
              {activeCamera
                ? `${activeCamera.name} · ${activeCamera.fov}°`
                : t('window.noCamera')}
            </span>
          </div>

                    <div className="relative flex shrink-0 items-center gap-1.5">
            <Button
              type="button"
              variant="secondary"
              size="none"
              className={`${TEXT_BUTTON_CLASS} ${
                lightingPreset
                  ? '!border-border-strong !bg-surface-hover !text-fg'
                  : ''
              }`}
              onClick={(event) => {
                const rect = event.currentTarget.getBoundingClientRect()
                setLightingMenuPosition({
                  x: rect.right - 112,
                  y: rect.bottom + 6
                })
                setLightingMenuOpen((open) => !open)
              }}
              title={t('window.lightingTitle')}
            >
              <Icon name="sun" size={14} />
              {t('window.lighting')}
              <Icon name="chevron-down" size={10} />
            </Button>
            <Menu
              open={lightingMenuOpen}
              onClose={() => setLightingMenuOpen(false)}
              x={lightingMenuPosition.x}
              y={lightingMenuPosition.y}
              width={112}
              placement="auto"
              maxHeight={360}
            >
              {STAGE_LIGHTING_PRESETS.map((preset) => (
                <MenuItem
                  className={STAGE_MENU_ITEM_CLASS}
                  key={preset.id}
                  active={lightingPreset === preset.id}
                  onSelect={() => {
                    handleLightingPreset(preset.id)
                    setLightingMenuOpen(false)
                  }}
                >
                  {preset.name}
                </MenuItem>
              ))}
            </Menu>

            <Button
              type="button"
              variant="secondary"
              size="none"
              className={TEXT_BUTTON_CLASS}
              disabled={!doc || importing || generatingScene}
              onClick={(event) => {
                const rect = event.currentTarget.getBoundingClientRect()
                setImportMenuPosition({
                  x: rect.right - 136,
                  y: rect.bottom + 6
                })
                setImportMenuOpen((open) => !open)
              }}
              title={t('window.importTitle')}
            >
              <Icon name="folder" size={14} />
              {importing ? t('window.importing') : t('window.import')}
              <Icon name="chevron-down" size={10} />
            </Button>
            <Menu
              open={importMenuOpen}
              onClose={() => setImportMenuOpen(false)}
              x={importMenuPosition.x}
              y={importMenuPosition.y}
              width={136}
              placement="auto"
              maxHeight={260}
            >
              <MenuItem
                className={STAGE_MENU_ITEM_CLASS}
                disabled={!doc || importing || generatingScene}
                onSelect={() => {
                  setImportMenuOpen(false)
                  void handleImportReference()
                }}
              >
                {t('window.importReference')}
              </MenuItem>
              <MenuItem
                className={STAGE_MENU_ITEM_CLASS}
                disabled={!doc || importing || generatingScene}
                onSelect={() => {
                  setImportMenuOpen(false)
                  void handleImportModel()
                }}
              >
                {t('window.importModel')}
              </MenuItem>
              <MenuSeparator />
              <MenuItem
                className={STAGE_MENU_ITEM_CLASS}
                onSelect={() => {
                  setImportMenuOpen(false)
                  setPanoramaMenuPosition({
                    x: importMenuPosition.x - 88,
                    y: importMenuPosition.y
                  })
                  setPanoramaMenuOpen(true)
                }}
              >
                {t('window.panorama')}…
              </MenuItem>
            </Menu>

            <Button
              type="button"
              variant="secondary"
              size="none"
              className={`${TEXT_BUTTON_CLASS} ${
                drawMode !== 'off'
                  ? '!border-border-strong !bg-surface-hover !text-fg'
                  : ''
              }`}
              onClick={(event) => {
                const rect = event.currentTarget.getBoundingClientRect()
                setPathMenuPosition({
                  x: rect.right - 120,
                  y: rect.bottom + 6
                })
                setPathMenuOpen((open) => !open)
              }}
              title={t('window.drawTitle')}
            >
              <Icon name="edit" size={14} />
              {t('window.path')}
              <Icon name="chevron-down" size={10} />
            </Button>
            <Menu
              open={pathMenuOpen}
              onClose={() => setPathMenuOpen(false)}
              x={pathMenuPosition.x}
              y={pathMenuPosition.y}
              width={120}
              placement="auto"
              maxHeight={260}
            >
              {[
                { value: 'off', label: t('window.drawOff') },
                { value: 'camera', label: t('window.drawCamera') },
                { value: 'object', label: t('window.drawObject') },
                { value: 'follow', label: t('window.drawFollow') }
              ].map((mode) => (
                <MenuItem
                  className={STAGE_MENU_ITEM_CLASS}
                  key={mode.value}
                  active={drawMode === mode.value}
                  onSelect={() => {
                    setDrawMode(mode.value as StageDrawMode)
                    setPathMenuOpen(false)
                  }}
                >
                  {mode.label}
                </MenuItem>
              ))}
            </Menu>

            <div className="flex overflow-hidden rounded-md border border-border">
              <Button
                type="button"
                variant="secondary"
                size="none"
                className="!h-7 !rounded-none !border-0 !px-2.5 !text-[11px] !font-normal !text-fg hover:bg-surface-hover disabled:cursor-default disabled:!opacity-40"
                onClick={() => void handleGenerateFromScene()}
                disabled={!doc || generatingScene || !stageReferenceImage()}
                title={
                  stageReferenceImage()
                    ? t('window.generateTitle')
                    : t('window.generateTitleDisabled')
                }
              >
                {generatingScene
                  ? t('window.generateScene')
                  : stageReferenceImage()
                    ? t('window.generate')
                    : t('window.generateNeedsImage')}
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="none"
                className="!h-7 !w-6 !rounded-none !border-0 !border-l !border-border !px-0 !text-fg-muted hover:bg-surface-hover"
                onClick={(event) => {
                  const rect = event.currentTarget.getBoundingClientRect()
                  setModelMenuPosition({
                    x: rect.right - 260,
                    y: rect.bottom + 6
                  })
                  setModelMenuOpen((open) => !open)
                }}
                title={t('window.modelMenuTitle')}
                aria-label={t('window.modelMenuTitle')}
              >
                <Icon name="chevron-down" size={10} />
              </Button>
            </div>
            <Menu
              open={modelMenuOpen}
              onClose={() => setModelMenuOpen(false)}
              x={modelMenuPosition.x}
              y={modelMenuPosition.y}
              width={260}
              placement="auto"
              maxHeight={360}
            >
              <div className="px-2 pb-1 pt-1 text-[10px] text-fg-subtle">
                {t('window.visionModel')}
              </div>
              <MenuItem
                className={STAGE_MENU_ITEM_CLASS}
                active={!sceneModelKey}
                onSelect={() => {
                  setSceneModelKey('')
                  setModelMenuOpen(false)
                }}
              >
                {t('window.auto')}
              </MenuItem>
              {sceneModelOptions.map((option) => (
                <MenuItem
                  className={STAGE_MENU_ITEM_CLASS}
                  key={option.value}
                  active={sceneModelKey === option.value}
                  onSelect={() => {
                    setSceneModelKey(option.value)
                    setModelMenuOpen(false)
                  }}
                >
                  {option.label}
                </MenuItem>
              ))}
              {sceneModelOptions.length === 0 ? (
                <div className="px-2 py-2 text-[11px] text-fg-subtle">
                  {t('window.noVisionModel')}
                </div>
              ) : null}
            </Menu>

            <Button
              type="button"
              variant="secondary"
              size="none"
              className={TEXT_BUTTON_CLASS}
              onClick={(event) => {
                const rect = event.currentTarget.getBoundingClientRect()
                setOutputMenuPosition({
                  x: rect.right - 136,
                  y: rect.bottom + 6
                })
                setOutputMenuOpen((open) => !open)
              }}
              title={t('window.outputTitle')}
            >
              <Icon name="download" size={14} />
              {t('window.output')}
              <Icon name="chevron-down" size={10} />
            </Button>
            <Menu
              open={outputMenuOpen}
              onClose={() => setOutputMenuOpen(false)}
              x={outputMenuPosition.x}
              y={outputMenuPosition.y}
              width={136}
              placement="auto"
              maxHeight={260}
            >
              <MenuItem
                className={STAGE_MENU_ITEM_CLASS}
                disabled={
                  !doc ||
                  (!exporting &&
                    playbackScope === 'shot' &&
                    !selectedShotId)
                }
                onSelect={() => {
                  setOutputMenuOpen(false)
                  if (exporting) {
                    const stageId = doc?.stageId
                    if (stageId) {
                      void window.api.stage.cancelExport(stageId)
                    }
                    return
                  }
                  void handleExportPreview()
                }}
              >
                {exporting
                  ? t('window.exportCancel', { percent: Math.round(exportProgress * 100) })
                  : playbackScope === 'program'
                    ? t('window.exportProgram')
                    : t('window.exportShot')}
              </MenuItem>
              <MenuItem
                className={STAGE_MENU_ITEM_CLASS}
                disabled={!doc || capturing}
                onSelect={() => {
                  setOutputMenuOpen(false)
                  void handleCapture()
                }}
              >
                {capturing ? t('window.capturing') : t('window.capture')}
              </MenuItem>
            </Menu>

            <Menu
              open={panoramaMenuOpen}
              onClose={() => setPanoramaMenuOpen(false)}
              x={panoramaMenuPosition.x}
              y={panoramaMenuPosition.y}
              width={224}
              placement="auto"
              maxHeight={320}
            >
              {panoramaCandidates().length ? (
                panoramaCandidates().map((item) => (
                  <MenuItem
                    className={STAGE_MENU_ITEM_CLASS}
                    key={item.id}
                    onSelect={() => handlePanoramaBackground(item.url)}
                  >
                    {item.label}
                  </MenuItem>
                ))
              ) : (
                <div className="px-2 py-2 text-[11px] text-fg-subtle">
                  {t('window.panoramaEmpty')}
                </div>
              )}
            </Menu>

            <Button
              type="button"
              variant="ghost"
              size="none"
              className={ICON_BUTTON_CLASS}
              onClick={closeStage}
              title={t('window.close')}
            >
              <Icon name="close" size={16} />
            </Button>
          </div></header>

        <aside className="flex min-h-0 flex-col gap-1.5 overflow-hidden rounded-card border border-border bg-surface p-2 [grid-area:left] max-[720px]:hidden">
          <div className="flex min-h-0 flex-1 flex-col">
            <div className="flex items-center justify-between px-1 pb-1.5 text-[11px] font-semibold text-fg-muted">
              <span>{t('window.objects')}</span>
              <div className="flex items-center gap-1.5">
                <small className="font-normal text-fg-subtle">
                  {doc?.objects.length ?? 0}
                </small>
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
                  title={t('window.addObject')}
                  onClick={() => setAddObjectOpen((open) => !open)}
                >
                  +
                </Button>
              </div>
            </div>
            {addObjectOpen ? (
              <div className="mb-1.5 grid grid-cols-2 gap-1 rounded-md border border-border bg-surface-hover p-1">
                {OBJECT_OPTIONS.map((option) => (
                  <Button
                    key={option.type}
                    type="button"
                    variant="ghost"
                    size="none"
                    className="border border-border bg-surface px-1.5 py-[5px] !rounded-md text-[11px] !font-normal text-fg-muted hover:bg-surface-hover hover:text-fg"
                    onClick={() => {
                      addObject(option.type)
                      setAddObjectOpen(false)
                    }}
                  >
                    {t(option.labelKey)}
                  </Button>
                ))}
              </div>
            ) : null}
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
                      {object.type}
                    </small>
                  </Button>
                ))
              ) : (
                <div className="px-1.5 py-2 text-[11px] text-fg-subtle">
                  {t('window.emptyObjects')}
                </div>
              )}
            </div>
          </div>

          <div className="[&+&]:mt-2 flex min-h-0 flex-1 flex-col [&+&]:border-t [&+&]:border-border [&+&]:pt-2">
            <div className="flex items-center justify-between px-1 pb-1.5 text-[11px] font-semibold text-fg-muted">
              <span>{t('window.cameras')}</span>
              <div className="flex items-center gap-1.5">
                <small className="font-normal text-fg-subtle">
                  {doc?.cameras.length ?? 0}
                </small>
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
                    data-active={camera.id === activeCameraId ? '' : undefined}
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
          </div>

          <div className="[&+&]:mt-2 flex min-h-0 flex-1 flex-col [&+&]:border-t [&+&]:border-border [&+&]:pt-2">
            <div className="flex items-center justify-between px-1 pb-1.5 text-[11px] font-semibold text-fg-muted">
              <span>{t('window.shots')}</span>
              <small className="font-normal text-fg-subtle">
                {doc?.shots.length ?? 0}
              </small>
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
                    data-active={shot.id === selectedShotId ? '' : undefined}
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
              <div className="pointer-events-none absolute top-2 left-1/2 -translate-x-1/2 rounded-md bg-black/55 px-2 py-1 text-[10px] text-white/80">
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
          <div className="pointer-events-none absolute right-2.5 bottom-2 rounded-md bg-black/35 px-1.5 py-0.5 text-[10px] text-fg-subtle">
            {t('window.viewportHint')}
          </div>
        </main>

        <aside className="flex min-h-0 flex-col gap-1.5 overflow-x-hidden overflow-y-auto rounded-card border border-border bg-surface p-2.5 [grid-area:right] max-[720px]:hidden">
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
                void doExport()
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
    </div>,
    document.body
  )
}
