import { translate } from '../i18n'

/** 原生对话框标题与文件类型名 */
export function dialogText(key: string): string {
  return translate('dialog', key)
}
