import { describe, expect, it } from 'vitest'
import { isOpaqueAssetName, readableAssetName } from '../asset-name'

describe('asset-name', () => {
  it('detects generated hashes and ids', () => {
    expect(isOpaqueAssetName('8f14e45fceea167a5a36dedd4bea2543')).toBe(true)
    expect(isOpaqueAssetName('6f9619ff-8b86-d011-b42d-00cf4fc964ff')).toBe(true)
    expect(isOpaqueAssetName('image_mxd22sj4_3')).toBe(true)
    expect(isOpaqueAssetName('abc123def456ghi789jkl012')).toBe(true)
  })

  it('keeps readable names', () => {
    expect(isOpaqueAssetName('雪夜街道')).toBe(false)
    expect(isOpaqueAssetName('hero-shot-01')).toBe(false)
    expect(isOpaqueAssetName('')).toBe(true)
    expect(isOpaqueAssetName(undefined)).toBe(true)
  })

  it('falls back only for opaque names', () => {
    expect(readableAssetName('雪夜街道', '图1')).toBe('雪夜街道')
    expect(readableAssetName('8f14e45fceea167a5a36dedd4bea2543', '图1')).toBe(
      '图1'
    )
    expect(readableAssetName(undefined, '视频1')).toBe('视频1')
  })
})
