import type { ClipCrop, TimelineClip, TimelineDoc } from '@shared/timeline-schema'
import { evaluateClipKeys, type EvaluatedClip } from '@shared/timeline-keyframes'
import { canvasFilterString } from '@shared/filters'
import { transitionState } from '@shared/timeline-transition'
import { buildTimelineIndex, findActiveClips, type TimelineIndex } from '@shared/timeline-index'
import { isWordSequenceUsable, resolveActiveWordIndex } from '@shared/timeline-subtitles'
import { assetUrl } from '../lib/asset-url'

export const MEDIA_READY_EVENT = 'cinelab:media-ready'

function notifyMediaReady(): void {
  window.dispatchEvent(new CustomEvent(MEDIA_READY_EVENT))
}

export function mediaKeyOf(clip: Pick<TimelineClip, 'media'>): string | null {
  if (!clip.media) return null
  return `${clip.media.scope}:${clip.media.path}`
}

export interface RendererPools {
  videos: Map<string, HTMLVideoElement>
  images: Map<string, HTMLImageElement>
  failed: Set<string>
  /** 按 scope:path 共享 540p 代理 */
  proxies: Map<string, string>
  playing: boolean
  plans: WeakMap<TimelineDoc, TimelineIndex>
  backgroundImages: Map<string, HTMLImageElement>
  backgroundFailed: Set<string>
}

export function createPools(): RendererPools {
  return {
    videos: new Map(),
    images: new Map(),
    failed: new Set(),
    proxies: new Map(),
    playing: false,
    plans: new WeakMap(),
    backgroundImages: new Map(),
    backgroundFailed: new Set()
  }
}

export interface RenderInput {
  ctx: CanvasRenderingContext2D
  doc: TimelineDoc
  timeMs: number
  pools: RendererPools
  playing?: boolean
}

const BLEND_TO_COMPOSITE: Record<string, GlobalCompositeOperation> = {
  normal: 'source-over',
  multiply: 'multiply',
  screen: 'screen',
  add: 'lighter',
  lighten: 'lighten',
  darken: 'darken'
}

function getIndex(pools: RendererPools, doc: TimelineDoc): TimelineIndex {
  const cached = pools.plans.get(doc)
  if (cached) return cached
  const index = buildTimelineIndex(doc)
  pools.plans.set(doc, index)
  return index
}

function mediaUrl(clip: TimelineClip): string | null {
  if (!clip.media) return null
  return assetUrl(clip.media.path, clip.media.scope)
}

function ensureVideo(pools: RendererPools, clip: TimelineClip): HTMLVideoElement | null {
  if (!clip.media || clip.media.kind !== 'video') return null
  const key = mediaKeyOf(clip)
  const url = (key ? pools.proxies.get(key) : undefined) ?? mediaUrl(clip)
  if (!url) return null
  let video = pools.videos.get(clip.id)
  if (video) {
    if (video.getAttribute('src') !== url) {
      video.src = url
      video.load()
    }
    return video
  }
  video = document.createElement('video')
  video.crossOrigin = 'anonymous'
  video.src = url
  video.muted = true
  video.playsInline = true
  video.preload = 'auto'
  video.addEventListener('error', () => {
    const proxy = key ? pools.proxies.get(key) : undefined
    if (proxy && key) {
      pools.proxies.delete(key)
      const fallback = mediaUrl(clip)
      if (fallback) {
        video!.src = fallback
        video!.load()
        return
      }
    }
    pools.failed.add(clip.id)
  })
  video.addEventListener('loadeddata', notifyMediaReady)
  video.addEventListener('seeked', () => {
    if (!pools.playing) notifyMediaReady()
  })
  video.load()
  pools.videos.set(clip.id, video)
  return video
}

function ensureImage(pools: RendererPools, clip: TimelineClip): HTMLImageElement | null {
  if (!clip.media || clip.media.kind !== 'image') return null
  const url = mediaUrl(clip)
  if (!url) return null
  let image = pools.images.get(clip.id)
  if (!image) {
    image = new Image()
    image.crossOrigin = 'anonymous'
    image.src = url
    image.addEventListener('error', () => pools.failed.add(clip.id))
    image.addEventListener('load', notifyMediaReady)
    pools.images.set(clip.id, image)
  }
  return image
}

function ensureBackgroundImage(
  pools: RendererPools,
  doc: TimelineDoc
): HTMLImageElement | null {
  if (doc.background.type !== 'image' || !doc.background.path) return null
  const scope = doc.background.scope ?? 'project'
  const key = `${scope}:${doc.background.path}`
  if (pools.backgroundFailed.has(key)) return null
  let image = pools.backgroundImages.get(key)
  if (!image) {
    image = new Image()
    image.crossOrigin = 'anonymous'
    image.src = assetUrl(doc.background.path, scope)
    image.addEventListener('error', () => {
      pools.backgroundFailed.add(key)
      pools.backgroundImages.delete(key)
    })
    image.addEventListener('load', notifyMediaReady)
    pools.backgroundImages.set(key, image)
  }
  return image
}

function sourceSize(source: HTMLVideoElement | HTMLImageElement): [number, number] {
  if (source instanceof HTMLVideoElement) {
    return [source.videoWidth, source.videoHeight]
  }
  return [source.naturalWidth, source.naturalHeight]
}

export interface SourceRect {
  sx: number
  sy: number
  sw: number
  sh: number
}

/** 把 crop 百分比换算成源图裁剪矩形；无裁剪返回完整源 */
export function cropSourceRect(
  sourceWidth: number,
  sourceHeight: number,
  crop?: ClipCrop | null
): SourceRect {
  if (!crop) return { sx: 0, sy: 0, sw: sourceWidth, sh: sourceHeight }
  const left = Math.min(0.95, Math.max(0, crop.left))
  const right = Math.min(0.95, Math.max(0, crop.right))
  const top = Math.min(0.95, Math.max(0, crop.top))
  const bottom = Math.min(0.95, Math.max(0, crop.bottom))
  const sx = sourceWidth * left
  const sy = sourceHeight * top
  const sw = Math.max(1, sourceWidth * Math.max(0.01, 1 - left - right))
  const sh = Math.max(1, sourceHeight * Math.max(0.01, 1 - top - bottom))
  return { sx, sy, sw, sh }
}

interface DrawEffect {
  translateX?: number
  translateY?: number
  scale?: number
}

function drawVignette(
  ctx: CanvasRenderingContext2D,
  intensity: number,
  x: number,
  y: number,
  width: number,
  height: number
): void {
  if (intensity <= 0 || width <= 0 || height <= 0) return
  const cx = x + width / 2
  const cy = y + height / 2
  const gradient = ctx.createRadialGradient(
    cx,
    cy,
    Math.min(width, height) * 0.25,
    cx,
    cy,
    Math.max(width, height) * 0.75
  )
  gradient.addColorStop(0, 'rgba(0,0,0,0)')
  gradient.addColorStop(1, `rgba(0,0,0,${Math.min(0.85, intensity * 0.7)})`)
  const previousAlpha = ctx.globalAlpha
  ctx.fillStyle = gradient
  ctx.fillRect(x, y, width, height)
  ctx.globalAlpha = previousAlpha
}

function drawMedia(
  ctx: CanvasRenderingContext2D,
  clip: TimelineClip,
  source: HTMLVideoElement | HTMLImageElement,
  keys: EvaluatedClip,
  alpha = 1,
  effect?: DrawEffect
): void {
  const [sw, sh] = sourceSize(source)
  if (!sw || !sh) return

  const width = ctx.canvas.width
  const height = ctx.canvas.height
  const stretchX = clip.transform?.stretchX ?? 1
  const stretchY = clip.transform?.stretchY ?? 1
  const rect = cropSourceRect(sw, sh, clip.crop)
  const fit = Math.min(width / rect.sw, height / rect.sh)
  const drawWidth = rect.sw * fit * keys.scale * stretchX
  const drawHeight = rect.sh * fit * keys.scale * stretchY
  const filterValue = canvasFilterString(clip.filter)

  ctx.save()
  if (filterValue) ctx.filter = filterValue
  ctx.globalAlpha = Math.min(1, Math.max(0, keys.opacity * alpha))
  ctx.globalCompositeOperation = BLEND_TO_COMPOSITE[clip.blend] ?? 'source-over'
  ctx.translate(
    width / 2 + keys.position.x * width + (effect?.translateX ?? 0),
    height / 2 + keys.position.y * height + (effect?.translateY ?? 0)
  )
  ctx.rotate((keys.rotation * Math.PI) / 180)
  if (effect?.scale && effect.scale !== 1) {
    ctx.scale(effect.scale, effect.scale)
  }
  ctx.drawImage(
    source,
    rect.sx,
    rect.sy,
    rect.sw,
    rect.sh,
    -drawWidth / 2,
    -drawHeight / 2,
    drawWidth,
    drawHeight
  )
  if (clip.filter?.vignette) {
    drawVignette(ctx, clip.filter.vignette, -drawWidth / 2, -drawHeight / 2, drawWidth, drawHeight)
  }
  ctx.restore()
}

interface WordPlacement {
  lineIndex: number
  startChar: number
  endChar: number
}

/** 把词列表按顺序映射到 content 的字符区间，失败返回 null（回退整段绘制） */
function mapWordsToContent(
  lines: string[],
  words: ReadonlyArray<{ text: string }>
): { content: string; placements: WordPlacement[] } | null {
  const content = lines.join('\n')
  const lineStarts: number[] = []
  let offset = 0
  for (const line of lines) {
    lineStarts.push(offset)
    offset += line.length + 1
  }
  const placements: WordPlacement[] = []
  let cursor = 0
  for (const word of words) {
    const text = word.text
    if (!text) return null
    let found = content.indexOf(text, cursor)
    while (found >= 0 && /\s/.test(content.slice(cursor, found))) {
      // 允许词之间隔着空格/换行
      break
    }
    if (found < 0) return null
    const end = found + text.length
    let lineIndex = 0
    for (let i = 0; i < lineStarts.length; i += 1) {
      if (found >= lineStarts[i]) lineIndex = i
    }
    placements.push({ lineIndex, startChar: found, endChar: end })
    cursor = end
  }
  return { content, placements }
}

function drawText(
  ctx: CanvasRenderingContext2D,
  clip: TimelineClip,
  doc: TimelineDoc,
  keys: EvaluatedClip,
  alpha = 1,
  progress = 0
): void {
  const text = clip.text
  if (!text || !text.content) return

  const width = ctx.canvas.width
  const height = ctx.canvas.height
  const ratio = height / doc.video.height
  const fontSize = text.fontSize * ratio
  const lines = text.content.split('\n')
  const lineHeight = fontSize * 1.28
  const baseY = height - 120 * ratio
  const startY = baseY - (lines.length - 1) * lineHeight

  const highlight = text.wordHighlight
  const canHighlight = Boolean(
    highlight?.enabled && isWordSequenceUsable(clip) && text.words?.length
  )
  const baseColor = canHighlight && highlight?.inactiveColor ? highlight.inactiveColor : text.color
  const fontSuffix = (bold: boolean): string =>
    `${text.italic ? 'italic ' : ''}${bold ? 'bold ' : ''}${fontSize}px ${text.fontFamily}`

  ctx.save()
  ctx.globalAlpha = Math.min(1, Math.max(0, keys.opacity * alpha))
  ctx.font = fontSuffix(text.bold)
  ctx.textAlign = text.align
  ctx.textBaseline = 'middle'

  const x = text.align === 'left' ? 60 * ratio : text.align === 'right' ? width - 60 * ratio : width / 2

  if (text.background) {
    const padding = text.background.padding * ratio
    const widest = Math.max(...lines.map((line) => ctx.measureText(line).width))
    const boxWidth = widest + padding * 2
    const boxHeight = lines.length * lineHeight + padding * 1.2
    const boxX =
      text.align === 'left'
        ? x - padding
        : text.align === 'right'
          ? x - boxWidth + padding
          : x - boxWidth / 2
    const boxY = startY - lineHeight / 2 - padding * 0.6
    ctx.fillStyle = text.background.color
    ctx.beginPath()
    ctx.roundRect(boxX, boxY, boxWidth, boxHeight, text.background.radius * ratio)
    ctx.fill()
  }

  if (text.shadow) {
    ctx.shadowColor = text.shadow.color
    ctx.shadowBlur = text.shadow.blur * ratio
    ctx.shadowOffsetX = text.shadow.offsetX * ratio
    ctx.shadowOffsetY = text.shadow.offsetY * ratio
  }

  const drawLine = (line: string, index: number, color: string, bold: boolean): void => {
    const y = startY + index * lineHeight
    ctx.font = fontSuffix(bold)
    ctx.fillStyle = color
    if (text.stroke && text.stroke.width > 0) {
      ctx.lineWidth = text.stroke.width * ratio
      ctx.strokeStyle = text.stroke.color
      ctx.lineJoin = 'round'
      ctx.strokeText(line, x, y)
    }
    ctx.fillText(line, x, y)
  }

  lines.forEach((line, index) => {
    drawLine(line, index, baseColor, text.bold)
  })

  if (canHighlight && text.words && highlight) {
    const mapped = mapWordsToContent(lines, text.words)
    if (mapped) {
      const activeIndex = resolveActiveWordIndex(text.words, progress)
      const placement = activeIndex >= 0 ? mapped.placements[activeIndex] : null
      if (placement) {
        const line = lines[placement.lineIndex]
        const lineStart = mapped.placements[placement.lineIndex]
          ? lines.slice(0, placement.lineIndex).reduce((sum, item) => sum + item.length + 1, 0)
          : 0
        const localStart = Math.max(0, placement.startChar - lineStart)
        const localEnd = Math.max(localStart, placement.endChar - lineStart)
        const prefix = line.slice(0, localStart)
        const wordText = line.slice(localStart, localEnd)
        ctx.font = fontSuffix(text.bold)
        const lineWidth = ctx.measureText(line).width
        const prefixWidth = ctx.measureText(prefix).width
        const wordWidth = ctx.measureText(wordText).width
        const lineX =
          text.align === 'left'
            ? x
            : text.align === 'right'
              ? x - lineWidth
              : x - lineWidth / 2
        const wordCenterX = lineX + prefixWidth + wordWidth / 2
        const y = startY + placement.lineIndex * lineHeight
        if (highlight.activeBackground) {
          ctx.save()
          ctx.shadowColor = 'transparent'
          ctx.fillStyle = highlight.activeBackground
          ctx.fillRect(lineX + prefixWidth - 4 * ratio, y - fontSize * 0.6, wordWidth + 8 * ratio, fontSize * 1.2)
          ctx.restore()
        }
        const scale = highlight.activeScale && highlight.activeScale > 1 ? highlight.activeScale : 1
        ctx.save()
        ctx.translate(wordCenterX, y)
        ctx.scale(scale, scale)
        ctx.font = fontSuffix(text.bold || Boolean(highlight.bold))
        ctx.textAlign = 'left'
        ctx.fillStyle = highlight.activeColor
        if (text.stroke && text.stroke.width > 0) {
          ctx.lineWidth = text.stroke.width * ratio
          ctx.strokeStyle = text.stroke.color
          ctx.lineJoin = 'round'
          ctx.strokeText(wordText, -wordWidth / 2, 0)
        }
        ctx.fillText(wordText, -wordWidth / 2, 0)
        ctx.restore()
      }
    }
  }

  ctx.restore()
}

function sourceTime(clip: TimelineClip, timeMs: number): number {
  return (
    clip.sourceStartMs / 1000 +
    ((timeMs - clip.startMs) / 1000) * clip.speed
  )
}

function drawClipFrame(
  ctx: CanvasRenderingContext2D,
  clip: TimelineClip,
  timeMs: number,
  alpha: number,
  doc: TimelineDoc,
  pools: RendererPools,
  effect?: DrawEffect
): void {
  const keys = evaluateClipKeys(clip, timeMs)

  if (clip.kind === 'text') {
    const progress = clip.durationMs <= 0 ? 0 : (timeMs - clip.startMs) / clip.durationMs
    drawText(ctx, clip, doc, keys, alpha, progress)
    return
  }
  if (clip.kind === 'audio') return
  if (pools.failed.has(clip.id)) return

  const source =
    clip.kind === 'image' ? ensureImage(pools, clip) : ensureVideo(pools, clip)
  if (!source) return

  if (source instanceof HTMLVideoElement) {
    if (source.readyState < 2) return
    const target = sourceTime(clip, timeMs)

    if (pools.playing) {
      const rate = Math.max(0.25, Math.min(4, clip.speed || 1))
      if (Math.abs(source.playbackRate - rate) > 0.001) {
        source.playbackRate = rate
      }
      if (source.paused) {
        source.currentTime = Math.max(0, target)
        void source.play().catch(() => undefined)
      } else if (Math.abs(source.currentTime - target) > 0.3) {
        source.currentTime = Math.max(0, target)
      }
    } else {
      if (!source.paused) source.pause()
      if (Math.abs(source.currentTime - target) > 0.04) {
        source.currentTime = Math.max(0, target)
      }
    }
  } else if (!source.complete || !source.naturalWidth) {
    return
  }

  drawMedia(ctx, clip, source, keys, alpha, effect)
}

function drawBackground(
  ctx: CanvasRenderingContext2D,
  doc: TimelineDoc,
  pools: RendererPools
): void {
  const width = ctx.canvas.width
  const height = ctx.canvas.height
  if (doc.background.type === 'color' && doc.background.color) {
    ctx.fillStyle = doc.background.color
    ctx.fillRect(0, 0, width, height)
    return
  }
  if (doc.background.type === 'image') {
    const image = ensureBackgroundImage(pools, doc)
    if (image && image.complete && image.naturalWidth > 0) {
      const scale = Math.max(width / image.naturalWidth, height / image.naturalHeight)
      const drawWidth = image.naturalWidth * scale
      const drawHeight = image.naturalHeight * scale
      ctx.drawImage(
        image,
        (width - drawWidth) / 2,
        (height - drawHeight) / 2,
        drawWidth,
        drawHeight
      )
      return
    }
  }
  ctx.fillStyle = '#000'
  ctx.fillRect(0, 0, width, height)
}

/** 把时间线在 timeMs 的一帧画到 canvas */
export function renderTimeline({ ctx, doc, timeMs, pools, playing }: RenderInput): void {
  const width = ctx.canvas.width
  const height = ctx.canvas.height
  pools.playing = Boolean(playing)
  const index = getIndex(pools, doc)

  const activeByTrack = new Map<string, TimelineClip[]>()
  const activeIds = new Set<string>()
  for (const track of index.visibleTracks) {
    const active = findActiveClips(index.clipsByTrack.get(track.id) ?? [], timeMs)
    activeByTrack.set(track.id, active)
    for (const clip of active) {
      activeIds.add(clip.id)
      const previous = index.previousByClipId.get(clip.id)
      if (previous && transitionState(clip.transitionIn, timeMs - clip.startMs)) {
        activeIds.add(previous.id)
      }
    }
  }
  for (const [clipId, video] of pools.videos) {
    if (!activeIds.has(clipId) && !video.paused) video.pause()
  }

  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.clearRect(0, 0, width, height)
  drawBackground(ctx, doc, pools)

  for (const track of index.visibleTracks) {
    const active = activeByTrack.get(track.id) ?? []
    for (const clip of active) {
      const localMs = timeMs - clip.startMs
      const transition = transitionState(clip.transitionIn, localMs)
      if (transition && clip.kind !== 'text') {
        const previous = index.previousByClipId.get(clip.id) ?? null
        const drawPrevious = (alpha: number, effect?: DrawEffect): void => {
          if (!previous) return
          drawClipFrame(
            ctx,
            previous,
            clip.startMs + localMs,
            alpha,
            doc,
            pools,
            effect
          )
        }

        if (transition.type === 'wipe-left' || transition.type === 'wipe-right') {
          drawPrevious(1)
          ctx.save()
          ctx.beginPath()
          if (transition.type === 'wipe-left') {
            ctx.rect(0, 0, width * transition.progress, height)
          } else {
            ctx.rect(width * (1 - transition.progress), 0, width * transition.progress, height)
          }
          ctx.clip()
          drawClipFrame(ctx, clip, timeMs, 1, doc, pools)
          ctx.restore()
          continue
        }

        if (transition.type === 'slide-left' || transition.type === 'slide-right') {
          const direction = transition.type === 'slide-left' ? 1 : -1
          drawPrevious(1, { translateX: -direction * width * transition.progress })
          drawClipFrame(ctx, clip, timeMs, 1, doc, pools, {
            translateX: direction * width * (1 - transition.progress)
          })
          continue
        }

        if (transition.type === 'zoom-in') {
          drawPrevious(1 - transition.progress)
          drawClipFrame(ctx, clip, timeMs, transition.progress, doc, pools, {
            scale: 0.85 + 0.15 * transition.progress
          })
          continue
        }

        if (previous) drawPrevious(transition.outgoingAlpha)
        drawClipFrame(ctx, clip, timeMs, transition.incomingAlpha, doc, pools)
        if (transition.blackAlpha > 0) {
          ctx.save()
          ctx.globalAlpha = transition.blackAlpha
          ctx.fillStyle = '#000'
          ctx.fillRect(0, 0, width, height)
          ctx.restore()
        }
        continue
      }

      drawClipFrame(ctx, clip, timeMs, 1, doc, pools)
    }
  }
}

export async function waitForMedia(
  doc: TimelineDoc,
  timeMs: number,
  pools: RendererPools
): Promise<boolean> {
  const waits: Promise<void>[] = []
  const index = getIndex(pools, doc)
  let needed = false

  const waitVideo = (clip: TimelineClip, targetTimeMs: number): void => {
    const video = pools.videos.get(clip.id)
    if (!video) return
    const target = sourceTime(clip, targetTimeMs)
    const needsSeek = Math.abs(video.currentTime - target) > 0.04
    if (!needsSeek && video.readyState >= 2) return
    needed = true
    waits.push(
      new Promise((resolve) => {
        const done = (): void => resolve()
        if (needsSeek) {
          video.addEventListener('seeked', done, { once: true })
          video.currentTime = Math.max(0, target)
        } else {
          video.addEventListener('loadeddata', done, { once: true })
        }
        window.setTimeout(done, 2000)
      })
    )
  }

  const waitImage = (clip: TimelineClip): void => {
    const image = pools.images.get(clip.id)
    if (!image || (image.complete && image.naturalWidth > 0)) return
    needed = true
    waits.push(
      new Promise((resolve) => {
        const done = (): void => resolve()
        image.addEventListener('load', done, { once: true })
        image.addEventListener('error', done, { once: true })
        window.setTimeout(done, 2000)
      })
    )
  }

  for (const track of index.visibleTracks) {
    if (track.kind !== 'video' && track.kind !== 'subtitle') continue
    const active = findActiveClips(index.clipsByTrack.get(track.id) ?? [], timeMs)
    for (const clip of active) {
      if (clip.kind === 'image') {
        waitImage(clip)
        continue
      }
      if (clip.kind !== 'video') continue
      const transition = transitionState(clip.transitionIn, timeMs - clip.startMs)
      if (transition) {
        const previous = index.previousByClipId.get(clip.id)
        if (previous && previous.kind === 'video') {
          waitVideo(previous, clip.startMs + (timeMs - clip.startMs))
        }
      }
      waitVideo(clip, timeMs)
    }
  }

  await Promise.all(waits)
  return needed
}
