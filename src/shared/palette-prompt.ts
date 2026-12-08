import { describeColor } from './palette-color'
import type { PaletteCard } from './palette-schema'

export type PalettePromptMode = 'image' | 'text'

interface ColorRole {
  label: string
  colors: string[]
}

function splitRoles(colors: readonly string[]): ColorRole[] {
  if (colors.length === 0) return []
  if (colors.length === 1) {
    return [{ label: '主色', colors: [colors[0]] }]
  }
  if (colors.length === 2) {
    return [
      { label: '主色', colors: [colors[0]] },
      { label: '辅助色', colors: [colors[1]] }
    ]
  }
  const roles: ColorRole[] = [
    { label: '主色', colors: [colors[0]] },
    { label: '辅助色', colors: colors.slice(1, -1) },
    { label: '点缀色', colors: colors.slice(-1) }
  ]
  return roles.filter((role) => role.colors.length > 0)
}

function formatRole(role: ColorRole, withHex: boolean): string {
  const values = role.colors.map((color) =>
    withHex ? `${describeColor(color)} ${color}` : describeColor(color)
  )
  return `${role.label} ${values.join('、')}`
}

/**
 * 生成配色约束。由主进程统一调用；PromptBar 不拼 prompt。
 * image 模式对应色条参考图；text 模式用于首帧/首尾帧等不能带参考图的模式。
 */
export function buildPalettePrompt(
  prompt: string,
  palette: PaletteCard | null | undefined,
  mode: PalettePromptMode
): string {
  const theme = prompt.trim()
  if (!palette || palette.colors.length === 0) return theme

  const roles = splitRoles(palette.colors)
  const withHex = mode === 'image' || mode === 'text'
  const roleText = roles.map((role) => formatRole(role, withHex)).join('，')

  const constraint =
    mode === 'image'
      ? `色彩参考：${roleText}。\n请按所附色板控制画面色调，通过光线、材质和环境色体现；不要出现色板、色块、文字或边框。`
      : `色彩参考：${roles.map((role) => formatRole(role, false)).join('，')}；${palette.colors.join(' ')}。\n请按以上色值控制画面色调。`

  return theme ? `${theme}\n\n${constraint}` : constraint
}
