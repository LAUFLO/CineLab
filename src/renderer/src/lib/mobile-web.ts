import i18n from '../i18n'

/** 运行在移动 Web 端（手机/平板浏览器经隧道遥控桌面实例） */
export function isMobileWeb(): boolean {
  return (
    typeof document !== 'undefined' &&
    document.documentElement.dataset.mobileWeb === '1'
  )
}

/** 移动端提示文案：从 common.mobileWeb.* 取当前语言 */
export function mobileWebText(key: string): string {
  const t = i18n.t as unknown as (
    k: string,
    options?: Record<string, unknown>
  ) => string
  return t(`mobileWeb.${key}`, { ns: 'common' })
}
