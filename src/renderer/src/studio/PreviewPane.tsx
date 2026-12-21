import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { docDurationMs, formatTimecode } from '@shared/timeline-layout'
import { useTimelineStore } from '../stores/timeline'
import { PreviewStage } from './PreviewStage'
import { Button } from '../components/ui'
import { Icon } from '../components/Icon'
import { MEDIA_BTN_CLASS } from '../canvas/nodes/VideoPlayer'

function TimecodeDisplay({ totalMs }: { totalMs: number }) {
  const playheadMs = useTimelineStore((state) => state.playheadMs)
  return (
    <span className="ml-1 tabular-nums text-xs text-fg">
      {formatTimecode(playheadMs)}{' '}
      <span className="text-fg-subtle">/ {formatTimecode(totalMs)}</span>
    </span>
  )
}

export function PreviewPane() {
  const { t } = useTranslation('studio')
  const doc = useTimelineStore((state) => state.doc)
  const playing = useTimelineStore((state) => state.playing)
  const togglePlay = useTimelineStore((state) => state.togglePlay)
  const pause = useTimelineStore((state) => state.pause)
  const setPlayhead = useTimelineStore((state) => state.setPlayhead)
  const [muted, setMuted] = useState(false)
  const totalMs = doc ? docDurationMs(doc) : 0
  const ratio = doc ? doc.video.width / doc.video.height : 16 / 9

  const toggle = (): void => {
    const state = useTimelineStore.getState()
    if (!playing && totalMs > 0 && state.playheadMs >= totalMs - 1) setPlayhead(0)
    togglePlay()
  }

  return (
    <section className="flex min-h-0 min-w-0 flex-col gap-2 overflow-hidden rounded-card border border-border bg-surface p-2.5 [grid-area:preview]">
      <div className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden rounded-card [container-type:size]">
        <div
          className="relative overflow-hidden rounded-card bg-media-bg"
          style={{
            width: `min(100cqw, calc(100cqh * ${ratio}))`,
            aspectRatio: String(ratio)
          }}
        >
          <PreviewStage muted={muted} />
        </div>
        {doc && doc.clips.length === 0 ? (
          <div
            className="pointer-events-none absolute left-1/2 top-1/2 flex -translate-x-1/2 -translate-y-1/2 flex-col items-center justify-center gap-1.5 rounded-card border border-dashed border-border-strong text-[13px] text-fg-subtle"
            style={{
              width: `min(100cqw, calc(100cqh * ${ratio}))`,
              aspectRatio: String(ratio)
            }}
          >
            <span>{t('preview.emptyTitle')}</span>
            <small className="text-[11px] text-fg-subtle opacity-70">
              {t('preview.emptyHint')}
            </small>
          </div>
        ) : null}
      </div>

      <div className="flex h-[38px] shrink-0 items-center gap-1.5 px-1">
        <Button
          type="button"
          variant="ghost"
          size="none"
          className={MEDIA_BTN_CLASS}
          onClick={() => {
            pause()
            setPlayhead(0)
          }}
          title={t('preview.backToStart')}
        >
          <Icon name="step-back" size={14} />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="none"
          className={MEDIA_BTN_CLASS}
          onClick={toggle}
          title={playing ? t('preview.pause') : t('preview.play')}
        >
          <Icon name={playing ? 'pause' : 'play'} size={14} />
        </Button>
        <TimecodeDisplay totalMs={totalMs} />
        <span className="flex-1" />
        <Button
          type="button"
          variant="ghost"
          size="none"
          className={MEDIA_BTN_CLASS}
          onClick={() => setMuted((current) => !current)}
          title={muted ? t('preview.unmute') : t('preview.mute')}
        >
          <Icon name={muted ? 'volume-mute' : 'volume'} size={15} />
        </Button>
      </div>
    </section>
  )
}
