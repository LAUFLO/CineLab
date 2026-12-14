import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode
} from 'react'
import { useTranslation } from 'react-i18next'
import { Icon } from '../../components/Icon'
import { timeLabel } from './AudioPlayer'
import { Button, Input } from '../../components/ui'
import { usePreferencesStore } from '../../stores/preferences'

interface VideoPlayerProps {
  src: string | null
  path?: string | null
  fps?: number
  /** 视频首帧解码前显示的封面，避免点击播放时闪黑 */
  poster?: string | null
  onTimeChange?: (time: number) => void
  onDurationChange?: (duration: number) => void
  onPlay?: () => void
  onPause?: () => void
  onEnded?: () => void
  /** 视频源加载/解码失败时回调（组件内部也会显示失败态） */
  onError?: () => void
  /** 叠在视频画面上、控制条下方的自定义覆盖层 */
  overlay?: ReactNode
  fit?: 'contain' | 'fill'
  showPlayButton?: boolean
}

export interface VideoPlayerHandle {
  seek: (time: number) => void
  play: () => void
  pause: () => void
  /** 当前播放时间（秒） */
  getTime: () => number
}

export const MEDIA_BTN_CLASS =
  '!h-[26px] !w-[26px] shrink-0 !rounded-pill !bg-[color-mix(in_srgb,var(--media-control-bg)_62%,transparent)] !text-media-text opacity-[0.94] shadow-[0_1px_4px_rgba(0,0,0,0.32)] backdrop-blur-[6px] hover:!bg-[color-mix(in_srgb,var(--media-control-bg)_92%,transparent)] hover:!text-media-text hover:opacity-100 @max-[360px]:!h-[22px] @max-[360px]:!w-[22px]'

const TIME_SHADOW = '[text-shadow:0_1px_3px_rgba(0,0,0,0.55)]'

export const VideoPlayer = forwardRef<VideoPlayerHandle, VideoPlayerProps>(
  function VideoPlayer(
    {
      src,
      path,
      fps,
      poster,
      onTimeChange,
      onDurationChange,
      onPlay,
      onPause,
      onEnded,
      onError,
      overlay,
      fit = 'contain',
      showPlayButton = true
    },
    ref
  ) {
    const { t } = useTranslation('canvas-overlays')
    const videoRef = useRef<HTMLVideoElement>(null)
    const containerRef = useRef<HTMLDivElement>(null)
    const muteVideoPlayback = usePreferencesStore(
      (state) => state.preferences.canvas.muteVideoPlayback
    )
    const [playing, setPlaying] = useState(false)
    const [currentTime, setCurrentTime] = useState(0)
    const [duration, setDuration] = useState(0)
    const [muted, setMuted] = useState(muteVideoPlayback)
    const [fullscreen, setFullscreen] = useState(false)
    const [frameRate, setFrameRate] = useState(fps && fps > 0 ? fps : 24)
    const [loadFailed, setLoadFailed] = useState(false)
    const [retryKey, setRetryKey] = useState(0)

    useEffect(() => {
      if (fps && fps > 0) {
        setFrameRate(fps)
        return
      }
      if (!path) return

      let alive = true
      void window.api.media
        .probe(path)
        .then((info) => {
          if (alive && info.fps && info.fps > 0) setFrameRate(info.fps)
        })
        .catch(() => undefined)

      return () => {
        alive = false
      }
    }, [fps, path])

    useEffect(() => {
      setPlaying(false)
      setCurrentTime(0)
      setDuration(0)
      setLoadFailed(false)
    }, [src])

    // 设置页的默认静音偏好对所有 VideoPlayer 生效；播放器内手动切换只改当前实例。
    useEffect(() => {
      setMuted(muteVideoPlayback)
      if (videoRef.current) videoRef.current.muted = muteVideoPlayback
    }, [muteVideoPlayback])

    useEffect(() => {
      const video = videoRef.current
      if (!video) return

      const onTime = (): void => {
        setCurrentTime(video.currentTime)
        onTimeChange?.(video.currentTime)
      }
      const onMeta = (): void => {
        const nextDuration = Number.isFinite(video.duration)
          ? video.duration
          : 0
        setDuration(nextDuration)
        onDurationChange?.(nextDuration)
        // 只加载 metadata 时部分编码不会绘制首帧，轻推一下让视频节点显示画面
        if (video.currentTime === 0 && nextDuration > 0) {
          try {
            video.currentTime = Math.min(0.001, nextDuration)
          } catch {
            // 某些源不支持 seek 时保持黑帧，不影响播放
          }
        }
      }
      const handlePlay = (): void => {
        setPlaying(true)
        onPlay?.()
      }
      const handlePause = (): void => {
        setPlaying(false)
        onPause?.()
      }
      const handleEnded = (): void => {
        setPlaying(false)
        onEnded?.()
      }
      const onVolume = (): void => setMuted(video.muted)

      video.addEventListener('timeupdate', onTime)
      video.addEventListener('loadedmetadata', onMeta)
      video.addEventListener('durationchange', onMeta)
      video.addEventListener('play', handlePlay)
      video.addEventListener('pause', handlePause)
      video.addEventListener('ended', handleEnded)
      video.addEventListener('volumechange', onVolume)

      return () => {
        video.removeEventListener('timeupdate', onTime)
        video.removeEventListener('loadedmetadata', onMeta)
        video.removeEventListener('durationchange', onMeta)
        video.removeEventListener('play', handlePlay)
        video.removeEventListener('pause', handlePause)
        video.removeEventListener('ended', handleEnded)
        video.removeEventListener('volumechange', onVolume)
      }
    }, [src, retryKey, onTimeChange, onDurationChange, onPlay, onPause, onEnded])

    // 卸载时暂停播放。不要在清理阶段同步 removeAttribute('src')：
    // React StrictMode 在开发环境会执行一次 mount → cleanup → mount，
    // 同步清空会把刚刚挂载的新实例 src 也删掉，导致视频黑屏、时长为 0。
    // 真正卸载时 React 会移除 <video> 元素，解码器随之释放。
    useEffect(() => {
      const video = videoRef.current
      return () => {
        video?.pause()
      }
    }, [])

    useEffect(() => {
      const onChange = (): void => {
        setFullscreen(document.fullscreenElement === containerRef.current)
      }
      document.addEventListener('fullscreenchange', onChange)
      return () => document.removeEventListener('fullscreenchange', onChange)
    }, [])

    const handleLoadError = (): void => {
      setLoadFailed(true)
      onError?.()
    }

    const retryLoad = (): void => {
      setLoadFailed(false)
      setRetryKey((key) => key + 1)
    }

    const toggle = (): void => {
      const video = videoRef.current
      if (!video || !src) return
      if (video.paused) void video.play().catch(() => undefined)
      else video.pause()
    }

    const stepFrame = (direction: -1 | 1): void => {
      const video = videoRef.current
      if (!video || !src) return
      video.pause()
      const next = Math.min(
        Number.isFinite(video.duration) ? video.duration : currentTime,
        Math.max(0, video.currentTime + direction / frameRate)
      )
      video.currentTime = next
      setCurrentTime(next)
    }

    const seek = (value: number): void => {
      const video = videoRef.current
      if (!video || !src) return
      video.currentTime = value
      setCurrentTime(value)
    }

    const toggleMute = (): void => {
      const video = videoRef.current
      if (!video) return
      video.muted = !video.muted
      setMuted(video.muted)
    }

    const toggleFullscreen = (): void => {
      if (document.fullscreenElement) {
        void document.exitFullscreen()
      } else {
        void containerRef.current?.requestFullscreen()
      }
    }

    useImperativeHandle(ref, () => ({
      seek: (time: number) => {
        seek(Math.max(0, Math.min(time, duration || time)))
        onTimeChange?.(time)
      },
      play: () => {
        void videoRef.current?.play().catch(() => undefined)
      },
      pause: () => videoRef.current?.pause(),
      getTime: () => currentTime
    }))

    const progress = duration > 0 ? Math.min(1, currentTime / duration) : 0
    const progressStyle = {
      '--video-progress': `${progress * 100}%`
    } as CSSProperties

    return (
      <div
        ref={containerRef}
        className={`video-node transparent-checker relative h-full w-full min-h-0 min-w-0 overflow-hidden @container [&:fullscreen]:h-screen [&:fullscreen]:w-screen`}
      >
        <video
          key={retryKey}
          ref={videoRef}
          src={src ?? undefined}
          poster={poster ?? undefined}
          preload="metadata"
          playsInline
          muted={muted}
          className={`block h-full w-full ${fit === 'fill' ? 'object-fill' : 'object-contain'}`}
          onClick={toggle}
          onError={handleLoadError}
        />

        {overlay}

        {loadFailed && src ? (
          <div className="nodrag nopan absolute inset-0 z-[4] flex items-center justify-center">
            <div className="flex max-w-[calc(100%-24px)] flex-col items-center gap-2 rounded-card border border-[var(--media-control-border)] bg-[var(--media-control-bg)] px-3.5 py-2.5 text-center text-media-text shadow-float backdrop-blur-[10px]">
              <span className="text-xs">{t('player.loadFailed')}</span>
              <Button
                type="button"
                variant="ghost"
                size="none"
                className="nodrag nopan !h-[26px] shrink-0 !rounded-pill !border !border-[var(--media-control-border)] !bg-[var(--media-control-bg)] !px-2.5 !text-[11px] !font-normal !text-media-text hover:!bg-[color-mix(in_srgb,var(--media-control-bg)_75%,var(--media-text))] hover:!text-media-text"
                onClick={(event) => {
                  event.stopPropagation()
                  retryLoad()
                }}
              >
                <Icon name="refresh" size={13} />
                <span className="ml-1">{t('player.retry')}</span>
              </Button>
            </div>
          </div>
        ) : null}

        {!playing && !loadFailed && src && showPlayButton ? (
          <Button
            type="button"
            variant="ghost"
            size="none"
            className="nodrag nopan !absolute top-1/2 left-1/2 !h-[46px] !w-[46px] -translate-x-1/2 -translate-y-1/2 !rounded-pill !border !border-[var(--media-control-border)] !bg-[var(--media-control-bg)] !text-media-text shadow-float backdrop-blur-[10px] hover:!bg-[color-mix(in_srgb,var(--media-control-bg)_75%,var(--media-text))] hover:!text-media-text"
            onClick={toggle}
            title={t('player.play')}
          >
            <Icon name="play" size={18} />
          </Button>
        ) : null}

        <div className="nodrag nopan absolute inset-x-2 bottom-2 flex flex-col gap-1.5">
          <Input
            type="range"
            className="[&::-webkit-slider-thumb]:h-2.5 [&::-webkit-slider-thumb]:w-2.5 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-media-text !h-[3px] w-full cursor-pointer appearance-none !rounded-pill !border-0 !bg-transparent !bg-[linear-gradient(to_right,var(--media-text)_var(--video-progress),color-mix(in_srgb,var(--media-text)_24%,transparent)_var(--video-progress))] !p-0"
            min={0}
            max={duration || 0}
            step={0.01}
            value={Math.min(currentTime, duration || 0)}
            style={progressStyle}
            onChange={(event) => seek(Number(event.target.value))}
            aria-label={t('player.progress')}
          />

          <div className="flex min-h-7 items-center gap-[5px] text-media-text @max-[360px]:gap-[3px]">
            <Button
              type="button"
              variant="ghost"
              size="none"
              className={MEDIA_BTN_CLASS}
              onClick={toggle}
              title={playing ? t('player.pause') : t('player.play')}
            >
              <Icon name={playing ? 'pause' : 'play'} size={14} />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="none"
              className={MEDIA_BTN_CLASS}
              onClick={() => stepFrame(-1)}
              title={t('player.prevFrame')}
            >
              <Icon name="step-back" size={14} />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="none"
              className={MEDIA_BTN_CLASS}
              onClick={() => stepFrame(1)}
              title={t('player.nextFrame')}
            >
              <Icon name="step-forward" size={14} />
            </Button>

            <span
              className={`ml-1 text-[11px] whitespace-nowrap tabular-nums opacity-[0.94] ${TIME_SHADOW} @max-[360px]:ml-0.5 @max-[360px]:text-[10px] @max-[250px]:hidden`}
            >
              {timeLabel(currentTime, false)} / {timeLabel(duration, false)}
            </span>
            <span
              className={`text-[10px] whitespace-nowrap opacity-70 ${TIME_SHADOW} @max-[360px]:hidden`}
            >
              F {Math.round(currentTime * frameRate)}
            </span>

            <span className="flex-1" />

            <Button
              type="button"
              variant="ghost"
              size="none"
              className={MEDIA_BTN_CLASS}
              onClick={toggleMute}
              title={muted ? t('player.unmute') : t('player.mute')}
            >
              <Icon name={muted ? 'volume-mute' : 'volume'} size={15} />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="none"
              className={MEDIA_BTN_CLASS}
              onClick={toggleFullscreen}
              title={fullscreen ? t('player.exitFullscreen') : t('player.fullscreen')}
            >
              <Icon name="fullscreen" size={14} />
            </Button>
          </div>
        </div>
      </div>
    )
  }
)
