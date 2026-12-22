import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Icon } from '../components/Icon'
import { useUIStore } from '../stores/ui'
import { useStageStore } from './stageStore'
import {
  NativeSelect,
  Button,
  Input,
  Dialog,
  Textarea,
  Menu,
  MenuItem,
  MenuSeparator
} from '../components/ui'
import { buildProgramTimeline, programAt } from '@shared/stage-program'
import type { ProgramSegment } from '@shared/stage-program'
import {
  buildCameraMoveTrack,
  CAMERA_MOVE_PRESETS,
  stageCameraMoveLabelKey,
  stageCameraMovePreset,
  type CameraMovePreset
} from '@shared/stage-camera-moves'
import type {
  DirectorStageDoc,
  StageProgramEntry
} from '@shared/stage-schema'

function formatTime(ms: number): string {
  const seconds = Math.max(0, ms) / 1000
  return `${seconds.toFixed(1)}s`
}

function currentEntries(doc: DirectorStageDoc): StageProgramEntry[] {
  return doc.program?.entries?.length
    ? doc.program.entries
    : doc.shots.map((shot) => ({ shotId: shot.id }))
}

function commitProgram(entries: StageProgramEntry[]): void {
  useStageStore.getState().applyCommands([
    { type: 'setProgram', program: { version: 1, entries } }
  ])
}

const MINI_BUTTON_CLASS =
  'size-[18px] shrink-0 border border-border p-0 !rounded-md text-[13px] leading-none !font-normal text-fg-muted hover:bg-surface-hover hover:text-fg'

const TEXT_BUTTON_CLASS =
  'h-7 gap-[5px] !rounded-md bg-surface px-2.5 text-[11px] !font-normal !text-fg hover:!border-border hover:bg-surface-hover hover:!text-fg'

const SHOT_BUTTON_CLASS =
  'flex w-full min-w-0 !justify-start items-center gap-1.5 border border-transparent px-1.5 py-[5px] !rounded-md text-left text-[11px] !font-normal text-fg-muted hover:bg-surface-hover data-[active]:border-border-strong data-[active]:bg-surface-hover data-[active]:text-fg'

export function StageTimeline() {
  const { t } = useTranslation('stage')
  const doc = useStageStore((state) => state.doc)
  const selectedShotId = useStageStore((state) => state.selectedShotId)
  const selectedKeyframeIndex = useStageStore(
    (state) => state.selectedKeyframeIndex
  )
  const playbackMs = useStageStore((state) => state.playbackMs)
  const playbackScope = useStageStore((state) => state.playbackScope)
  const programMs = useStageStore((state) => state.programMs)
  const playing = useStageStore((state) => state.playing)
  const selectShot = useStageStore((state) => state.selectShot)
  const addShot = useStageStore((state) => state.addShot)
  const autoCoverage = useStageStore((state) => state.autoCoverage)
  const selectedObjectId = useStageStore((state) => state.selectedObjectId)
  const removeSelectedShot = useStageStore((state) => state.removeSelectedShot)
  const setShotDuration = useStageStore((state) => state.setShotDuration)
  const captureKeyframe = useStageStore((state) => state.captureKeyframe)
  const removeKeyframe = useStageStore((state) => state.removeKeyframe)
  const captureActionKeyframe = useStageStore(
    (state) => state.captureActionKeyframe
  )
  const updateActionKeyframe = useStageStore(
    (state) => state.updateActionKeyframe
  )
  const seek = useStageStore((state) => state.seek)
  const seekProgram = useStageStore((state) => state.seekProgram)
  const play = useStageStore((state) => state.play)
  const pause = useStageStore((state) => state.pause)

  const [libraryOpen, setLibraryOpen] = useState(false)
  const [dialogueOpen, setDialogueOpen] = useState(false)
  const [dialogueScript, setDialogueScript] = useState('')
  const [autoCoverageOpen, setAutoCoverageOpen] = useState(false)
  const [autoSubjects, setAutoSubjects] = useState<string[]>([])
  const [autoMenuPosition, setAutoMenuPosition] = useState({ x: 0, y: 0 })
  const [moveMenuOpen, setMoveMenuOpen] = useState(false)
  const [moveMenuPosition, setMoveMenuPosition] = useState({ x: 0, y: 0 })

  const shot = doc?.shots.find((item) => item.id === selectedShotId)
  const duration = shot?.durationMs ?? 5000
  const track = shot?.cameraTrack ?? []
  const moveLabelKey = shot ? stageCameraMoveLabelKey(shot) : null
  const currentMove = shot ? stageCameraMovePreset(shot) : null
  const timeline = useMemo(
    () =>
      doc
        ? buildProgramTimeline(doc)
        : { segments: [], durationMs: 0 },
    [doc]
  )
  const entries = useMemo(() => (doc ? currentEntries(doc) : []), [doc])
  const humans = useMemo(
    () => doc?.objects.filter((object) => object.type === 'human') ?? [],
    [doc]
  )
  const library = useMemo(() => {
    if (!doc) return []
    const used = new Set(entries.map((entry) => entry.shotId))
    return doc.shots.filter((item) => !used.has(item.id))
  }, [doc, entries])

  const scopeDuration =
    playbackScope === 'program' ? timeline.durationMs : duration
  const scopeTime = playbackScope === 'program' ? programMs : playbackMs
  const programPlayhead =
    playbackScope === 'program'
      ? programMs
      : (() => {
          const segment = timeline.segments.find(
            (item) => item.shotId === selectedShotId
          )
          return segment
            ? Math.min(segment.endMs, segment.startMs + playbackMs)
            : 0
        })()
  const canPlay =
    playbackScope === 'program' ? timeline.durationMs > 0 : !!shot

  const [dragIndex, setDragIndex] = useState<number | null>(null)
  const [actionDrag, setActionDrag] = useState<{
    objectId: string
    index: number
  } | null>(null)

  const startActionDrag = (
    event: React.PointerEvent,
    objectId: string,
    index: number,
    keyTimeMs: number
  ): void => {
    event.stopPropagation()
    const target = event.currentTarget as HTMLElement
    const trackEl = target.parentElement
    if (!trackEl || !shot) return
    setActionDrag({ objectId, index })
    seek(keyTimeMs)
    const move = (moveEvent: PointerEvent): void => {
      const rect = trackEl.getBoundingClientRect()
      if (rect.width <= 0) return
      const ratio = Math.min(
        1,
        Math.max(0, (moveEvent.clientX - rect.left) / rect.width)
      )
      const state = useStageStore.getState()
      const currentShot = state.doc?.shots.find(
        (item) => item.id === state.selectedShotId
      )
      if (!currentShot) return
      state.updateActionKeyframe(objectId, index, {
        timeMs: Math.round(ratio * currentShot.durationMs)
      })
    }
    const up = (): void => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      setActionDrag(null)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }

  const applyCameraMove = (presetId: string): void => {
    const state = useStageStore.getState()
    const doc = state.doc
    const shotId = state.selectedShotId
    if (!doc || !shotId || !presetId) return
    const shot = doc.shots.find((item) => item.id === shotId)
    const camera = shot
      ? doc.cameras.find((item) => item.id === shot.cameraId)
      : undefined
    if (!shot || !camera) return
    const applied = state.applyCommands([
      {
        type: 'setCameraTrack',
        shotId,
        track: buildCameraMoveTrack(presetId as CameraMovePreset, camera, shot.durationMs),
        cameraMove: presetId as CameraMovePreset
      },
      ...(shot.intent
        ? [{ type: 'clearShotIntent' as const, shotId }]
        : [])
    ])
    if (applied && shot.paths?.some((item) => item.kind === 'camera')) {
      useUIStore
        .getState()
        .showToast(t('timeline.cameraMoveApplied'), 'info')
    }
  }

  const startDrag = (
    event: React.PointerEvent,
    index: number,
    keyTimeMs: number
  ): void => {
    event.stopPropagation()
    const target = event.currentTarget as HTMLElement
    const trackEl = target.parentElement
    if (!trackEl) return
    setDragIndex(index)
    useStageStore.setState({ selectedKeyframeIndex: index })
    seek(keyTimeMs)
    const move = (moveEvent: PointerEvent): void => {
      const rect = trackEl.getBoundingClientRect()
      if (rect.width <= 0) return
      const ratio = Math.min(1, Math.max(0, (moveEvent.clientX - rect.left) / rect.width))
      const state = useStageStore.getState()
      const doc = state.doc
      const shotId = state.selectedShotId
      if (!doc || !shotId) return
      const shot = doc.shots.find((item) => item.id === shotId)
      if (!shot) return
      const nextTrack = (shot.cameraTrack ?? []).map((key, i) =>
        i === index
          ? { ...key, timeMs: Math.round(ratio * shot.durationMs) }
          : key
      )
      state.applyCommands([
        { type: 'setCameraTrack', shotId, track: nextTrack }
      ])
    }
    const up = (): void => {
      setDragIndex(null)
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }

  const [durationDraft, setDurationDraft] = useState(
    (duration / 1000).toFixed(1)
  )

  useEffect(() => {
    setDurationDraft((duration / 1000).toFixed(1))
  }, [duration, selectedShotId])

  const commitDuration = (raw: string): void => {
    const seconds = Number(raw)
    if (Number.isFinite(seconds)) {
      setShotDuration(seconds * 1000)
    } else {
      setDurationDraft((duration / 1000).toFixed(1))
    }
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

  const openAutoCoverage = (): void => {
    const state = useStageStore.getState()
    const people =
      state.doc?.objects.filter((object) => object.type === 'human') ?? []
    if (people.length === 0) {
      useStageStore.setState({
        error: t('timeline.errorNoPeople')
      })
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
    setAutoCoverageOpen(true)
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
      useStageStore.setState({
        error: t('timeline.errorNoSubject')
      })
      return
    }
    const applied = state.autoCoverage({
      subjectIds,
      mode: 'auto',
      pace: 1,
      replace: true
    })
    if (applied) setAutoCoverageOpen(false)
  }

  const handleCapture = (): void => {
    if (!shot) return
    if (playing) {
      pause()
      window.setTimeout(() => captureKeyframe(), 60)
      return
    }
    captureKeyframe()
  }

  const handleTrackClick = (
    event: React.PointerEvent<HTMLDivElement>
  ): void => {
    const rect = event.currentTarget.getBoundingClientRect()
    if (rect.width <= 0) return
    const ratio = Math.min(
      1,
      Math.max(0, (event.clientX - rect.left) / rect.width)
    )
    if (playbackScope === 'program') {
      seekProgram(ratio * timeline.durationMs)
      return
    }
    if (!shot) return
    seek(ratio * shot.durationMs)
  }

  const moveEntry = (index: number, delta: number): void => {
    const target = index + delta
    if (target < 0 || target >= entries.length) return
    const next = [...entries]
    const [item] = next.splice(index, 1)
    next.splice(target, 0, item)
    commitProgram(next)
  }

  const removeEntry = (index: number): void => {
    if (index < 0 || index >= entries.length) return
    commitProgram(entries.filter((_, itemIndex) => itemIndex !== index))
  }

  const addEntry = (shotId: string): void => {
    commitProgram([...entries, { shotId }])
  }

  const selectSegment = (segment: ProgramSegment): void => {
    const target = doc?.shots.find((item) => item.id === segment.shotId)
    if (target) selectShot(target.id)

    const overlaps = timeline.segments.filter(
      (item) =>
        item.startMs < segment.endMs && item.endMs > segment.startMs
    )
    if (overlaps.length <= 1) return

    const effective = programAt(timeline, segment.startMs)
    if (effective?.entryIndex === segment.entryIndex) return

    const maxFront = Math.max(...overlaps.map((item) => item.front))
    commitProgram(
      entries.map((entry, index) =>
        index === segment.entryIndex
          ? { ...entry, front: maxFront + 1 }
          : entry
      )
    )
  }

  return (
    <section className="flex min-h-0 flex-col overflow-hidden rounded-card border border-border bg-surface [grid-area:timeline]">
      <header className="flex shrink-0 items-center gap-3 px-2.5 py-1.5">
        <div className="flex min-w-0 items-center gap-1.5">
          <span className="text-[11px] text-fg-subtle">{t('timeline.shot')}</span>
          <NativeSelect
            className="!w-auto !max-w-[180px] !rounded-md !px-1.5 !text-[11px]"
            value={selectedShotId ?? ''}
            onChange={(event) => selectShot(event.target.value || null)}
          >
            <option value="">{t('timeline.none')}</option>
            {doc?.shots.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name ?? item.id}
              </option>
            ))}
          </NativeSelect>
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
          <Button
            type="button"
            variant="ghost"
            size="none"
            className={MINI_BUTTON_CLASS}
            title={t('timeline.removeShot')}
            disabled={!shot}
            onClick={() => removeSelectedShot()}
          >
            <Icon name="trash" size={11} />
          </Button>
        </div>

        <div className="flex min-w-0 items-center gap-1.5">
          <Button
            type="button"
            variant="secondary"
            size="none"
            className={TEXT_BUTTON_CLASS}
            onClick={() => (playing ? pause() : play())}
            disabled={!canPlay}
          >
            <Icon name={playing ? 'pause' : 'play'} size={12} />
            {playing ? t('timeline.pause') : t('timeline.play')}
          </Button>
          <span className="min-w-24 font-mono text-[10px] text-fg-muted">
            {formatTime(scopeTime)} / {formatTime(scopeDuration)}
          </span>
          <span className="rounded-md border border-border px-1.5 py-0.5 text-[10px] text-fg-subtle">
            {playbackScope === 'program'
              ? t('timeline.scopeProgram')
              : t('timeline.scopeShot')}
          </span>
        </div>

        <div className="flex min-w-0 items-center gap-1.5">
          <label className="flex items-center gap-1 text-[11px] text-fg-subtle">
            {t('timeline.duration')}
            <Input
              size="sm"
              className="!w-[54px] !rounded-md !px-1.5 !text-[10px] font-mono"
              value={durationDraft}
              inputMode="decimal"
              onChange={(event) => setDurationDraft(event.target.value)}
              onBlur={(event) => commitDuration(event.currentTarget.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') event.currentTarget.blur()
              }}
            />
            {t('timeline.seconds')}
          </label>
        </div>

        <div className="flex-1" />

        <div className="flex min-w-0 items-center gap-1.5">
          <div className="relative">
            <Button
              type="button"
              variant="secondary"
              size="none"
              className={TEXT_BUTTON_CLASS}
              onClick={(event) => {
                const rect = event.currentTarget.getBoundingClientRect()
                setAutoMenuPosition({
                  x: rect.right - 224,
                  y: rect.bottom + 6
                })
                openAutoCoverage()
              }}
              disabled={!doc}
              title={t('timeline.autoCoverageTitle')}
            >
              {t('timeline.autoCoverage')}
            </Button>
            <Menu
              open={autoCoverageOpen}
              onClose={() => setAutoCoverageOpen(false)}
              x={autoMenuPosition.x}
              y={autoMenuPosition.y}
              width={224}
            >
              <div className="px-2 py-1 text-[10px] text-fg-subtle">
                {t('timeline.subjectsPick')}
              </div>
              {humans.map((object) => (
                <MenuItem
                  key={object.id}
                  active={autoSubjects.includes(object.id)}
                  trailing={
                    autoSubjects.includes(object.id) ? '✓' : undefined
                  }
                  onSelect={() => toggleAutoSubject(object.id)}
                >
                  {object.name}
                </MenuItem>
              ))}
              <MenuSeparator />
              <MenuItem
                disabled={autoSubjects.length === 0}
                onSelect={() => handleAutoCoverage()}
              >
                {t('timeline.generate')}
              </MenuItem>
              <MenuItem onSelect={() => setAutoCoverageOpen(false)}>
                {t('timeline.cancel')}
              </MenuItem>
            </Menu>
          </div>
          <Button
            type="button"
            variant="secondary"
            size="none"
            className={TEXT_BUTTON_CLASS}
            onClick={() => setDialogueOpen(true)}
            disabled={!doc}
            title={t('timeline.byDialogueTitle')}
          >
            {t('timeline.byDialogue')}
          </Button>
          <div className="relative">
            <Button
              type="button"
              variant="secondary"
              size="none"
              className={TEXT_BUTTON_CLASS}
              disabled={!shot}
              title={t('timeline.cameraMoveTitle')}
              onClick={(event) => {
                const rect = event.currentTarget.getBoundingClientRect()
                setMoveMenuPosition({
                  x: rect.right - 112,
                  y: rect.bottom + 6
                })
                setMoveMenuOpen((open) => !open)
              }}
            >
              <Icon name="video" size={12} />
              {moveLabelKey ? t(moveLabelKey) : t('timeline.cameraMove')}
              <Icon name="chevron-down" size={10} />
            </Button>
            <Menu
              open={moveMenuOpen}
              onClose={() => setMoveMenuOpen(false)}
              x={moveMenuPosition.x}
              y={moveMenuPosition.y}
              width={112}
              placement="auto"
              maxHeight={240}
            >
              {CAMERA_MOVE_PRESETS.map((item) => (
                <MenuItem
                  key={item.id}
                  active={currentMove === item.id}
                  onSelect={() => {
                    applyCameraMove(item.id)
                    setMoveMenuOpen(false)
                  }}
                >
                  {t(item.labelKey)}
                </MenuItem>
              ))}
            </Menu>
          </div>
          <Button
            type="button"
            variant="secondary"
            size="none"
            className={TEXT_BUTTON_CLASS}
            onClick={handleCapture}
            disabled={!shot}
          >
            <Icon name="pin" size={12} />
            {t('timeline.captureKeyframe')}
          </Button>
          <Button
            type="button"
            variant="secondary"
            size="none"
            className={TEXT_BUTTON_CLASS}
            onClick={() => captureActionKeyframe()}
            disabled={!shot || !selectedObjectId}
            title={t('timeline.captureActionTitle')}
          >
            <Icon name="pin" size={12} />
            {t('timeline.captureActionKeyframe')}
          </Button>
          <Button
            type="button"
            variant="secondary"
            size="none"
            className={TEXT_BUTTON_CLASS}
            onClick={() => removeKeyframe(selectedKeyframeIndex ?? -1)}
            disabled={selectedKeyframeIndex === null}
          >
            <Icon name="trash" size={12} />
            {t('timeline.removeKeyframe')}
          </Button>
        </div>
      </header>

      <div className="grid min-h-0 flex-1 [grid-template-columns:220px_minmax(0,1fr)] max-[900px]:[grid-template-columns:170px_minmax(0,1fr)]">
        <div className="flex flex-col gap-0.5 overflow-y-auto border-r border-border p-1.5">
          {entries.length ? (
            entries.map((entry, index) => {
              const item = doc?.shots.find(
                (candidate) => candidate.id === entry.shotId
              )
              if (!item) return null
              const segment = timeline.segments.find(
                (candidate) => candidate.entryIndex === index
              )
              return (
                <div
                  key={`${entry.shotId}-${index}`}
                  className="flex items-center gap-0.5"
                >
                  <Button
                    type="button"
                    variant="ghost"
                    size="none"
                    className={SHOT_BUTTON_CLASS}
                    data-active={item.id === selectedShotId ? '' : undefined}
                    onClick={() => selectShot(item.id)}
                  >
                    <span className="w-4 shrink-0 text-right font-mono text-[10px] text-fg-subtle">
                      {index + 1}
                    </span>
                    <Icon name="video" size={12} />
                    <span className="min-w-0 flex-1 overflow-hidden text-ellipsis whitespace-nowrap">
                      {item.name ?? item.id}
                    </span>
                    <small className="text-[10px] text-fg-subtle">
                      {formatTime(segment?.startMs ?? 0)}
                    </small>
                    {entry.front ? (
                      <small className="text-[10px] text-warning">
                        F{entry.front}
                      </small>
                    ) : null}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="none"
                    className={MINI_BUTTON_CLASS}
                    title={t('timeline.moveUp')}
                    disabled={index === 0}
                    onClick={() => moveEntry(index, -1)}
                  >
                    ↑
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="none"
                    className={MINI_BUTTON_CLASS}
                    title={t('timeline.moveDown')}
                    disabled={index === entries.length - 1}
                    onClick={() => moveEntry(index, 1)}
                  >
                    ↓
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="none"
                    className={MINI_BUTTON_CLASS}
                    title={t('timeline.removeFromProgram')}
                    onClick={() => removeEntry(index)}
                  >
                    ×
                  </Button>
                </div>
              )
            })
          ) : (
            <div className="px-1.5 py-2.5 text-[11px] leading-relaxed text-fg-subtle">
              {t('timeline.programEmpty')}
            </div>
          )}

          {library.length > 0 ? (
            <div className="mt-1.5 pt-0.5">
              <Button
                type="button"
                variant="ghost"
                size="none"
                className="flex w-full items-center justify-between px-1.5 py-1 text-[10px] !font-normal text-fg-subtle hover:text-fg"
                onClick={() => setLibraryOpen((open) => !open)}
              >
                <span>{t('timeline.library', { count: library.length })}</span>
                <span>{libraryOpen ? '−' : '+'}</span>
              </Button>
              {libraryOpen
                ? library.map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center gap-0.5"
                    >
                      <span className="min-w-0 flex-1 overflow-hidden px-1.5 text-ellipsis whitespace-nowrap text-[10px] text-fg-muted">
                        {item.name ?? item.id}
                      </span>
                      <Button
                        type="button"
                        variant="ghost"
                        size="none"
                        className={MINI_BUTTON_CLASS}
                        title={t('timeline.addToProgram')}
                        onClick={() => addEntry(item.id)}
                      >
                        +
                      </Button>
                    </div>
                  ))
                : null}
            </div>
          ) : null}
        </div>

        <div
          className="relative min-w-0 cursor-crosshair overflow-hidden px-3.5 pt-[26px] pb-3.5"
          onPointerDown={handleTrackClick}
        >
          <div className="absolute top-[5px] right-3.5 left-3.5 h-3.5 font-mono text-[10px] text-fg-subtle">
            {[0, 0.25, 0.5, 0.75, 1].map((ratio) => (
              <span
                key={ratio}
                className="absolute -translate-x-1/2 whitespace-nowrap first:translate-x-0 last:-translate-x-full"
                style={{ left: `${ratio * 100}%` }}
              >
                {formatTime(timeline.durationMs * ratio)}
              </span>
            ))}
          </div>

          <div
            className="relative h-[28px] overflow-hidden rounded-md border border-border bg-surface-raised"
            aria-label={t('timeline.programAria')}
          >
            {timeline.segments.map((segment) => {
              const left =
                timeline.durationMs > 0
                  ? (segment.startMs / timeline.durationMs) * 100
                  : 0
              const width =
                timeline.durationMs > 0
                  ? ((segment.endMs - segment.startMs) /
                      timeline.durationMs) *
                    100
                  : 0
              const overlaps = timeline.segments.filter(
                (item) =>
                  item.startMs < segment.endMs &&
                  item.endMs > segment.startMs
              ).length
              const item = doc?.shots.find(
                (candidate) => candidate.id === segment.shotId
              )
              const active = item?.id === selectedShotId
              return (
                <Button
                  key={segment.entryIndex}
                  type="button"
                  variant="ghost"
                  size="none"
                  className={`absolute top-0 bottom-0 min-w-0 !justify-start overflow-hidden !rounded-none border-r border-surface px-1 text-[10px] !font-normal ${
                    active
                      ? 'bg-accent/25 text-fg'
                      : 'bg-surface-hover text-fg-muted'
                  }`}
                  style={{
                    left: `${left}%`,
                    width: `${Math.max(0.6, width)}%`
                  }}
                  title={
                    overlaps > 1
                      ? t('timeline.segmentTitleOverlap', {
                          index: segment.entryIndex + 1,
                          name: item?.name ?? segment.shotId,
                          start: formatTime(segment.startMs),
                          end: formatTime(segment.endMs),
                          count: overlaps
                        })
                      : t('timeline.segmentTitle', {
                          index: segment.entryIndex + 1,
                          name: item?.name ?? segment.shotId,
                          start: formatTime(segment.startMs),
                          end: formatTime(segment.endMs)
                        })
                  }
                  onPointerDown={(event) => event.stopPropagation()}
                  onClick={() => selectSegment(segment)}
                >
                  <span className="truncate">
                    {segment.entryIndex + 1}
                  </span>
                  {overlaps > 1 ? (
                    <small className="ml-1 shrink-0 text-[8px] text-warning">
                      +{overlaps - 1}
                    </small>
                  ) : null}
                </Button>
              )
            })}
            <div
              className="pointer-events-none absolute top-0 bottom-0 w-px bg-warning"
              style={{
                left: `${
                  timeline.durationMs > 0
                    ? Math.min(
                        100,
                        (programPlayhead / timeline.durationMs) * 100
                      )
                    : 0
                }%`
              }}
            />
          </div>

          {playbackScope === 'program' ? (
            <div className="mt-2 flex h-[82px] items-center justify-center rounded-md border border-dashed border-border text-[10px] text-fg-subtle">
              {t('timeline.programPlaying')}
            </div>
          ) : (
            <div
              className="relative mt-2 h-[82px] rounded-md border border-border [background:repeating-linear-gradient(to_right,transparent_0,transparent_calc(25%_-_1px),var(--border)_calc(25%_-_1px),var(--border)_25%),var(--surface-raised)]"
            >
              {track.map((key, index) => (
                <Button
                  key={`${key.timeMs}-${index}`}
                  type="button"
                  variant="ghost"
                  size="none"
                  className={`absolute top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 !rounded-full border-2 border-surface p-0 shadow-[0_0_0_1px_var(--border-strong)] ${
                    index === selectedKeyframeIndex
                      ? '!bg-accent !shadow-[0_0_0_2px_var(--border-strong)] hover:!bg-accent'
                      : 'bg-fg-subtle hover:!bg-fg'
                  }`}
                  style={{
                    left: `${(key.timeMs / duration) * 100}%`
                  }}
                  title={`${formatTime(key.timeMs)} · FOV ${key.fov}`}
                  onPointerDown={(event) => startDrag(event, index, key.timeMs)}
                  onClick={(event) => {
                    event.stopPropagation()
                    if (dragIndex === null) {
                      useStageStore.setState({
                        selectedKeyframeIndex: index
                      })
                      seek(key.timeMs)
                    }
                  }}
                />
              ))}
              <div
                className="pointer-events-none absolute top-0 bottom-0 w-px bg-warning"
                style={{
                  left: `${Math.min(100, (playbackMs / duration) * 100)}%`
                }}
              />
            </div>
          )}

          {playbackScope === 'shot' &&
          shot &&
          (shot.actionTracks?.length ?? 0) > 0 ? (
            <div className="mt-1.5 flex flex-col gap-1">
              {(shot.actionTracks ?? []).map((actionTrack) => {
                const objectName =
                  doc?.objects.find(
                    (object) => object.id === actionTrack.objectId
                  )?.name ?? actionTrack.objectId
                return (
                  <div
                    key={actionTrack.objectId}
                    className="relative h-[28px] overflow-hidden rounded-md border border-border bg-surface-raised"
                  >
                    <span className="pointer-events-none absolute top-1/2 left-1.5 max-w-[45%] -translate-y-1/2 overflow-hidden text-ellipsis whitespace-nowrap text-[9px] text-fg-subtle">
                      {objectName}
                    </span>
                    {[...actionTrack.keys]
                      .sort((a, b) => a.timeMs - b.timeMs)
                      .map((key, index) => (
                        <Button
                          key={`${key.timeMs}-${index}`}
                          type="button"
                          variant="ghost"
                          size="none"
                          className={`absolute top-1/2 -translate-x-1/2 -translate-y-1/2 !rounded-full border-2 border-surface p-0 shadow-[0_0_0_1px_var(--border-strong)] ${
                            actionDrag?.objectId === actionTrack.objectId &&
                            actionDrag.index === index
                              ? '!bg-accent hover:!bg-accent'
                              : 'bg-fg-subtle hover:!bg-fg'
                          }`}
                          style={{
                            left: `${Math.min(100, (key.timeMs / duration) * 100)}%`,
                            width: 12,
                            height: 12
                          }}
                          title={`${objectName} · ${formatTime(key.timeMs)}${
                            key.pose ? ` · ${key.pose}` : ''
                          }`}
                          onPointerDown={(event) =>
                            startActionDrag(
                              event,
                              actionTrack.objectId,
                              index,
                              key.timeMs
                            )
                          }
                          onClick={(event) => {
                            event.stopPropagation()
                            if (actionDrag === null) {
                              useStageStore
                                .getState()
                                .selectObject(actionTrack.objectId)
                              seek(key.timeMs)
                            }
                          }}
                        />
                      ))}
                  </div>
                )
              })}
            </div>
          ) : null}

          {!shot ? (
            <div className="pointer-events-none absolute top-[58%] left-1/2 -translate-x-1/2 -translate-y-1/2 text-[10px] whitespace-nowrap text-fg-subtle">
              {t('timeline.selectShotHint')}
            </div>
          ) : playbackScope === 'shot' && track.length === 0 ? (
            <div className="pointer-events-none absolute top-[58%] left-1/2 -translate-x-1/2 -translate-y-1/2 text-[10px] whitespace-nowrap text-fg-subtle">
              {t('timeline.captureHint')}
            </div>
          ) : null}
        </div>
      </div>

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
              onClick={() => setDialogueOpen(false)}
            >
              {t('timeline.cancel')}
            </Button>
            <Button type="button" onClick={handleDialogueCoverage}>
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
    </section>
  )
}
