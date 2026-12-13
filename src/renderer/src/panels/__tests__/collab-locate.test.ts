import { describe, expect, it } from 'vitest'
import { focusViewportForNode, formatTimecode } from '../collab-locate'

describe('collab locate helpers', () => {
  it('centers a node in the viewport', () => {
    expect(
      focusViewportForNode(
        { position: { x: 100, y: 50 }, style: { width: 200, height: 100 } },
        { width: 1000, height: 600 }
      )
    ).toEqual({ x: 300, y: 200, zoom: 1 })
  })

  it('uses zoom when centering', () => {
    expect(
      focusViewportForNode(
        { position: { x: 0, y: 0 }, style: { width: 200, height: 100 } },
        { width: 800, height: 600 },
        2
      )
    ).toEqual({ x: 200, y: 200, zoom: 2 })
  })

  it('formats timecodes', () => {
    expect(formatTimecode(0)).toBe('00:00.000')
    expect(formatTimecode(83.456)).toBe('01:23.456')
    expect(formatTimecode(3723.5)).toBe('01:02:03.500')
  })
})
