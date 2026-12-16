/**
 * 窄屏工具栏抽屉：放不下时把顶栏操作、底部工具条、状态栏收进按钮，
 * 宽屏由 CSS 直接隐藏这些按钮、恢复桌面布局。
 */
export function installChrome(): void {
  if (document.querySelector('.cm-chrome-btn')) return
  const root = document.documentElement

  const makeButton = (className: string, label: string, onClick: () => void): HTMLButtonElement => {
    const button = document.createElement('button')
    button.type = 'button'
    button.className = `cm-chrome-btn ${className}`
    button.textContent = label
    button.onclick = (event) => {
      event.stopPropagation()
      onClick()
    }
    document.body.append(button)
    return button
  }

  const toggleTop = (): void => {
    root.dataset.chromeTop = root.dataset.chromeTop === 'open' ? '' : 'open'
  }
  const toggleDrawer = (name: 'tools' | 'status'): void => {
    root.dataset.drawer = root.dataset.drawer === name ? '' : name
  }

  makeButton('cm-chrome-top', '⋯', toggleTop)
  makeButton('cm-chrome-tools', '工具', () => toggleDrawer('tools'))
  makeButton('cm-chrome-status', '状态', () => toggleDrawer('status'))

  document.addEventListener('pointerdown', (event) => {
    const target = event.target as HTMLElement
    if (target.closest('.cm-chrome-btn, [data-slot="topbar-right"], [data-slot="bottombar"], [data-slot="statusbar"]')) return
    root.dataset.chromeTop = ''
    root.dataset.drawer = ''
  })
}