import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Icon } from './Icon'
import { Button } from './ui'

/**
 * 移动 Web 端专属入口：切换主题。
 * 桌面端由 WindowControls 提供主题/设置入口；移动端定位为画布遥控器，
 * 不开放桌面级设置，仅保留主题切换。
 * 通过 .cm-mobile-only 控制只在 [data-mobile-web] 下显示。
 */
export function MobileWebActions({ className = '' }: { className?: string }) {
  const { t } = useTranslation('common')
  const [isDark, setIsDark] = useState(
    () => document.documentElement.dataset.theme !== 'light'
  )

  useEffect(() => {
    const observer = new MutationObserver(() => {
      setIsDark(document.documentElement.dataset.theme !== 'light')
    })
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme']
    })
    return () => observer.disconnect()
  }, [])

  const closeChromeMenu = (): void => {
    const root = document.documentElement
    root.dataset.chromeTop = ''
    root.dataset.drawer = ''
  }

  return (
    <div className={`cm-mobile-only items-center gap-1 ${className}`}>
      <Button
        type="button"
        variant="secondary"
        size="none"
        className="h-8 w-8 rounded-md p-0"
        title={t('window.toggleTheme')}
        aria-label={t('window.toggleTheme')}
        onClick={() => {
          closeChromeMenu()
          window.dispatchEvent(new Event('cinelab:toggle-theme'))
        }}
      >
        <Icon name={isDark ? 'sun' : 'moon'} />
      </Button>
    </div>
  )
}
