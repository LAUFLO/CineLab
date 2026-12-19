/**
 * 移动 Web 可视视口适配：软键盘弹出时 visualViewport 会缩小，
 * 用 --app-height 约束应用高度，并把键盘遮挡量写入 --keyboard-inset 供底部悬浮入口避让。
 */
export function installViewport(): void {
  const root = document.documentElement
  const sync = (): void => {
    const viewport = window.visualViewport
    const layoutHeight = window.innerHeight
    const visibleHeight = viewport?.height ?? layoutHeight
    const inset = Math.max(
      0,
      layoutHeight - visibleHeight - (viewport?.offsetTop ?? 0)
    )
    root.style.setProperty('--app-height', `${Math.round(visibleHeight)}px`)
    root.style.setProperty('--app-top', `${Math.round(viewport?.offsetTop ?? 0)}px`)
    root.style.setProperty('--keyboard-inset', `${Math.round(inset)}px`)
  }
  sync()
  window.addEventListener('resize', sync)
  window.addEventListener('orientationchange', sync)
  window.visualViewport?.addEventListener('resize', sync)
  window.visualViewport?.addEventListener('scroll', sync)
}
