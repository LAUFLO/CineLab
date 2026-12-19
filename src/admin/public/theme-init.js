// 首帧前按与管理端 App 相同的偏好解析主题，避免浅色偏好先闪深色
// （服务端 CSP 为 script-src 'self'，因此作为同源静态脚本同步加载）。
/* global localStorage, window, document */
;(function () {
  try {
    var savedTheme = localStorage.getItem('cinelab-admin-theme')
    var prefersLight = window.matchMedia('(prefers-color-scheme: light)').matches
    document.documentElement.dataset.theme =
      savedTheme === 'light' || savedTheme === 'dark'
        ? savedTheme
        : prefersLight
          ? 'light'
          : 'dark'
  } catch {
    // 读取失败时保持默认深色
  }
})()
