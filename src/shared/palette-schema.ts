/** 配色库目录名；用户配色存放在资产库根目录下。 */
export const PALETTE_FOLDER = '配色'

export const MAX_PALETTE_COLORS = 12

export type PaletteRule =
  | 'custom'
  | 'adjacent'
  | 'complementary'
  | 'triadic'

export type PaletteSource = 'official' | 'user'

export type PaletteValidationError =
  | 'palette.nameRequired'
  | 'palette.nameTooLong'
  | 'palette.nameIllegal'
  | 'palette.nameDuplicateOfficial'
  | 'palette.nameDuplicateUser'
  | 'palette.colorsInvalid'
  | 'palette.colorsTooMany'
  | 'palette.ruleInvalid'

export interface PaletteCard {
  /** 官方稳定 slug；用户为「配色/<目录名>」 */
  id: string
  name: string
  /** 官方英文名；用户配色可空 */
  nameEn?: string
  /** 1–12 个 #RRGGBB，统一大写 */
  colors: string[]
  rule: PaletteRule
  version: number
  source: PaletteSource
}

export interface PaletteSaveInput {
  id?: string
  name: string
  nameEn?: string
  colors: string[]
  rule: PaletteRule
  /** 从图片创建时的原图绝对路径；仅编辑器使用 */
  sourceImagePath?: string
  /** 从图片创建时的原图 dataUrl；仅编辑器使用（团队版不落盘，仅保留与本地输入形态对齐） */
  sourceImageDataUrl?: string
}

const ILLEGAL_NAME = /[\\/:*?"<>|]/
const HEX_COLOR = /^#[0-9A-F]{6}$/i

/** 名称比较键：全角转半角、去首尾空白、忽略大小写和空白。 */
export function paletteNameKey(name: string): string {
  return name.normalize('NFKC').trim().toLowerCase().replace(/\s+/g, '')
}

export function validatePaletteName(
  name: string
): PaletteValidationError | null {
  const trimmed = name.trim()
  if (!trimmed) return 'palette.nameRequired'
  if (trimmed.length > 30) return 'palette.nameTooLong'
  if (ILLEGAL_NAME.test(trimmed)) return 'palette.nameIllegal'
  return null
}

export function normalizePaletteColors(
  colors: readonly string[]
): string[] | null {
  if (colors.length < 1 || colors.length > MAX_PALETTE_COLORS) return null
  const result: string[] = []
  for (const color of colors) {
    const value = color.trim()
    if (!HEX_COLOR.test(value)) return null
    const upper = value.toUpperCase()
    if (!result.includes(upper)) result.push(upper)
  }
  return result.length >= 1 && result.length <= MAX_PALETTE_COLORS
    ? result
    : null
}

export function validatePaletteColors(
  colors: readonly string[]
): PaletteValidationError | null {
  if (colors.length > MAX_PALETTE_COLORS) return 'palette.colorsTooMany'
  return normalizePaletteColors(colors) ? null : 'palette.colorsInvalid'
}

export function isPaletteRule(value: unknown): value is PaletteRule {
  return (
    value === 'custom' ||
    value === 'adjacent' ||
    value === 'complementary' ||
    value === 'triadic'
  )
}

/** 目录名只保留安全字符，显示名仍然使用用户输入。 */
export function paletteFolderName(name: string): string {
  return name
    .normalize('NFKC')
    .trim()
    .replace(/[\\/:*?"<>|]/g, '-')
    .replace(/\s+/g, ' ')
    .replace(/^[.\s]+|[.\s]+$/g, '')
    .slice(0, 40)
}


