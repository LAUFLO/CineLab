import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Icon } from './Icon'
import { useSettingsStore } from '../stores/settings'
import { Button } from './ui'
import { LAYER } from './ui/layer-stack'

interface WindowControlsProps {
  theme: 'light' | 'dark'
  onToggleTheme: () => void
}

/** 窗口按钮提示：自定义横排气泡替代原生 title。
 *  靠窗口右缘的按钮原生气泡会被截断挤压成竖排，气泡改为锚点下方横排，靠右按钮右对齐向左展开。 */
function WindowControlButton({
  label,
  align = 'center',
  className,
  onClick,
  children
}: {
  label: string
  align?: 'center' | 'right'
  className?: string
  onClick: () => void
  children: ReactNode
}) {
  return (
    <span className="group relative inline-flex">
      <Button
        type="button"
        variant="ghost"
        size="none"
        aria-label={label}
        className={className}
        onClick={onClick}
      >
        {children}
      </Button>
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute top-full z-50 mt-3 whitespace-nowrap rounded-md border border-border bg-surface-raised px-2 py-1 text-[11px] text-fg opacity-0 shadow-float transition-opacity duration-150 group-hover:opacity-100 group-focus-within:opacity-100 ${align === 'right' ? 'right-0' : 'left-1/2 -translate-x-1/2'}`}
      >
        {label}
      </span>
    </span>
  )
}

export function WindowControls({ theme, onToggleTheme }: WindowControlsProps) {
  const { t } = useTranslation('common')
  const openSettings = useSettingsStore((state) => state.openPanel)
  // macOS 使用原生红绿灯，隐藏自绘的最小化/最大化/关闭按钮。
  const isMac =
    typeof document !== 'undefined' &&
    document.documentElement.dataset.platform === 'darwin'

  return (
    <div
      data-slot="window-controls"
      className="fixed right-3 top-1.5 flex items-center gap-1 [-webkit-app-region:no-drag]"
      style={{ zIndex: LAYER.windowControls }}
    >
      <WindowControlButton
        label={t('window.toggleTheme')}
        className="h-7 w-7 rounded-md !text-fg"
        onClick={onToggleTheme}
      >
        <Icon name={theme === 'dark' ? 'sun' : 'moon'} />
      </WindowControlButton>
      <WindowControlButton
        label={t('window.settings')}
        className="h-7 w-7 rounded-md !text-fg"
        onClick={() => openSettings()}
      >
        <Icon name="settings" />
      </WindowControlButton>
      {!isMac && (
        <>
          <span className="mx-1.5 h-4 w-px bg-divider" />
          <WindowControlButton
            label={t('window.minimize')}
            className="h-7 w-8 !rounded-md !text-fg"
            onClick={() => window.api.app.minimize()}
          >
            <Icon name="minimize" size={14} />
          </WindowControlButton>
          <WindowControlButton
            label={t('window.maximize')}
            align="right"
            className="h-7 w-8 !rounded-md !text-fg"
            onClick={() => window.api.app.maximize()}
          >
            <Icon name="maximize" size={12} />
          </WindowControlButton>
          <WindowControlButton
            label={t('window.close')}
            align="right"
            className="h-7 w-8 !rounded-md !text-fg hover:!bg-danger hover:!text-fg-inverse"
            onClick={() => window.api.app.close()}
          >
            <Icon name="close" size={14} />
          </WindowControlButton>
        </>
      )}
    </div>
  )
}
