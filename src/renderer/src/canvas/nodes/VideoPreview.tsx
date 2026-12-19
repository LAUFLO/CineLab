import { useEffect, useId, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useViewportStore } from '@xyflow/react'
import { Icon } from '../../components/Icon'
import { Button } from '../../components/ui'
import { acquireVideoPlayback, releaseVideoPlayback } from './playbackBudget'
import { VideoPlayer, type VideoPlayerHandle } from './VideoPlayer'

interface VideoPreviewProps {
  src: string | null
  path?: string | null
  fps?: number
  /** 节点逻辑宽度，用于按缩放比例判断是否缩得太小 */
  nodeWidth?: number
  /** 带 alpha 的视频（抠像结果）：封面直接挂 video，避免 ffmpeg 抽帧丢失透明度 */
  alpha?: boolean
  /** 成片/封面兜底（剪辑室节点用） */
  poster?: string | null
  onTimeChange?: (time: number) => void
  onDurationChange?: (duration: number) => void
  /** 封面加载后上报真实画幅，用于校准节点尺寸。 */
  onMediaSize?: (width: number, height: number) => void
}

const PLAY_BUTTON_CLASS =
  'nodrag nopan !absolute top-1/2 left-1/2 !rounded-pill !border !border-[var(--media-control-border)] !bg-[var(--media-control-bg)] !text-media-text shadow-float backdrop-blur-[10px] hover:!bg-[color-mix(in_srgb,var(--media-control-bg)_75%,var(--media-text))] hover:!text-media-text'

/** 播放按钮按屏幕像素显示，不随画布缩小而变得不可辨认 */
const PLAY_BUTTON_TRANSFORM =
  'translate(-50%, -50%) scale(var(--canvas-zoom-inverse, 1))'

/**
 * 画布视频节点的默认封面 + 点击播放包装。
 * 默认只渲染封面图，不挂载 <video>；点击播放后才挂载 VideoPlayer。
 * 缩得太小或离开视口时回退到封面并释放播放名额。
 */
export function VideoPreview({
  src,
  path,
  fps,
  nodeWidth = 480,
  alpha = false,
  poster,
  onTimeChange,
  onDurationChange,
  onMediaSize
}: VideoPreviewProps) {
  const { t } = useTranslation('canvas-overlays')
  // 只订阅缩放值；平移时不要重渲染每个视频封面。
  const zoom = useViewportStore((state) => state.transform[2])
  const id = useId()
  const playerRef = useRef<VideoPlayerHandle>(null)
  const [active, setActive] = useState(false)
  const [playing, setPlaying] = useState(false)
  const [thumb, setThumb] = useState<string | null>(poster ?? null)
  const [thumbFailed, setThumbFailed] = useState(false)

  const screenWidth = nodeWidth * zoom
  // 缩小后仍保留播放按钮，让用户知道这是视频；只有点击才挂载播放器
  const buttonSize =
    screenWidth >= 320
      ? 46
      : screenWidth >= 160
        ? 34
        : screenWidth >= 80
          ? 26
          : 18
  const iconSize =
    buttonSize >= 46 ? 18 : buttonSize >= 34 ? 14 : buttonSize >= 26 ? 11 : 8
  const showPlayButton = !active && Boolean(src)

  // 封面图：成片优先，其次 ffmpeg 抽首帧
  useEffect(() => {
    setThumbFailed(false)
    if (poster) {
      setThumb(poster)
      return
    }
    if (!path || alpha) {
      setThumb(null)
      return
    }

    let alive = true
    void window.api.media
      .thumbnail(path, 0, 'video')
      .then((url) => {
        if (alive) setThumb(url)
      })
      .catch(() => {
        if (alive) setThumb(null)
      })

    return () => {
      alive = false
    }
  }, [alpha, poster, path])

  // 卸载：释放名额
  useEffect(() => {
    return () => releaseVideoPlayback(id)
  }, [id])

  // 挂载 VideoPlayer 后开始播放
  useEffect(() => {
    if (!active) return
    const timer = window.setTimeout(() => playerRef.current?.play(), 0)
    return () => window.clearTimeout(timer)
  }, [active])

  // 源变化或进入低缩放：回封面
  useEffect(() => {
    setActive(false)
    setPlaying(false)
    releaseVideoPlayback(id)
  }, [src, id])

  const start = (): void => {
    if (!src) return
    setActive(true)
  }

  const handlePlay = (): void => {
    setPlaying(true)
    acquireVideoPlayback(id, () => playerRef.current?.pause())
  }

  const handlePause = (): void => {
    setPlaying(false)
    releaseVideoPlayback(id)
  }

  const handleEnded = (): void => {
    setPlaying(false)
    releaseVideoPlayback(id)
    setActive(false)
  }

  return (
    <div className="transparent-checker relative h-full w-full min-h-0 min-w-0 overflow-hidden">
      {active && src ? (
        <VideoPlayer
          ref={playerRef}
          src={src}
          path={path}
          fps={fps}
          poster={thumb}
          onTimeChange={onTimeChange}
          onDurationChange={onDurationChange}
          onPlay={handlePlay}
          onPause={handlePause}
          onEnded={handleEnded}
        />
      ) : alpha && src ? (
        <video
          src={src}
          muted
          playsInline
          preload="auto"
          className="h-full w-full object-contain"
          onLoadedData={(event) =>
            onMediaSize?.(
              event.currentTarget.videoWidth,
              event.currentTarget.videoHeight
            )
          }
        />
      ) : thumb && !thumbFailed ? (
        <img
          src={thumb}
          alt=""
          className="h-full w-full object-contain"
          loading="lazy"
          decoding="async"
          onLoad={(event) =>
            onMediaSize?.(
              event.currentTarget.naturalWidth,
              event.currentTarget.naturalHeight
            )
          }
          onError={() => setThumbFailed(true)}
        />
      ) : (
        <div className="flex h-full w-full items-center justify-center text-fg-subtle">
          <Icon name="film" size={30} />
        </div>
      )}

      {showPlayButton ? (
        <Button
          type="button"
          variant="ghost"
          size="none"
          className={PLAY_BUTTON_CLASS}
          style={{
            width: buttonSize,
            height: buttonSize,
            transform: PLAY_BUTTON_TRANSFORM
          }}
          onClick={start}
          title={t('videoPreview.play')}
        >
          <Icon name="play" size={iconSize} />
        </Button>
      ) : null}

      {active && playing ? (
        <Button
          type="button"
          variant="ghost"
          size="none"
          className={`${PLAY_BUTTON_CLASS} cm-mobile-always-visible opacity-0 transition-opacity hover:opacity-100`}
          style={{
            width: Math.max(24, buttonSize - 10),
            height: Math.max(24, buttonSize - 10),
            transform: PLAY_BUTTON_TRANSFORM
          }}
          onClick={() => {
            playerRef.current?.pause()
            setActive(false)
          }}
          title={t('videoPreview.close')}
        >
          <Icon name="close" size={14} />
        </Button>
      ) : null}
    </div>
  )
}
