import { useEffect, useRef } from 'react'
import type { MediaProbe } from '@shared/media'
import type { TimelineClip, TimelineDoc } from '@shared/timeline-schema'
import { evaluateClipKeys } from '@shared/timeline-keyframes'
import { assetUrl } from '../lib/asset-url'
import {
  AUDIO_LOOKAHEAD_MS,
  buildAudioSchedule,
  sourceSecondsAt,
  timelineGainAt
} from './audio-schedule'

interface ScheduledAudio {
  clip: TimelineClip
  audio: HTMLAudioElement
  source: MediaElementAudioSourceNode
  gain: GainNode
  timer: number
}

/**
 * 时间线音频预听：WebAudio GainNode 支持音量 0–4、淡入淡出、音量关键帧与静音；
 * 按 lookahead 懒加载片段，播放头跳转时重建本轮已调度片段。
 * audioFx（降噪/人声增强/响度/变声）保持仅导出生效。
 */
export function useTimelineAudio(
  doc: TimelineDoc | null,
  playing: boolean,
  getTimeMs: () => number,
  muted = false
): void {
  const probeRef = useRef(new Map<string, Promise<MediaProbe | null>>())
  const getTimeRef = useRef(getTimeMs)
  getTimeRef.current = getTimeMs
  const mutedRef = useRef(muted)
  mutedRef.current = muted

  useEffect(() => {
    if (!playing || !doc) return
    const AudioCtor = window.AudioContext
    if (!AudioCtor) return
    const ctx = new AudioCtor()
    void ctx.resume().catch(() => undefined)
    let cancelled = false
    let frame = 0
    const nodes = new Map<string, ScheduledAudio>()
    let lastWindowTo = getTimeRef.current() + AUDIO_LOOKAHEAD_MS
    let lastTick = performance.now()
    let expectedMs = getTimeRef.current()

    const probeAudio = (path: string): Promise<MediaProbe | null> => {
      let cached = probeRef.current.get(path)
      if (!cached) {
        cached = window.api.media.probe(path).catch(() => null)
        probeRef.current.set(path, cached)
      }
      return cached
    }

    const stopNode = (node: ScheduledAudio): void => {
      if (node.timer) window.clearTimeout(node.timer)
      node.timer = 0
      try {
        node.audio.pause()
        node.audio.src = ''
        node.audio.load()
      } catch {
        // 忽略释放异常
      }
      try {
        node.source.disconnect()
        node.gain.disconnect()
      } catch {
        // 忽略释放异常
      }
    }

    const stopAll = (): void => {
      for (const node of nodes.values()) stopNode(node)
      nodes.clear()
    }

    const startNode = (node: ScheduledAudio): void => {
      if (cancelled) return
      const nowMs = getTimeRef.current()
      const endMs = node.clip.startMs + node.clip.durationMs
      if (nowMs >= endMs) return
      const actualStart = Math.max(node.clip.startMs, nowMs)
      const delay = Math.max(0, actualStart - nowMs)
      const rate = Math.max(0.25, Math.min(4, node.clip.speed || 1))
      node.audio.preservesPitch = node.clip.preservePitch
      node.audio.playbackRate = rate
      node.gain.gain.value = 0
      try {
        node.audio.currentTime = sourceSecondsAt(node.clip, actualStart)
      } catch {
        // 元数据未加载时忽略
      }
      const begin = (): void => {
        if (cancelled) return
        void node.audio.play().catch(() => undefined)
      }
      if (delay <= 20) begin()
      else node.timer = window.setTimeout(begin, delay)
    }

    const createNode = (clip: TimelineClip): void => {
      if (cancelled || nodes.has(clip.id) || !clip.media) return
      const audio = new Audio(assetUrl(clip.media.path, clip.media.scope))
      audio.preload = 'auto'
      audio.muted = false
      const source = ctx.createMediaElementSource(audio)
      const gain = ctx.createGain()
      gain.gain.value = 0
      source.connect(gain)
      gain.connect(ctx.destination)
      const node: ScheduledAudio = { clip, audio, source, gain, timer: 0 }
      nodes.set(clip.id, node)
      startNode(node)
    }

    const addClip = (clip: TimelineClip): void => {
      if (nodes.has(clip.id) || !clip.media) return
      if (clip.kind === 'video') {
        void probeAudio(clip.media.path).then((probe) => {
          if (cancelled || nodes.has(clip.id)) return
          // 团队项目相对路径 probe 失败时仍尝试播放；明确无音频才跳过
          if (probe?.hasAudio === false) return
          createNode(clip)
        })
        return
      }
      createNode(clip)
    }

    const scheduleWindow = (fromMs: number): void => {
      for (const item of buildAudioSchedule(doc, fromMs, fromMs + AUDIO_LOOKAHEAD_MS)) {
        addClip(item.clip)
      }
      lastWindowTo = fromMs + AUDIO_LOOKAHEAD_MS
    }

    scheduleWindow(getTimeRef.current())

    const update = (): void => {
      if (cancelled) return
      const now = performance.now()
      const wallDelta = now - lastTick
      lastTick = now
      expectedMs += wallDelta
      const timeMs = getTimeRef.current()
      const jumped = Math.abs(timeMs - expectedMs) > 500 || timeMs < expectedMs - 500
      if (jumped) {
        expectedMs = timeMs
        stopAll()
        scheduleWindow(timeMs)
      } else if (timeMs > lastWindowTo - 1000) {
        scheduleWindow(timeMs)
      }

      const masterMuted = mutedRef.current
      for (const [clipId, node] of nodes) {
        const clip = node.clip
        const endMs = clip.startMs + clip.durationMs
        const inside = timeMs >= clip.startMs && timeMs < endMs
        const gainValue = inside && !masterMuted
          ? timelineGainAt(clip, timeMs, evaluateClipKeys(clip, timeMs).volume)
          : 0
        node.gain.gain.setTargetAtTime(gainValue, ctx.currentTime, 0.012)
        if (timeMs > endMs + 800) {
          stopNode(node)
          nodes.delete(clipId)
        }
      }
      frame = requestAnimationFrame(update)
    }
    frame = requestAnimationFrame(update)

    return () => {
      cancelled = true
      cancelAnimationFrame(frame)
      stopAll()
      void ctx.close().catch(() => undefined)
    }
  }, [playing, doc])
}
