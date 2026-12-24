import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Handle, Position, type NodeProps } from '@xyflow/react'
import { docDurationMs, formatTimecode } from '@shared/timeline-layout'
import type { TimelineDoc } from '@shared/timeline-schema'
import { Icon } from '../../components/Icon'

import {
  isStudioNode,
  useCanvasStore,
  type StudioNode
} from '../../stores/canvas'
import { getStudioFilmNode } from '../../stores/studio-film'
import { useStudioStore } from '../../stores/studio'
import { useTimelineStore } from '../../stores/timeline'
import { useUIStore } from '../../stores/ui'
import { TimelineCanvas } from '../../studio/TimelineCanvas'
import { useTimelineAudio } from '../../studio/useTimelineAudio'
import {
  acquireAudioPlayback,
  acquireVideoPlayback,
  releaseAudioPlayback,
  releaseVideoPlayback
} from './playbackBudget'
import {
  getCachedTimeline,
  invalidateTimelineCache,
  setCachedTimeline
} from '../../studio/docCache'
import { Input, Button } from '../../components/ui'
import { ExportOptions } from '../../studio/ExportOptions'
import { useTimelineExport } from '../../studio/useTimelineExport'



const FILM_STATUS_TONE: Record<string, string> = {
  pending: 'text-fg-muted',
  ready: 'text-fg',
  rendering: 'text-fg',
  stale: 'border border-border-strong text-fg-muted',
  empty: 'text-fg-subtle',
  missing: 'text-fg-subtle'
}

const CARD_CLASS =
  'relative flex min-h-0 flex-1 flex-col overflow-hidden rounded-card bg-surface-raised shadow-node transition-colors duration-[120ms]'
const CARD_BORDER_CLASS = 'border border-border group-hover:border-border-strong'
const CARD_SELECTED_BORDER_CLASS = 'border-[1.5px] border-border-selected'

const BTN_CLASS =
  'shrink-0 !border !border-border !bg-surface !font-normal !text-fg whitespace-nowrap hover:!bg-surface-hover hover:!text-fg'

export function StudioNodeView({ id, data, selected }: NodeProps<StudioNode>) {
  const { t } = useTranslation('canvas')
  const [editingTitle, setEditingTitle] = useState(false)
  const [titleDraft, setTitleDraft] = useState(data.title)
  const patchStudioNode = useCanvasStore((state) => state.patchStudioNode)
  const setStudioFilmStatus = useCanvasStore(
    (state) => state.setStudioFilmStatus
  )
  const filmNode = useCanvasStore((state) => {
    const studio = state.nodes.find(
      (node): node is StudioNode => node.id === id && isStudioNode(node)
    )
    return studio ? getStudioFilmNode(state.nodes, studio) : null
  })
  const openStudio = useStudioStore((state) => state.openStudio)
  const showToast = useUIStore((state) => state.showToast)

  const filmOutputs = filmNode?.data.outputs ?? []
  const filmSelectedIndex = Math.max(
    0,
    filmOutputs.findIndex(
      (item) => item.id === filmNode?.data.selectedOutputId
    )
  )
  const filmCurrent = filmOutputs[filmSelectedIndex] ?? filmOutputs[0] ?? null
  const hasFilm = filmOutputs.length > 0
  const filmStatus = data.filmStatus ?? (hasFilm ? 'ready' : 'pending')
  const clipCount = data.clipCount ?? 0
  const [previewDoc, setPreviewDoc] = useState<TimelineDoc | null>(null)
  const previewRatio = previewDoc
    ? previewDoc.video.width / previewDoc.video.height
    : 16 / 9
  const [previewPlaying, setPreviewPlaying] = useState(false)
  const [previewTimeMs, setPreviewTimeMs] = useState(0)
  const previewTimeMsRef = useRef(previewTimeMs)
  previewTimeMsRef.current = previewTimeMs
  const studioOpen = useStudioStore((state) => state.open)
  const studioNodeId = useStudioStore((state) => state.nodeId)
  const isSelfOpen = studioOpen && studioNodeId === id
  const storeTimelineDoc = useTimelineStore((state) => state.doc)

  // {t('studioNode.livePreviewLabel')}：剪辑室打开时用 store doc，否则用缓存或磁盘
  useEffect(() => {
    if (isSelfOpen) {
      setPreviewDoc(storeTimelineDoc)
      if (storeTimelineDoc) {
        setCachedTimeline(data.timelineId, storeTimelineDoc)
      }
      return
    }

    let alive = true
    const cached = getCachedTimeline(data.timelineId)
    if (cached) {
      setPreviewDoc(cached)
      return
    }
    void window.api.timeline
      .load(data.timelineId)
      .then((doc) => {
        if (!alive) return
        if (doc) setCachedTimeline(data.timelineId, doc)
        setPreviewDoc(doc)
      })
      .catch(() => {
        if (alive) setPreviewDoc(null)
      })
    return () => {
      alive = false
    }
  }, [id, data.timelineId, isSelfOpen, storeTimelineDoc])

  // 时间线保存后刷新；剪辑室打开时跳过，关闭时统一刷新（100ms debounce）
  useEffect(() => {
    let timer = 0
    const unsubscribe = window.api.timeline.onTimelineChanged((payload) => {
      if (payload.timelineId !== data.timelineId) return
      const state = useStudioStore.getState()
      if (state.open && state.nodeId === id) return
      window.clearTimeout(timer)
      timer = window.setTimeout(() => {
        invalidateTimelineCache(payload.timelineId)
        void window.api.timeline
          .load(payload.timelineId)
          .then((doc) => {
            if (doc) setCachedTimeline(payload.timelineId, doc)
            setPreviewDoc(doc)
          })
          .catch(() => undefined)
      }, 100)
    })
    return () => {
      window.clearTimeout(timer)
      unsubscribe()
    }
  }, [id, data.timelineId])

  // 节点内播放时钟：从第 0 帧开始，播完回到第 0 帧
  useEffect(() => {
    if (!previewPlaying || !previewDoc) return
    const total = Math.max(docDurationMs(previewDoc), 1)
    let lastDraw = performance.now()
    let frame = 0
    const tick = (now: number): void => {
      if (now - lastDraw >= 66) {
        const elapsed = now - lastDraw
        lastDraw = now
        setPreviewTimeMs((current) => {
          const next = current + elapsed
          if (next >= total) {
            setPreviewPlaying(false)
            return 0
          }
          return next
        })
      }
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [previewPlaying, previewDoc])

  // 节点内播放占用一个视频名额
  useEffect(() => {
    if (!previewPlaying) return
    const playbackId = `studio:${id}`
    acquireVideoPlayback(playbackId, () => setPreviewPlaying(false))
    return () => releaseVideoPlayback(playbackId)
  }, [previewPlaying, id])

  // 节点小窗播放时占用唯一出声名额，避免多个节点同时出声
  useEffect(() => {
    if (!previewPlaying) return
    acquireAudioPlayback('studio-preview', () => setPreviewPlaying(false))
    return () => releaseAudioPlayback('studio-preview')
  }, [previewPlaying])

  // 节点小窗使用时间线音频
  useTimelineAudio(
    previewDoc,
    previewPlaying,
    () => previewTimeMsRef.current
  )

  const durationMs =
    data.durationMs && data.durationMs > 0
      ? data.durationMs
      : Math.round((filmCurrent?.duration ?? 0) * 1000)

  const submitTitle = (): void => {
    const next = titleDraft.trim()
    setEditingTitle(false)
    if (next && next !== data.title) patchStudioNode(id, { title: next })
  }

  const open = (event?: React.MouseEvent): void => {
    event?.stopPropagation()
    openStudio(id)
  }

  const loadStudioDoc = async (): Promise<{
    studio: StudioNode
    doc: TimelineDoc | null
  } | null> => {
    const state = useCanvasStore.getState()
    const studio = state.nodes.find((node) => node.id === id)
    if (!studio || !isStudioNode(studio)) {
      showToast(t('studioNode.nodeNotFound'), 'error')
      return null
    }

    const studioState = useStudioStore.getState()
    const openDoc =
      studioState.open && studioState.nodeId === id
        ? useTimelineStore.getState().doc
        : null

    try {
      const doc =
        openDoc ?? (await window.api.timeline.load(studio.data.timelineId))
      return { studio, doc }
    } catch (error) {
      setStudioFilmStatus(id, hasFilm ? 'stale' : 'pending')
      showToast(error instanceof Error ? error.message : String(error), 'error')
      return null
    }
  }

  const { busy, progress, exportFilm, exportSubtitles } = useTimelineExport({
    nodeId: id,
    resolveDoc: async () => (await loadStudioDoc())?.doc ?? null,
    saveBeforeExport: (studioId) => {
      const state = useStudioStore.getState()
      return state.open && state.nodeId === studioId
    }
  })

  return (
    <>
      <div
        data-cnode
        data-node-kind="studio"
        data-selected={selected || undefined}
        className="group relative flex h-full w-full flex-col"
      >
        <div
          className="flex h-7 shrink-0 items-center gap-[5px] overflow-hidden pl-1 text-xs whitespace-nowrap text-fg-muted group-data-[selected]:text-fg"
          onDoubleClick={(event) => {
            event.stopPropagation()
            setTitleDraft(data.title)
            setEditingTitle(true)
          }}
        >
          <Icon name="film" size={12} />
          {editingTitle ? (
            <Input
              className="nodrag nopan !h-5 !w-[140px] !rounded-md !border-border-strong !bg-surface-hover !px-1.5 !text-xs"
              value={titleDraft}
              autoFocus
              onChange={(event) => setTitleDraft(event.target.value)}
              onBlur={submitTitle}
              onKeyDown={(event) => {
                if (event.key === 'Enter') submitTitle()
                if (event.key === 'Escape') setEditingTitle(false)
              }}
              onClick={(event) => event.stopPropagation()}
            />
          ) : (
            <span>{data.title}</span>
          )}
          <span
            className={`ml-auto rounded-pill bg-surface-hover px-[7px] py-px text-[10px] leading-4 whitespace-nowrap ${
              FILM_STATUS_TONE[filmStatus] ?? 'text-fg-muted'
            }`}
          >
            {filmStatus
                ? t(
                    filmStatus === 'pending'
                      ? 'studioNode.statusPending'
                      : filmStatus === 'rendering'
                        ? 'studioNode.statusRendering'
                        : filmStatus === 'ready'
                          ? 'studioNode.statusReady'
                          : filmStatus === 'stale'
                            ? 'studioNode.statusStale'
                            : filmStatus === 'empty'
                              ? 'studioNode.statusEmpty'
                              : 'studioNode.statusMissing'
                  )
                : ''}
          </span>
        </div>

        <div
          data-node-card
          className={`${CARD_CLASS} ${
            selected ? CARD_SELECTED_BORDER_CLASS : CARD_BORDER_CLASS
          }`}
          onDoubleClick={() => open()}
        >
          <div className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden [container-type:size]">
            {previewDoc && previewDoc.clips.length > 0 ? (
              <>
                <div
                  className="relative overflow-hidden bg-media-bg"
                  style={{
                    width: `min(100cqw, calc(100cqh * ${previewRatio}))`,
                    aspectRatio: String(previewRatio)
                  }}
                >
                  <TimelineCanvas
                    doc={previewDoc}
                    timeMs={previewTimeMs}
                    playing={previewPlaying}
                    renderScale={0.35}
                    className="block h-full w-full"
                  />
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="none"
                  className="nodrag nopan absolute top-1/2 left-1/2 !h-11 !w-11 -translate-x-1/2 -translate-y-1/2 !rounded-full !border !border-[var(--media-border-strong)] !bg-[var(--media-chip-bg)] !text-[15px] !text-media-text hover:!bg-[var(--media-chip-hover)] hover:!text-media-text"
                  title={previewPlaying ? t('studioNode.pausePreview') : t('studioNode.playPreview')}
                  onClick={(event) => {
                    event.stopPropagation()
                    if (previewPlaying) {
                      setPreviewPlaying(false)
                    } else {
                      setPreviewTimeMs(0)
                      setPreviewPlaying(true)
                    }
                  }}
                >
                  {previewPlaying ? '❚❚' : '▶'}
                </Button>
              </>
            ) : (
              <div
                className="relative overflow-hidden bg-media-bg"
                style={{
                  width: `min(100cqw, calc(100cqh * ${previewRatio}))`,
                  aspectRatio: String(previewRatio)
                }}
              >
                <Button
                  type="button"
                  variant="ghost"
                  size="none"
                  className="nodrag nopan flex !h-full w-full !flex-col !items-center !justify-center gap-1.5 !rounded-none !text-xs !font-normal !text-fg-subtle hover:!bg-transparent hover:!text-fg-muted"
                  onClick={open}
                >
                  <Icon name="film" size={34} />
                  <span>
                    {data.workflowSlot === 'generate'
                      ? t('studioNode.pendingTimeline')
                      : clipCount > 0
                        ? t('studioNode.livePreview')
                        : t('studioNode.noClips')}
                  </span>
                  <span className="text-[10.5px] text-fg-subtle opacity-80">
                    {data.workflowSlot === 'generate'
                      ? t('studioNode.doubleClickCreate')
                      : clipCount > 0
                        ? t('studioNode.clickExport')
                        : t('studioNode.doubleClickAdd')}
                  </span>
                </Button>
              </div>
            )}

            {busy ? (
              <div className="absolute bottom-2.5 left-2.5 rounded-md bg-[var(--media-chip-bg-strong)] px-2 py-[3px] text-[11px] text-media-text">
                {filmStatus === 'rendering'
                  ? t('studioNode.rendering', { percent: progress })
                  : t('studioNode.generating', { percent: progress })}
              </div>
            ) : null}
          </div>

          <div className="flex h-7 shrink-0 items-center justify-between gap-2 px-3 text-[11px] text-fg-subtle">
            <span className="flex min-w-0 items-center gap-1.5 overflow-hidden truncate whitespace-nowrap">
              {clipCount > 0
                ? t('studioNode.clipCount', { count: clipCount })
                : hasFilm
                  ? t('studioNode.exportVersion')
                  : t('studioNode.noClips')}
              <span className="text-fg-subtle opacity-70">·</span>
              {formatTimecode(durationMs)}
              {filmCurrent ? (
                <>
                  <span className="text-fg-subtle opacity-70">·</span>
                  {filmCurrent.width ?? '—'}×{filmCurrent.height ?? '—'}
                </>
              ) : null}
            </span>
          </div>

          <div className="nodrag nopan flex min-w-0 items-center gap-1 px-3 pb-2.5">
            <Button
              type="button"
              variant="ghost"
              size="xs"
              className={BTN_CLASS}
              title={t('studioNode.openStudio')}
              onClick={open}
            >
              <Icon name="film" size={12} />
              {t('studioNode.studio')}
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="xs"
              className={BTN_CLASS}
              title={t('studioNode.exportSubtitleVtt')}
              onClick={() => void exportSubtitles()}
            >
              VTT
            </Button>
            <ExportOptions disabled={busy} compact />
            <Button
              type="button"
              variant="primary"
              size="sm"
              className="ml-auto shrink-0 whitespace-nowrap !rounded-md !border-0 !px-2 !text-[11px] !font-semibold disabled:!cursor-not-allowed disabled:!opacity-40"
              onClick={() => void exportFilm()}
              disabled={filmStatus === 'empty' || filmStatus === 'missing'}
            >
              {busy
                ? t('studioNode.cancelExport')
                : hasFilm
                  ? t('studioNode.reExport')
                  : t('studioNode.exportFilm')}
            </Button>
          </div>
        </div>

        <Handle
          type="target"
          position={Position.Left}
          data-handle="left"
          title={t('studioNode.receiveAssets')}
        >
          <Icon name="plus" size={12} />
        </Handle>

        <Handle
          type="source"
          position={Position.Right}
          data-handle="right"
          title={t('studioNode.connectFilm')}
        >
          <Icon name="plus" size={12} />
        </Handle>
      </div>

    </>
  )
}
