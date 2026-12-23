import { useState, type RefObject } from 'react'
import { useTranslation } from 'react-i18next'
import type { TimelineTrackKind } from '@shared/timeline-schema'
import { Icon, type IconName } from '../../components/Icon'
import { Button, IconButton, Input, Popover } from '../../components/ui'
import type { MobileTimelineToolsState } from './useMobileTimelineTools'

interface MobileStudioToolsPanelProps {
  open: boolean
  onClose: () => void
  anchorRef: RefObject<HTMLElement | null>
  tools: MobileTimelineToolsState
}

/** 底部 dock「工具」按钮的锚定弹出面板：编辑 / 剪贴板 / 字幕 / 时间线 / 轨道 */
export function MobileStudioToolsPanel({
  open,
  onClose,
  anchorRef,
  tools
}: MobileStudioToolsPanelProps) {
  const { t } = useTranslation('studio')
  const [editingTrackId, setEditingTrackId] = useState<string | null>(null)
  const [trackDraft, setTrackDraft] = useState('')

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
    : tools.installingComponents
      ? t('mobile.installingComponents', {
          percent: tools.componentInstallPercent
        })
      : t('timeline.autoSubtitles')

  const commitTrackRename = (trackId: string): void => {
    tools.renameTrack(trackId, trackDraft)
    setEditingTrackId(null)
  }

  return (
    <Popover
      open={open}
      onClose={onClose}
      anchorRef={anchorRef}
      placement="top"
      align="center"
      width={332}
      maxHeight={460}
      ariaLabel={t('mobile.tools')}
    >
      <div className="flex flex-col gap-2 p-0.5">
        <section className="flex flex-col gap-1.5 rounded-card bg-surface-hover p-1.5">
          <span className="px-1 text-[10px] font-medium text-fg-subtle">
            {t('mobile.toolsEdit')}
          </span>
          <div className="grid grid-cols-3 gap-1">
            {actionButton('select', 'cursor', t('timeline.select'), tools.selectTool, {
              active: tools.tool === 'select',
              close: true
            })}
            {actionButton('cut', 'scissors', t('timeline.cut'), tools.cutTool, {
              active: tools.tool === 'cut',
              close: true
            })}
            {actionButton('split', 'split', t('mobile.splitAtPlayhead'), tools.splitAtPlayhead, {
              close: true
            })}
            {actionButton('undo', 'undo', t('mobile.undo'), tools.undo, {
              disabled: !tools.canUndo,
              close: true
            })}
            {actionButton('redo', 'redo', t('mobile.redo'), tools.redo, {
              disabled: !tools.canRedo,
              close: true
            })}
            {actionButton('multi', 'layers', `${t('mobile.multiSelect')}${tools.selectionCount > 0 ? ` (${tools.selectionCount})` : ''}`, tools.toggleMultiSelect, {
              active: tools.multiSelect
            })}
            {actionButton('freeze', 'camera-plus', t('mobile.freezeFrame'), () => void tools.freezeFrame(), {
              close: true
            })}
            {actionButton('trim-left', 'chevron-left', t('timeline.removeLeft'), tools.trimLeft, {
              close: true
            })}
            {actionButton('trim-right', 'chevron-right', t('timeline.removeRight'), tools.trimRight, {
              close: true
            })}
          </div>
          {tools.multiSelect ? (
            <span className="px-1 text-[10px] leading-snug text-fg-subtle">
              {t('mobile.multiSelectHint')}
            </span>
          ) : null}
        </section>

        <section className="flex flex-col gap-1.5 rounded-card bg-surface-hover p-1.5">
          <span className="px-1 text-[10px] font-medium text-fg-subtle">
            {t('mobile.clipboard')}
          </span>
          <div className="grid grid-cols-3 gap-1">
            {actionButton('copy', 'copy', t('mobile.copyClips'), tools.copySelection, {
              disabled: tools.selectionCount === 0,
              close: true
            })}
            {actionButton('cut', 'scissors', t('mobile.cutClipsAction'), tools.cutSelection, {
              disabled: tools.selectionCount === 0,
              close: true
            })}
            {actionButton('paste', 'paperclip', t('mobile.pasteClips'), tools.pasteClipboard, {
              close: true
            })}
            {actionButton(
              'duplicate',
              'copy',
              t('mobile.duplicateClips'),
              tools.duplicateSelection,
              { disabled: tools.selectionCount === 0, close: true }
            )}
            {actionButton(
              'selectAll',
              'layers',
              t('mobile.selectAllClips'),
              tools.selectAllClips,
              { close: true }
            )}
            {actionButton(
              'deleteSelected',
              'trash',
              t('mobile.deleteClips'),
              tools.deleteSelection,
              { disabled: tools.selectionCount === 0, close: true }
            )}
            {actionButton(
              'rippleDeleteSelected',
              'scissors',
              t('mobile.rippleDeleteClips'),
              tools.rippleDeleteSelection,
              { disabled: tools.selectionCount === 0, close: true }
            )}
          </div>
        </section>

        <section className="flex flex-col gap-1.5 rounded-card bg-surface-hover p-1.5">
          <span className="px-1 text-[10px] font-medium text-fg-subtle">
            {t('timeline.subtitle')}
          </span>
          <div className="grid grid-cols-3 gap-1">
            {actionButton('subtitle', 'text', t('timeline.subtitle'), tools.addSubtitle, {
              close: true
            })}
            {actionButton(
              'auto',
              'sparkles',
              autoLabel,
              () => void tools.runAutoSubtitles(),
              {
                active: tools.transcribing || tools.installingComponents,
                disabled: tools.installingComponents
              }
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
            {actionButton('magnet', 'magnet', t('timeline.magnet'), tools.toggleMagnet, {
              active: tools.magnet
            })}
          </div>
          <span className="px-1 text-[10px] leading-snug text-fg-subtle">
            {t('mobile.magnetHint')}
          </span>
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

        <section className="flex flex-col gap-1.5 rounded-card bg-surface-hover p-1.5">
          <span className="px-1 text-[10px] font-medium text-fg-subtle">
            {t('timeline.tracksLabel')}
          </span>
          <div className="grid grid-cols-3 gap-1">
            {(['video', 'audio', 'subtitle'] as TimelineTrackKind[]).map((kind) =>
              actionButton(
                `add-${kind}`,
                kind === 'video' ? 'video' : kind === 'audio' ? 'audio' : 'text',
                kind === 'video'
                  ? t('timeline.addVideoTrack')
                  : kind === 'audio'
                    ? t('timeline.addAudioTrack')
                    : t('timeline.addSubtitleTrack'),
                () => tools.addTrack(kind)
              )
            )}
          </div>
          <div className="flex max-h-44 flex-col gap-1 overflow-y-auto">
            {tools.tracks.map((track) => (
              <div
                key={track.id}
                className="flex flex-col gap-1 rounded-md bg-surface px-2 py-1.5"
              >
                <div className="flex items-center gap-1.5">
                  {editingTrackId === track.id ? (
                    <Input
                      autoFocus
                      className="min-w-0 flex-1 !px-1 !text-[11px]"
                      value={trackDraft}
                      onChange={(event) => setTrackDraft(event.target.value)}
                      onBlur={() => commitTrackRename(track.id)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') commitTrackRename(track.id)
                        if (event.key === 'Escape') setEditingTrackId(null)
                      }}
                    />
                  ) : (
                    <span className="min-w-0 flex-1 truncate text-[11px] text-fg-muted">
                      {track.name}
                    </span>
                  )}
                  <IconButton
                    variant="ghost"
                    label={t('timeline.renameTrack')}
                    title={t('timeline.renameTrack')}
                    onClick={() => {
                      setEditingTrackId(track.id)
                      setTrackDraft(track.name)
                    }}
                  >
                    <Icon name="edit" size={12} />
                  </IconButton>
                  <IconButton
                    variant="ghost"
                    label={t('timeline.deleteTrack')}
                    title={t('timeline.deleteTrack')}
                    onClick={() => tools.removeTrack(track.id)}
                  >
                    <Icon name="trash" size={12} />
                  </IconButton>
                </div>
                <div className="flex items-center gap-1">
                  {track.kind === 'audio' ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="xs"
                      className={`min-w-0 flex-1 !justify-center !gap-1 !px-1.5 !text-[10px] !font-normal ${
                        track.muted ? '!bg-[var(--ctl-selected-bg)] !text-accent' : ''
                      }`}
                      onClick={() =>
                        tools.setTrackFlag(track.id, 'muted', !track.muted)
                      }
                    >
                      <Icon name={track.muted ? 'volume' : 'volume-mute'} size={12} />
                      <span className="truncate">
                        {track.muted
                          ? t('timeline.unmuteTrack')
                          : t('timeline.muteTrack')}
                      </span>
                    </Button>
                  ) : (
                    <Button
                      type="button"
                      variant="ghost"
                      size="xs"
                      className={`min-w-0 flex-1 !justify-center !gap-1 !px-1.5 !text-[10px] !font-normal ${
                        !track.visible ? '!bg-[var(--ctl-selected-bg)] !text-accent' : ''
                      }`}
                      onClick={() =>
                        tools.setTrackFlag(track.id, 'visible', !track.visible)
                      }
                    >
                      <Icon name={track.visible ? 'eye-off' : 'eye'} size={12} />
                      <span className="truncate">
                        {track.visible
                          ? t('timeline.hideTrack')
                          : t('timeline.showTrack')}
                      </span>
                    </Button>
                  )}
                  <Button
                    type="button"
                    variant="ghost"
                    size="xs"
                    className={`min-w-0 flex-1 !justify-center !gap-1 !px-1.5 !text-[10px] !font-normal ${
                      track.locked ? '!bg-[var(--ctl-selected-bg)] !text-accent' : ''
                    }`}
                    onClick={() =>
                      tools.setTrackFlag(track.id, 'locked', !track.locked)
                    }
                  >
                    <Icon name={track.locked ? 'unlock' : 'lock'} size={12} />
                    <span className="truncate">
                      {track.locked
                        ? t('timeline.unlockTrack')
                        : t('timeline.lockTrack')}
                    </span>
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>
    </Popover>
  )
}
