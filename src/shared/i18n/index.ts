/**
 * 语言定义与解析。
 *
 * 这里只登记语言本身，不写死任何「中英分支」；新增语言时只改 LANGUAGES。
 * 解析结果只允许是 LANGUAGES 中的 code。
 */

export type LanguageCode = 'zh-CN' | 'en-US'

/** 用户偏好：跟随系统，或显式指定语言 */
export type LanguagePreference = 'system' | LanguageCode

export interface LanguageDef {
  code: LanguageCode
  /** 语言自身的显示名，不做翻译 */
  label: string
  dir: 'ltr' | 'rtl'
  /** 用于 Intl.DateTimeFormat / Intl.NumberFormat */
  locale: string
}

export const LANGUAGES: readonly LanguageDef[] = [
  { code: 'zh-CN', label: '简体中文', dir: 'ltr', locale: 'zh-CN' },
  { code: 'en-US', label: 'English', dir: 'ltr', locale: 'en-US' }
] as const

export const FALLBACK_LANGUAGE: LanguageCode = 'en-US'
export const LANGUAGE_PREFERENCES: readonly LanguagePreference[] = [
  'system',
  'zh-CN',
  'en-US'
] as const

export function isLanguageCode(value: unknown): value is LanguageCode {
  return value === 'zh-CN' || value === 'en-US'
}

export function languageDef(code: LanguageCode): LanguageDef {
  return LANGUAGES.find((item) => item.code === code) ?? LANGUAGES[0]
}

/**
 * 解析实际语言。
 *
 * - `forced`（CINELAB_LANGUAGE）优先，只用于 e2e 与本地调试
 * - `system` 时所有 `zh-*` 映射 `zh-CN`（繁体用户读简体比读英文更可用）
 * - 非中文系统语言回退 `en-US`
 */
export function resolveLanguage(
  preference: LanguagePreference,
  systemLocale: string,
  forced?: string
): LanguageCode {
  if (isLanguageCode(forced)) return forced
  if (preference !== 'system') return preference
  return systemLocale.toLowerCase().startsWith('zh') ? 'zh-CN' : 'en-US'
}

/** 共享层翻译函数签名；由 main / renderer 启动时注册 */
export type SharedTranslate = (
  namespace: string,
  key: string,
  params?: Record<string, unknown>
) => string

let sharedTranslateFn: SharedTranslate | null = null

let sharedLanguageFn: (() => string) | null = null

/** 注册共享层当前语言（BCP 47 代码，如 zh-CN / en-US）；传 null 取消注册（测试用） */
export function setSharedLanguage(fn: (() => string) | null): void {
  sharedLanguageFn = fn
}

/** 共享层当前语言；未注册时回退 zh-CN */
export function sharedLanguage(): string {
  return sharedLanguageFn?.() ?? 'zh-CN'
}

/** 注册共享层翻译函数；传 null 取消注册（测试用） */
export function setSharedTranslate(fn: SharedTranslate | null): void {
  sharedTranslateFn = fn
}

/**
 * 共享层翻译入口。
 *
 * shared 模块不能依赖 main / renderer 各自的 i18next 实例，只能由宿主注册。
 * 未注册时（单测、脚本）返回 fallback；没有 fallback 时返回 key，便于断言和定位。
 */
export function sharedT(
  namespace: string,
  key: string,
  params?: Record<string, unknown>,
  fallback?: string
): string {
  if (!sharedTranslateFn) return fallback ?? key
  return sharedTranslateFn(namespace, key, params)
}
