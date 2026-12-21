import { memo, useEffect, useState } from 'react'
import type { TimelineClip } from '@shared/timeline-schema'
import { assetUrl } from '../lib/asset-url'
import { getMediaThumbnail } from '../lib/media-thumb-cache'

const probeCache = new Map<string, Promise<number | null>>()

function probeDuration(path: string, fallbackMs: number): Promise<number | null> {
  let pending = probeCache.get(path)
  if (!pending) {
    pending = window.api.media
      .probe(path)
      .then((probe) => (probe?.duration ? probe.duration * 1000 : null))
      .catch(() => null)
    probeCache.set(path, pending)
  }
  return pending.then((duration) => duration ?? null)
}

/** 时间线片段内的单帧缩略图 / 音频波形（共享缓存，裁剪/缩放不重复抽帧） */
export const ClipMedia = memo(function ClipMedia({
  clip,
  widthPx
}: {
  clip: TimelineClip
  widthPx: number
}) {
  const path = clip.media?.path
  const scope = clip.media?.scope ?? 'project'
  const kind = clip.media?.kind
  const [src, setSrc] = useState<string | null>(null)
  const [waveTotalMs, setWaveTotalMs] = useState<number | null>(null)

  useEffect(() => {
    let cancelled = false
    setSrc(null)
    setWaveTotalMs(null)
    if (!path || !kind) return

    if (kind === 'image') {
      setSrc(assetUrl(path, scope))
      return
    }

    void getMediaThumbnail({ kind, path, scope }).then((url) => {
      if (!cancelled && url) setSrc(url)
    })
    if (kind === 'audio') {
      void probeDuration(path, clip.sourceStartMs + clip.durationMs).then((totalMs) => {
        if (!cancelled) setWaveTotalMs(totalMs)
      })
    }
    return () => {
      cancelled = true
    }
    // 抽帧只跟素材相关；裁剪/移动/缩放不重新请求
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, scope, kind])

  if (!src) return null

  if (kind === 'audio') {
    const clipMs = Math.max(clip.durationMs, 1)
    const totalMs = Math.max(waveTotalMs ?? clip.sourceStartMs + clip.durationMs, 1)
    const offsetMs = clip.sourceStartMs % totalMs
    const offsetPx = -((offsetMs / clipMs) * widthPx)
    return (
      <div
        className="pointer-events-none absolute inset-0 overflow-hidden bg-repeat-x opacity-80"
        style={{
          backgroundImage: `url(${src})`,
          backgroundSize: `${Math.max((totalMs / clipMs) * 100, 2)}% 100%`,
          backgroundRepeat: 'repeat-x',
          backgroundPositionX: `${offsetPx}px`
        }}
      />
    )
  }

  return (
    <div
      className="pointer-events-none absolute inset-0 overflow-hidden bg-repeat-x [background-size:auto_100%]"
      style={{ backgroundImage: `url(${src})` }}
    />
  )
})
