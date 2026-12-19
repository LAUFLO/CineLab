import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { createPortal } from 'react-dom'
import { Handle, Position, type NodeProps } from '@xyflow/react'
import { docDurationMs, formatTimecode } from '@shared/timeline-layout'
import type { OutputRef } from '@shared/canvas-schema'
import type { TimelineVideoCodec } from '@shared/ipc-contract'
import type { TimelineDoc } from '@shared/timeline-schema'
import { assetUrl } from '../../lib/asset-url'
import { Icon } from '../../components/Icon'

import {
  isStudioNode,
  useCanvasStore,
  type StudioNode
} from '../../stores/canvas'
import { useStudioStore } from '../../stores/studio'
import { useTimelineStore } from '../../stores/timeline'
import { useUIStore } from '../../stores/ui'
import { referencesFromDoc, upstreamSignature } from '../../studio/references'
import { VideoPlayer } from './VideoPlayer'
import { TimelineCanvas } from '../../studio/TimelineCanvas'
import { useTimelineAudio } from '../../studio/useTimelineAudio'
import {
  acquireAudioPlayback,
  acquireVideoPlayback,
  pauseAllPlayback,
  releaseAudioPlayback,
  releaseVideoPlayback
} from './playbackBudget'
import {
  getCachedTimeline,
  invalidateTimelineCache,
  setCachedTimeline
} from '../../studio/docCache'
import { Input, Button, IconButton, Select, useLayerStackZ } from '../../components/ui'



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
  '!h-7 gap-[5px] !rounded-md !border !border-border !bg-surface !px-2.5 !text-[11.5px] !font-normal !text-fg whitespace-nowrap hover:!bg-surface-hover hover:!text-fg'

export function StudioNodeView({ id, data, selected }: NodeProps<StudioNode>) {
  const { t } = useTranslation('canvas')
  const [editingTitle, setEditingTitle] = useState(false)
  const [titleDraft, setTitleDraft] = useState(data.title)
  const [exporting, setExporting] = useState(false)
  const [progress, setProgress] = useState(0)
  const [codec, setCodec] = useState<TimelineVideoCodec>('h264')
  const [previewOpen, setPreviewOpen] = useState(false)
  const previewZ = useLayerStackZ(previewOpen)
  const patchStudioNode = useCanvasStore((state) => state.patchStudioNode)
  const removeEdges = useCanvasStore((state) => state.removeEdges)
  const setStudioFilmStatus = useCanvasStore(
    (state) => state.setStudioFilmStatus
  )
  const applyStudioOutput = useCanvasStore((state) => state.applyStudioOutput)
  const openStudio = useStudioStore((state) => state.openStudio)
  const showToast = useUIStore((state) => state.showToast)

  const outputs = data.outputs ?? []
  const selectedIndex = outputs.findIndex(
    (item) => item.id === data.selectedOutputId
  )
  const currentIndex = selectedIndex >= 0 ? selectedIndex : 0
  const current = outputs[currentIndex] ?? null
  const filmStatus = data.filmStatus ?? (current ? 'ready' : 'pending')
  const busy = exporting || filmStatus === 'rendering'
  const assetSrc = current ? assetUrl(current.path, current.scope) : null
  const clipCount = data.clipCount ?? 0
  const [previewDoc, setPreviewDoc] = useState<TimelineDoc | null>(null)
  const previewRatio = previewDoc
    ? previewDoc.video.width / previewDoc.video.height
    : 16 / 9
  const [previewPlaying, setPreviewPlaying] = useState(false)
  const [previewTimeMs, setPreviewTimeMs] = useState(0)
  const [previewTab, setPreviewTab] = useState<'live' | 'exported'>('live')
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

  // 打开大预览时暂停节点小窗播放
  useEffect(() => {
    if (previewOpen) setPreviewPlaying(false)
  }, [previewOpen])

  // 关闭大预览或切到版本时释放出声名额
  useEffect(() => {
    if (previewOpen && previewTab !== 'live') {
      releaseAudioPlayback('studio-preview')
    }
  }, [previewOpen, previewTab])

  // 节点小窗/大预览播放时占用唯一出声名额，避免多个节点同时出声
  useEffect(() => {
    if (!previewPlaying) return
    acquireAudioPlayback('studio-preview', () => setPreviewPlaying(false))
    return () => releaseAudioPlayback('studio-preview')
  }, [previewPlaying])

  // 节点小窗与大预览共用同一套时间线音频；大预览切到导出页签时静音
  useTimelineAudio(
    previewDoc,
    previewPlaying && (!previewOpen || previewTab === 'live'),
    () => previewTimeMsRef.current
  )

  const durationMs =
    data.durationMs && data.durationMs > 0
      ? data.durationMs
      : Math.round((current?.duration ?? 0) * 1000)

  useEffect(() => {
    if (!previewOpen) return
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') setPreviewOpen(false)
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [previewOpen])

  const submitTitle = (): void => {
    const next = titleDraft.trim()
    setEditingTitle(false)
    if (next && next !== data.title) patchStudioNode(id, { title: next })
  }

  const open = (event?: React.MouseEvent): void => {
    event?.stopPropagation()
    openStudio(id)
  }

  const shiftVersion = (delta: number): void => {
    const next = outputs[currentIndex + delta]
    if (next) patchStudioNode(id, { selectedOutputId: next.id })
  }

  const deleteVersion = async (event: React.MouseEvent): Promise<void> => {
    event.stopPropagation()
    if (!current) return
    if (!window.confirm(t('studioNode.deleteVersionConfirm'))) {
      return
    }

    const output = current
    const remaining = outputs.filter((item) => item.id !== output.id)
    const nextSelected = remaining[0]

    const state = useCanvasStore.getState()
    const stillReferenced = state.nodes.some((node) => {
      if (node.id === id) return false
      const nodeOutputs = (node.data as { outputs?: { path: string }[] }).outputs
      return nodeOutputs?.some((item) => item.path === output.path) ?? false
    })

    patchStudioNode(id, {
      outputs: remaining,
      selectedOutputId: nextSelected?.id,
      filmStatus: remaining.length > 0 ? 'ready' : 'pending'
    })

    if (remaining.length === 0) {
      const edges = state.edges.filter((edge) => edge.source === id)
      if (edges.length > 0) {
        removeEdges(edges.map((edge) => edge.id))
      }
    }

    if (!stillReferenced) {
      await window.api.export.deleteFile(output.path).catch(() => undefined)
    }

    showToast(
      stillReferenced
        ? t('studioNode.deletedVersionReferenced')
        : t('studioNode.deletedVersion')
    )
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
      setStudioFilmStatus(id, current ? 'stale' : 'pending')
      showToast(error instanceof Error ? error.message : String(error), 'error')
      return null
    }
  }

  const exportFilm = async (event?: React.MouseEvent): Promise<void> => {
    event?.stopPropagation()
    if (busy) {
      void window.api.timeline.cancelExport()
      return
    }

    const loaded = await loadStudioDoc()
    if (!loaded) return
    const { studio, doc } = loaded

    if (!doc || doc.clips.length === 0) {
      setStudioFilmStatus(id, 'empty')
      showToast(t('studioNode.timelineEmpty'), 'error')
      return
    }

    const studioState = useStudioStore.getState()
    if (studioState.open && studioState.nodeId === id) {
      await window.api.timeline.save(studio.data.timelineId, doc)
    }

    pauseAllPlayback()
    setPreviewPlaying(false)
    showToast(t('studioNode.exportingPreviewPaused'))
    setExporting(true)
    setProgress(0)
    setStudioFilmStatus(id, 'rendering')

    const unsubscribe = window.api.timeline.onExportProgress((value) => {
      setProgress(Math.round((value.frame / value.total) * 100))
    })

    try {
      const result = await window.api.timeline.export(doc, { codec })
      if (result.canceled) {
        setStudioFilmStatus(id, current ? 'stale' : 'pending')
        showToast(t('studioNode.exportCancelled'))
        return
      }
      if (!result.ok || !result.path) {
        setStudioFilmStatus(id, current ? 'stale' : 'pending')
        showToast(t('studioNode.exportFailed'), 'error')
        return
      }

      const uniqueVideoPaths = [
        ...new Set(
          doc.clips
            .filter(
              (clip) =>
                clip.kind === 'video' && !clip.muted && Boolean(clip.media)
            )
            .map((clip) => clip.media!.path)
        )
      ]
      const videoHasAudio = (
        await Promise.all(
          uniqueVideoPaths.map((path) =>
            window.api.media
              .probe(path)
              .then((probe) => probe.hasAudio)
              .catch(() => false)
          )
        )
      ).some(Boolean)
      const hasAudio =
        videoHasAudio ||
        doc.clips.some(
          (clip) => clip.kind === 'audio' && !clip.muted && Boolean(clip.media)
        )

      const output: OutputRef = {
        id: `film_${Date.now().toString(36)}`,
        path: result.path,
        scope: 'project',
        kind: 'video',
        createdAt: new Date().toISOString(),
        model: t('studioNode.studio'),
        width: doc.video.width,
        height: doc.video.height,
        duration: docDurationMs(doc) / 1000,
        fps: doc.video.fps,
        hasAudio
      }

      applyStudioOutput(id, output)
      patchStudioNode(id, {
        upstreamAck: upstreamSignature(
          referencesFromDoc(doc),
          useCanvasStore.getState().nodes
        )
      })
      showToast(t('studioNode.exportedFilm', { path: result.path }))
    } catch (error) {
      setStudioFilmStatus(id, current ? 'stale' : 'pending')
      showToast(error instanceof Error ? error.message : String(error), 'error')
    } finally {
      unsubscribe()
      setExporting(false)
      setProgress(0)
      showToast(t('studioNode.exportFinished'))
    }
  }

  const exportSubtitles = async (event: React.MouseEvent): Promise<void> => {
    event.stopPropagation()

    const loaded = await loadStudioDoc()
    if (!loaded) return
    const { doc } = loaded

    if (!doc) {
      showToast(t('studioNode.timelineEmptySubtitle'), 'error')
      return
    }

    try {
      const path = await window.api.timeline.exportVtt(doc)
      showToast(t('studioNode.subtitleExported', { path }))
    } catch (error) {
      showToast(error instanceof Error ? error.message : String(error), 'error')
    }
  }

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
                {assetSrc ? (
                  <IconButton
                    label={t('studioNode.viewVersion')}
                    size="sm"
                    shape="circle"
                    variant="ghost"
                    className="nodrag nopan absolute right-2 top-2 !border !border-border !bg-surface/80 !text-fg-muted hover:!bg-surface hover:!text-fg"
                    onClick={(event) => {
                      event.stopPropagation()
                      setPreviewOpen(true)
                    }}
                  >
                    <Icon name="film" size={14} />
                  </IconButton>
                ) : null}
              </>
            ) : assetSrc ? (
              <>
                <div className="relative h-full w-full overflow-hidden bg-media-bg">
                  <video
                    key={current?.id}
                    src={assetSrc}
                    className="h-full w-full object-contain"
                    muted
                    playsInline
                    preload="auto"
                    onLoadedMetadata={(event) => {
                      const video = event.currentTarget
                      video.currentTime = Math.min(0.1, video.duration || 0)
                    }}
                  />
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="none"
                  className="nodrag nopan absolute top-1/2 left-1/2 !h-11 !w-11 -translate-x-1/2 -translate-y-1/2 !rounded-full !border !border-[var(--media-border-strong)] !bg-[var(--media-chip-bg)] !text-[15px] !text-media-text hover:!bg-[var(--media-chip-hover)] hover:!text-media-text"
                  title={t('studioNode.playFilm')}
                  onClick={(event) => {
                    event.stopPropagation()
                    setPreviewOpen(true)
                  }}
                >
                  ▶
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
                : current
                  ? t('studioNode.exportVersion')
                  : t('studioNode.noClips')}
              <span className="text-fg-subtle opacity-70">·</span>
              {formatTimecode(durationMs)}
              {current ? (
                <>
                  <span className="text-fg-subtle opacity-70">·</span>
                  {current.width ?? '—'}×{current.height ?? '—'}
                </>
              ) : null}
            </span>

            {outputs.length > 1 ? (
              <span className="nodrag nopan inline-flex shrink-0 items-center gap-0.5">
                <Button
                  type="button"
                  variant="ghost"
                  size="none"
                  className="!h-[18px] !w-[18px] !rounded-pill !text-[11px] !text-inherit enabled:hover:!bg-[var(--media-hover)] disabled:!cursor-default disabled:!opacity-35"
                  title={t('studioNode.earlierVersions')}
                  disabled={currentIndex >= outputs.length - 1}
                  onClick={(event) => {
                    event.stopPropagation()
                    shiftVersion(1)
                  }}
                >
                  ‹
                </Button>
                <span className="px-0.5 tabular-nums">
                  {outputs.length - currentIndex}/{outputs.length}
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="none"
                  className="!h-[18px] !w-[18px] !rounded-pill !text-[11px] !text-inherit enabled:hover:!bg-[var(--media-hover)] disabled:!cursor-default disabled:!opacity-35"
                  title={t('studioNode.laterVersions')}
                  disabled={currentIndex <= 0}
                  onClick={(event) => {
                    event.stopPropagation()
                    shiftVersion(-1)
                  }}
                >
                  ›
                </Button>
              </span>
            ) : null}

            {current ? (
              <Button
                type="button"
                variant="ghost"
                size="none"
                className="!h-[18px] !w-[18px] !rounded-pill !text-[11px] !text-inherit enabled:hover:!bg-[var(--media-hover)]"
                title={t('studioNode.deleteVersion')}
                onClick={(event) => void deleteVersion(event)}
              >
                <Icon name="trash" size={10} />
              </Button>
            ) : null}
          </div>

          <div className="nodrag nopan flex items-center gap-1.5 px-2.5 pb-2.5">
            <Button
              type="button"
              variant="ghost"
              size="none"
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
              size="none"
              className={BTN_CLASS}
              title={t('studioNode.exportSubtitleVtt')}
              onClick={(event) => void exportSubtitles(event)}
            >
              VTT
            </Button>
            <Select
              className="nodrag nopan !w-auto !min-w-0 !flex-none !rounded-md !bg-surface !px-2 !text-[11.5px]"
              title={t('studioNode.exportEncoding')}
              value={codec}
              disabled={busy}
              options={[
                { value: 'h264', label: 'H.264' },
                { value: 'hevc', label: 'HEVC' },
                { value: 'av1', label: 'AV1' }
              ]}
              onChange={(value) => setCodec(value as TimelineVideoCodec)}
            />
            <Button
              type="button"
              variant="primary"
              size="sm"
              className="ml-auto !rounded-md !border-0 !px-2.5 !text-[11.5px] !font-semibold disabled:!cursor-not-allowed disabled:!opacity-40"
              onClick={(event) => void exportFilm(event)}
              disabled={filmStatus === 'empty' || filmStatus === 'missing'}
            >
              {busy
              ? t('studioNode.cancelExport')
              : current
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

      {previewOpen && (current || (previewDoc && previewDoc.clips.length > 0))
        ? createPortal(
            <div
              className="cm-mobile-media-overlay fixed inset-0 flex items-center justify-center bg-overlay p-12"
              style={{ zIndex: previewZ }}
              onPointerDown={() => setPreviewOpen(false)}
            >
              <div
                className="relative flex aspect-video max-h-[calc(100vh-96px)] w-[min(1280px,calc(100vw-96px))] items-center justify-center overflow-hidden rounded-card bg-media-bg shadow-float"
                onPointerDown={(event) => event.stopPropagation()}
              >
                <div className="nodrag nopan absolute top-3 left-3 z-10 flex gap-1 rounded-pill bg-[var(--media-chip-bg)] p-1 backdrop-blur">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className={`!rounded-pill !px-3 !text-[11.5px] ${ previewTab === 'live' ? '!bg-[var(--media-hover)] !text-media-text' : '!text-media-text/70' }`}
                    onClick={() => setPreviewTab('live')}
                    disabled={!previewDoc || previewDoc.clips.length === 0}
                  >
                    {t('studioNode.livePreviewLabel')}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className={`!rounded-pill !px-3 !text-[11.5px] ${ previewTab === 'exported' ? '!bg-[var(--media-hover)] !text-media-text' : '!text-media-text/70' }`}
                    onClick={() => setPreviewTab('exported')}
                    disabled={!current}
                  >
                    {t('studioNode.versionLabel')}
                  </Button>
                </div>

                {previewTab === 'live' && previewDoc && previewDoc.clips.length > 0 ? (
                  <>
                    <TimelineCanvas
                      doc={previewDoc}
                      timeMs={previewTimeMs}
                      playing={previewPlaying}
                      renderScale={0.5}
                      className="block max-h-full max-w-full"
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="none"
                      className="nodrag nopan absolute bottom-6 left-1/2 !h-11 !w-11 -translate-x-1/2 !rounded-full !border !border-[var(--media-border-strong)] !bg-[var(--media-chip-bg)] !text-[15px] !text-media-text hover:!bg-[var(--media-chip-hover)] hover:!text-media-text"
                      title={previewPlaying ? t('studioNode.pausePreview') : t('studioNode.playPreview')}
                      onClick={() => {
                        if (previewPlaying) {
                          releaseAudioPlayback('studio-preview')
                          setPreviewPlaying(false)
                        } else {
                          acquireAudioPlayback('studio-preview', () =>
                            setPreviewPlaying(false)
                          )
                          setPreviewTimeMs(0)
                          setPreviewPlaying(true)
                        }
                      }}
                    >
                      {previewPlaying ? '❚❚' : '▶'}
                    </Button>
                  </>
                ) : previewTab === 'live' ? (
                  <div className="flex h-full w-full items-center justify-center text-[12px] text-media-text/60">
                    {t('studioNode.timelineEmptyTitle')}
                  </div>
                ) : current ? (
                  <VideoPlayer
                    src={assetUrl(current.path, current.scope)}
                    path={current.path}
                    fps={current.fps}
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center text-[12px] text-media-text/60">
                    {t('studioNode.noVersions')}
                  </div>
                )}
              </div>
            </div>,
            document.body
          )
        : null}
    </>
  )
}
