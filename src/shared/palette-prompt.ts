import { describeColor } from './palette-color'
import type { PaletteCard } from './palette-schema'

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

function formatRole(role: ColorRole): string {
  const values = role.colors.map(
    (color) => `${describeColor(color)} ${color}`
  )
  return `${role.label} ${values.join('、')}`
}

/**
 * 生成配色约束。由主进程统一调用；PromptBar 不拼 prompt。
 * 配色只通过文字色值传递，不发参考图，避免模型把色条画进画面。
 */
export function buildPalettePrompt(
  prompt: string,
  palette: PaletteCard | null | undefined
): string {
  const theme = prompt.trim()
  if (!palette || palette.colors.length === 0) return theme

  const roles = splitRoles(palette.colors)
  const roleText = roles.map(formatRole).join('，')
  const constraint = `色彩参考：${roleText}。\n请按以上色值控制画面色调，通过光线、材质和环境色体现。`

  return theme ? `${theme}\n\n${constraint}` : constraint
}
