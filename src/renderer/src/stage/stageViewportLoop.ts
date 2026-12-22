export interface StageRenderScheduler {
  /** 请求渲染一帧（合并到下一次 rAF） */
  invalidate: () => void
  /** 持续动画（天气）的帧间隔；0 表示跟随显示器刷新率 */
  setFrameInterval: (ms: number) => void
  dispose: () => void
}

/**
 * 导演台视口按需渲染调度器：
 * - 只在 invalidate 或 render 返回 true（播放/天气持续动画）时调度 rAF；
 * - 静止场景不再常驻满帧渲染；
 * - 页面隐藏时暂停，恢复可见时重新触发一次。
 */
export function createStageRenderScheduler(
  render: (now: number) => boolean
): StageRenderScheduler {
  let rafId = 0
  let disposed = false
  let lastNow = 0
  let frameInterval = 0

  const schedule = (): void => {
    if (disposed || rafId) return
    rafId = requestAnimationFrame(tick)
  }

  const tick = (now: number): void => {
    rafId = 0
    if (disposed) return
    if (
      typeof document !== 'undefined' &&
      document.visibilityState === 'hidden'
    ) {
      return
    }
    if (frameInterval > 0 && lastNow > 0 && now - lastNow < frameInterval) {
      schedule()
      return
    }
    lastNow = now
    const keepGoing = render(now)
    if (keepGoing) schedule()
  }

  const onVisibility = (): void => {
    if (
      typeof document !== 'undefined' &&
      document.visibilityState === 'visible'
    ) {
      schedule()
    }
  }
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', onVisibility)
  }

  return {
    invalidate: schedule,
    setFrameInterval(ms) {
      frameInterval = Number.isFinite(ms) && ms > 0 ? ms : 0
    },
    dispose() {
      disposed = true
      if (rafId) cancelAnimationFrame(rafId)
      rafId = 0
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', onVisibility)
      }
    }
  }
}
