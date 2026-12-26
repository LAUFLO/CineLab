import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { presetDisplayName } from '@shared/scene-object-presets'
import { Icon, type IconName } from '../../components/Icon'
import {
  Button,
  Dialog,
  IconButton,
  Input,
  Textarea
} from '../../components/ui'
import { StageInspector } from '../StageInspector'
import {
  cycleCamera,
  cycleShot,
  groupSelectedObjects
} from '../stage-list-actions'
import { useStageStore } from '../stageStore'
import { MobileStageCameraMovePresets } from './MobileStageCameraMovePresets'
import { MobileStageTimeline } from './MobileStageTimeline'
import { MobileStageToolsPanel } from './MobileStageToolsPanel'
import {
  MOBILE_STAGE_OBJECT_OPTIONS,
  MOBILE_STAGE_PRESET_LIST,
  MOBILE_STAGE_TABS,
  type MobileStagePanelId
} from './mobile-stage-utils'

interface MobileStagePanelProps {
  panel: MobileStagePanelId
  onPanelChange: (panel: MobileStagePanelId) => void
  expanded: boolean
  onToggleExpand: () => void
}

const ACTIVE_ROW_CLASS = '!bg-[var(--ctl-selected-bg)] !text-accent'

function PanelTabs({
  panel,
  onPanelChange,
  expanded,
  onToggleExpand
}: {
  panel: MobileStagePanelId
  onPanelChange: (panel: MobileStagePanelId) => void
  expanded: boolean
  onToggleExpand: () => void
}) {
  const { t } = useTranslation('stage')
  const doc = useStageStore((state) => state.doc)
  const counts = {
    objects: doc?.objects.length ?? 0,
    cameras: doc?.cameras.length ?? 0,
    shots: doc?.shots.length ?? 0
  }
  return (
    <div className="flex shrink-0 items-center gap-1.5 px-2.5 pt-2 pb-1.5">
      <div
        className="flex min-w-0 flex-1 items-center gap-1 rounded-md border border-border bg-surface-hover p-1"
        role="tablist"
      >
        {MOBILE_STAGE_TABS.map((tab) => {
          const active = panel === tab.id
          return (
            <Button
              key={tab.id}
              type="button"
              variant="ghost"
              size="xs"
              role="tab"
              aria-selected={active}
              className={`min-w-0 flex-1 !justify-center !gap-1 !text-[11px] !font-normal ${
                active
                  ? '!bg-[var(--ctl-selected-bg)] !font-semibold !text-accent'
                  : '!text-fg-subtle'
              }`}
              onClick={() => onPanelChange(tab.id)}
            >
              <span className="truncate">{t(tab.labelKey)}</span>
              <span className="shrink-0 text-[10px] font-normal opacity-70">
                {counts[tab.id]}
              </span>
            </Button>
          )
        })}
      </div>
      <IconButton
        variant="ghost"
        size="sm"
        label={expanded ? t('mobile.collapse') : t('mobile.expand')}
        title={expanded ? t('mobile.collapse') : t('mobile.expand')}
        onClick={onToggleExpand}
      >
        <Icon name={expanded ? 'chevron-down' : 'arrow-up'} size={15} />
      </IconButton>
    </div>
  )
}

function AddObjectPanel({
  onClose,
  onAdded
}: {
  onClose: () => void
  onAdded: () => void
}) {
  const { t, i18n } = useTranslation('stage')
  const addObject = useStageStore((state) => state.addObject)
  const addPresetObject = useStageStore((state) => state.addPresetObject)
  const [query, setQuery] = useState('')
  const normalized = query.trim().toLowerCase()
  const baseOptions = useMemo(() => {
    if (!normalized) return MOBILE_STAGE_OBJECT_OPTIONS
    return MOBILE_STAGE_OBJECT_OPTIONS.filter((option) => {
      const label = t(option.labelKey).toLowerCase()
      return label.includes(normalized) || option.type.toLowerCase().includes(normalized)
    })
  }, [normalized, t])
  const presets = useMemo(() => {
    if (!normalized) return MOBILE_STAGE_PRESET_LIST
    return MOBILE_STAGE_PRESET_LIST.filter(
      (preset) =>
        preset.name.toLowerCase().includes(normalized) ||
        preset.aliases.some((alias) => alias.toLowerCase().includes(normalized))
    )
  }, [normalized])

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-1.5 overflow-hidden rounded-md border border-border bg-surface-hover p-2">
      <Input
        size="sm"
        className="shrink-0 text-xs"
        placeholder={t('window.presetSearch')}
        value={query}
        autoFocus
        onChange={(event) => setQuery(event.target.value)}
      />
      <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto pr-0.5">
        {baseOptions.length > 0 ? (
          <div className="flex flex-col gap-1">
            <span className="px-1 text-[10px] font-semibold text-fg-subtle">
              {t('window.baseObjects')}
            </span>
            <div className="grid grid-cols-2 gap-1">
              {baseOptions.map((option) => (
                <Button
                  key={option.type}
                  type="button"
                  variant="secondary"
                  size="sm"
                  className="justify-start text-xs !font-normal"
                  onClick={() => {
                    addObject(option.type)
                    onAdded()
                    onClose()
                  }}
                >
                  {t(option.labelKey)}
                </Button>
              ))}
            </div>
          </div>
        ) : null}
        {presets.length > 0 ? (
          <div className="flex flex-col gap-1">
            <span className="px-1 text-[10px] font-semibold text-fg-subtle">
              {t('window.propPresets')}
            </span>
            <div className="grid grid-cols-2 gap-1">
              {presets.map((preset) => (
                <Button
                  key={preset.name}
                  type="button"
                  variant="secondary"
                  size="sm"
                  className="min-w-0 justify-start overflow-hidden text-xs !font-normal"
                  title={preset.name}
                  onClick={() => {
                    addPresetObject(preset)
                    onAdded()
                    onClose()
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
        {baseOptions.length === 0 && presets.length === 0 ? (
          <span className="px-1 py-1 text-[10px] text-fg-subtle">
            {t('window.presetEmpty')}
          </span>
        ) : null}
      </div>
    </div>
  )
}

function objectIcon(type: string): IconName {
  if (type === 'human') return 'face'
  if (type === 'gltf') return 'model3d'
  if (type === 'crowd') return 'users'
  return 'layers'
}

function ObjectsPanel() {
  const { t } = useTranslation('stage')
  const doc = useStageStore((state) => state.doc)
  const selectedObjectId = useStageStore((state) => state.selectedObjectId)
  const selectObject = useStageStore((state) => state.selectObject)
  const typeLabelKeys = {
    human: 'inspector.typeHuman',
    box: 'inspector.typeBox',
    sphere: 'inspector.typeSphere',
    plane: 'inspector.typePlane',
    gltf: 'inspector.typeGltf',
    crowd: 'inspector.typeCrowd'
  } as const
  const [addOpen, setAddOpen] = useState(false)
  const [multiMode, setMultiMode] = useState(false)
  const [groupIds, setGroupIds] = useState<string[]>([])

  const toggleGroupId = (objectId: string): void => {
    setGroupIds((ids) =>
      ids.includes(objectId)
        ? ids.filter((id) => id !== objectId)
        : [...ids, objectId]
    )
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col px-2.5 pb-2.5">
      <div className="flex shrink-0 flex-wrap items-center gap-1.5 pb-1.5">
        <span className="rounded-md bg-surface-hover px-2 py-1 text-[10px] font-medium text-fg-subtle">
          {t('window.objects')} {doc?.objects.length ?? 0}
        </span>
        <span className="min-w-0 flex-1" />
        {multiMode ? (
          <Button
            type="button"
            variant="secondary"
            size="xs"
            disabled={groupIds.length < 2}
            onClick={() => {
              groupSelectedObjects(groupIds)
              setGroupIds([])
              setMultiMode(false)
            }}
          >
            {t('window.group')} ({groupIds.length})
          </Button>
        ) : null}
        <Button
          type="button"
          variant="ghost"
          size="xs"
          aria-pressed={multiMode}
          className={multiMode ? ACTIVE_ROW_CLASS : ''}
          onClick={() => {
            setMultiMode((value) => !value)
            setGroupIds([])
            setAddOpen(false)
          }}
        >
          <Icon name="check" size={12} />
          <span>{t('mobile.multiSelect')}</span>
        </Button>
        <IconButton
          variant={addOpen ? 'secondary' : 'ghost'}
          size="sm"
          label={addOpen ? t('window.collapseAddObject') : t('window.addObject')}
          title={addOpen ? t('window.collapseAddObject') : t('window.addObject')}
          onClick={() => setAddOpen((open) => !open)}
        >
          <Icon name={addOpen ? 'close' : 'plus'} size={15} />
        </IconButton>
      </div>
      {addOpen ? (
        <AddObjectPanel
          onClose={() => setAddOpen(false)}
          onAdded={() => undefined}
        />
      ) : (
        <div className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto">
          {doc?.objects.length ? (
            doc.objects.map((object) => {
              const inGroup = groupIds.includes(object.id)
              const active = multiMode
                ? inGroup
                : object.id === selectedObjectId
              return (
                <Button
                  key={object.id}
                  type="button"
                  variant="ghost"
                  size="sm"
                  aria-pressed={multiMode ? inGroup : undefined}
                  className={`w-full !justify-start !gap-2 !px-2 ${
                    active ? ACTIVE_ROW_CLASS : ''
                  }`}
                  onClick={() => {
                    if (multiMode) {
                      toggleGroupId(object.id)
                      return
                    }
                    selectObject(object.id)
                    setGroupIds([object.id])
                  }}
                >
                  {multiMode ? (
                    <span
                      className={`flex size-4 shrink-0 items-center justify-center rounded-md border border-border-strong ${
                        inGroup ? 'bg-accent text-accent-text' : ''
                      }`}
                    >
                      {inGroup ? <Icon name="check" size={10} /> : null}
                    </span>
                  ) : (
                    <Icon name={objectIcon(object.type)} size={14} />
                  )}
                  <span className="min-w-0 flex-1 truncate text-left text-[12px]">
                    {object.name}
                  </span>
                  <small className="shrink-0 text-[10px] text-fg-subtle">
                    {t(typeLabelKeys[object.type])}
                  </small>
                </Button>
              )
            })
          ) : (
            <span className="px-1.5 py-2 text-[11px] text-fg-subtle">
              {t('window.emptyObjects')}
            </span>
          )}
        </div>
      )}
    </div>
  )
}

function CamerasPanel() {
  const { t } = useTranslation('stage')
  const doc = useStageStore((state) => state.doc)
  const selectedCameraId = useStageStore((state) => state.selectedCameraId)
  const selectedShotId = useStageStore((state) => state.selectedShotId)
  const addCamera = useStageStore((state) => state.addCamera)
  const addShot = useStageStore((state) => state.addShot)
  const selectCamera = useStageStore((state) => state.selectCamera)
  const selectShot = useStageStore((state) => state.selectShot)
  const setViewMode = useStageStore((state) => state.setViewMode)

  const activeCameraId =
    selectedCameraId ?? doc?.activeCameraId ?? doc?.cameras[0]?.id ?? null
  const activeCamera = doc?.cameras.find((camera) => camera.id === activeCameraId)
  const boundShots = useMemo(
    () =>
      activeCameraId
        ? (doc?.shots ?? []).filter((shot) => shot.cameraId === activeCameraId)
        : [],
    [doc?.shots, activeCameraId]
  )

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto px-2.5 pb-2.5">
      <div className="flex shrink-0 flex-wrap items-center gap-1.5">
        <span className="rounded-md bg-surface-hover px-2 py-1 text-[10px] font-medium text-fg-subtle">
          {t('window.cameras')} {doc?.cameras.length ?? 0}
        </span>
        <span className="min-w-0 flex-1" />
        <IconButton
          variant="ghost"
          size="sm"
          label={t('mobile.prevCamera')}
          title={t('mobile.prevCamera')}
          disabled={(doc?.cameras.length ?? 0) < 2}
          onClick={() => cycleCamera(-1)}
        >
          <Icon name="chevron-left" size={15} />
        </IconButton>
        <IconButton
          variant="ghost"
          size="sm"
          label={t('mobile.nextCamera')}
          title={t('mobile.nextCamera')}
          disabled={(doc?.cameras.length ?? 0) < 2}
          onClick={() => cycleCamera(1)}
        >
          <Icon name="chevron-right" size={15} />
        </IconButton>
        <Button
          type="button"
          variant="secondary"
          size="xs"
          className="shrink-0 !px-2"
          onClick={() => addCamera()}
        >
          <Icon name="plus" size={12} />
          <span>{t('window.addCamera')}</span>
        </Button>
      </div>

      <div className="flex flex-col gap-1">
        {doc?.cameras.length ? (
          doc.cameras.map((camera) => {
            const active = camera.id === activeCameraId
            return (
              <div
                key={camera.id}
                className={`flex items-center gap-1 rounded-md ${
                  active ? 'bg-[var(--ctl-selected-bg)] text-accent' : ''
                }`}
              >
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="min-w-0 flex-1 !justify-start !gap-2 !px-2"
                  onClick={() => selectCamera(camera.id)}
                >
                  <Icon name="camera" size={14} />
                  <span className="min-w-0 flex-1 truncate text-left text-[12px]">
                    {camera.name}
                  </span>
                  {active ? (
                    <span className="shrink-0 rounded-full bg-success px-1.5 py-0.5 text-[9px] text-accent-text">
                      {t('mobile.current')}
                    </span>
                  ) : null}
                  <small className="shrink-0 text-[10px] text-fg-subtle">
                    {camera.fov}°
                  </small>
                </Button>
                <IconButton
                  variant="ghost"
                  size="sm"
                  label={t('window.cameraView')}
                  title={t('window.cameraView')}
                  onClick={() => {
                    selectCamera(camera.id)
                    setViewMode('camera')
                  }}
                >
                  <Icon name="eye" size={14} />
                </IconButton>
              </div>
            )
          })
        ) : (
          <span className="px-1.5 py-2 text-[11px] text-fg-subtle">
            {t('window.emptyCameras')}
          </span>
        )}
      </div>

      {activeCamera ? (
        <div className="flex flex-wrap gap-1">
          <span className="rounded-md bg-surface-hover px-2 py-1 text-[10px] text-fg-subtle">
            FOV {activeCamera.fov}°
          </span>
          <span className="rounded-md bg-surface-hover px-2 py-1 text-[10px] text-fg-subtle">
            {activeCamera.aspect ?? '16:9'}
          </span>
          <span className="rounded-md bg-surface-hover px-2 py-1 text-[10px] text-fg-subtle">
            {activeCamera.position.map((v) => v.toFixed(1)).join(' · ')}
          </span>
        </div>
      ) : null}

      <div className="flex flex-wrap items-center gap-1">
        <span className="pr-1 text-[10px] text-fg-subtle">
          {t('mobile.boundShots')}
        </span>
        {boundShots.length > 0 ? (
          boundShots.map((shot) => (
            <Button
              key={shot.id}
              type="button"
              variant="secondary"
              size="xs"
              aria-pressed={shot.id === selectedShotId}
              className={`!px-2 ${
                shot.id === selectedShotId ? ACTIVE_ROW_CLASS : ''
              }`}
              onClick={() => selectShot(shot.id)}
            >
              <Icon name="film" size={11} />
              <span className="max-w-[110px] truncate">
                {shot.name ?? shot.id}
              </span>
            </Button>
          ))
        ) : (
          <span className="text-[10px] text-fg-subtle">
            {t('window.emptyShots')}
          </span>
        )}
        <Button
          type="button"
          variant="secondary"
          size="xs"
          className="!px-2"
          onClick={() => addShot()}
        >
          <Icon name="plus" size={11} />
          <span>{t('mobile.newShot')}</span>
        </Button>
      </div>

      <MobileStageCameraMovePresets shotId={selectedShotId} />
    </div>
  )
}

function ShotsPanel() {
  const { t } = useTranslation('stage')
  const doc = useStageStore((state) => state.doc)
  const selectedShotId = useStageStore((state) => state.selectedShotId)
  const selectShot = useStageStore((state) => state.selectShot)
  const addShot = useStageStore((state) => state.addShot)
  const removeSelectedShot = useStageStore((state) => state.removeSelectedShot)

  const [autoOpen, setAutoOpen] = useState(false)
  const [autoSubjects, setAutoSubjects] = useState<string[]>([])
  const [dialogueOpen, setDialogueOpen] = useState(false)
  const [dialogueScript, setDialogueScript] = useState('')

  const humans = useMemo(
    () => doc?.objects.filter((object) => object.type === 'human') ?? [],
    [doc?.objects]
  )

  useEffect(() => {
    if (!autoOpen) setAutoSubjects([])
  }, [autoOpen])

  const openAutoCoverage = (): void => {
    const state = useStageStore.getState()
    const people =
      state.doc?.objects.filter((object) => object.type === 'human') ?? []
    if (people.length === 0) {
      useStageStore.setState({ error: t('timeline.errorNoPeople') })
      return
    }
    const selected = state.selectedObjectId
    setAutoSubjects((current) =>
      current.length > 0
        ? current
        : selected && people.some((object) => object.id === selected)
          ? [selected]
          : people.slice(0, 2).map((object) => object.id)
    )
    setAutoOpen(true)
  }

  const toggleAutoSubject = (objectId: string): void => {
    setAutoSubjects((current) =>
      current.includes(objectId)
        ? current.filter((id) => id !== objectId)
        : current.length >= 8
          ? current
          : [...current, objectId]
    )
  }

  const handleAutoCoverage = (): void => {
    const state = useStageStore.getState()
    if (!state.doc) return
    const people = state.doc.objects.filter(
      (object) => object.type === 'human'
    )
    const selected = state.selectedObjectId
    const fallback =
      selected && people.some((object) => object.id === selected)
        ? [selected]
        : people.slice(0, 2).map((object) => object.id)
    const subjectIds = (autoSubjects.length > 0 ? autoSubjects : fallback)
      .filter((id) => people.some((object) => object.id === id))
      .slice(0, 8)
    if (subjectIds.length === 0) {
      useStageStore.setState({ error: t('timeline.errorNoSubject') })
      return
    }
    const applied = state.autoCoverage({
      subjectIds,
      mode: 'auto',
      pace: 1,
      replace: true
    })
    if (applied) setAutoOpen(false)
  }

  const handleDialogueCoverage = (): void => {
    const script = dialogueScript.trim()
    if (!script) return
    const applied = useStageStore.getState().dialogueCoverage(script)
    if (applied) {
      setDialogueOpen(false)
      setDialogueScript('')
    }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto px-2.5 pb-2.5">
      <div className="flex items-center gap-1">
        <IconButton
          variant="ghost"
          size="sm"
          label={t('mobile.prevShot')}
          title={t('mobile.prevShot')}
          disabled={(doc?.shots.length ?? 0) < 2}
          onClick={() => cycleShot(-1)}
        >
          <Icon name="chevron-left" size={15} />
        </IconButton>
        <div className="flex min-w-0 flex-1 gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {(doc?.shots ?? []).length > 0 ? (
            (doc?.shots ?? []).map((item) => (
              <Button
                key={item.id}
                type="button"
                variant="secondary"
                size="xs"
                aria-pressed={item.id === selectedShotId}
                className={`shrink-0 !px-2 ${
                  item.id === selectedShotId ? ACTIVE_ROW_CLASS : ''
                }`}
                onClick={() => selectShot(item.id)}
              >
                <Icon name="film" size={12} />
                <span className="max-w-[100px] truncate">
                  {item.name ?? item.id}
                </span>
              </Button>
            ))
          ) : (
            <span className="px-1 py-1.5 text-[11px] text-fg-subtle">
              {t('window.emptyShots')}
            </span>
          )}
        </div>
        <IconButton
          variant="ghost"
          size="sm"
          label={t('mobile.nextShot')}
          title={t('mobile.nextShot')}
          disabled={(doc?.shots.length ?? 0) < 2}
          onClick={() => cycleShot(1)}
        >
          <Icon name="chevron-right" size={15} />
        </IconButton>
        <IconButton
          variant="ghost"
          size="sm"
          label={t('timeline.addShot')}
          title={t('timeline.addShot')}
          onClick={() => addShot()}
        >
          <Icon name="plus" size={15} />
        </IconButton>
        <IconButton
          variant="ghost"
          size="sm"
          label={t('timeline.removeShot')}
          title={t('timeline.removeShot')}
          disabled={!selectedShotId}
          onClick={() => removeSelectedShot()}
        >
          <Icon name="trash" size={14} />
        </IconButton>
      </div>

      <MobileStageCameraMovePresets shotId={selectedShotId} />

      <section className="flex flex-col gap-2 rounded-card bg-surface-hover p-2">
        <span className="text-[11px] font-medium text-fg-subtle">
          {t('mobile.smartCoverage')}
        </span>
        <div className="grid grid-cols-2 gap-1.5">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            className={`min-w-0 !px-2 ${autoOpen ? ACTIVE_ROW_CLASS : ''}`}
            aria-expanded={autoOpen}
            onClick={() => (autoOpen ? setAutoOpen(false) : openAutoCoverage())}
          >
            <Icon name="sparkles" size={14} />
            <span className="truncate">{t('timeline.autoCoverage')}</span>
          </Button>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            className="min-w-0 !px-2"
            onClick={() => setDialogueOpen(true)}
          >
            <Icon name="text" size={14} />
            <span className="truncate">{t('timeline.byDialogue')}</span>
          </Button>
        </div>

        {autoOpen ? (
          <div className="flex flex-col gap-1.5 rounded-md bg-surface p-2">
            <span className="px-1 text-[10px] text-fg-subtle">
              {t('timeline.subjectsPick')}
            </span>
            <div className="flex flex-wrap gap-1">
              {humans.map((object) => {
                const active = autoSubjects.includes(object.id)
                return (
                  <Button
                    key={object.id}
                    type="button"
                    variant="ghost"
                    size="xs"
                    aria-pressed={active}
                    className={`!px-2 ${active ? ACTIVE_ROW_CLASS : ''}`}
                    onClick={() => toggleAutoSubject(object.id)}
                  >
                    <Icon name="face" size={12} />
                    <span className="max-w-[120px] truncate">{object.name}</span>
                  </Button>
                )
              })}
            </div>
            <div className="flex items-center gap-1.5">
              <Button
                type="button"
                variant="primary"
                size="sm"
                disabled={autoSubjects.length === 0}
                onClick={handleAutoCoverage}
              >
                {t('timeline.generate')}
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => setAutoOpen(false)}
              >
                {t('timeline.cancel')}
              </Button>
            </div>
          </div>
        ) : null}
      </section>

      <MobileStageTimeline />

      <Dialog
        open={dialogueOpen}
        onClose={() => setDialogueOpen(false)}
        title={t('timeline.dialogueTitle')}
        description={t('timeline.dialogueDescription')}
        size="md"
        footer={
          <>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setDialogueOpen(false)}
            >
              {t('timeline.cancel')}
            </Button>
            <Button type="button" size="sm" onClick={handleDialogueCoverage}>
              {t('timeline.generate')}
            </Button>
          </>
        }
      >
        <Textarea
          value={dialogueScript}
          onChange={(event) => setDialogueScript(event.target.value)}
          rows={8}
          placeholder={t('timeline.dialoguePlaceholder')}
        />
      </Dialog>
    </div>
  )
}

/** 移动端底部工作面板：对象 / 机位 / 镜头（时间线）/ 属性（嵌入检查器）/ 工具 */
export function MobileStagePanel({
  panel,
  onPanelChange,
  expanded,
  onToggleExpand
}: MobileStagePanelProps) {
  const { t } = useTranslation('stage')
  const doc = useStageStore((state) => state.doc)
  const selectedObjectId = useStageStore((state) => state.selectedObjectId)
  const selectedCameraId = useStageStore((state) => state.selectedCameraId)
  const selectedShotId = useStageStore((state) => state.selectedShotId)
  const selectedObject = doc?.objects.find((item) => item.id === selectedObjectId)
  const selectedCamera = doc?.cameras.find((item) => item.id === selectedCameraId)
  const selectedShot = doc?.shots.find((item) => item.id === selectedShotId)
  const selectionLabel = selectedObject
    ? selectedObject.name
    : selectedCamera
      ? selectedCamera.name
      : selectedShot
        ? selectedShot.name ?? selectedShot.id
        : t('inspector.scene')

  return (
    <section
      className="relative z-[1] mx-2.5 mt-2 flex min-h-0 flex-1 flex-col overflow-hidden rounded-card border border-border bg-surface-raised shadow-[var(--shadow-card)]"
      data-mobile-stage-panel={panel}
    >
      {panel === 'props' ? (
        <>
          <div className="flex shrink-0 items-center gap-1.5 px-3 pt-2.5 pb-1.5">
            <span className="text-[11px] font-semibold">
              {t('inspector.tabProps')}
            </span>
            <span className="min-w-0 truncate rounded-full bg-surface-hover px-2 py-0.5 text-[10px] text-fg-subtle">
              {selectionLabel}
            </span>
            <span className="min-w-0 flex-1" />
            <IconButton
              variant="ghost"
              size="sm"
              label={expanded ? t('mobile.collapse') : t('mobile.expand')}
              title={expanded ? t('mobile.collapse') : t('mobile.expand')}
              onClick={onToggleExpand}
            >
              <Icon name={expanded ? 'chevron-down' : 'arrow-up'} size={15} />
            </IconButton>
          </div>
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden px-3 pb-2.5">
            <StageInspector embedded />
          </div>
        </>
      ) : panel === 'tools' ? (
        <>
          <div className="flex shrink-0 items-center gap-1.5 px-3 pt-2.5 pb-0">
            <span className="text-[11px] font-semibold">
              {t('mobile.dockTools')}
            </span>
            <span className="min-w-0 flex-1" />
            <IconButton
              variant="ghost"
              size="sm"
              label={expanded ? t('mobile.collapse') : t('mobile.expand')}
              title={expanded ? t('mobile.collapse') : t('mobile.expand')}
              onClick={onToggleExpand}
            >
              <Icon name={expanded ? 'chevron-down' : 'arrow-up'} size={15} />
            </IconButton>
          </div>
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
            <MobileStageToolsPanel />
          </div>
        </>
      ) : (
        <>
          <PanelTabs
            panel={panel}
            onPanelChange={onPanelChange}
            expanded={expanded}
            onToggleExpand={onToggleExpand}
          />
          {panel === 'objects' ? <ObjectsPanel /> : null}
          {panel === 'cameras' ? <CamerasPanel /> : null}
          {panel === 'shots' ? <ShotsPanel /> : null}
        </>
      )}
    </section>
  )
}
