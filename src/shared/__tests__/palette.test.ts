import { describe, expect, it } from 'vitest'
import {
  addPaletteColors,
  describeColor,
  dragPaletteAnchor,
  generatePalette,
  hexToHsv,
  hsvToHex,
  inferPaletteRule,
  normalizeHex
} from '../palette-color'
import { extractPaletteColors } from '../palette-extract'
import { buildPalettePrompt } from '../palette-prompt'
import type { PaletteCard } from '../palette-schema'

describe('palette-color', () => {
  it('normalizes hex colors', () => {
    expect(normalizeHex('#ff8800')).toBe('#FF8800')
    expect(normalizeHex('FF8800')).toBe('#FF8800')
    expect(normalizeHex('#FFF')).toBeNull()
    expect(normalizeHex('nope')).toBeNull()
  })

  it('round-trips HSV', () => {
    for (const color of ['#FF0000', '#00FF00', '#0000FF', '#123456']) {
      const hsv = hexToHsv(color)
      expect(hsv).not.toBeNull()
      if (!hsv) continue
      expect(hsvToHex(hsv.h, hsv.s, hsv.v)).toBe(color)
    }
  })

  it('generates the expected number of colors per rule', () => {
    expect(generatePalette('adjacent')).toHaveLength(5)
    expect(generatePalette('complementary')).toHaveLength(2)
    expect(generatePalette('triadic')).toHaveLength(3)
    expect(generatePalette('custom')).toHaveLength(5)
  })

  it('infers rules from hues', () => {
    expect(
      inferPaletteRule(['#FF0000', '#00FFFF'])
    ).toBe('complementary')
    expect(
      inferPaletteRule(['#FF0000', '#00FF00', '#0000FF'])
    ).toBe('triadic')
    expect(
      inferPaletteRule(['#FF0000', '#FF3300', '#FF6600'])
    ).toBe('adjacent')
  })

  it('keeps the group in sync while dragging', () => {
    const colors = ['#FF0000', '#00FFFF']
    const next = dragPaletteAnchor(
      colors,
      0,
      { h: 60, s: 0.5, v: 1 },
      'complementary'
    )
    expect(next).toHaveLength(2)
    expect(next[0]).not.toBe(colors[0])
    expect(next[1]).not.toBe(colors[1])
  })

  it('adds colors without exceeding 12', () => {
    const colors = Array.from({ length: 11 }, (_, index) =>
      hsvToHex(index * 30, 0.7, 1)
    )
    expect(addPaletteColors(colors, 'custom', 5)).toHaveLength(12)
  })

  it('describes dark and light colors in Chinese', () => {
    expect(describeColor('#090400')).toMatch(/暗|近黑|黑/)
    expect(describeColor('#F3D5B3')).toMatch(/浅|米白|黄|橙/)
  })
})

describe('palette-extract', () => {
  it('picks dominant colors and skips transparent pixels', () => {
    const pixels = new Uint8ClampedArray([
      255, 0, 0, 255,
      255, 0, 0, 255,
      0, 0, 255, 255,
      0, 0, 0, 0
    ])
    const colors = extractPaletteColors(pixels, 2, 2, 5)
    expect(colors).toContain('#FF0000')
    expect(colors).toContain('#0000FF')
    expect(colors).not.toContain('#000000')
  })
})

describe('palette-prompt', () => {
  const palette: PaletteCard = {
    id: 'official/night-crimson',
    name: '夜幕暗红',
    nameEn: 'Night Crimson',
    colors: ['#090400', '#200602', '#280804', '#3F0C08', '#641D18'],
    rule: 'custom',
    version: 1,
    source: 'official'
  }

  it('appends image-mode constraints', () => {
    const prompt = buildPalettePrompt('生成城市夜景', palette, 'image')
    expect(prompt).toContain('生成城市夜景')
    expect(prompt).toContain('主色')
    expect(prompt).toContain('#090400')
    expect(prompt).toContain('所附色板')
    expect(prompt).toContain('不要出现色板')
  })

  it('appends text-mode constraints', () => {
    const prompt = buildPalettePrompt('生成城市夜景', palette, 'text')
    expect(prompt).toContain('请按以上色值控制画面色调')
    expect(prompt).toContain('#641D18')
  })

  it('returns the original prompt without a palette', () => {
    expect(buildPalettePrompt('  生成城市夜景  ', null, 'text')).toBe(
      '生成城市夜景'
    )
  })
})
