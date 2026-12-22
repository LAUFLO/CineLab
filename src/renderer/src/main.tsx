import React from 'react'
import ReactDOM from 'react-dom/client'
import { resolveLanguage } from '@shared/i18n'
import {
  DEFAULT_PREFERENCES,
  normalizePreferences
} from '@shared/preferences'
import { applyCatalogSnapshot } from '@shared/catalog/runtime'
import App from './App'
import { changeRendererLanguage, initRendererI18n } from './i18n'
import './styles/tailwind.css'
import './styles/infrastructure.css'

if (navigator.userAgent.includes('Mac')) {
  document.documentElement.dataset.platform = 'darwin'
}

const STARTUP_TIMEOUT_MS = 3000

function safeInvoke<T>(invoke: () => Promise<T>): Promise<T> {
  try {
    return Promise.resolve(invoke())
  } catch {
    return Promise.reject(new Error('startup invoke failed'))
  }
}

function withStartupTimeout<T>(
  task: Promise<T>,
  fallback: () => T,
  timeoutMs = STARTUP_TIMEOUT_MS
): Promise<T> {
  return new Promise<T>((resolve) => {
    let settled = false
    const finish = (value: T): void => {
      if (settled) return
      settled = true
      window.clearTimeout(timer)
      resolve(value)
    }
    const timer = window.setTimeout(() => finish(fallback()), timeoutMs)
    task.then(
      (value) => finish(value),
      () => finish(fallback())
    )
  })
}

window.addEventListener('error', (event) => {
  const message = `${event.message} @ ${event.filename ?? ''}:${event.lineno ?? 0}`
  void window.api?.app?.log('error', message)?.catch(() => undefined)
})

window.addEventListener('unhandledrejection', (event) => {
  void window.api?.app
    ?.log('error', `unhandledrejection: ${String(event.reason)}`)
    ?.catch(() => undefined)
})

async function bootstrap(): Promise<void> {
  // 偏好与主进程解析语言并行读取；任一步卡住都在超时后回退默认值继续挂载，
  // 由 AppBootScreen 接管加载超时，避免永久停在静态首帧占位。
  const [rawPreferences, resolvedLanguage] = await Promise.all([
    withStartupTimeout(
      safeInvoke(() => window.api.settings.getPreferences()),
      () => normalizePreferences(DEFAULT_PREFERENCES)
    ),
    withStartupTimeout(
      safeInvoke(() => window.api.settings.resolvedLanguage()),
      () => undefined
    )
  ])

  let preferences = normalizePreferences(DEFAULT_PREFERENCES)
  try {
    preferences = normalizePreferences(rawPreferences)
  } catch {
    // 读取失败时使用默认值，语言回退到系统
  }

  // 主进程已按 CINELAB_LANGUAGE / 系统 / 偏好解析过，优先采用，
  // 避免 e2e 强制语言被渲染进程的 navigator.language 覆盖。
  let startupLanguage = resolveLanguage(
    preferences.ui.language,
    navigator.language
  )
  if (resolvedLanguage) {
    startupLanguage = resolvedLanguage
  }

  try {
    const snapshot = await withStartupTimeout(
      safeInvoke(() => window.api.catalog.get()),
      () => null
    )
    if (snapshot) applyCatalogSnapshot(snapshot)
  } catch {
    // 目录读取失败时沿用打包内置目录
  }

  await withStartupTimeout(
    initRendererI18n(startupLanguage).then(
      () => true,
      () => false
    ),
    () => false
  )

  try {
    window.api.settings.onLanguageChanged((language) => {
      void changeRendererLanguage(language)
    })
  } catch {
    // 预加载不可用时仍允许挂载，由界面展示后续错误
  }

  try {
    window.api.catalog.onChanged(() => {
      void window.api.catalog
        .get()
        .then((snapshot) => {
          if (!snapshot) return
          applyCatalogSnapshot(snapshot)
          void import('./stores/settings').then(({ useSettingsStore }) => {
            void useSettingsStore.getState().load()
          })
        })
        .catch(() => undefined)
    })
  } catch {
    // 移动 Web 垫片没有 catalog 订阅时忽略
  }

  ReactDOM.createRoot(document.getElementById('root')!).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>
  )
}

void bootstrap()
