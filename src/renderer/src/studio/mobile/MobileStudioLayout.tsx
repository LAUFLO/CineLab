import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { docDurationMs, formatTimecode } from '@shared/timeline-layout'
import { createClip, createTrack, type TimelineTrack } from '@shared/timeline-schema'
import { Icon, type IconName } from '../../components/Icon'
import { Button, IconButton, Popover } from '../../components/ui'
import { ExportOptions } from '../ExportOptions'
import type { SaveState } from '../StudioTopBar'
import { MobileAgentButton } from '../../canvas/mobile/MobileAgentButton'
import { MEDIA_BTN_CLASS } from '../../canvas/nodes/VideoPlayer'
import { useStudioStore } from '../../stores/studio'
import { useTimelineStore } from '../../stores/timeline'
import { useUIStore } from '../../stores/ui'
import { PreviewStage } from '../PreviewStage'
import { MobileStudioPanel } from './MobileStudioPanel'
import {
  MobileStudioTimeline,
  type MobileStudioTimelineHandle
} from './MobileStudioTimeline'
import { MobileStudioToolsPanel } from './MobileStudioToolsPanel'
import { useMobileStudioExport } from './useMobileStudioExport'
import { useMobileTimelineTools } from './useMobileTimelineTools'
import { RATIO_OPTIONS, subtitleTextStyle } from './mobile-studio-utils'

const GLASS_CLASS =
  'border border-[var(--ctl-secondary-border)] bg-[var(--ctl-glass)] shadow-[var(--ctl-secondary-shadow)] backdrop-blur-[12px]'

/**
 * 移动端剪辑室竖屏布局：
 * 顶栏 → 预览/播放条 → 三轨时间线（左列固定添加按钮）→ 工作面板（素材/属性，flex-1 填满）→ 底部 dock。
 * 与桌面 StudioWindow 共用同一套 store、加载/保存流程与时间线命令。
 */
function MobileTimecode({ totalMs }: { totalMs: number }) {
  const playheadMs = useTimelineStore((state) => state.playheadMs)
  return (
    <span className="ml-1 tabular-nums text-xs text-fg">
      {formatTimecode(playheadMs)}{' '}
      <span className="text-fg-subtle">/ {formatTimecode(totalMs)}</span>
    </span>
  )
}

const SAVE_KEY = {
  saved: 'topBar.saved',
  dirty: 'topBar.unsaved',
  saving: 'topBar.saving',
  error: 'topBar.saveFailed'
} as const satisfies Record<SaveState, string>

export function MobileStudioLayout({
  saveState = 'saved',
  onRetrySave
}: {
  saveState?: SaveState
  onRetrySave?: () => void
} = {}) {
  const { t } = useTranslation('studio')
  const close = useStudioStore((state) => state.closeStudio)
  const setScriptFilmOpen = useStudioStore((state) => state.setScriptFilmOpen)
  const doc = useTimelineStore((state) => state.doc)
  const playing = useTimelineStore((state) => state.playing)
  const togglePlay = useTimelineStore((state) => state.togglePlay)
  const pause = useTimelineStore((state) => state.pause)
  const setPlayhead = useTimelineStore((state) => state.setPlayhead)
  const dispatch = useTimelineStore((state) => state.dispatch)
  const showToast = useUIStore((state) => state.showToast)

  const {
    busy: exportBusy,
    progress: exportProgress,
    exportFilm,
    exportSubtitles
  } = useMobileStudioExport()

  const [panel, setPanel] = useState<'assets' | 'props'>('assets')
  const [expanded, setExpanded] = useState(false)
  const [targetTrackId, setTargetTrackId] = useState<string | null>(null)
  const [muted, setMuted] = useState(false)
  const [moreOpen, setMoreOpen] = useState(false)
  const [ratioOpen, setRatioOpen] = useState(false)
  const [toolsOpen, setToolsOpen] = useState(false)
  const moreRef = useRef<HTMLButtonElement>(null)
  const ratioRef = useRef<HTMLButtonElement>(null)
  const toolsRef = useRef<HTMLButtonElement>(null)
  const timelineRef = useRef<MobileStudioTimelineHandle>(null)

  useEffect(() => {
    if (!targetTrackId) return
    if (!doc || !doc.tracks.some((track) => track.id === targetTrackId)) {
      setTargetTrackId(null)
    }
  }, [doc, targetTrackId])

  const totalMs = doc ? docDurationMs(doc) : 0
  const ratio = doc ? doc.video.width / doc.video.height : 16 / 9
  const ratioLabel = doc
    ? (RATIO_OPTIONS.find(
        (item) => item.width === doc.video.width && item.height === doc.video.height
      )?.label ?? `${doc.video.width}×${doc.video.height}`)
    : '16:9'
  const handleTogglePlay = (): void => {
    if (!doc) return
    const state = useTimelineStore.getState()
    if (!playing && totalMs > 0 && state.playheadMs >= totalMs - 1) setPlayhead(0)
    togglePlay()
  }

  const addSubtitleAtPlayhead = (): void => {
    const state = useTimelineStore.getState()
    const currentDoc = state.doc
    if (!currentDoc) return
    let track = currentDoc.tracks.find((item) => item.kind === 'subtitle')
    if (!track) {
      const index =
        currentDoc.tracks.filter((item) => item.kind === 'subtitle').length + 1
      track = createTrack('subtitle', t('titles.subtitleTrack', { index }))
      state.dispatch({ op: 'addTrack', track })
    }
    const content = t('titles.newSubtitle')
    const clip = createClip({
      trackId: track.id,
      kind: 'text',
      name: content,
      startMs: Math.max(0, Math.round(state.playheadMs)),
      durationMs: 3000,
      text: subtitleTextStyle(content)
    })
    state.dispatch({ op: 'addClip', clip })
    state.select([clip.id])
    setPanel('props')
    setExpanded(false)
    setTargetTrackId(null)
  }

  const splitAtPlayhead = (): void => {
    const state = useTimelineStore.getState()
    const currentDoc = state.doc
    if (!currentDoc) return
    const selected = new Set(state.selectedIds)
    const targets = currentDoc.clips.filter((clip) => {
      if (selected.size > 0 && !selected.has(clip.id)) return false
      return (
        clip.startMs < state.playheadMs &&
        clip.startMs + clip.durationMs > state.playheadMs
      )
    })
    if (targets.length === 0) {
      showToast(t('mobile.playheadNotOnClip'), 'error')
      return
    }
    state.dispatch({
      op: 'splitClips',
      clipIds: targets.map((clip) => clip.id),
      atMs: state.playheadMs
    })
  }

  const tools = useMobileTimelineTools({
    onAddSubtitle: addSubtitleAtPlayhead,
    onSplitAtPlayhead: splitAtPlayhead,
    onZoomIn: () => timelineRef.current?.zoomBy(1.6),
    onZoomOut: () => timelineRef.current?.zoomBy(1 / 1.6)
  })

  const handleTrackAdd = (track: TimelineTrack): void => {
    if (track.kind === 'subtitle') {
      addSubtitleAtPlayhead()
      return
    }
    setTargetTrackId(track.id)
    setPanel('assets')
    setExpanded(false)
    setRatioOpen(false)
    setToolsOpen(false)
    const studio = useStudioStore.getState()
    if (track.kind === 'video' && studio.tab === 'sounds') studio.setTab('linked')
  }

  const openDockPanel = (next: 'assets' | 'props'): void => {
    setPanel(next)
    setExpanded(false)
    setTargetTrackId(null)
    setRatioOpen(false)
    setToolsOpen(false)
  }

  const handleSelectClip = (): void => {
    setPanel('props')
    setTargetTrackId(null)
  }

  const handleToggleExpand = (): void => {
    setExpanded((value) => !value)
    setRatioOpen(false)
    setMoreOpen(false)
    setToolsOpen(false)
  }

  const changeRatio = (width: number, height: number): void => {
    if (!doc) return
    dispatch({
      op: 'setTimelineVideo',
      video: { ...doc.video, width, height }
    })
    setRatioOpen(false)
    setMoreOpen(false)
  }

  const renderRatioButtons = () => (
    <div className="grid grid-cols-3 gap-1">
      {RATIO_OPTIONS.map((item) => {
        const active =
          doc?.video.width === item.width && doc?.video.height === item.height
        return (
          <Button
            key={item.label}
            type="button"
            variant="secondary"
            size="xs"
            className={
              active
                ? '!border-[var(--ctl-selected-border)] !bg-[var(--ctl-selected-bg)] !text-accent'
                : ''
            }
            onClick={() => changeRatio(item.width, item.height)}
          >
            {item.label}
          </Button>
        )
      })}
    </div>
  )

  const renderDockButton = (
    key: string,
    icon: IconName,
    label: string,
    active: boolean,
    onClick: () => void
  ) => (
    <Button
      key={key}
      type="button"
      variant="ghost"
      size="none"
      className={`cm-mobile-dock-btn cm-mobile-dock-btn--node ${
        active ? 'is-active' : ''
      }`}
      onClick={onClick}
      aria-label={label}
      title={label}
    >
      <Icon name={icon} size={15} />
      <span className="cm-mobile-dock-btn-label">{label}</span>
    </Button>
  )

  return (
    <div
      className="relative flex h-full min-h-0 flex-col overflow-hidden bg-canvas text-fg"
      style={{
        paddingTop: 'env(safe-area-inset-top, 0px)',
        paddingBottom: 'env(safe-area-inset-bottom, 0px)'
      }}
    >
      <header className="flex shrink-0 items-center gap-2 px-2.5 pt-1">
        <IconButton
          label={t('topBar.backToCanvas')}
          variant="secondary"
          shape="circle"
          className="shrink-0 !bg-[var(--ctl-glass)] backdrop-blur-[12px]"
          onClick={close}
        >
          <Icon name="chevron-left" size={16} />
        </IconButton>
        <div
          className={`flex h-10 min-w-0 flex-1 items-center gap-1.5 rounded-card px-3 ${GLASS_CLASS}`}
        >
          <Icon name="film" size={14} className="text-fg-muted" />
          <span className="truncate text-[13px] font-semibold leading-none">
            {t('topBar.title', {
              name: doc?.name ?? t('topBar.untitledProject')
            })}
          </span>
          <span className="min-w-0 flex-1" />
          <span className="flex shrink-0 items-center gap-1 whitespace-nowrap text-[10px] leading-none text-fg-subtle">
            <i
              className={`block size-1.5 rounded-full ${
                saveState === 'error'
                  ? 'bg-danger'
                  : saveState === 'dirty'
                    ? 'bg-warning'
                    : saveState === 'saving'
                      ? 'bg-accent'
                      : 'bg-success'
              }`}
            />
            {t(SAVE_KEY[saveState])}
            {saveState === 'error' && onRetrySave ? (
              <Button type="button" variant="secondary" size="xs" onClick={onRetrySave}>
                {t('topBar.retrySave')}
              </Button>
            ) : null}
          </span>
        </div>
        <IconButton
          ref={moreRef}
          label={t('mobile.more')}
          variant="secondary"
          shape="circle"
          className="shrink-0 !bg-[var(--ctl-glass)] backdrop-blur-[12px]"
          onClick={() => setMoreOpen(true)}
        >
          <Icon name="more" size={16} />
        </IconButton>
      </header>

      {!expanded ? (
        <>
          <section
            data-preview-card
            className="relative mx-2.5 mt-2 flex min-h-0 shrink-0 flex-col gap-1.5 overflow-hidden rounded-card border border-border bg-surface p-2"
            style={{
              height:
                'calc(min(calc((100vw - 20px) * 0.5625), 21dvh) + 44px)'
            }}
          >
            <div className="relative flex min-h-0 min-w-0 flex-1 items-center justify-center overflow-hidden rounded-card [container-type:size]">
              <div
                data-preview-box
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
                  className="pointer-events-none absolute left-1/2 top-1/2 flex -translate-x-1/2 -translate-y-1/2 flex-col items-center justify-center gap-1 rounded-card border border-dashed border-[color-mix(in_srgb,var(--media-text)_35%,transparent)] text-[12px] text-media-text"
                  style={{
                    width: `min(100cqw, calc(100cqh * ${ratio}))`,
                    aspectRatio: String(ratio)
                  }}
                >
                  <span>{t('preview.emptyTitle')}</span>
                  <small className="text-[10px] opacity-75">
                    {t('mobile.emptyHint')}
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
                aria-label={t('preview.backToStart')}
              >
                <Icon name="step-back" size={14} />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="none"
                className={MEDIA_BTN_CLASS}
                onClick={handleTogglePlay}
                title={playing ? t('preview.pause') : t('preview.play')}
                aria-label={playing ? t('preview.pause') : t('preview.play')}
              >
                <Icon name={playing ? 'pause' : 'play'} size={14} />
              </Button>
              <MobileTimecode totalMs={totalMs} />
              <span className="flex-1" />
              <Button
                type="button"
                variant="ghost"
                size="none"
                className={MEDIA_BTN_CLASS}
                onClick={() => setMuted((value) => !value)}
                title={muted ? t('preview.unmute') : t('preview.mute')}
                aria-label={muted ? t('preview.unmute') : t('preview.mute')}
              >
                <Icon name={muted ? 'volume-mute' : 'volume'} size={15} />
              </Button>
            </div>
            <Button
              ref={ratioRef}
              type="button"
              variant="secondary"
              size="xs"
              className="absolute right-2 top-2 z-[2] !gap-1.5 !bg-[var(--ctl-glass)] !px-2 !text-[10px] !font-medium backdrop-blur-[6px]"
              onClick={() => setRatioOpen(true)}
              aria-label={t('mobile.ratio')}
            >
              <span>{ratioLabel}</span>
              <Icon name="chevron-down" size={10} />
            </Button>
          </section>

          <MobileStudioTimeline
            ref={timelineRef}
            addTargetTrackId={panel === 'assets' ? targetTrackId : null}
            onAddTrack={handleTrackAdd}
            onSelectClip={handleSelectClip}
            multiSelect={tools.multiSelect}
          />
        </>
      ) : null}

      <MobileStudioPanel
        panel={panel}
        expanded={expanded}
        onToggleExpand={handleToggleExpand}
        targetTrackId={targetTrackId}
        onClearTarget={() => setTargetTrackId(null)}
      />

      {!expanded ? (
        <div className="mx-2.5 mb-1 mt-2 flex shrink-0 items-center justify-center gap-2">
          <div
            className="cm-mobile-dock animate-[panel-in_140ms_ease-out]"
            role="toolbar"
            aria-label={t('mobile.dockLabel')}
          >
            {renderDockButton('assets', 'grid', t('mobile.panelAssets'), panel === 'assets', () => openDockPanel('assets'))}
            {renderDockButton('props', 'layers', t('mobile.panelProps'), panel === 'props', () => openDockPanel('props'))}
            <Button
              ref={toolsRef}
              type="button"
              variant="ghost"
              size="none"
              className={`cm-mobile-dock-btn cm-mobile-dock-btn--node ${
                tools.active || toolsOpen ? 'is-active' : ''
              }`}
              onClick={() => {
                setMoreOpen(false)
                setRatioOpen(false)
                setToolsOpen((value) => !value)
              }}
              aria-label={t('mobile.tools')}
              title={t('mobile.tools')}
              aria-haspopup="menu"
              aria-expanded={toolsOpen}
            >
              <Icon name="settings" size={15} />
              <span className="cm-mobile-dock-btn-label">{t('mobile.tools')}</span>
            </Button>
            <span className="mx-0.5 h-4 w-px shrink-0 bg-divider" />
            <Button
              type="button"
              variant="primary"
              size="sm"
              className="shrink-0 !gap-1.5 !px-2.5 !text-[11px]"
              disabled={!doc}
              onClick={() => void exportFilm()}
            >
              <Icon name={exportBusy ? 'close' : 'upload'} size={14} />
              <span>
                {exportBusy
                  ? exportProgress > 0
                    ? `${t('mobile.cancelExport')} ${exportProgress}%`
                    : t('mobile.cancelExport')
                  : t('mobile.export')}
              </span>
            </Button>
          </div>
          <MobileAgentButton />
        </div>
      ) : null}

      <Popover
        open={moreOpen}
        onClose={() => setMoreOpen(false)}
        anchorRef={moreRef}
        placement="bottom"
        align="end"
        width={300}
        ariaLabel={t('mobile.more')}
      >
        <div className="flex flex-col gap-2.5 p-1">
          <section className="flex flex-col gap-1.5">
            <span className="px-1 text-[10px] font-medium text-fg-subtle">
              {t('mobile.ratio')}
            </span>
            {renderRatioButtons()}
          </section>
          <section className="flex flex-col gap-1.5">
            <span className="px-1 text-[10px] font-medium text-fg-subtle">
              {t('mobile.exportCodec')}
            </span>
            <ExportOptions disabled={exportBusy} />
          </section>
          <section className="flex flex-col gap-1">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              className="w-full !justify-start !gap-2"
              onClick={() => {
                setMoreOpen(false)
                setScriptFilmOpen(true)
              }}
            >
              <Icon name="sparkles" size={14} />
              <span>{t('scriptFilm.open')}</span>
            </Button>
          </section>
          <section className="flex flex-col gap-1">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              className="w-full !justify-start !gap-2"
              onClick={() => {
                setMoreOpen(false)
                void exportSubtitles()
              }}
            >
              <Icon name="download" size={14} />
              <span>{t('mobile.exportVtt')}</span>
            </Button>
            {doc ? (
              <span className="px-1 text-[10px] tabular-nums text-fg-subtle">
                {formatTimecode(docDurationMs(doc))} · {doc.video.fps}fps
              </span>
            ) : null}
          </section>
        </div>
      </Popover>

      <Popover
        open={ratioOpen}
        onClose={() => setRatioOpen(false)}
        anchorRef={ratioRef}
        placement="bottom"
        align="end"
        width={240}
        ariaLabel={t('mobile.ratio')}
      >
        <div className="flex flex-col gap-1.5 p-1">
          <span className="px-1 text-[10px] font-medium text-fg-subtle">
            {t('mobile.ratio')}
          </span>
          {renderRatioButtons()}
        </div>
      </Popover>

      <MobileStudioToolsPanel
        open={toolsOpen && !expanded}
        onClose={() => setToolsOpen(false)}
        anchorRef={toolsRef}
        tools={tools}
      />
    </div>
  )
}
