import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { createPortal } from 'react-dom'
import { Icon } from '../components/Icon'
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
import { useStageStore } from './stageStore'
import { Button, Input, LAYER, WindowDragStrip } from '../components/ui'
import {
  builtinObjectPresets,
  presetDisplayName
} from '@shared/scene-object-presets'
import { resolveStageLightingPreset } from '@shared/stage-lighting'
import { isMobileWeb } from '../lib/mobile-web'
import { MobileStageLayout } from './mobile/MobileStageLayout'
import { StageDrawOverlay } from './StageDrawOverlay'
import { StageExportOverlays, StagePrivacyDialog } from './StageDialogs'
import { applyLightingPresetId } from './stage-list-actions'
import { useStageCanvasBridge } from './useStageCanvasBridge'
import { useStageDraw } from './useStageDraw'
import { useStageExport } from './useStageExport'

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

  const [addObjectOpen, setAddObjectOpen] = useState(false)
  const lightingPreset = resolveStageLightingPreset(doc)?.id ?? ''
  const [selectedForGroup, setSelectedForGroup] = useState<string[]>([])
  const objectPanelRef = useRef<HTMLDivElement>(null)

  // 自动保存：500ms 防抖 + 状态机（由 stageStore.saveNow 维护）
  useStageAutosave(open, doc, dirty)
  // 快捷键：播放/变换/视角/聚焦/保存/删除/切机位与镜头
  useStageShortcuts(open, closeStage)
  const exportController = useStageExport()
  const bridge = useStageCanvasBridge()
  const draw = useStageDraw()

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

  if (!open) return null

  if (isMobileWeb()) {
    return createPortal(
      <div
        data-window="stage"
        className="fixed inset-x-0 flex flex-col overflow-hidden bg-canvas [-webkit-app-region:no-drag]"
        style={{
          top: 'var(--app-top, 0px)',
          height: 'var(--app-height, 100dvh)',
          zIndex: LAYER.workbenchWindow
        }}
        role="dialog"
        aria-label={t('window.title')}
        data-scope="stage"
      >
        <MobileStageLayout
          bridge={bridge}
          exportController={exportController}
          draw={draw}
        />
      </div>,
      document.body
    )
  }

  const activeCameraId = selectedCameraId ?? doc?.activeCameraId ?? null
  const activeCamera = doc?.cameras.find(
    (camera) => camera.id === activeCameraId
  )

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
          onLightingPreset={applyLightingPresetId}
          importing={bridge.importing}
          generatingScene={bridge.generatingScene}
          onImportReference={() => void bridge.handleImportReference()}
          onImportModel={() => void bridge.handleImportModel()}
          drawMode={draw.drawMode}
          onSetDrawMode={draw.setDrawMode}
          canGenerate={Boolean(bridge.stageReferenceImage())}
          onGenerate={bridge.handleGenerateFromScene}
          sceneModelKey={bridge.sceneModelKey}
          onSceneModelKey={bridge.setSceneModelKey}
          sceneModelOptions={bridge.sceneModelOptions}
          exporting={exportController.exporting}
          exportProgress={exportController.exportProgress}
          onExportAction={exportController.handleExportAction}
          capturing={bridge.capturing}
          onCapture={() => void bridge.handleCapture()}
          panoramaCandidates={bridge.panoramaCandidates()}
          onPanoramaSelect={bridge.handlePanoramaBackground}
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
          <StageDrawOverlay draw={draw} />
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
          {bridge.guideVisible ? (
            <StageBeginnerGuide
              canGenerateFromScene={Boolean(bridge.stageReferenceImage())}
              onImportReference={() => void bridge.handleImportReference()}
              onGenerateFromScene={() => bridge.handleGenerateFromScene()}
              onDone={bridge.dismissGuide}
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
      <StagePrivacyDialog bridge={bridge} />
      <StageExportOverlays controller={exportController} />
    </div>,
    document.body
  )
}
