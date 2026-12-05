/**
 * 资产库目录名固定为英文，界面显示按当前语言翻译。
 *
 * 目录名参与磁盘路径与逻辑匹配，必须保持稳定；只有展示层走这里。
 */
const FOLDER_LABEL_KEYS: Record<string, string> = {
  characters: 'folders.characters',
  scenes: 'folders.scenes',
  props: 'folders.props',
  styles: 'folders.styles',
  poses: 'folders.poses',
  audio: 'folders.audio',
  prompts: 'folders.prompts',
  workflows: 'folders.workflows'
}

/**
 * 用调用方组件的 `t` 解析，避免模块级固定翻译在 i18n 初始化前绑定空资源。
 */
export function folderLabel(name: string, t: unknown): string {
  const key = FOLDER_LABEL_KEYS[name]
  if (!key) return name
  return (t as (key: string) => string)(key)
}

