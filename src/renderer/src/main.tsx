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
  let preferences = normalizePreferences(DEFAULT_PREFERENCES)
  try {
    preferences = normalizePreferences(
      await window.api.settings.getPreferences()
    )
  } catch {
    // 读取失败时使用默认值，语言回退到系统
  }

  // 主进程已按 CINELAB_LANGUAGE / 系统 / 偏好解析过，优先采用，
  // 避免 e2e 强制语言被渲染进程的 navigator.language 覆盖。
  let startupLanguage = resolveLanguage(
    preferences.ui.language,
    navigator.language
  )
  try {
    startupLanguage = await window.api.settings.resolvedLanguage()
  } catch {
    // IPC 失败时回退到本地解析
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
