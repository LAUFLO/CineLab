import { describe, expect, it } from 'vitest'
import { planMatteVideo } from '../matting'

describe('planMatteVideo', () => {
  it('scales long edge to 480 and keeps even dimensions', () => {
    expect(
      planMatteVideo({ width: 1920, height: 1080, fps: 30, duration: 2 })
    ).toEqual({ width: 480, height: 270, fps: 30, frames: 60 })
  })

  it('keeps small videos and defaults fps', () => {
    expect(
      planMatteVideo({ width: 161, height: 121, fps: 0, duration: 1 })
    ).toEqual({ width: 162, height: 122, fps: 24, frames: 24 })
  })
})
