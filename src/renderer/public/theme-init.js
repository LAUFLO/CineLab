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

  // React 挂载失败的兜底：静态首帧占位不能永久停留在加载动画。
  function installBootWatchdog() {
    window.setTimeout(function () {
      var root = document.getElementById('root')
      if (!root) return
      var boot = root.querySelector('.boot-static')
      if (!boot) return
      var isZh = /^zh/i.test(navigator.language || document.documentElement.lang || 'zh')
      var title = boot.querySelector('.boot-static__title')
      var sub = boot.querySelector('.boot-static__sub')
      var progress = boot.querySelector('.boot-static__progress')
      var foot = boot.querySelector('.boot-static__foot')
      if (title) title.textContent = isZh ? '加载时间过长' : 'Still loading?'
      if (sub) {
        sub.textContent = isZh
          ? '启动未完成，请点击下方按钮重试'
          : 'Startup did not finish. Please try again.'
      }
      if (progress) progress.style.display = 'none'
      if (foot) {
        foot.textContent = ''
        var button = document.createElement('button')
        button.type = 'button'
        button.textContent = isZh ? '重新加载' : 'Reload'
        button.style.cssText =
          'cursor:pointer;border:1px solid currentColor;border-radius:8px;background:transparent;color:inherit;padding:6px 14px;font:inherit;'
        button.addEventListener('click', function () {
          window.location.reload()
        })
        foot.appendChild(button)
      }
    }, 12000)
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', installBootWatchdog, { once: true })
  } else {
    installBootWatchdog()
  }
})()
