import {
  useEffect,
  useId,
  useRef,
  useState,
  type MouseEvent,
  type PointerEvent
} from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from '../../components/ui'
import {
  acquireAudioPlayback,
  releaseAudioPlayback
} from './playbackBudget'

interface AudioPlayerProps {
  src: string | null
  path?: string | null
  scope?: 'project' | 'global'
  busy?: boolean
  busyProgress?: number | null
  busyLabel?: string
  onCancel?: () => void
  /** 音频源加载/解码失败时回调（组件内部也会显示失败态） */
  onError?: () => void
  /** 截取模式：在波形上拖拽选择区间 */
  selecting?: boolean
  selection?: { start: number; end: number } | null
  onSelect?: (start: number, end: number) => void
}

const WAVE_BARS = 60
const FLAT_BARS = Array.from({ length: WAVE_BARS }, () => 0.06)
const waveformCache = new Map<string, number[]>()

async function decodeWithWebAudio(src: string): Promise<number[]> {
  const response = await fetch(src)
  const buffer = await response.arrayBuffer()
  const context = new AudioContext()

  try {
    const audio = await context.decodeAudioData(buffer.slice(0))
    const channel = audio.getChannelData(0)
    const block = Math.max(1, Math.floor(channel.length / WAVE_BARS))
    const peaks: number[] = []

    for (let index = 0; index < WAVE_BARS; index += 1) {
      const start = index * block
      const end = Math.min(channel.length, start + block)
      let peak = 0
      for (let cursor = start; cursor < end; cursor += 1) {
        const value = Math.abs(channel[cursor])
        if (value > peak) peak = value
      }
      peaks.push(peak)
    }

    const max = Math.max(...peaks, 0.0001)
    return peaks.map((peak) => Math.max(0.06, peak / max))
  } finally {
    void context.close()
  }
}

async function computeWaveform(
  src: string,
  path?: string | null,
  scope?: 'project' | 'global'
): Promise<number[]> {
  const key = path ? `${scope ?? 'project'}:${path}` : src
  const cached = waveformCache.get(key)
  if (cached) return cached

  let values: number[] | null = null

  if (path) {
    try {
      const peaks = await window.api.media.audioPeaks({
        path,
        scope,
        buckets: WAVE_BARS
      })
      if (peaks.length > 0) values = peaks
    } catch {
      // 主进程无法解析时退回 Web Audio
    }
  }

  if (!values) {
    values = await decodeWithWebAudio(src)
  }

  waveformCache.set(key, values)
  return values
}

export function timeLabel(seconds: number, pad = true): string {
  const total = Math.max(0, Math.floor(seconds || 0))
  const minutes = Math.floor(total / 60)
  const rest = total % 60
  return pad
    ? `${String(minutes).padStart(2, '0')}:${String(rest).padStart(2, '0')}`
    : `${minutes}:${String(rest).padStart(2, '0')}`
}

export function AudioPlayer({
  src,
  path,
  scope,
  busy,
  busyProgress,
  busyLabel,
  onCancel,
  onError,
  selecting = false,
  selection,
  onSelect
}: AudioPlayerProps) {
  const { t } = useTranslation('canvas-overlays')
  const audioRef = useRef<HTMLAudioElement>(null)
  const dragStart = useRef<number | null>(null)
  const playbackId = useId()
  const [peaks, setPeaks] = useState<number[]>([])
  const [playing, setPlaying] = useState(false)
  const [currentTime, setCurrentTime] = useState(0)
  const [duration, setDuration] = useState(0)
  const [loadFailed, setLoadFailed] = useState(false)
  const [retryKey, setRetryKey] = useState(0)

  useEffect(() => {
    setPeaks([])
    setPlaying(false)
    setCurrentTime(0)
    setDuration(0)
    setLoadFailed(false)
    if (!src) return

    let alive = true
    void computeWaveform(src, path, scope)
      .then((values) => {
        if (alive) setPeaks(values)
      })
      .catch(() => {
        if (alive) setPeaks([])
      })

    return () => {
      alive = false
    }
  }, [src, path, scope])

  useEffect(() => {
    const audio = audioRef.current
    if (!audio) return

    const onTime = (): void => setCurrentTime(audio.currentTime)
    const onMeta = (): void =>
      setDuration(Number.isFinite(audio.duration) ? audio.duration : 0)
    const onEnded = (): void => {
      setPlaying(false)
      releaseAudioPlayback(playbackId)
    }
    const onPlay = (): void => setPlaying(true)
    const onPause = (): void => {
      setPlaying(false)
      releaseAudioPlayback(playbackId)
    }

    audio.addEventListener('timeupdate', onTime)
    audio.addEventListener('loadedmetadata', onMeta)
    audio.addEventListener('durationchange', onMeta)
    audio.addEventListener('ended', onEnded)
    audio.addEventListener('play', onPlay)
    audio.addEventListener('pause', onPause)

    return () => {
      audio.removeEventListener('timeupdate', onTime)
      audio.removeEventListener('loadedmetadata', onMeta)
      audio.removeEventListener('durationchange', onMeta)
      audio.removeEventListener('ended', onEnded)
      audio.removeEventListener('play', onPlay)
      audio.removeEventListener('pause', onPause)
    }
  }, [src, retryKey, playbackId])

  // 卸载时停止播放并释放出声名额。
  // 同样不要在清理阶段同步清空 src：StrictMode 开发环境会模拟一次
  // mount → cleanup → mount，可能把新实例的音频源删掉。
  useEffect(() => {
    const audio = audioRef.current
    return () => {
      if (!audio) return
      audio.pause()
      releaseAudioPlayback(playbackId)
    }
  }, [playbackId])

  const handleLoadError = (): void => {
    setLoadFailed(true)
    onError?.()
  }

  const retryLoad = (): void => {
    setLoadFailed(false)
    setRetryKey((key) => key + 1)
  }

  const toggle = (): void => {
    const audio = audioRef.current
    if (!audio || busy || !src) return
    if (audio.paused) {
      acquireAudioPlayback(playbackId, () => audio.pause())
      void audio.play()
    } else {
      audio.pause()
    }
  }

  const ratioAt = (
    event: MouseEvent<HTMLDivElement> | PointerEvent<HTMLDivElement>
  ): number => {
    const rect = event.currentTarget.getBoundingClientRect()
    return Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width))
  }

  const seek = (event: MouseEvent<HTMLDivElement>): void => {
    const audio = audioRef.current
    if (!audio || busy || !duration || selecting) return
    audio.currentTime = ratioAt(event) * duration
    setCurrentTime(audio.currentTime)
  }

  const startSelect = (event: PointerEvent<HTMLDivElement>): void => {
    if (!selecting || !duration || !onSelect) return
    event.preventDefault()
    const ratio = ratioAt(event)
    dragStart.current = ratio
    event.currentTarget.setPointerCapture(event.pointerId)
    onSelect(ratio * duration, ratio * duration)
  }

  const moveSelect = (event: PointerEvent<HTMLDivElement>): void => {
    if (dragStart.current === null || !duration || !onSelect) return
    const ratio = ratioAt(event)
    const from = Math.min(dragStart.current, ratio) * duration
    const to = Math.max(dragStart.current, ratio) * duration
    onSelect(from, to)
  }

  const endSelect = (event: PointerEvent<HTMLDivElement>): void => {
    if (dragStart.current === null) return
    dragStart.current = null
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }
  }

  const progress = duration > 0 ? Math.min(1, currentTime / duration) : 0
  const bars = peaks.length > 0 ? peaks : FLAT_BARS
  const selectionStart =
    selection && duration > 0 ? Math.min(1, selection.start / duration) : 0
  const selectionEnd =
    selection && duration > 0 ? Math.min(1, selection.end / duration) : 0
  const hasSelection = selecting && selectionEnd - selectionStart > 0.001

  return (
    <div className="audio-node relative flex h-full w-full min-h-0 flex-col">
      <audio
        key={retryKey}
        ref={audioRef}
        src={src ?? undefined}
        preload="metadata"
        className="hidden"
        onError={handleLoadError}
      />

      <div
        className={`nodrag nopan relative min-h-0 flex-1 touch-none overflow-hidden bg-[color-mix(in_srgb,var(--surface-hover)_88%,transparent)] ${
          selecting ? 'cursor-crosshair' : 'cursor-pointer'
        }`}
        onClick={seek}
        onPointerDown={startSelect}
        onPointerMove={moveSelect}
        onPointerUp={endSelect}
        onPointerCancel={endSelect}
        role="presentation"
      >
        <svg
          className={`pointer-events-none absolute inset-3 fill-fg-subtle ${
            busy ? 'opacity-0' : 'opacity-90'
          }`}
          viewBox={`0 0 ${WAVE_BARS} 100`}
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          {bars.map((peak, index) => {
            const height = Math.max(4, Math.pow(peak, 0.72) * 96)
            return (
              <rect
                key={index}
                x={index + 0.19}
                y={(100 - height) / 2}
                width={0.62}
                height={height}
                rx={0.31}
              />
            )
          })}
        </svg>

        {hasSelection ? (
          <>
            <div
              className="pointer-events-none absolute top-1.5 bottom-1.5 rounded-md bg-[color-mix(in_srgb,var(--text-1)_12%,transparent)]"
              style={{
                left: `${selectionStart * 100}%`,
                width: `${(selectionEnd - selectionStart) * 100}%`
              }}
            />
            <div
              className="pointer-events-none absolute top-1.5 bottom-1.5 -ml-px w-0.5 rounded-pill bg-[color-mix(in_srgb,var(--text-1)_75%,transparent)]"
              style={{ left: `${selectionStart * 100}%` }}
            />
            <div
              className="pointer-events-none absolute top-1.5 bottom-1.5 -ml-px w-0.5 rounded-pill bg-[color-mix(in_srgb,var(--text-1)_75%,transparent)]"
              style={{ left: `${selectionEnd * 100}%` }}
            />
          </>
        ) : null}

        {!busy && duration > 0 ? (
          <div
            className="pointer-events-none absolute top-2.5 bottom-2.5 -ml-px w-0.5 rounded-pill bg-danger shadow-[0_0_0_1px_color-mix(in_srgb,var(--danger)_18%,transparent)]"
            style={{ left: `${progress * 100}%` }}
          />
        ) : null}
      </div>

      {!busy && loadFailed && src ? (
        <div className="pointer-events-none absolute inset-x-2.5 top-1.5 bottom-[42px] flex items-center justify-center">
          <div className="pointer-events-auto flex items-center gap-3 rounded-card border border-border-strong bg-surface-raised px-3.5 py-2 text-xs text-fg">
            <span>{t('audio.loadFailed')}</span>
            <Button
              type="button"
              variant="ghost"
              size="none"
              className="nodrag nopan rounded-md px-0 text-xs !font-normal text-fg-muted hover:!bg-transparent hover:text-fg"
              onClick={(event) => {
                event.stopPropagation()
                retryLoad()
              }}
            >
              {t('audio.retry')}
            </Button>
          </div>
        </div>
      ) : null}

      {busy ? (
        <div className="pointer-events-none absolute inset-x-2.5 top-1.5 bottom-[42px] flex items-center justify-center">
          <div className="pointer-events-auto flex items-center gap-3 rounded-card border border-border-strong bg-surface-raised px-3.5 py-2 text-xs text-fg">
            <span>
              {busyLabel
                ? busyLabel
                : busyProgress !== null && busyProgress !== undefined
                  ? t('audio.separating', { percent: busyProgress })
                  : t('audio.generating')}
            </span>
            <Button
              type="button"
              variant="ghost"
              size="none"
              className="nodrag nopan rounded-md px-0 text-xs !font-normal text-fg-muted hover:!bg-transparent hover:text-fg"
              onClick={(event) => {
                event.stopPropagation()
                onCancel?.()
              }}
            >
              {t('common.cancel')}
            </Button>
          </div>
        </div>
      ) : null}

      <div className="flex h-[34px] shrink-0 items-center justify-between border-t border-divider px-3">
        <span className="min-w-[42px] text-[11px] tabular-nums text-fg-muted">
          {timeLabel(currentTime)}
        </span>
        <Button
          type="button"
          variant="ghost"
          size="none"
          className="nodrag nopan !h-7 !w-7 !rounded-pill !text-fg hover:!bg-surface-hover disabled:!opacity-45"
          onClick={toggle}
          disabled={busy || !src || loadFailed}
          title={playing ? t('audio.pause') : t('audio.play')}
        >
          {playing ? (
            <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
              <path
                d="M7 5h4v14H7zM13 5h4v14h-4z"
                fill="currentColor"
                stroke="none"
              />
            </svg>
          ) : (
            <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
              <path d="M8 5v14l11-7z" fill="currentColor" stroke="none" />
            </svg>
          )}
        </Button>
        <span className="min-w-[42px] text-right text-[11px] tabular-nums text-fg-muted">
          {timeLabel(Math.round(duration || 0))}
        </span>
      </div>
    </div>
  )
}
