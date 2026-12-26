import {
  useEffect,
  useMemo,
  useState,
  type PointerEvent as ReactPointerEvent
} from 'react'
import { useTranslation } from 'react-i18next'
import { buildProgramTimeline } from '@shared/stage-program'
import type { StageProgramEntry } from '@shared/stage-schema'
import { Icon } from '../../components/Icon'
import { Button, IconButton, Input } from '../../components/ui'
import { addShotToProgram } from '../stage-list-actions'
import { useStageStore } from '../stageStore'
import { MobileStageShotTrack } from './MobileStageShotTrack'
import { formatStageTime, stageProgramEntries } from './mobile-stage-utils'

function commitProgram(entries: StageProgramEntry[]): void {
  useStageStore.getState().applyCommands([
    { type: 'setProgram', program: { version: 1, entries } }
  ])
}

/**
 * 移动端镜头时间线：成片顺序、成片时间条、镜头关键帧轨、动作轨与当前镜头操作。
 * 复用 stageStore 全部命令与 shared 时间线求解，逻辑对照桌面 StageTimeline。
 */
export function MobileStageTimeline() {
  const { t } = useTranslation('stage')
  const doc = useStageStore((state) => state.doc)
  const selectedShotId = useStageStore((state) => state.selectedShotId)
  const selectedKeyframeIndex = useStageStore(
    (state) => state.selectedKeyframeIndex
  )
  const selectedObjectId = useStageStore((state) => state.selectedObjectId)
  const playbackMs = useStageStore((state) => state.playbackMs)
  const playing = useStageStore((state) => state.playing)
  const selectShot = useStageStore((state) => state.selectShot)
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
  const pause = useStageStore((state) => state.pause)
  const setPlaybackScope = useStageStore((state) => state.setPlaybackScope)

  const [dragIndex, setDragIndex] = useState<number | null>(null)
  const [actionDrag, setActionDrag] = useState<{
    objectId: string
    index: number
  } | null>(null)

  const shot = doc?.shots.find((item) => item.id === selectedShotId)
  const duration = shot?.durationMs ?? 5000
  const track = shot?.cameraTrack ?? []

  const timeline = useMemo(
    () =>
      doc ? buildProgramTimeline(doc) : { segments: [], durationMs: 0 },
    [doc]
  )
  const entries = useMemo(() => (doc ? stageProgramEntries(doc) : []), [doc])
  const library = useMemo(() => {
    if (!doc) return []
    const used = new Set(entries.map((entry) => entry.shotId))
    return doc.shots.filter((item) => !used.has(item.id))
  }, [doc, entries])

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
    addShotToProgram(shotId)
  }

  const captureCameraKeyframe = (): void => {
    if (!shot) return
    if (playing) {
      pause()
      window.setTimeout(() => captureKeyframe(), 60)
      return
    }
    captureKeyframe()
  }

  const seekShotRatio = (clientX: number, rect: DOMRect): void => {
    if (rect.width <= 0 || !shot) return
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width))
    const state = useStageStore.getState()
    if (state.playing) state.pause()
    state.setPlaybackScope('shot')
    state.seek(ratio * shot.durationMs)
  }

  const startCameraDrag = (
    event: ReactPointerEvent,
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
      const ratio = Math.min(
        1,
        Math.max(0, (moveEvent.clientX - rect.left) / rect.width)
      )
      const state = useStageStore.getState()
      const currentDoc = state.doc
      const shotId = state.selectedShotId
      if (!currentDoc || !shotId) return
      const currentShot = currentDoc.shots.find((item) => item.id === shotId)
      if (!currentShot) return
      const nextTrack = (currentShot.cameraTrack ?? []).map((key, i) =>
        i === index
          ? { ...key, timeMs: Math.round(ratio * currentShot.durationMs) }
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
      window.removeEventListener('pointercancel', up)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
  }

  const startActionDrag = (
    event: ReactPointerEvent,
    objectId: string,
    index: number,
    keyTimeMs: number
  ): void => {
    event.stopPropagation()
    const target = event.currentTarget as HTMLElement
    const trackEl = target.parentElement
    if (!trackEl || !shot) return
    setActionDrag({ objectId, index })
    useStageStore.getState().selectObject(objectId)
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
      setActionDrag(null)
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
  }

  return (
    <div className="flex flex-col gap-2.5">
      <section className="flex flex-col gap-2 rounded-card bg-surface-hover p-2">
        <div className="flex min-w-0 items-center gap-1.5">
          <span className="shrink-0 text-[11px] font-medium text-fg-subtle">
            {t('mobile.currentShot')}
          </span>
          <span className="min-w-0 flex-1 truncate text-[12px] font-semibold">
            {shot ? shot.name ?? shot.id : t('timeline.none')}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <span className="shrink-0 text-[11px] text-fg-subtle">
            {t('timeline.duration')}
          </span>
          <Input
            size="sm"
            className="!w-20 text-right font-mono text-xs"
            aria-label={t('timeline.duration')}
            value={durationDraft}
            inputMode="decimal"
            disabled={!shot}
            onChange={(event) => setDurationDraft(event.target.value)}
            onBlur={(event) => commitDuration(event.currentTarget.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') event.currentTarget.blur()
            }}
          />
          <span className="text-[10px] text-fg-subtle">
            {t('timeline.seconds')}
          </span>
        </div>

        <div className="flex flex-col gap-1.5">
          <div className="flex items-center gap-1.5">
            <span className="text-[11px] font-medium text-fg-subtle">
              {t('mobile.keyframes')}
            </span>
            <span className="min-w-0 flex-1" />
            <IconButton
              variant="ghost"
              size="sm"
              label={t('timeline.removeKeyframe')}
              title={t('timeline.removeKeyframe')}
              disabled={selectedKeyframeIndex === null}
              onClick={() => removeKeyframe(selectedKeyframeIndex ?? -1)}
            >
              <Icon name="trash" size={14} />
            </IconButton>
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              className="min-w-0 !px-2"
              disabled={!shot}
              onClick={captureCameraKeyframe}
            >
              <Icon name="keyframe" size={14} />
              <span className="truncate">{t('timeline.captureKeyframe')}</span>
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              className="min-w-0 !px-2"
              disabled={!shot || !selectedObjectId}
              title={t('timeline.captureActionTitle')}
              onClick={() => captureActionKeyframe()}
            >
              <Icon name="pose" size={14} />
              <span className="truncate">
                {t('timeline.captureActionKeyframe')}
              </span>
            </Button>
          </div>
          {shot && track.length === 0 ? (
            <span className="text-[10px] leading-relaxed text-fg-subtle">
              {t('timeline.captureHint')}
            </span>
          ) : null}
        </div>
      </section>

      <section className="flex flex-col gap-1.5">
        <div className="flex items-center gap-1.5">
          <span className="text-[10px] font-medium text-fg-subtle">
            {t('mobile.programOrder')}
          </span>
          <span className="text-[10px] text-fg-subtle">{entries.length}</span>
        </div>
        <div className="flex flex-col gap-1">
          {entries.length > 0 ? (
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
                  className={`flex items-center gap-1 rounded-md px-1.5 py-1 ${
                    item.id === selectedShotId
                      ? 'bg-[var(--ctl-selected-bg)] text-accent'
                      : 'bg-surface-hover text-fg'
                  }`}
                >
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="min-w-0 flex-1 !justify-start !gap-1.5 !px-1.5"
                    onClick={() => {
                      selectShot(item.id)
                    }}
                  >
                    <span className="w-4 shrink-0 text-right font-mono text-[10px] text-fg-subtle">
                      {index + 1}
                    </span>
                    <Icon name="film" size={12} />
                    <span className="min-w-0 flex-1 truncate text-left text-[11px]">
                      {item.name ?? item.id}
                    </span>
                    <small className="shrink-0 text-[10px] text-fg-subtle">
                      {formatStageTime(segment?.startMs ?? 0)}
                    </small>
                    {entry.front ? (
                      <small className="shrink-0 text-[10px] text-warning">
                        F{entry.front}
                      </small>
                    ) : null}
                  </Button>
                  <IconButton
                    variant="ghost"
                    size="sm"
                    label={t('timeline.moveUp')}
                    title={t('timeline.moveUp')}
                    disabled={index === 0}
                    onClick={() => moveEntry(index, -1)}
                  >
                    <Icon name="arrow-up" size={13} />
                  </IconButton>
                  <IconButton
                    variant="ghost"
                    size="sm"
                    label={t('timeline.moveDown')}
                    title={t('timeline.moveDown')}
                    disabled={index === entries.length - 1}
                    onClick={() => moveEntry(index, 1)}
                  >
                    <Icon name="arrow-down" size={13} />
                  </IconButton>
                  <IconButton
                    variant="ghost"
                    size="sm"
                    label={t('timeline.removeFromProgram')}
                    title={t('timeline.removeFromProgram')}
                    onClick={() => removeEntry(index)}
                  >
                    <Icon name="close" size={13} />
                  </IconButton>
                </div>
              )
            })
          ) : (
            <span className="px-1 text-[10px] leading-relaxed text-fg-subtle">
              {t('timeline.programEmpty')}
            </span>
          )}
        </div>
      </section>

      <MobileStageShotTrack />

      {library.length > 0 ? (
        <div className="flex flex-wrap items-center gap-1">
          <span className="text-[10px] text-fg-subtle">
            {t('timeline.library', { count: library.length })}
          </span>
          {library.map((item) => (
            <Button
              key={item.id}
              type="button"
              variant="secondary"
              size="xs"
              className="!px-2"
              title={t('timeline.addToProgram')}
              onClick={() => addEntry(item.id)}
            >
              <Icon name="plus" size={11} />
              <span className="max-w-[110px] truncate">
                {item.name ?? item.id}
              </span>
            </Button>
          ))}
        </div>
      ) : null}

      <section className="flex flex-col gap-1.5">
        <span className="text-[10px] font-medium text-fg-subtle">
          {t('mobile.cameraTrack')}
        </span>
        <div
          className="relative h-14 touch-none rounded-md border border-border"
          style={{
            background:
              'repeating-linear-gradient(to right, transparent 0, transparent calc(25% - 1px), var(--border) calc(25% - 1px), var(--border) 25%), var(--surface-raised)'
          }}
          onPointerDown={(event) => {
            const rect = event.currentTarget.getBoundingClientRect()
            seekShotRatio(event.clientX, rect)
          }}
        >
          {track.map((key, index) => {
            const activeDot = index === selectedKeyframeIndex || dragIndex === index
            return (
              <Button
                key={`${key.timeMs}-${index}`}
                unstyled
                type="button"
                className={`absolute top-1/2 -translate-x-1/2 -translate-y-1/2 touch-none rounded-full border-2 border-surface shadow-[0_0_0_1px_var(--border-strong)] ${
                  activeDot
                    ? 'bg-accent shadow-[0_0_0_2px_var(--border-strong)]'
                    : 'bg-fg-subtle'
                }`}
                style={{
                  left: `${(key.timeMs / duration) * 100}%`,
                  width: 18,
                  height: 18,
                  zIndex: 2
                }}
                title={`${formatStageTime(key.timeMs)} · FOV ${key.fov}`}
                aria-label={`${formatStageTime(key.timeMs)} · FOV ${key.fov}`}
                onPointerDown={(event) =>
                  startCameraDrag(event, index, key.timeMs)
                }
              />
            )
          })}
          <div
            className="pointer-events-none absolute top-0 bottom-0 w-px bg-warning"
            style={{
              left: `${Math.min(100, (playbackMs / duration) * 100)}%`
            }}
          />
          {!shot ? (
            <span className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 text-[10px] whitespace-nowrap text-fg-subtle">
              {t('timeline.selectShotHint')}
            </span>
          ) : track.length === 0 ? (
            <span className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 text-[10px] whitespace-nowrap text-fg-subtle">
              {t('timeline.captureHint')}
            </span>
          ) : null}
        </div>
        <span className="text-[9px] leading-relaxed text-fg-subtle">
          {t('mobile.timelineHint')}
        </span>
      </section>

      {shot && (shot.actionTracks?.length ?? 0) > 0 ? (
        <section className="flex flex-col gap-1.5">
          <span className="text-[10px] font-medium text-fg-subtle">
            {t('mobile.actionTrack')}
          </span>
          {(shot.actionTracks ?? []).map((actionTrack) => {
            const objectName =
              doc?.objects.find((object) => object.id === actionTrack.objectId)
                ?.name ?? actionTrack.objectId
            return (
              <div
                key={actionTrack.objectId}
                className="relative h-9 touch-none rounded-md border border-border bg-surface-raised"
              >
                <span className="pointer-events-none absolute top-1/2 left-1.5 z-[1] max-w-[40%] -translate-y-1/2 truncate text-[9px] text-fg-subtle">
                  {objectName}
                </span>
                {[...actionTrack.keys]
                  .sort((a, b) => a.timeMs - b.timeMs)
                  .map((key, index) => (
                    <Button
                      key={`${key.timeMs}-${index}`}
                      unstyled
                      type="button"
                      className={`absolute top-1/2 -translate-x-1/2 -translate-y-1/2 touch-none rounded-full border-2 border-surface shadow-[0_0_0_1px_var(--border-strong)] ${
                        actionDrag?.objectId === actionTrack.objectId &&
                        actionDrag.index === index
                          ? 'bg-accent'
                          : 'bg-fg-subtle'
                      }`}
                      style={{
                        left: `${Math.min(100, (key.timeMs / duration) * 100)}%`,
                        width: 18,
                        height: 18,
                        zIndex: 2
                      }}
                      title={`${objectName} · ${formatStageTime(key.timeMs)}${
                        key.pose ? ` · ${key.pose}` : ''
                      }`}
                      aria-label={`${objectName} · ${formatStageTime(key.timeMs)}`}
                      onPointerDown={(event) =>
                        startActionDrag(event, actionTrack.objectId, index, key.timeMs)
                      }
                    />
                  ))}
              </div>
            )
          })}
        </section>
      ) : null}
    </div>
  )
}
