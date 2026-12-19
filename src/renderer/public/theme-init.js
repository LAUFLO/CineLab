// 首帧前按与渲染端相同的偏好解析主题，避免浅色启动先闪深色。
// 渲染端生产 CSP 不允许内联脚本，因此作为同源静态脚本在 <head> 同步加载。
;(function () {
  try {
    var savedTheme = localStorage.getItem('cinelab.theme.v1')
    var prefersLight = window.matchMedia('(prefers-color-scheme: light)').matches
    document.documentElement.dataset.theme =
      savedTheme === 'light' || savedTheme === 'dark'
        ? savedTheme
        : prefersLight
          ? 'light'
          : 'dark'
  } catch (error) {
    // 读取失败时保持默认深色
  }
})()
