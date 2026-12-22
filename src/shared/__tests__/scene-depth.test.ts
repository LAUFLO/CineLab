import { describe, expect, it } from 'vitest'
import { calibrateScene, depthStatsFromGray } from '../scene-calibrate'
import { parseSceneDraft } from '../scene-draft'

function grayImage(
  width: number,
  height: number,
  pixel: (x: number, y: number) => number
): Uint8Array {
  const data = new Uint8Array(width * height)
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      data[y * width + x] = pixel(x, y)
    }
  }
  return data
}

describe('scene depth statistics', () => {
  it('finds horizon gradient and median depth from a gray depth image', () => {
    // 上半部分远处（暗=60），下半部分近处（亮=200），地平线在第 9 行附近
    const gray = grayImage(32, 20, (_x, y) => (y < 9 ? 60 : 200))
    const stats = depthStatsFromGray(gray, 32, 20)
    expect(stats).not.toBeNull()
    expect(stats!.horizonY).toBeCloseTo(0.45, 1)
    expect(stats!.groundY!).toBeGreaterThan(stats!.horizonY!)
    expect(stats!.medianDepth).toBeGreaterThan(2)
    expect(stats!.medianDepth).toBeLessThan(14)
  })

  it('returns null for flat or invalid depth images', () => {
    const flat = grayImage(16, 16, () => 128)
    expect(depthStatsFromGray(flat, 16, 16)).toBeNull()
    expect(depthStatsFromGray(new Uint8Array(4), 16, 16)).toBeNull()
    expect(depthStatsFromGray(new Uint8Array(0), 0, 0)).toBeNull()
  })

  it('feeds depth stats into calibrateScene scale and confidence', () => {
    const draft = parseSceneDraft({
      set: { kind: 'indoor', description: 'office' },
      room: { type: 'office', widthM: 5, depthM: 4, heightM: 2.8 },
      objects: [
        {
          label: 'desk',
          sizeClass: 'medium',
          relativeX: 0.5,
          depthLayer: 'mid'
        }
      ],
      camera: { heightHint: 'eye', pitchHint: 'level', fovHintDeg: 50 }
    })
    const withoutDepth = calibrateScene(draft, { width: 1280, height: 720 })
    const withDepth = calibrateScene(draft, {
      width: 1280,
      height: 720,
      horizonY: 0.4,
      medianDepth: 8
    })
    expect(withoutDepth.scale).toBe(1)
    expect(withDepth.scale).toBeLessThan(1)
    expect(withDepth.scale).toBeGreaterThanOrEqual(0.3)
  })
})
