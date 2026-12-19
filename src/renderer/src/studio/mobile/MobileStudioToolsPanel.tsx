import type { RefObject } from 'react'
import { useTranslation } from 'react-i18next'
import { Icon, type IconName } from '../../components/Icon'
import { Button, IconButton, Popover } from '../../components/ui'
import type { MobileTimelineToolsState } from './useMobileTimelineTools'

interface MobileStudioToolsPanelProps {
  open: boolean
  onClose: () => void
  anchorRef: RefObject<HTMLElement | null>
  tools: MobileTimelineToolsState
}

/** 底部 dock「工具」按钮的锚定弹出面板：编辑 / 字幕 / 时间线（吸附、磁性、缩放） */
export function MobileStudioToolsPanel({
  open,
  onClose,
  anchorRef,
  tools
}: MobileStudioToolsPanelProps) {
  const { t } = useTranslation('studio')

  const actionButton = (
    key: string,
    icon: IconName,
    label: string,
    onClick: () => void,
    options: { active?: boolean; disabled?: boolean; close?: boolean } = {}
  ) => (
    <Button
      key={key}
      type="button"
      variant="ghost"
      size="xs"
      className={`min-w-0 !justify-start !gap-1.5 !px-2 !text-[11px] !font-normal ${
        options.active
          ? '!bg-[var(--ctl-selected-bg)] !font-semibold !text-accent'
          : '!text-fg'
      }`}
      disabled={options.disabled}
      aria-pressed={options.active}
      title={label}
      aria-label={label}
      onClick={() => {
        onClick()
        if (options.close) onClose()
      }}
    >
      <Icon name={icon} size={14} />
      <span className="truncate">{label}</span>
    </Button>
  )

  const autoLabel = tools.transcribing
    ? tools.transcribePercent > 0
      ? t('timeline.transcribingPercent', { percent: tools.transcribePercent })
      : t('timeline.transcribing')
    : t('timeline.autoSubtitles')

  return (
    <Popover
      open={open}
      onClose={onClose}
      anchorRef={anchorRef}
      placement="top"
      align="center"
      width={332}
      maxHeight={420}
      ariaLabel={t('mobile.tools')}
    >
      <div className="flex flex-col gap-2 p-0.5">
        <section className="flex flex-col gap-1.5 rounded-card bg-surface-hover p-1.5">
          <span className="px-1 text-[10px] font-medium text-fg-subtle">
            {t('mobile.toolsEdit')}
          </span>
          <div className="grid grid-cols-3 gap-1">
            {actionButton(
              'select',
              'cursor',
              t('timeline.select'),
              tools.selectTool,
              { active: tools.tool === 'select', close: true }
            )}
            {actionButton(
              'cut',
              'scissors',
              t('timeline.cut'),
              tools.cutTool,
              { active: tools.tool === 'cut', close: true }
            )}
            {actionButton(
              'split',
              'split',
              t('mobile.splitAtPlayhead'),
              tools.splitAtPlayhead,
              { close: true }
            )}
            {actionButton('undo', 'undo', t('mobile.undo'), tools.undo, {
              disabled: !tools.canUndo,
              close: true
            })}
            {actionButton('redo', 'redo', t('mobile.redo'), tools.redo, {
              disabled: !tools.canRedo,
              close: true
            })}
          </div>
        </section>

        <section className="flex flex-col gap-1.5 rounded-card bg-surface-hover p-1.5">
          <span className="px-1 text-[10px] font-medium text-fg-subtle">
            {t('timeline.subtitle')}
          </span>
          <div className="grid grid-cols-3 gap-1">
            {actionButton(
              'subtitle',
              'text',
              t('timeline.subtitle'),
              tools.addSubtitle,
              { close: true }
            )}
            {actionButton(
              'auto',
              'sparkles',
              autoLabel,
              () => void tools.runAutoSubtitles(),
              { active: tools.transcribing }
            )}
            {actionButton(
              'import',
              'download',
              t('timeline.importSubtitles'),
              () => void tools.importSubtitles(),
              { close: true }
            )}
          </div>
        </section>

        <section className="flex flex-col gap-1.5 rounded-card bg-surface-hover p-1.5">
          <span className="px-1 text-[10px] font-medium text-fg-subtle">
            {t('inspector.sectionTimeline')}
          </span>
          <div className="grid grid-cols-2 gap-1">
            {actionButton('snap', 'target', t('timeline.snap'), tools.toggleSnap, {
              active: tools.snap
            })}
            {actionButton(
              'magnet',
              'magnet',
              t('timeline.magnet'),
              tools.toggleMagnet,
              { active: tools.magnet }
            )}
          </div>
          <div className="flex items-center gap-1.5 px-1 pt-0.5">
            <span className="flex-1 text-[11px] text-fg-muted">
              {t('inspector.scale')}
            </span>
            <IconButton
              variant="secondary"
              label={t('timeline.zoomOut')}
              title={t('timeline.zoomOut')}
              disabled={!tools.canZoomOut}
              onClick={tools.zoomOut}
            >
              <Icon name="minimize" size={14} />
            </IconButton>
            <span className="min-w-10 text-center text-[11px] tabular-nums text-fg">
              {Math.round(tools.zoom * 100)}%
            </span>
            <IconButton
              variant="secondary"
              label={t('timeline.zoomIn')}
              title={t('timeline.zoomIn')}
              disabled={!tools.canZoomIn}
              onClick={tools.zoomIn}
            >
              <Icon name="plus" size={14} />
            </IconButton>
          </div>
        </section>
      </div>
    </Popover>
  )
}
