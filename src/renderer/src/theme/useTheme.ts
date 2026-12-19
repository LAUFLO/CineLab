import { useCallback, useEffect, useSyncExternalStore } from 'react'
import type { ThemeMode } from '@shared/ipc-contract'

type Resolved = 'light' | 'dark'

const STORAGE_KEY = 'cinelab.theme.v1'

function readStoredMode(): ThemeMode {
  try {
    const saved = localStorage.getItem(STORAGE_KEY)
    return saved === 'light' || saved === 'dark' || saved === 'system'
      ? saved
      : 'system'
  } catch {
    return 'system'
  }
}

function systemTheme(): Resolved {
  return window.matchMedia('(prefers-color-scheme: light)').matches
    ? 'light'
    : 'dark'
}

function resolve(mode: ThemeMode): Resolved {
  return mode === 'system' ? systemTheme() : mode
}

let currentMode: ThemeMode | null = null
let initialized = false
let hasApplied = false
let switchingTimer: number | null = null
let systemMedia: MediaQueryList | null = null
const listeners = new Set<() => void>()

function getMode(): ThemeMode {
  if (currentMode === null) currentMode = readStoredMode()
  return currentMode
}

function applyTheme(next: ThemeMode): void {
  const resolved = resolve(next)
  const root = document.documentElement
  // 首次应用（启动）不加过渡类，避免首屏闪烁式变色
  if (hasApplied) {
    root.classList.add('theme-switching')
    if (switchingTimer !== null) window.clearTimeout(switchingTimer)
    switchingTimer = window.setTimeout(() => {
      root.classList.remove('theme-switching')
      switchingTimer = null
    }, 650)
  }
  hasApplied = true
  root.dataset.theme = resolved
  void window.api?.app.setTheme(next)
}

function ensureSystemListener(): void {
  if (systemMedia) return
  systemMedia = window.matchMedia('(prefers-color-scheme: light)')
  systemMedia.addEventListener('change', () => {
    if (getMode() === 'system') applyTheme('system')
  })
}

function initializeTheme(): void {
  ensureSystemListener()
  if (initialized) return
  const mode = getMode()
  initialized = true
  try {
    localStorage.setItem(STORAGE_KEY, mode)
  } catch {
    // ignore storage failures
  }
  applyTheme(mode)
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function setThemeMode(next: ThemeMode): void {
  if (getMode() === next) return
  currentMode = next
  try {
    localStorage.setItem(STORAGE_KEY, next)
  } catch {
    // ignore storage failures
  }
  applyTheme(next)
  for (const listener of listeners) listener()
}

export function useTheme() {
  const mode = useSyncExternalStore(subscribe, getMode, (): ThemeMode => 'system')

  useEffect(() => {
    initializeTheme()
  }, [])

  const setMode = useCallback((next: ThemeMode) => setThemeMode(next), [])
  const toggle = useCallback(() => {
    const current = resolve(getMode())
    setThemeMode(current === 'dark' ? 'light' : 'dark')
  }, [])

  return { mode, setMode, toggle, resolved: resolve(mode) }
}
