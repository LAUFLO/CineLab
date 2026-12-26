import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Icon } from '../../components/Icon'
import { Button } from '../../components/ui'
import { MobileAgentButton } from '../../canvas/mobile/MobileAgentButton'
import { StageExportOverlays, StagePrivacyDialog } from '../StageDialogs'
import { useStageStore } from '../stageStore'
import type { StageCanvasBridge } from '../useStageCanvasBridge'
import type { StageDrawController } from '../useStageDraw'
import type { StageExportController } from '../useStageExport'
import { MobileStagePanel } from './MobileStagePanel'
import { MobileStageTopBar } from './MobileStageTopBar'
import { MobileStageViewport } from './MobileStageViewport'
import { MOBILE_STAGE_DOCK, type MobileStagePanelId } from './mobile-stage-utils'

interface MobileStageLayoutProps {
  bridge: StageCanvasBridge
  exportController: StageExportController
  draw: StageDrawController
}

/**
 * 移动端导演台竖屏布局：顶栏 → 3D 视口卡片 → 底部工作面板（对象/机位/镜头/属性/工具）→ dock + CineBot。
 * 与桌面 StageWindow 共用同一 store、自动保存、导出、导入与新手向导逻辑。
 */
export function MobileStageLayout({
  bridge,
  exportController,
  draw
}: MobileStageLayoutProps) {
  const { t } = useTranslation('stage')
  const doc = useStageStore((state) => state.doc)
  const error = useStageStore((state) => state.error)
  const clearError = useStageStore((state) => state.clearError)
  const [panel, setPanel] = useState<MobileStagePanelId>('objects')
  const [expanded, setExpanded] = useState(false)

  const selectPanel = (next: MobileStagePanelId): void => {
    if (next !== panel) setExpanded(false)
    setPanel(next)
  }

  return (
    <div className="relative flex h-full min-h-0 flex-col overflow-hidden bg-canvas text-fg">
      <MobileStageTopBar
        bridge={bridge}
        draw={draw}
        exportController={exportController}
      />

      <MobileStageViewport bridge={bridge} draw={draw} hidden={expanded} />

      <MobileStagePanel
        panel={panel}
        onPanelChange={selectPanel}
        expanded={expanded}
        onToggleExpand={() => setExpanded((value) => !value)}
      />

      {error ? (
        <div
          className="mx-2.5 mt-2 flex shrink-0 items-center justify-between gap-2 rounded-card border border-border bg-[color-mix(in_srgb,var(--danger)_14%,var(--surface))] px-3 py-2 text-[11px] text-danger shadow-[var(--shadow-card)]"
          role="status"
        >
          <span className="min-w-0 flex-1 break-words">{error}</span>
          <Button
            type="button"
            variant="ghost"
            size="xs"
            className="shrink-0"
            onClick={clearError}
          >
            {t('window.dismissError')}
          </Button>
        </div>
      ) : null}

      <footer
        className="flex shrink-0 items-center justify-center gap-2 px-2.5 pt-2"
        style={{ paddingBottom: 'max(6px, env(safe-area-inset-bottom, 0px))' }}
      >
        <div
          className="cm-mobile-dock animate-[panel-in_140ms_ease-out]"
          role="toolbar"
          aria-label={t('mobile.dockLabel')}
        >
          {MOBILE_STAGE_DOCK.map((item) => {
            const active = panel === item.id
            const label = t(item.labelKey)
            return (
              <Button
                key={item.id}
                type="button"
                variant="ghost"
                size="none"
                className={`cm-mobile-dock-btn ${active ? 'is-active' : ''}`}
                aria-label={label}
                title={label}
                aria-pressed={active}
                onClick={() => selectPanel(item.id)}
              >
                <Icon name={item.icon} size={15} />
                <span className="cm-mobile-dock-btn-label">{label}</span>
              </Button>
            )
          })}
          <span className="mx-0.5 h-4 w-px shrink-0 bg-divider" />
          <Button
            type="button"
            variant="primary"
            size="sm"
            className="shrink-0 !gap-1.5 !px-2.5 !text-[11px]"
            disabled={!doc && !exportController.exporting}
            onClick={exportController.handleExportAction}
          >
            <Icon
              name={exportController.exporting ? 'close' : 'download'}
              size={14}
            />
            <span>
              {exportController.exporting
                ? exportController.exportProgress > 0
                  ? `${t('mobile.cancelExport')} ${Math.round(exportController.exportProgress * 100)}%`
                  : t('mobile.cancelExport')
                : t('mobile.export')}
            </span>
          </Button>
        </div>
        <MobileAgentButton />
      </footer>

      <StagePrivacyDialog bridge={bridge} />
      <StageExportOverlays controller={exportController} />
    </div>
  )
}
