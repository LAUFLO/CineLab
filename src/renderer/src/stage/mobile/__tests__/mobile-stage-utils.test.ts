import { describe, expect, it } from 'vitest'
import { CAMERA_MOVE_PRESETS } from '@shared/stage-camera-moves'
import zhStage from '@shared/i18n/locales/zh-CN/stage.json'
import enStage from '@shared/i18n/locales/en-US/stage.json'
import {
  CAMERA_MOVE_PRESET_ICONS,
  MOBILE_STAGE_DOCK,
  MOBILE_STAGE_OBJECT_OPTIONS,
  MOBILE_STAGE_PRESET_LIST,
  MOBILE_STAGE_TABS,
  clampStageShotDuration,
  formatStageTime,
  reorderStageEntries,
  stageProgramEntries
} from '../mobile-stage-utils'
import { createStageDoc } from '@shared/stage-schema'

const zhMobile = (zhStage as { mobile: Record<string, string> }).mobile
const enMobile = (enStage as { mobile: Record<string, string> }).mobile

describe('mobile stage utils', () => {
  it('formats durations in seconds with one decimal', () => {
    expect(formatStageTime(0)).toBe('0.0s')
    expect(formatStageTime(3200)).toBe('3.2s')
    expect(formatStageTime(-500)).toBe('0.0s')
  })

  it('maps the five dock entries to unique panels', () => {
    expect(MOBILE_STAGE_DOCK.map((item) => item.id)).toEqual([
      'objects',
      'cameras',
      'shots',
      'props',
      'tools'
    ])
    expect(new Set(MOBILE_STAGE_DOCK.map((item) => item.labelKey)).size).toBe(5)
    expect(new Set(MOBILE_STAGE_TABS.map((item) => item.id)).size).toBe(3)
  })

  it('maps dock entries and camera move presets to semantic icons', () => {
    expect(
      Object.fromEntries(MOBILE_STAGE_DOCK.map((item) => [item.id, item.icon]))
    ).toEqual({
      objects: 'model3d',
      cameras: 'camera',
      shots: 'film',
      props: 'sliders',
      tools: 'wrench'
    })
    const icons = CAMERA_MOVE_PRESETS.map(
      (preset) => CAMERA_MOVE_PRESET_ICONS[preset.id]
    )
    expect(icons.every(Boolean)).toBe(true)
    expect(new Set(icons).size).toBe(CAMERA_MOVE_PRESETS.length)
  })

  it('has zh/en labels for dock, tabs and mobile sheet keys', () => {
    const keys = [
      ...MOBILE_STAGE_DOCK.map((item) => item.labelKey),
      ...MOBILE_STAGE_TABS.map((item) => item.labelKey)
    ]
    const zhWindow = (zhStage as unknown as { window: Record<string, unknown> })
      .window
    const enWindow = (enStage as unknown as { window: Record<string, unknown> })
      .window
    for (const key of keys) {
      const [ns, field] = key.split('.')
      if (ns === 'window') {
        expect(zhWindow[field]).toBeTruthy()
        expect(enWindow[field]).toBeTruthy()
      }
    }
    for (const key of Object.keys(zhMobile)) {
      expect(enMobile[key], `en-US mobile.${key}`).toBeTruthy()
    }
    expect(zhMobile.dockObjects).toBe('对象')
    expect(enMobile.dockObjects).toBe('Objects')
    expect(zhMobile.timelineHint).toBeTruthy()
  })

  it('offers the six base object types and prop presets excluding basics', () => {
    expect(MOBILE_STAGE_OBJECT_OPTIONS.map((item) => item.type)).toEqual([
      'human',
      'box',
      'sphere',
      'plane',
      'gltf',
      'crowd'
    ])
    expect(MOBILE_STAGE_PRESET_LIST.length).toBeGreaterThan(10)
    for (const preset of MOBILE_STAGE_PRESET_LIST) {
      expect(['human', 'crowd', 'box', 'sphere', 'plane']).not.toContain(
        preset.name
      )
    }
  })

  it('reorders program entries without mutating the input', () => {
    const entries = [
      { shotId: 'a' },
      { shotId: 'b' },
      { shotId: 'c' }
    ]
    expect(reorderStageEntries(entries, 0, 2).map((item) => item.shotId)).toEqual([
      'b',
      'c',
      'a'
    ])
    expect(reorderStageEntries(entries, 2, 0).map((item) => item.shotId)).toEqual([
      'c',
      'a',
      'b'
    ])
    expect(reorderStageEntries(entries, 1, 1)).toBe(entries)
    expect(reorderStageEntries(entries, -1, 0)).toBe(entries)
    expect(reorderStageEntries(entries, 0, 9)).toBe(entries)
    expect(entries.map((item) => item.shotId)).toEqual(['a', 'b', 'c'])
  })

  it('clamps trimmed shot durations to the store limits', () => {
    expect(clampStageShotDuration(5000)).toBe(5000)
    expect(clampStageShotDuration(20)).toBe(100)
    expect(clampStageShotDuration(99999)).toBe(15000)
    expect(clampStageShotDuration(Number.NaN)).toBe(100)
  })

  it('derives program entries from shots when program is missing', () => {
    const doc = createStageDoc('stage_entries', 'Entries')
    doc.shots = [
      { id: 's1', cameraId: 'c', durationMs: 2000, aspect: '16:9' },
      { id: 's2', cameraId: 'c', durationMs: 3000, aspect: '16:9' }
    ]
    expect(stageProgramEntries(doc).map((entry) => entry.shotId)).toEqual([
      's1',
      's2'
    ])
    doc.program = { version: 1, entries: [{ shotId: 's2' }] }
    expect(stageProgramEntries(doc).map((entry) => entry.shotId)).toEqual(['s2'])
  })
})
