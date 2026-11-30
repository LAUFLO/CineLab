import { describe, expect, it } from 'vitest'
import { hasLegacyKeyframeVariables } from '@shared/http-template'
import type { ImageRef } from '../http-template'

const refs: ImageRef[] = [
  {
    dataUrl: 'data:image/png;base64,AAAA',
    base64: 'AAAA',
    mime: 'image/png',
    role: 'firstFrame'
  },
  {
    dataUrl: 'data:image/jpeg;base64,BBBB',
    base64: 'BBBB',
    mime: 'image/jpeg',
    role: 'lastFrame'
  }
]

describe('legacy keyframe variable warning', () => {
  it('detects old first and last frame tokens', () => {
    expect(hasLegacyKeyframeVariables('"image": "{{refs.firstFrame}}"')).toBe(
      true
    )
    expect(hasLegacyKeyframeVariables('"image": "{{refs.lastFrame}}"')).toBe(
      true
    )
  })

  it('does not flag the new DataUrl and Mime tokens', () => {
    expect(
      hasLegacyKeyframeVariables('{{refs.firstFrameDataUrl}}')
    ).toBe(false)
    expect(hasLegacyKeyframeVariables('{{refs.firstFrameMime}}')).toBe(false)
    expect(hasLegacyKeyframeVariables('{{refs.frames}}')).toBe(false)
  })
})
