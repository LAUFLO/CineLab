import { app } from 'electron'
import i18next, { type TFunction } from 'i18next'
import {
  FALLBACK_LANGUAGE,
  resolveLanguage,
  setSharedLanguage,
  setSharedTranslate,
  type LanguageCode,
  type LanguagePreference
} from '@shared/i18n'
import { NAMESPACES, resources } from '@shared/i18n/resources'

type I18nInstance = ReturnType<typeof i18next.createInstance>

let instance: I18nInstance | null = null
let current: LanguageCode = FALLBACK_LANGUAGE

/**
 * 初始化主进程 i18n。
 *
 * 必须在 `app.whenReady()` 之后调用（`app.getLocale()` 依赖 ready 状态），
 * 并在安装菜单/托盘之前完成，避免菜单先出现中文再重建。
 */
export async function initMainI18n(
  preference: LanguagePreference
): Promise<LanguageCode> {
  current = resolveLanguage(
    preference,
    app.getLocale(),
    process.env.CINELAB_LANGUAGE
  )

  instance = i18next.createInstance()
  await instance.init({
    resources,
    lng: current,
    fallbackLng: FALLBACK_LANGUAGE,
    ns: [...NAMESPACES],
    defaultNS: 'common',
    // 资源已在内存中，同步初始化，保证紧接着的菜单安装能拿到 t()
    initAsync: false,
    interpolation: { escapeValue: false },
    returnNull: false
  })

  // shared 层的校验/命令文案通过这里翻译；语言切换时 instance 内部已同步
  setSharedTranslate((namespace, key, params) =>
    translate(
      namespace,
      key,
      params as Record<string, string | number> | undefined
    )
  )
  setSharedLanguage(() => current)

  return current
}

const translateCommon = (
  key: string,
  options?: Record<string, unknown>
): string => {
  if (!instance) return key
  return (
    instance.t as unknown as (
      key: string,
      options?: Record<string, unknown>
    ) => string
  )(key, options)
}

/** 主进程翻译入口；key 由 i18next 类型增强校验 */
export const t: TFunction = translateCommon as unknown as TFunction

/** 按 namespace 翻译；主进程文案量小，key 校验交给 check:i18n */
export function translate(
  namespace: string,
  key: string,
  params?: Record<string, string | number>
): string {
  if (!instance) return key
  return (
    instance.t as unknown as (
      key: string,
      options?: Record<string, unknown>
    ) => string
  )(key, { ns: namespace, ...(params ?? {}) })
}

export function currentMainLanguage(): LanguageCode {
  return current
}

/** 把错误码翻译成当前主进程语言；未知 key 返回 code 本身 */
export function translateErrorCode(
  code: string,
  params?: Record<string, string | number>
): string | null {
  if (!instance) return null
  const exists = instance.exists as unknown as (
    key: string,
    options: { ns: string }
  ) => boolean
  // errors 拆分后按域查找：核心域在 errors，应用侧错误在 errors-app
  for (const ns of ['errors', 'errors-app'] as const) {
    if (!exists(code, { ns })) continue
    return (
      instance.t as unknown as (
        key: string,
        options?: Record<string, unknown>
      ) => string
    )(code, { ns, ...(params ?? {}) })
  }
  return null
}

/**
 * 切换主进程语言。
 *
 * 只改语言，不重建菜单/托盘：重建由 `applyRuntimePreferences()` 负责，
 * 避免 i18n 反向依赖 menu / tray 造成循环引用。
 */
export async function setMainLanguage(language: LanguageCode): Promise<void> {
  current = language
  if (!instance) return
  await instance.changeLanguage(language)
}
