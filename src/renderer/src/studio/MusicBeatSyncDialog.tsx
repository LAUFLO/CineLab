import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { buildMusicBeatSyncPlan } from '@shared/timeline-tools'
import type { TransitionIn } from '@shared/timeline-schema'
import { Button, Dialog, Input, Select } from '../components/ui'
import { useTimelineStore } from '../stores/timeline'
import { useUIStore } from '../stores/ui'
import { applyTimelinePlan } from './timeline-plan-runner'

const TRANSITION_OPTIONS: Array<{ value: string; labelKey: 'inspector.transitionNone' | 'inspector.transitionFade' | 'inspector.transitionDipBlack' }> = [
  { value: 'none', labelKey: 'inspector.transitionNone' },
  { value: 'fade', labelKey: 'inspector.transitionFade' },
  { value: 'dip-black', labelKey: 'inspector.transitionDipBlack' }
]

export function MusicBeatSyncDialog({
  open,
  onClose
}: {
  open: boolean
  onClose: () => void
}) {
  const { t } = useTranslation('studio')
  const doc = useTimelineStore((state) => state.doc)
  const selectedIds = useTimelineStore((state) => state.selectedIds)
  const showToast = useUIStore((state) => state.showToast)
  const requestConfirm = useUIStore((state) => state.requestConfirm)
  const [musicClipId, setMusicClipId] = useState('')
  const [trackIds, setTrackIds] = useState<string[]>([])
  const [beatsPerCut, setBeatsPerCut] = useState('1')
  const [transition, setTransition] = useState('fade')
  const [transitionMs, setTransitionMs] = useState('200')
  const [addMarkers, setAddMarkers] = useState(true)
  const [busy, setBusy] = useState(false)

  const musicClips = (doc?.clips ?? []).filter(
    (clip) => clip.kind === 'audio' && clip.media
  )
  const videoTracks = (doc?.tracks ?? []).filter((track) => track.kind === 'video')

  useEffect(() => {
    if (!open || !doc) return
    setMusicClipId((current) => {
      if (current && musicClips.some((clip) => clip.id === current)) return current
      const selected = musicClips.find((clip) => selectedIds.includes(clip.id))
      return selected?.id ?? musicClips[0]?.id ?? ''
    })
    setTrackIds((current) => {
      const valid = current.filter((id) => videoTracks.some((track) => track.id === id))
      if (valid.length > 0) return valid
      const main = videoTracks[videoTracks.length - 1]
      return main ? [main.id] : []
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, doc?.id])

  const toggleTrack = (trackId: string): void => {
    setTrackIds((current) =>
      current.includes(trackId)
        ? current.filter((id) => id !== trackId)
        : [...current, trackId]
    )
  }

  const submit = async (): Promise<void> => {
    if (!doc || busy) return
    const clip = doc.clips.find((item) => item.id === musicClipId)
    if (!clip?.media) {
      showToast(t('musicSync.noMusic'), 'error')
      return
    }
    if (trackIds.length === 0) {
      showToast(t('musicSync.noTarget'), 'error')
      return
    }
    setBusy(true)
    try {
      const result = await window.api.timeline.analyze({
        kind: 'beats',
        path: clip.media.path,
        scope: clip.media.scope,
        sourceStartMs: clip.sourceStartMs,
        durationMs: clip.durationMs,
        speed: clip.speed
      })
      const beatPoints = result.markers.map((marker) => clip.startMs + marker.atMs)
      const durationMs = Math.min(3000, Math.max(100, Number(transitionMs) || 200))
      const transitionIn: TransitionIn | undefined =
        transition === 'none'
          ? undefined
          : { type: transition as TransitionIn['type'], durationMs }
      const plan = buildMusicBeatSyncPlan(doc, {
        beatPointsMs: beatPoints,
        trackIds,
        beatsPerCut: Number(beatsPerCut) || 1,
        transitionIn,
        addMarkers
      })
      if (plan.commands.length === 0) {
        showToast(plan.summary, 'error')
        return
      }
      requestConfirm({
        title: t('musicSync.confirmTitle'),
        message: [plan.summary, ...plan.warnings].join('\n'),
        confirmLabel: t('inspector.apply'),
        onConfirm: () => {
          applyTimelinePlan(plan, { label: t('musicSync.confirmTitle') })
          showToast(plan.summary)
          onClose()
        }
      })
    } catch (error) {
      showToast(error instanceof Error ? error.message : String(error), 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={t('musicSync.title')}
      description={t('musicSync.description')}
      size="md"
      footer={
        <div className="flex items-center justify-end gap-2">
          <Button type="button" variant="secondary" size="sm" onClick={onClose}>
            {t('musicSync.cancel')}
          </Button>
          <Button
            type="button"
            variant="primary"
            size="sm"
            disabled={busy || musicClips.length === 0}
            onClick={() => void submit()}
          >
            {busy ? t('musicSync.analyzing') : t('musicSync.start')}
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-3">
        <label className="flex flex-col gap-1.5">
          <span className="text-xs text-fg-muted">{t('musicSync.musicClip')}</span>
          <Select
            value={musicClipId}
            disabled={busy}
            options={
              musicClips.length > 0
                ? musicClips.map((clip) => ({
                    value: clip.id,
                    label: clip.name || clip.media?.path || clip.id
                  }))
                : [{ value: '', label: t('musicSync.noMusic') }]
            }
            onChange={setMusicClipId}
          />
        </label>
        <div className="flex flex-col gap-1.5">
          <span className="text-xs text-fg-muted">{t('musicSync.targetTracks')}</span>
          <div className="flex flex-wrap gap-2 rounded-card bg-surface-raised p-2.5">
            {videoTracks.map((track) => (
              <label
                key={track.id}
                className="inline-flex items-center gap-1.5 text-xs text-fg-muted"
              >
                <Input
                  type="checkbox"
                  className="!h-[13px] !w-[13px] !rounded-none !border-0 !bg-transparent !p-0 accent-pick-bar"
                  checked={trackIds.includes(track.id)}
                  disabled={busy || track.locked}
                  onChange={() => toggleTrack(track.id)}
                />
                {track.name}
              </label>
            ))}
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <label className="flex flex-col gap-1.5">
            <span className="text-xs text-fg-muted">{t('musicSync.beatsPerCut')}</span>
            <Select
              value={beatsPerCut}
              disabled={busy}
              options={[
                { value: '1', label: '1' },
                { value: '2', label: '2' },
                { value: '4', label: '4' }
              ]}
              onChange={setBeatsPerCut}
            />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="text-xs text-fg-muted">{t('musicSync.transition')}</span>
            <Select
              value={transition}
              disabled={busy}
              options={TRANSITION_OPTIONS.map((item) => ({
                value: item.value,
                label: t(item.labelKey)
              }))}
              onChange={setTransition}
            />
          </label>
        </div>
        {transition !== 'none' ? (
          <label className="flex items-center gap-2">
            <span className="w-20 shrink-0 text-xs text-fg-muted">{t('musicSync.transitionMs')}</span>
            <Input
              type="number"
              min={100}
              max={3000}
              step={50}
              value={transitionMs}
              disabled={busy}
              onChange={(event) => setTransitionMs(event.target.value)}
            />
          </label>
        ) : null}
        <label className="inline-flex items-center gap-2 text-xs text-fg-muted">
          <Input
            type="checkbox"
            className="!h-[13px] !w-[13px] !rounded-none !border-0 !bg-transparent !p-0 accent-pick-bar"
            checked={addMarkers}
            disabled={busy}
            onChange={(event) => setAddMarkers(event.target.checked)}
          />
          {t('musicSync.addMarkers')}
        </label>
      </div>
    </Dialog>
  )
}
