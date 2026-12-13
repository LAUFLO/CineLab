import type { TeamNotification } from '@shared/team-schema'

export type NotificationTranslate = (
  key: string,
  options?: Record<string, unknown>
) => string

function localizeLegacy(text: string, language: string): string {
  const index = text.indexOf(' / ')
  if (index < 0) return text
  const zh = text.slice(0, index).trim()
  const en = text.slice(index + 3).trim()
  return language.toLowerCase().startsWith('en') ? en : zh
}

/** 新通知按模板键渲染；存量双语文本按当前语言拆取对应一半。 */
export function notificationTitle(
  item: TeamNotification,
  t: NotificationTranslate,
  language: string
): string {
  if (item.titleKey) {
    return t(item.titleKey, item.titleParams ?? {})
  }
  return localizeLegacy(item.title, language)
}

export function notificationBody(
  item: TeamNotification,
  t: NotificationTranslate,
  language: string
): string {
  if (item.bodyKey) {
    return t(item.bodyKey, item.bodyParams ?? {})
  }
  // 用户评论正文原样展示；仅系统模板类正文做存量双语拆分
  if (item.kind === 'system') {
    return localizeLegacy(item.body, language)
  }
  return item.body
}
