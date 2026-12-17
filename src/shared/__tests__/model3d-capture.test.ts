import { describe, expect, it } from 'vitest'
import {
  isModel3dCaptureBg,
  normalizeModel3dCaptureBg
} from '../model3d-capture'

describe('model3d capture background', () => {
  it('defaults to solid white for new/unset nodes', () => {
    expect(normalizeModel3dCaptureBg(undefined)).toBe('white')
    expect(normalizeModel3dCaptureBg('')).toBe('white')
    expect(normalizeModel3dCaptureBg('unknown')).toBe('white')
  })

  it('keeps explicit fixed modes', () => {
    expect(normalizeModel3dCaptureBg('transparent')).toBe('transparent')
    expect(normalizeModel3dCaptureBg('white')).toBe('white')
    expect(normalizeModel3dCaptureBg('dark')).toBe('dark')
  })

  it('maps legacy surface to fixed dark', () => {
    expect(normalizeModel3dCaptureBg('surface')).toBe('dark')
  })

  it('guards selectable values', () => {
    expect(isModel3dCaptureBg('transparent')).toBe(true)
    expect(isModel3dCaptureBg('white')).toBe(true)
    expect(isModel3dCaptureBg('dark')).toBe(true)
    expect(isModel3dCaptureBg('surface')).toBe(false)
  })
})
