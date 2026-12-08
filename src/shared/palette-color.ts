import { MAX_PALETTE_COLORS, type PaletteRule } from './palette-schema'

export interface HsvColor {
  h: number
  s: number
  v: number
}

const HEX_COLOR = /^#?([0-9A-F]{6})$/i

export function normalizeHex(input: string): string | null {
  const match = input.trim().match(HEX_COLOR)
  return match ? `#${match[1].toUpperCase()}` : null
}

export function hexToRgb(hex: string): { r: number; g: number; b: number } | null {
  const value = normalizeHex(hex)
  if (!value) return null
  return {
    r: parseInt(value.slice(1, 3), 16),
    g: parseInt(value.slice(3, 5), 16),
    b: parseInt(value.slice(5, 7), 16)
  }
}

export function rgbToHex(r: number, g: number, b: number): string {
  const to = (value: number): string =>
    Math.max(0, Math.min(255, Math.round(value)))
      .toString(16)
      .padStart(2, '0')
  return `#${to(r)}${to(g)}${to(b)}`.toUpperCase()
}

export function hexToHsv(hex: string): HsvColor | null {
  const rgb = hexToRgb(hex)
  if (!rgb) return null
  const r = rgb.r / 255
  const g = rgb.g / 255
  const b = rgb.b / 255
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const delta = max - min

  let h = 0
  if (delta > 0) {
    if (max === r) h = ((g - b) / delta) % 6
    else if (max === g) h = (b - r) / delta + 2
    else h = (r - g) / delta + 4
    h *= 60
    if (h < 0) h += 360
  }

  return {
    h,
    s: max === 0 ? 0 : delta / max,
    v: max
  }
}

export function hsvToHex(h: number, s: number, v: number): string {
  const hue = ((h % 360) + 360) % 360
  const saturation = Math.max(0, Math.min(1, s))
  const value = Math.max(0, Math.min(1, v))
  const c = value * saturation
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1))
  const m = value - c

  let r = 0
  let g = 0
  let b = 0
  if (hue < 60) [r, g, b] = [c, x, 0]
  else if (hue < 120) [r, g, b] = [x, c, 0]
  else if (hue < 180) [r, g, b] = [0, c, x]
  else if (hue < 240) [r, g, b] = [0, x, c]
  else if (hue < 300) [r, g, b] = [x, 0, c]
  else [r, g, b] = [c, 0, x]

  return rgbToHex((r + m) * 255, (g + m) * 255, (b + m) * 255)
}

function randomHue(): number {
  return Math.floor(Math.random() * 360)
}

function randomColor(hue: number): string {
  return hsvToHex(hue, 0.72, 1)
}

function hueDistance(a: number, b: number): number {
  const diff = Math.abs(((a - b) % 360 + 360) % 360)
  return Math.min(diff, 360 - diff)
}

/** 新建色板的初始颜色；规则与 LibTV 一致。 */
export function generatePalette(rule: PaletteRule): string[] {
  const base = randomHue()
  switch (rule) {
    case 'adjacent':
      return Array.from({ length: 5 }, (_, index) =>
        randomColor(base + index * 15)
      )
    case 'complementary':
      return [randomColor(base), randomColor(base + 180)]
    case 'triadic':
      return [0, 1, 2].map((index) => randomColor(base + index * 120))
    default:
      return Array.from({ length: 5 }, () => randomColor(randomHue()))
  }
}

/** 从当前色相反推规则；容差 4°，与 LibTV 一致。 */
export function inferPaletteRule(colors: readonly string[]): PaletteRule {
  const hues = colors
    .map((color) => hexToHsv(color)?.h)
    .filter((hue): hue is number => typeof hue === 'number')
  if (hues.length < 2) return 'custom'

  const grouped = (size: number, step: number): boolean =>
    hues.length % size === 0 &&
    hues.every((hue, index) => {
      if (index % size === 0) return true
      return Math.abs(hueDistance(hue, hues[index - 1]) - step) <= 4
    })

  if (grouped(2, 180)) return 'complementary'
  if (grouped(3, 120)) return 'triadic'
  if (
    hues.every(
      (hue, index) => index === 0 || hueDistance(hue, hues[index - 1]) <= 19
    )
  ) {
    return 'adjacent'
  }
  return 'custom'
}

function groupSize(rule: PaletteRule): number {
  if (rule === 'complementary') return 2
  if (rule === 'triadic') return 3
  return 1
}

/**
 * 拖动色环锚点：同组颜色一起偏移，S/V 同步到目标点。
 * adjacent 整组联动；complementary / triadic 按 2/3 个一组。
 */
export function dragPaletteAnchor(
  colors: readonly string[],
  index: number,
  hsv: HsvColor,
  rule: PaletteRule
): string[] {
  if (index < 0 || index >= colors.length) return [...colors]

  const current = colors.map((color) => hexToHsv(color) ?? { h: 0, s: 0, v: 0 })
  const target = current[index]
  const offset = hsv.h - target.h
  const size = groupSize(rule)
  const start = rule === 'adjacent' ? 0 : Math.floor(index / size) * size
  const end = rule === 'adjacent' ? colors.length : start + size
  const normalizedOffset = ((offset % 360) + 360) % 360

  return current.map((color, colorIndex) => {
    if (colorIndex === index) {
      return hsvToHex(hsv.h, hsv.s, hsv.v)
    }
    if (colorIndex >= start && colorIndex < end) {
      return hsvToHex(
        color.h + normalizedOffset,
        hsv.s,
        hsv.v
      )
    }
    return colors[colorIndex]
  })
}

/** 按当前规则追加一组颜色；最多 12 色。 */
export function addPaletteColors(
  colors: readonly string[],
  rule: PaletteRule,
  count = groupSize(rule)
): string[] {
  const next = [...colors]
  if (next.length >= MAX_PALETTE_COLORS) return next

  const last = hexToHsv(next[next.length - 1] ?? '#FF0000')
  const baseHue = last?.h ?? randomHue()
  const step =
    rule === 'complementary' ? 180 : rule === 'triadic' ? 120 : 15
  const group = rule === 'adjacent' || rule === 'custom' ? 1 : groupSize(rule)
  const addCount = Math.min(group, count, MAX_PALETTE_COLORS - next.length)

  for (let index = 0; index < addCount; index += 1) {
    let hue = baseHue + step * (index + 1)
    let guard = 0
    while (
      next.some((color) => {
        const value = hexToHsv(color)
        return value ? hueDistance(value.h, hue) <= 4 : false
      }) &&
      guard < 24
    ) {
      hue += 15
      guard += 1
    }
    next.push(hsvToHex(hue, 0.72, 1))
  }

  return next
}

/** 中文色名，供文字模式使用；P0 不维护人工色名表。 */
export function describeColor(hex: string): string {
  const hsv = hexToHsv(hex)
  if (!hsv) return '未知色'
  const { h, s, v } = hsv

  if (v < 0.08) return '近黑'
  if (s < 0.08) {
    if (v > 0.92) return '白'
    if (v > 0.7) return '浅灰'
    return '灰'
  }
  if (v > 0.9 && s < 0.14) return '米白'
  if (h >= 15 && h < 45 && s > 0.25 && v < 0.55) return '棕'

  let name = '红'
  if (h >= 15 && h < 45) name = '橙'
  else if (h >= 45 && h < 70) name = '黄'
  else if (h >= 70 && h < 95) name = '黄绿'
  else if (h >= 95 && h < 160) name = '绿'
  else if (h >= 160 && h < 200) name = '青'
  else if (h >= 200 && h < 250) name = '蓝'
  else if (h >= 250 && h < 290) name = '紫'
  else if (h >= 290 && h < 320) name = '品红'
  else if (h >= 320 && h < 345) name = '粉'

  if (v < 0.45) return `暗${name}`
  if (v > 0.9 && s < 0.35) return `浅${name}`
  return name
}
