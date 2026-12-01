import { useTranslation } from 'react-i18next'
import { Icon } from './Icon'
import { useSettingsStore } from '../stores/settings'
import { Button } from './ui'

interface WindowControlsProps {
  theme: 'light' | 'dark'
  onToggleTheme: () => void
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
      className="fixed right-3 top-1.5 z-[300] flex items-center gap-1 [-webkit-app-region:no-drag]"
    >
      <Button
        type="button"
        variant="ghost"
        size="none"
        className="h-7 w-7 rounded-md !text-fg"
        title={t('window.toggleTheme')}
        onClick={onToggleTheme}
      >
        <Icon name={theme === 'dark' ? 'sun' : 'moon'} />
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="none"
        className="h-7 w-7 rounded-md !text-fg"
        title={t('window.settings')}
        onClick={() => openSettings()}
      >
        <Icon name="settings" />
      </Button>
      {!isMac && (
        <>
          <span className="mx-1.5 h-4 w-px bg-divider" />
          <Button
            type="button"
            variant="ghost"
            size="none"
            className="h-7 w-8 !rounded-md !text-fg"
            title={t('window.minimize')}
            onClick={() => window.api.app.minimize()}
          >
            <Icon name="minimize" size={14} />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="none"
            className="h-7 w-8 !rounded-md !text-fg"
            title={t('window.maximize')}
            onClick={() => window.api.app.maximize()}
          >
            <Icon name="maximize" size={12} />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="none"
            className="h-7 w-8 !rounded-md !text-fg hover:!bg-danger hover:!text-fg-inverse"
            title={t('window.close')}
            onClick={() => window.api.app.close()}
          >
            <Icon name="close" size={14} />
          </Button>
        </>
      )}
    </div>
  )
}
