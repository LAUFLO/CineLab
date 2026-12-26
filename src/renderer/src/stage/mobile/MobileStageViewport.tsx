import { useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { STAGE_ASPECTS, type StageAspect } from '@shared/stage-schema'
import { STAGE_LIGHTING_PRESETS, resolveStageLightingPreset } from '@shared/stage-lighting'
import { buildProgramTimeline } from '@shared/stage-program'
import { Icon } from '../../components/Icon'
import { Button, IconButton, Popover } from '../../components/ui'
import { StageBeginnerGuide } from '../StageBeginnerGuide'
import { StageDrawOverlay } from '../StageDrawOverlay'
import { StageViewport } from '../StageViewport'
import { applyLightingPresetId } from '../stage-list-actions'
import { useStageStore, type StageTransformMode } from '../stageStore'
import type { StageCanvasBridge } from '../useStageCanvasBridge'
import type { StageDrawController } from '../useStageDraw'
import {
  formatStageTime,
  MOBILE_STAGE_TRANSFORM_OPTIONS,
  STAGE_OVERLAY_PANEL_CLASS
} from './mobile-stage-utils'

interface MobileStageViewportProps {
  bridge: StageCanvasBridge
  draw: StageDrawController
  /** 属性/工具面板展开时隐藏视口（保持 StageViewport 挂载，保留截图/聚焦处理器） */
  hidden?: boolean
}

const CHIP_CLASS = 'absolute z-[4] !bg-[var(--ctl-glass)] backdrop-blur-[12px]'

/**
 * 移动端 3D 视口卡片：导演/机位视角切换、光照预设、机位画幅、播放条、
 * 变换模式工具条、手绘覆盖层提示 + 取消、新手向导 / 加载 / 空场景。
 */
export function MobileStageViewport({
  bridge,
  draw,
  hidden = false
}: MobileStageViewportProps) {
  const { t } = useTranslation('stage')
  const doc = useStageStore((state) => state.doc)
  const loading = useStageStore((state) => state.loading)
  const viewMode = useStageStore((state) => state.viewMode)
  const setViewMode = useStageStore((state) => state.setViewMode)
  const selectedObjectId = useStageStore((state) => state.selectedObjectId)
  const selectedCameraId = useStageStore((state) => state.selectedCameraId)
  const selectedShotId = useStageStore((state) => state.selectedShotId)
  const playbackScope = useStageStore((state) => state.playbackScope)
  const setPlaybackScope = useStageStore((state) => state.setPlaybackScope)
  const playing = useStageStore((state) => state.playing)
  const play = useStageStore((state) => state.play)
  const pause = useStageStore((state) => state.pause)
  const playbackMs = useStageStore((state) => state.playbackMs)
  const programMs = useStageStore((state) => state.programMs)
  const transformMode = useStageStore((state) => state.transformMode)
  const setTransformMode = useStageStore((state) => state.setTransformMode)
  const seek = useStageStore((state) => state.seek)
  const seekProgram = useStageStore((state) => state.seekProgram)
  const updateCamera = useStageStore((state) => state.updateCamera)
  const focusSelection = useStageStore((state) => state.focusSelection)

  const [viewOpen, setViewOpen] = useState(false)
  const [lightOpen, setLightOpen] = useState(false)
  const [aspectOpen, setAspectOpen] = useState(false)
  const viewRef = useRef<HTMLButtonElement>(null)
  const lightRef = useRef<HTMLButtonElement>(null)
  const aspectRef = useRef<HTMLButtonElement>(null)

  const timeline = useMemo(() => (doc ? buildProgramTimeline(doc) : null), [doc])
  const shot = doc?.shots.find((item) => item.id === selectedShotId)
  const shotDuration = shot?.durationMs ?? 5000
  const programDuration = timeline?.durationMs ?? 0
  const scopeDuration = playbackScope === 'program' ? programDuration : shotDuration
  const scopeTime = playbackScope === 'program' ? programMs : playbackMs
  const canPlay =
    playbackScope === 'program' ? programDuration > 0 : Boolean(shot)
  const hasCamera = Boolean(doc && doc.cameras.length > 0)
  const activeCameraId = selectedCameraId ?? doc?.activeCameraId ?? doc?.cameras[0]?.id
  const activeCamera = doc?.cameras.find((camera) => camera.id === activeCameraId)
  const lightingPreset = resolveStageLightingPreset(doc)
  const lightingLabel = lightingPreset
    ? t(lightingPreset.labelKey)
    : t('window.lighting')
  const showTransformTools =
    viewMode === 'director' && Boolean(selectedObjectId || selectedCameraId)

  const togglePlayback = (): void => {
    if (!canPlay) return
    if (playing) pause()
    else play()
  }

  const backToStart = (): void => {
    pause()
    if (playbackScope === 'program') seekProgram(0)
    else seek(0)
  }

  const toggleScope = (): void => {
    pause()
    setPlaybackScope(playbackScope === 'program' ? 'shot' : 'program')
  }

  const toggleView = (): void => {
    if (viewMode === 'director') {
      if (!hasCamera) return
      setViewMode('camera')
    } else {
      setViewMode('director')
    }
  }

  const selectAspect = (aspect: StageAspect): void => {
    if (!activeCamera) return
    updateCamera(activeCamera.id, { aspect })
    setAspectOpen(false)
  }

  return (
    <section
      className={hidden ? 'hidden' : 'relative mx-2.5 mt-2 shrink-0'}
      data-mobile-stage-viewport
    >
      <div className="flex flex-col overflow-hidden rounded-card border border-border bg-surface">
        <div
          className="relative overflow-hidden bg-media-bg"
          style={{ height: 'clamp(190px, 28dvh, 270px)' }}
        >
          <StageViewport />
          {draw.drawMode !== 'off' ? (
            <StageDrawOverlay draw={draw} showHint={false} />
          ) : null}

          <Button
          ref={viewRef}
          type="button"
          variant="secondary"
          size="sm"
          className={`${CHIP_CLASS} top-2 left-2`}
          onClick={() => setViewOpen(true)}
          aria-label={t('window.viewGroup')}
        >
          <Icon
            name={viewMode === 'camera' ? 'camera' : 'eye'}
            size={14}
          />
          <span>{viewMode === 'camera' ? t('window.cameraView') : t('window.directorView')}</span>
          <Icon name="chevron-down" size={12} />
        </Button>

        <Button
          ref={lightRef}
          type="button"
          variant="secondary"
          size="sm"
          className={`${CHIP_CLASS} top-2 right-2`}
          onClick={() => setLightOpen(true)}
          title={t('window.lightingTitle')}
          aria-label={t('window.lightingTitle')}
        >
          <Icon name="sun" size={14} />
          <span>{lightingLabel}</span>
          <Icon name="chevron-down" size={12} />
        </Button>

        {viewMode === 'camera' && activeCamera ? (
          <Button
            ref={aspectRef}
            type="button"
            variant="secondary"
            size="sm"
            className={`${CHIP_CLASS} top-12 right-2`}
            onClick={() => setAspectOpen(true)}
            aria-label={t('inspector.aspect')}
          >
            <Icon name="frame" size={14} />
            <span>{activeCamera.aspect ?? '16:9'}</span>
            <Icon name="chevron-down" size={12} />
          </Button>
        ) : null}

        {draw.drawMode !== 'off' ? (
          <div
            className={`absolute top-12 left-1/2 z-[4] flex max-w-[calc(100%-16px)] -translate-x-1/2 items-center gap-1.5 px-2 py-1 text-[10px] ${STAGE_OVERLAY_PANEL_CLASS}`}
          >
            <span className="truncate text-fg-muted">{draw.drawHint}</span>
            <Button
              type="button"
              variant="secondary"
              size="xs"
              className="shrink-0"
              onClick={() => {
                if (draw.drawPoints.length > 0) draw.cancelDraw()
                else draw.setDrawMode('off')
              }}
            >
              {t('window.cancel')}
            </Button>
          </div>
        ) : null}

        {loading ? (
          <div className="pointer-events-none absolute inset-0 z-[5] flex items-center justify-center bg-[var(--media-scrim)] px-6 text-center text-xs leading-relaxed text-media-text">
            {t('window.loadingScene')}
          </div>
        ) : null}
        {!loading && doc && doc.objects.length === 0 && !bridge.guideVisible ? (
          <div className="pointer-events-none absolute bottom-3 left-1/2 z-[4] w-[min(300px,calc(100%-24px))] -translate-x-1/2 rounded-card border border-[color-mix(in_srgb,var(--media-text)_18%,transparent)] bg-[var(--media-scrim)] px-3 py-2 text-center text-[11px] leading-relaxed text-media-text backdrop-blur-[8px]">
            {t('window.emptyScene')}
          </div>
        ) : null}
        </div>

        <div className="flex flex-col gap-1.5 bg-surface p-2">
          {showTransformTools ? (
            <div
              className="flex items-center gap-1 rounded-md bg-surface-hover p-1"
              role="group"
              aria-label={t('window.transformTools')}
            >
              {MOBILE_STAGE_TRANSFORM_OPTIONS.map((option) => {
                const cameraLocked =
                  Boolean(selectedCameraId) &&
                  !selectedObjectId &&
                  option.mode !== 'translate'
                const active = transformMode === option.mode
                return (
                  <Button
                    key={option.mode}
                    type="button"
                    variant="ghost"
                    size="xs"
                    disabled={cameraLocked}
                    title={
                      cameraLocked
                        ? t('window.cameraLockedHint')
                        : undefined
                    }
                    aria-pressed={active}
                    className={`min-w-0 flex-1 !px-2 !text-[11px] !font-medium whitespace-nowrap ${
                      active
                        ? '!bg-[var(--ctl-selected-bg)] !text-accent'
                        : ''
                    }`}
                    onClick={() =>
                      setTransformMode(option.mode as StageTransformMode)
                    }
                  >
                    {t(option.labelKey)}
                  </Button>
                )
              })}
              <IconButton
                variant="ghost"
                size="sm"
                label={t('mobile.focus')}
                title={t('mobile.focus')}
                onClick={() => focusSelection()}
              >
                <Icon name="target" size={14} />
              </IconButton>
            </div>
          ) : null}

          <div className="flex items-center gap-1.5">
            <IconButton
              variant="ghost"
              size="sm"
              label={t('mobile.backToStart')}
              title={t('mobile.backToStart')}
              onClick={backToStart}
            >
              <Icon name="step-back" size={14} />
            </IconButton>
            <IconButton
              variant="primary"
              shape="circle"
              size="sm"
              label={playing ? t('timeline.pause') : t('timeline.play')}
              title={playing ? t('timeline.pause') : t('timeline.play')}
              disabled={!canPlay}
              onClick={togglePlayback}
            >
              <Icon name={playing ? 'pause' : 'play'} size={14} />
            </IconButton>
            <span className="ml-0.5 text-[11px] font-semibold whitespace-nowrap tabular-nums">
              {formatStageTime(scopeTime)}{' '}
              <span className="font-medium text-fg-subtle">
                / {formatStageTime(scopeDuration)}
              </span>
            </span>
            <span className="min-w-0 flex-1" />
            <Button
              type="button"
              variant="secondary"
              size="xs"
              className="shrink-0 !px-2 !text-[11px] !font-medium"
              onClick={toggleScope}
            >
              {playbackScope === 'program'
                ? t('timeline.scopeProgram')
                : t('timeline.scopeShot')}
            </Button>
            {shot ? (
              <span className="hidden max-w-[72px] truncate text-[10px] whitespace-nowrap text-fg-subtle min-[390px]:inline">
                {shot.name ?? shot.id}
              </span>
            ) : null}
          </div>
        </div>
      </div>

      {bridge.guideVisible ? (
        <StageBeginnerGuide
          canGenerateFromScene={Boolean(bridge.stageReferenceImage())}
          onImportReference={() => void bridge.handleImportReference()}
          onGenerateFromScene={() => bridge.handleGenerateFromScene()}
          onDone={bridge.dismissGuide}
        />
      ) : null}

      <Popover
        open={viewOpen}
        onClose={() => setViewOpen(false)}
        anchorRef={viewRef}
        placement="bottom"
        align="start"
        width={200}
        ariaLabel={t('window.viewGroup')}
      >
        <div className="flex flex-col gap-1 p-1">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className={`w-full !justify-start !gap-2 ${
              viewMode === 'director'
                ? '!bg-[var(--ctl-selected-bg)] !text-accent'
                : ''
            }`}
            onClick={() => {
              setViewMode('director')
              setViewOpen(false)
            }}
          >
            <Icon name="eye" size={14} />
            <span>{t('window.directorView')}</span>
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className={`w-full !justify-start !gap-2 ${
              viewMode === 'camera'
                ? '!bg-[var(--ctl-selected-bg)] !text-accent'
                : ''
            }`}
            disabled={!hasCamera}
            onClick={() => {
              setViewMode('camera')
              setViewOpen(false)
            }}
          >
            <Icon name="camera" size={14} />
            <span>{t('window.cameraView')}</span>
          </Button>
        </div>
      </Popover>

      <Popover
        open={lightOpen}
        onClose={() => setLightOpen(false)}
        anchorRef={lightRef}
        placement="bottom"
        align="end"
        width={200}
        maxHeight={420}
        ariaLabel={t('window.lightingTitle')}
      >
        <div className="flex max-h-[min(60dvh,380px)] flex-col gap-1 overflow-y-auto p-1">
          {STAGE_LIGHTING_PRESETS.map((preset) => {
            const active = lightingPreset?.id === preset.id
            return (
              <Button
                key={preset.id}
                type="button"
                variant="ghost"
                size="sm"
                aria-pressed={active}
                className={`w-full !justify-start !gap-2 ${
                  active
                    ? '!bg-[var(--ctl-selected-bg)] !text-accent'
                    : ''
                }`}
                onClick={() => {
                  applyLightingPresetId(preset.id)
                  setLightOpen(false)
                }}
              >
                <Icon name="sun" size={14} />
                <span>{t(preset.labelKey)}</span>
              </Button>
            )
          })}
        </div>
      </Popover>

      <Popover
        open={aspectOpen}
        onClose={() => setAspectOpen(false)}
        anchorRef={aspectRef}
        placement="bottom"
        align="end"
        width={216}
        ariaLabel={t('inspector.aspect')}
      >
        <div className="grid grid-cols-3 gap-1 p-1">
          {STAGE_ASPECTS.map((aspect) => (
            <Button
              key={aspect}
              type="button"
              variant="ghost"
              size="sm"
              aria-pressed={activeCamera?.aspect === aspect}
              className={`!justify-center ${
                activeCamera?.aspect === aspect
                  ? '!bg-[var(--ctl-selected-bg)] !text-accent'
                  : ''
              }`}
              onClick={() => selectAspect(aspect)}
            >
              {aspect}
            </Button>
          ))}
        </div>
      </Popover>
    </section>
  )
}
