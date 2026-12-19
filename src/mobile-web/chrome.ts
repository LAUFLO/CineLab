/**
 * 移动端画布状态标记：供 CSS 控制移动端专属控件显隐（例如 CineBot 打开时收起底部 dock）。
 * 底部 dock、顶栏菜单等已由渲染端 React 组件提供。
 */
export function installChrome(): void {
  if (typeof document === 'undefined') return
  const root = document.documentElement

  const sync = (): void => {
    const agentOpen =
      document.querySelector('[data-testid="agent-panel"]') !== null
    if (agentOpen) root.dataset.agentOpen = '1'
    else delete root.dataset.agentOpen
  }
  sync()
  new MutationObserver(sync).observe(document.body, {
    childList: true,
    subtree: true
  })
}
