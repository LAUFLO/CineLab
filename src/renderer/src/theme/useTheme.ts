import { useCallback, useEffect, useRef, useState } from 'react'
import type { ThemeMode } from '@shared/ipc-contract'

type Resolved = 'light' | 'dark'

function systemTheme(): Resolved {
  return window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark'
}

function resolve(mode: ThemeMode): Resolved {
  return mode === 'system' ? systemTheme() : mode
}

export function useTheme() {
  const [mode, setModeState] = useState<ThemeMode>(() => {
    const saved = localStorage.getItem('cinelab.theme.v1')
    return saved === 'light' || saved === 'dark' || saved === 'system'
      ? saved
      : 'system'
  })

  const switchingTimer = useRef<number | null>(null)
  const firstApply = useRef(true)

  const apply = useCallback((next: ThemeMode) => {
    const resolved = resolve(next)
    const root = document.documentElement
    // 首次应用（启动）不加过渡类，避免首屏闪烁式变色
    if (!firstApply.current) {
      root.classList.add('theme-switching')
      if (switchingTimer.current !== null) {
        window.clearTimeout(switchingTimer.current)
      }
      switchingTimer.current = window.setTimeout(() => {
        root.classList.remove('theme-switching')
        switchingTimer.current = null
      }, 650)
    }
    firstApply.current = false
    root.dataset.theme = resolved
    void window.api?.app.setTheme(next)
  }, [])

  useEffect(() => {
    apply(mode)
    localStorage.setItem('cinelab.theme.v1', mode)
  }, [mode, apply])

  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: light)')
    const onChange = () => {
      if (mode === 'system') apply('system')
    }
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [mode, apply])

  const toggle = useCallback(() => {
    setModeState((prev) => {
      const current = resolve(prev)
      return current === 'dark' ? 'light' : 'dark'
    })
  }, [])

  return { mode, setMode: setModeState, toggle, resolved: resolve(mode) }
}
