import { createTimeline, type TimelineMediaRef } from '@shared/timeline-schema'
import { applyCommands } from '@shared/timeline-commands'
import {
  buildScriptFilmPlan,
  estimateSpeechDurationMs,
  splitScriptSegments
} from '@shared/script-film'
import {
  absolutePosition,
  isStudioNode,
  nodeOutputs,
  useCanvasStore
} from '../stores/canvas'
import { useStudioStore } from '../stores/studio'
import { useTimelineStore } from '../stores/timeline'
import { useGenerationStore } from '../stores/generation'
import { useUIStore } from '../stores/ui'
import i18n from '../i18n'
import { syncStudioAfterSave } from './nodes'

const at = i18n.getFixedT(null, 'studio') as unknown as (
  key: string,
  options?: Record<string, unknown>
) => string

export interface RunScriptFilmInput {
  text: string
  ttsModelKey: string | null
  useLinkedVisuals: boolean
  allowFallback?: boolean
  title?: string
  width?: number
  height?: number
  fps?: number
  signal?: AbortSignal
  onProgress?: (progress: { current: number; total: number; stage: string }) => void
}

export interface RunScriptFilmResult {
  studioId: string
  timelineId: string
  segmentCount: number
  subtitleCount: number
  audioCount: number
  visualCount: number
  fallbackUsed: boolean
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms))
}

function waitForNodeOutput(
  nodeId: string,
  signal?: AbortSignal
): Promise<{ path: string; scope: 'project' | 'global'; outputId: string; durationMs: number }> {
  return new Promise((resolve, reject) => {
    let cancelled = false
    const onAbort = (): void => {
      cancelled = true
      void useGenerationStore.getState().cancel(nodeId)
      reject(new Error('已取消'))
    }
    if (signal?.aborted) {
      onAbort()
      return
    }
    signal?.addEventListener('abort', onAbort, { once: true })
    const started = Date.now()
    const poll = async (): Promise<void> => {
      while (!cancelled) {
        const node = useCanvasStore.getState().nodes.find((item) => item.id === nodeId)
        if (!node || node.type !== 'cine') {
          signal?.removeEventListener('abort', onAbort)
          reject(new Error(at('scriptFilm.nodeMissing')))
          return
        }
        if (node.data.status === 'error') {
          signal?.removeEventListener('abort', onAbort)
          reject(new Error(node.data.error || at('scriptFilm.ttsFailed')))
          return
        }
        if (node.data.status === 'done') {
          const output = nodeOutputs(node)[0]
          if (!output) {
            signal?.removeEventListener('abort', onAbort)
            reject(new Error(at('scriptFilm.ttsEmpty')))
            return
          }
          let durationMs = Math.round((output.duration ?? 0) * 1000)
          if (!durationMs) {
            const probe = await window.api.media.probe(output.path).catch(() => null)
            durationMs = probe?.duration ? Math.round(probe.duration * 1000) : 0
          }
          if (!durationMs) {
            durationMs = Math.max(
              1200,
              Math.round((node.data.prompt?.length ?? 0) * 240)
            )
          }
          signal?.removeEventListener('abort', onAbort)
          resolve({
            path: output.path,
            scope: (output.scope === 'global' ? 'global' : 'project'),
            outputId: output.id,
            durationMs
          })
          return
        }
        if (Date.now() - started > 300_000) {
          signal?.removeEventListener('abort', onAbort)
          reject(new Error(at('scriptFilm.ttsTimeout')))
          return
        }
        await sleep(250)
      }
    }
    void poll()
  })
}

/**
 * 文案成片：拆句 →（可选）TTS 生成配音节点 → 字幕/音频/已连线视觉素材组装时间线。
 * 不自动发起视频生成；TTS 不可用或失败时按 allowFallback 降级为估算时长字幕。
 */
export async function runScriptFilm(
  input: RunScriptFilmInput
): Promise<RunScriptFilmResult> {
  const segments = splitScriptSegments(input.text)
  if (segments.length === 0) throw new Error(at('scriptFilm.empty'))

  const canvasState = useCanvasStore.getState()
  const studioState = useStudioStore.getState()
  const currentStudio = studioState.nodeId
    ? canvasState.nodes.find((node) => node.id === studioState.nodeId)
    : undefined
  const existingStudio =
    currentStudio && isStudioNode(currentStudio) ? currentStudio : null
  const currentDoc = useTimelineStore.getState().doc
  const canReuseEmpty =
    existingStudio &&
    currentDoc &&
    currentDoc.id === existingStudio.data.timelineId &&
    currentDoc.clips.length === 0
  const title = input.title?.trim() || at('scriptFilm.defaultTitle', { text: segments[0].text.slice(0, 16) })
  const width = input.width ?? 1920
  const height = input.height ?? 1080
  const fps = input.fps ?? 24

  let studioId: string
  let timelineId: string
  let baseDoc = canReuseEmpty && currentDoc ? currentDoc : null

  if (canReuseEmpty && existingStudio) {
    studioId = existingStudio.id
    timelineId = existingStudio.data.timelineId
  } else {
    const anchor = existingStudio ? absolutePosition(existingStudio, canvasState.nodes) : { x: 200, y: 200 }
    const newId = canvasState.addStudioNode(
      {
        x: anchor.x + (existingStudio ? 480 : 0),
        y: anchor.y
      },
      title
    )
    const created = useCanvasStore.getState().nodes.find((node) => node.id === newId)
    if (!created || !isStudioNode(created)) throw new Error(at('scriptFilm.createFailed'))
    studioId = created.id
    timelineId = created.data.timelineId
  }

  const studioNode = useCanvasStore.getState().nodes.find((node) => node.id === studioId)
  const studioPosition = studioNode ? absolutePosition(studioNode, useCanvasStore.getState().nodes) : { x: 200, y: 200 }

  if (!baseDoc) {
    baseDoc = createTimeline({
      id: timelineId,
      name: title,
      width,
      height,
      fps
    })
  }

  const visualPool: Array<{ media: TimelineMediaRef; durationMs: number }> = []
  if (input.useLinkedVisuals && studioNode) {
    const state = useCanvasStore.getState()
    const linkedIds = new Set(
      state.edges.filter((edge) => edge.target === studioId).map((edge) => edge.source)
    )
    for (const node of state.nodes) {
      if (!linkedIds.has(node.id) || (node.type !== 'cine' && node.type !== 'film')) continue
      const output = nodeOutputs(node)[0]
      if (!output || (output.kind !== 'video' && output.kind !== 'image')) continue
      const durationMs =
        Number(node.data.durationMs ?? 0) ||
        Math.round(Number(output.duration ?? 0) * 1000) ||
        (output.kind === 'image' ? 5000 : 3000)
      visualPool.push({
        media: {
          scope: (output.scope as 'project' | 'global' | undefined) ?? 'project',
          path: output.path,
          kind: output.kind,
          nodeId: node.id,
          outputId: output.id,
          ...(output.width ? { width: output.width } : {}),
          ...(output.height ? { height: output.height } : {})
        },
        durationMs
      })
    }
  }

  let fallbackUsed = false
  let audioClips: Array<{
    path: string
    scope: 'project' | 'global'
    outputId: string
    nodeId: string
    durationMs: number
  }> = []

  if (input.ttsModelKey) {
    try {
      const audioNodeIds = useCanvasStore
        .getState()
        .addPendingNodes(
          'audio',
          { x: studioPosition.x - 560, y: studioPosition.y },
          segments.length,
          at('scriptFilm.voiceNodesTitle'),
          undefined,
          {
            columns: 2,
            cellWidth: 240,
            groupTitle: at('scriptFilm.voiceGroupTitle'),
            groupColor: 'lime'
          }
        )
      for (let index = 0; index < audioNodeIds.length; index += 1) {
        useCanvasStore.getState().patchNodeData(audioNodeIds[index], {
          title: segments[index]?.text.slice(0, 36) ?? at('scriptFilm.voiceNodesTitle')
        })
      }
      for (let index = 0; index < audioNodeIds.length; index += 1) {
        if (input.signal?.aborted) throw new Error('已取消')
        const nodeId = audioNodeIds[index]
        input.onProgress?.({
          current: index + 1,
          total: audioNodeIds.length,
          stage: at('scriptFilm.stageTts')
        })
        await useGenerationStore.getState().run({
          nodeId,
          modelKey: input.ttsModelKey,
          prompt: segments[index].text,
          params: {}
        })
        const output = await waitForNodeOutput(nodeId, input.signal)
        audioClips.push({ ...output, nodeId })
      }
    } catch (error) {
      if (input.signal?.aborted) throw error
      if (input.allowFallback === false) throw error
      fallbackUsed = true
      audioClips = []
      useUIStore
        .getState()
        .showToast(
          error instanceof Error ? error.message : String(error),
          'error'
        )
    }
  }

  input.onProgress?.({
    current: segments.length,
    total: segments.length,
    stage: at('scriptFilm.stageBuild')
  })

  const plan = buildScriptFilmPlan(baseDoc, {
    segments: segments.map((segment, index) => {
      const audio = audioClips[index]
      return {
        text: segment.text,
        durationMs: audio?.durationMs ?? estimateSpeechDurationMs(segment.text),
        ...(audio
          ? {
              audio: {
                scope: audio.scope,
                path: audio.path,
                kind: 'audio' as const,
                nodeId: audio.nodeId,
                outputId: audio.outputId
              }
            }
          : {})
      }
    }),
    visuals: visualPool
  })

  const finalDoc = applyCommands(baseDoc, plan.commands)
  await window.api.timeline.save(timelineId, finalDoc)
  syncStudioAfterSave(studioId, finalDoc, { markStale: false })
  useCanvasStore.getState().patchStudioNode(studioId, {
    title,
    filmStatus: finalDoc.clips.length > 0 ? 'pending' : 'empty'
  })
  const studioNow = useStudioStore.getState()
  if (studioNow.open && studioNow.nodeId === studioId) {
    useTimelineStore.getState().load(finalDoc)
  } else {
    studioNow.openStudio(studioId)
  }

  return {
    studioId,
    timelineId,
    segmentCount: segments.length,
    subtitleCount: plan.subtitleCount,
    audioCount: plan.audioCount,
    visualCount: plan.visualCount,
    fallbackUsed
  }
}
