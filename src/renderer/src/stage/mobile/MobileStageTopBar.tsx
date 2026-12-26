import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Icon } from '../../components/Icon'
import { SAVE_STATE_TONE } from '../../components/SaveStatus'
import { Button, IconButton, NativeSelect, Popover } from '../../components/ui'
import { useStageStore } from '../stageStore'
import type { StageCanvasBridge } from '../useStageCanvasBridge'
import type { StageDrawController } from '../useStageDraw'
import type { StageExportController } from '../useStageExport'
import { STAGE_GLASS_CLASS } from './mobile-stage-utils'

interface MobileStageTopBarProps {
  bridge: StageCanvasBridge
  draw: StageDrawController
  exportController: StageExportController
}

const DRAW_MODES = [
  { mode: 'off', labelKey: 'window.drawOff' },
  { mode: 'camera', labelKey: 'window.drawCamera' },
  { mode: 'object', labelKey: 'window.drawObject' },
  { mode: 'follow', labelKey: 'window.drawFollow' }
] as const

/** 移动端导演台顶栏：返回画布 / 标题 + 保存状态 / 更多（导入、路径、场景生成、导出截图、撤销保存） */
export function MobileStageTopBar({
  bridge,
  draw,
  exportController
}: MobileStageTopBarProps) {
  const { t } = useTranslation('stage')
  const doc = useStageStore((state) => state.doc)
  const loading = useStageStore((state) => state.loading)
  const saveState = useStageStore((state) => state.saveState)
  const retrySave = useStageStore((state) => state.retrySave)
  const closeStage = useStageStore((state) => state.closeStage)
  const undo = useStageStore((state) => state.undo)
  const redo = useStageStore((state) => state.redo)
  const saveNow = useStageStore((state) => state.saveNow)
  const history = useStageStore((state) => state.history)
  const selectedObjectId = useStageStore((state) => state.selectedObjectId)
  const selectedShotId = useStageStore((state) => state.selectedShotId)

  const [moreOpen, setMoreOpen] = useState(false)
  const [panoramaOpen, setPanoramaOpen] = useState(false)
  const moreRef = useRef<HTMLButtonElement>(null)

  const importDisabled = !doc || bridge.importing || bridge.generatingScene
  const canGenerate = Boolean(bridge.stageReferenceImage())
  const generateDisabled = !doc || bridge.generatingScene || !canGenerate
  const saveLabels = {
    saved: t('window.saveSaved'),
    dirty: t('window.saveDirty'),
    saving: loading ? t('window.saveLoading') : t('window.saveSaving'),
    error: t('window.saveError')
  } as const
  const panoramaCandidates = panoramaOpen ? bridge.panoramaCandidates() : []

  const closeMore = (): void => {
    setMoreOpen(false)
    setPanoramaOpen(false)
  }

  return (
    <header
      className="flex shrink-0 items-center gap-2 px-2.5 pt-1"
      style={{ paddingTop: 'max(4px, env(safe-area-inset-top, 0px))' }}
    >
      <IconButton
        label={t('mobile.back')}
        title={t('mobile.back')}
        variant="secondary"
        shape="circle"
        className="shrink-0 !bg-[var(--ctl-glass)] backdrop-blur-[12px]"
        onClick={closeStage}
      >
        <Icon name="chevron-left" size={16} />
      </IconButton>
      <div
        className={`flex h-10 min-w-0 flex-1 items-center gap-1.5 rounded-card px-3 ${STAGE_GLASS_CLASS}`}
      >
        <Icon name="frame" size={14} className="text-fg-muted" />
        <span className="truncate text-[13px] leading-none font-semibold">
          {doc?.name ?? t('window.title')}
        </span>
        <span className="min-w-0 flex-1" />
        <span
          className="flex shrink-0 items-center gap-1 text-[10px] leading-none whitespace-nowrap text-fg-subtle"
          role="status"
        >
          <i
            className={`block size-1.5 rounded-full ${
              saveState === 'error'
                ? SAVE_STATE_TONE.error
                : saveState === 'dirty'
                  ? SAVE_STATE_TONE.dirty
                  : saveState === 'saving'
                    ? SAVE_STATE_TONE.saving
                    : SAVE_STATE_TONE.saved
            }`}
          />
          {saveLabels[saveState]}
          {saveState === 'error' ? (
            <Button
              type="button"
              variant="secondary"
              size="xs"
              className="!px-1.5"
              onClick={() => void retrySave()}
            >
              {t('window.retrySave')}
            </Button>
          ) : null}
        </span>
      </div>
      <IconButton
        ref={moreRef}
        label={t('mobile.more')}
        title={t('mobile.more')}
        variant="secondary"
        shape="circle"
        className="shrink-0 !bg-[var(--ctl-glass)] backdrop-blur-[12px]"
        onClick={() => setMoreOpen(true)}
      >
        <Icon name="more" size={16} />
      </IconButton>

      <Popover
        open={moreOpen}
        onClose={closeMore}
        anchorRef={moreRef}
        placement="bottom"
        align="end"
        width={306}
        maxHeight={560}
        ariaLabel={t('mobile.more')}
      >
        <div className="flex max-h-[min(70dvh,560px)] flex-col gap-2 overflow-y-auto p-1">
          <section className="flex flex-col gap-1.5 rounded-card bg-surface-hover p-1.5">
            <span className="px-1 text-[10px] font-medium text-fg-subtle">
              {t('window.import')}
            </span>
            <div className="grid grid-cols-1 gap-1">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                className="w-full !justify-start !gap-2"
                disabled={importDisabled}
                onClick={() => {
                  closeMore()
                  void bridge.handleImportReference()
                }}
              >
                <Icon name="image" size={14} />
                <span>{t('window.importReference')}</span>
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                className="w-full !justify-start !gap-2"
                disabled={importDisabled}
                onClick={() => {
                  closeMore()
                  void bridge.handleImportModel()
                }}
              >
                <Icon name="model3d" size={14} />
                <span>{t('window.importModel')}</span>
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                className="w-full !justify-start !gap-2"
                disabled={importDisabled}
                onClick={() => setPanoramaOpen((open) => !open)}
              >
                <Icon name="image" size={14} />
                <span>{t('window.panorama')}…</span>
              </Button>
              {panoramaOpen ? (
                <div className="flex flex-col gap-1 rounded-md bg-surface p-1">
                  {panoramaCandidates.length > 0 ? (
                    panoramaCandidates.map((candidate) => (
                      <Button
                        key={candidate.id}
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="w-full !justify-start !gap-2"
                        onClick={() => {
                          bridge.handlePanoramaBackground(candidate.url)
                          closeMore()
                        }}
                      >
                        <Icon name="image" size={13} />
                        <span className="truncate">{candidate.label}</span>
                      </Button>
                    ))
                  ) : (
                    <span className="px-1.5 py-1 text-[10px] text-fg-subtle">
                      {t('window.panoramaEmpty')}
                    </span>
                  )}
                </div>
              ) : null}
            </div>
          </section>

          <section className="flex flex-col gap-1.5 rounded-card bg-surface-hover p-1.5">
            <span className="px-1 text-[10px] font-medium text-fg-subtle">
              {t('mobile.generate')}
            </span>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              className="w-full !justify-start !gap-2"
              disabled={generateDisabled}
              onClick={() => {
                closeMore()
                bridge.handleGenerateFromScene()
              }}
            >
              <Icon name="sparkles" size={14} />
              <span>
                {bridge.generatingScene
                  ? t('window.generateScene')
                  : canGenerate
                    ? t('window.generate')
                    : t('window.generateNeedsImage')}
              </span>
            </Button>
            <label className="flex items-center gap-2 px-1 text-[11px] text-fg-muted">
              <span className="shrink-0 whitespace-nowrap">
                {t('window.visionModel')}
              </span>
              <NativeSelect
                className="min-w-0 flex-1"
                value={bridge.sceneModelKey}
                disabled={bridge.generatingScene}
                onChange={(event) => bridge.setSceneModelKey(event.target.value)}
              >
                <option value="">{t('window.auto')}</option>
                {bridge.sceneModelOptions.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </NativeSelect>
            </label>
            {bridge.sceneModelOptions.length === 0 ? (
              <span className="px-1 text-[10px] leading-relaxed text-fg-subtle">
                {t('window.noVisionModel')}
              </span>
            ) : null}
          </section>

          <section className="flex flex-col gap-1.5 rounded-card bg-surface-hover p-1.5">
            <span className="px-1 text-[10px] font-medium text-fg-subtle">
              {t('window.path')}
            </span>
            <div className="grid grid-cols-2 gap-1">
              {DRAW_MODES.map((item) => {
                const active = draw.drawMode === item.mode
                const disabled =
                  (item.mode === 'object' || item.mode === 'follow'
                    ? !selectedObjectId
                    : item.mode === 'camera'
                      ? !selectedShotId
                      : false) || !doc
                return (
                  <Button
                    key={item.mode}
                    type="button"
                    variant="ghost"
                    size="sm"
                    aria-pressed={active}
                    disabled={disabled}
                    className={`!justify-center !gap-1.5 ${
                      active
                        ? '!bg-[var(--ctl-selected-bg)] !text-accent'
                        : ''
                    }`}
                    onClick={() => {
                      draw.setDrawMode(item.mode)
                      closeMore()
                    }}
                  >
                    {t(item.labelKey)}
                  </Button>
                )
              })}
            </div>
          </section>

          <section className="flex flex-col gap-1.5 rounded-card bg-surface-hover p-1.5">
            <span className="px-1 text-[10px] font-medium text-fg-subtle">
              {t('window.output')}
            </span>
            <div className="grid grid-cols-2 gap-1">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                className="w-full !justify-start !gap-2"
                title={t('window.exportTitle')}
                disabled={!doc || exportController.exporting}
                onClick={() => {
                  closeMore()
                  exportController.openExportDialog()
                }}
              >
                <Icon name="download" size={14} />
                <span>{t('window.exportDialog.title')}</span>
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                className="!justify-center !gap-1.5"
                disabled={!doc || bridge.capturing}
                onClick={() => {
                  closeMore()
                  void bridge.handleCapture()
                }}
              >
                <Icon name="screenshot" size={14} />
                <span>
                  {bridge.capturing ? t('window.capturing') : t('window.capture')}
                </span>
              </Button>
            </div>
          </section>

          <section className="flex flex-col gap-1.5 rounded-card bg-surface-hover p-1.5">
            <span className="px-1 text-[10px] font-medium text-fg-subtle">
              {t('mobile.actions')}
            </span>
            <div className="grid grid-cols-3 gap-1">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                className="!justify-center !gap-1.5"
                disabled={history.past.length === 0}
                onClick={() => {
                  undo()
                  closeMore()
                }}
              >
                <Icon name="undo" size={14} />
                <span>{t('mobile.undo')}</span>
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                className="!justify-center !gap-1.5"
                disabled={history.future.length === 0}
                onClick={() => {
                  redo()
                  closeMore()
                }}
              >
                <Icon name="redo" size={14} />
                <span>{t('mobile.redo')}</span>
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                className="!justify-center !gap-1.5"
                disabled={!doc || loading}
                onClick={() => {
                  void saveNow()
                  closeMore()
                }}
              >
                <Icon name="save" size={14} />
                <span>{t('mobile.save')}</span>
              </Button>
            </div>
          </section>
        </div>
      </Popover>
    </header>
  )
}
