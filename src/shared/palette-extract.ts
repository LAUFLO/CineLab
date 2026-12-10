import { rgbToHex } from './palette-color'

interface Bucket {
  count: number
  r: number
  g: number
  b: number
}

function colorDistance(
  a: { r: number; g: number; b: number },
  b: { r: number; g: number; b: number }
): number {
  return Math.abs(a.r - b.r) + Math.abs(a.g - b.g) + Math.abs(a.b - b.b)
}

/**
 * 从 ImageData 像素中提取配色。与 LibTV 的轻量算法一致：
 * 4-bit 量化、按像素数排序、L1 >= 96 去重、最多 max 色。
 */
export function extractPaletteColors(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  max = 5
): string[] {
  if (width <= 0 || height <= 0 || max <= 0) return []
  const buckets = new Map<number, Bucket>()

  for (let index = 0; index + 3 < data.length; index += 4) {
    if (data[index + 3] < 128) continue
    const r = data[index]
    const g = data[index + 1]
    const b = data[index + 2]
    const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4)
    const bucket = buckets.get(key)
    if (bucket) {
      bucket.count += 1
      bucket.r += r
      bucket.g += g
      bucket.b += b
    } else {
      buckets.set(key, { count: 1, r, g, b })
    }
  }

  const sorted = [...buckets.values()]
    .map((bucket) => ({
      count: bucket.count,
      r: bucket.r / bucket.count,
      g: bucket.g / bucket.count,
      b: bucket.b / bucket.count
    }))
    .sort((a, b) => b.count - a.count)

  const picked: Array<{ r: number; g: number; b: number }> = []
  for (const color of sorted) {
    if (picked.every((entry) => colorDistance(entry, color) >= 96)) {
      picked.push(color)
      if (picked.length >= max) break
    }
  }

  if (picked.length < max) {
    for (const color of sorted) {
      if (picked.length >= max) break
      if (!picked.includes(color)) picked.push(color)
    }
  }

  return picked.map((color) => rgbToHex(color.r, color.g, color.b))
}
