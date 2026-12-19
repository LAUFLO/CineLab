import React from 'react'
import ReactDOM from 'react-dom/client'
import { resolveLanguage } from '@shared/i18n'
import {
  DEFAULT_PREFERENCES,
  normalizePreferences
} from '@shared/preferences'
import App from './App'
import { changeRendererLanguage, initRendererI18n } from './i18n'
import './styles/tailwind.css'
import './styles/infrastructure.css'

if (navigator.userAgent.includes('Mac')) {
  document.documentElement.dataset.platform = 'darwin'
}

window.addEventListener('error', (event) => {
  const message = `${event.message} @ ${event.filename ?? ''}:${event.lineno ?? 0}`
  void window.api.app.log('error', message).catch(() => undefined)
})

window.addEventListener('unhandledrejection', (event) => {
  void window.api.app
    .log('error', `unhandledrejection: ${String(event.reason)}`)
    .catch(() => undefined)
})

async function bootstrap(): Promise<void> {
  // 偏好与主进程解析语言并行读取，缩短首帧占位到 React 挂载之间的等待
  const [preferencesResult, languageResult] = await Promise.allSettled([
    window.api.settings.getPreferences(),
    window.api.settings.resolvedLanguage()
  ])

  let preferences = normalizePreferences(DEFAULT_PREFERENCES)
  if (preferencesResult.status === 'fulfilled') {
    try {
      preferences = normalizePreferences(preferencesResult.value)
    } catch {
      // 读取失败时使用默认值，语言回退到系统
    }
  }

  // 主进程已按 CINELAB_LANGUAGE / 系统 / 偏好解析过，优先采用，
  // 避免 e2e 强制语言被渲染进程的 navigator.language 覆盖。
  let startupLanguage = resolveLanguage(
    preferences.ui.language,
    navigator.language
  )
  if (languageResult.status === 'fulfilled') {
    startupLanguage = languageResult.value
  }

  await initRendererI18n(startupLanguage)

  window.api.settings.onLanguageChanged((language) => {
    void changeRendererLanguage(language)
  })

  ReactDOM.createRoot(document.getElementById('root')!).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>
  )
}

void bootstrap()
