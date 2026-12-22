import { afterEach, describe, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import { sampleActionTrack } from '@shared/stage-timeline'
import {
  buildCameraMoveTrack,
  stageCameraMoveLabelKey,
  stageCameraMovePreset
} from '@shared/stage-camera-moves'
import type { CameraKeyframe } from '@shared/stage-schema'
import { weatherBounds } from '../stage-weather'
import {
  builtinObjectPresets,
  findObjectPreset,
  stageObjectFromPreset
} from '@shared/scene-object-presets'
import {
  SHORTCUT_ACTIONS,
  isValidShortcutBinding,
  normalizeShortcutEvent,
  shortcutMatchesEvent
} from '@shared/shortcuts'
import { createStageRenderScheduler } from '../stageViewportLoop'
import {
  DEFAULT_STAGE_EXPORT_SETTINGS,
  normalizeStageExportSettings
} from '../stageExportSettings'

describe('stage action sampling', () => {
  it('interpolates position/rotation and keeps pose', () => {
    const sample = sampleActionTrack(
      {
        objectId: 'o1',
        keys: [
          { timeMs: 0, position: [0, 0, 0], rotation: [0, 0, 0], pose: 'walk' },
          { timeMs: 1000, position: [2, 0, 0], rotation: [0, 1, 0] }
        ]
      },
      500
    )
    expect(sample?.position).toEqual([1, 0, 0])
    expect(sample?.rotation?.[1]).toBeCloseTo(0.5)
    expect(sample?.pose).toBe('walk')
    expect(sample?.poseTimeMs).toBe(500)
  })

  it('returns null for empty track and sorts unsorted keys', () => {
    expect(sampleActionTrack({ objectId: 'o', keys: [] }, 0)).toBeNull()
    const sample = sampleActionTrack(
      {
        objectId: 'o',
        keys: [
          { timeMs: 1000, position: [4, 0, 0] },
          { timeMs: 0, position: [0, 0, 0] }
        ]
      },
      250
    )
    expect(sample?.position?.[0]).toBeCloseTo(1)
  })
})

describe('camera move presets', () => {
  const camera = {
    id: 'c',
    name: 'c',
    position: [0, 1.6, 6] as [number, number, number],
    target: [0, 1.6, 0] as [number, number, number],
    fov: 50
  }

  it('dolly-in moves along the camera view direction', () => {
    const track = buildCameraMoveTrack('dolly-in', camera, 4000)
    expect(track).toHaveLength(2)
    // 视线指向 -Z，起点应在机位后方（+Z）
    expect(track[0]!.position[2]).toBeGreaterThan(6)
    expect(track[1]!.position).toEqual([0, 1.6, 6])
    expect(track[0]!.position[0]).toBeCloseTo(0)
    expect(track[1]!.target).toEqual([0, 1.6, 0])
    // 预设帧带 preset 标记，便于路径重新生成时被替换
    expect(track.every((key) => key.source === 'preset')).toBe(true)
  })

  it('follow moves perpendicular to the view direction', () => {
    const track = buildCameraMoveTrack('follow', camera, 4000)
    expect(track).toHaveLength(3)
    expect(track[1]!.position).toEqual([0, 1.6, 6])
    expect(Math.abs(track[0]!.position[0])).toBeGreaterThan(0.5)
    expect(track[0]!.position[2]).toBeCloseTo(6)
  })

  it('resolves the current camera move name from preset or track source', () => {
    const key = (
      source: 'path' | 'intent' | 'manual' | 'preset'
    ): CameraKeyframe => ({
      timeMs: 0,
      position: [0, 0, 0],
      target: [0, 0, 1],
      fov: 50,
      source
    })
    expect(
      stageCameraMoveLabelKey({ cameraMove: 'orbit', cameraTrack: [key('preset')] })
    ).toBe('timeline.cameraMoveOrbit')
    expect(stageCameraMoveLabelKey({ cameraTrack: [key('path')] })).toBe(
      'timeline.cameraMovePath'
    )
    expect(stageCameraMoveLabelKey({ cameraTrack: [key('intent')] })).toBe(
      'timeline.cameraMoveIntent'
    )
    expect(stageCameraMoveLabelKey({ cameraTrack: [key('manual')] })).toBe(
      'timeline.cameraMoveManual'
    )
    expect(stageCameraMoveLabelKey({ cameraTrack: [key('preset')] })).toBe(
      'timeline.cameraMovePreset'
    )
    expect(stageCameraMoveLabelKey({ cameraTrack: [] })).toBeNull()
    expect(stageCameraMovePreset({ cameraMove: 'crane' })).toBe('crane')
    expect(stageCameraMovePreset({})).toBeNull()
  })
})

describe('stage weather bounds', () => {
  it('scales particle box with camera distance and clamps range', () => {
    const near = weatherBounds({
      position: new THREE.Vector3(0, 2, 5),
      focus: new THREE.Vector3(0, 1, 0),
      distance: 6
    })
    const far = weatherBounds({
      position: new THREE.Vector3(0, 30, 60),
      focus: new THREE.Vector3(0, 1, 0),
      distance: 70
    })
    expect(near.extent).toBeGreaterThanOrEqual(24)
    expect(far.extent).toBeGreaterThan(near.extent)
    expect(far.extent).toBeLessThanOrEqual(180)
    expect(far.height).toBeGreaterThan(near.height)
    expect(far.height).toBeLessThanOrEqual(80)
    expect(far.baseY).toBeGreaterThanOrEqual(0)
  })
})

describe('prop presets', () => {
  it('builds a stage object from a preset', () => {
    const preset = findObjectPreset(builtinObjectPresets(), '桌子')
    expect(preset?.name).toBe('desk')
    const object = stageObjectFromPreset(preset!, {
      position: [1, 0, 2],
      name: '书桌'
    })
    expect(object.type).toBe('box')
    expect(object.name).toBe('书桌')
    expect(object.transform.position).toEqual([1, 0, 2])
    expect(object.transform.scale).toEqual([preset!.w, preset!.h, preset!.d])
    expect(object.color).toBe(preset!.color)
  })

  it('uses standing pose for person presets', () => {
    const presets = builtinObjectPresets()
    const person = findObjectPreset(presets, 'person')!
    const object = stageObjectFromPreset(person)
    expect(object.type).toBe('human')
    expect(object.pose).toBe('stand')
  })
})

describe('stage export settings', () => {
  it('normalizes invalid values and keeps defaults', () => {
    const normalized = normalizeStageExportSettings({
      resolution: '4k',
      fps: 99,
      quality: 'x',
      hardware: false,
      items: { clips: false }
    })
    expect(normalized.resolution).toBe('720p')
    expect(normalized.fps).toBe(24)
    expect(normalized.quality).toBe('high')
    expect(normalized.hardware).toBe(false)
    expect(normalized.items.clips).toBe(false)
    expect(normalized.items.frames).toBe(
      DEFAULT_STAGE_EXPORT_SETTINGS.items.frames
    )
    expect(normalized.items.previs).toBe(true)
  })

  it('clamps range seconds', () => {
    const normalized = normalizeStageExportSettings({
      rangeStartSec: -5,
      rangeEndSec: 999999
    })
    expect(normalized.rangeStartSec).toBe(0)
    expect(normalized.rangeEndSec).toBe(86400)
  })
})

describe('stage shortcuts', () => {
  it('declares valid bindings for every stage action', () => {
    const stageActions = SHORTCUT_ACTIONS.filter(
      (action) => action.scope === 'stage'
    )
    expect(stageActions.length).toBeGreaterThanOrEqual(14)
    for (const action of stageActions) {
      expect(isValidShortcutBinding(action.defaultKeys), action.id).toBe(true)
    }
  })

  it('matches bracket and period keys via code', () => {
    expect(
      normalizeShortcutEvent({
        key: '[',
        code: 'BracketLeft',
        ctrlKey: false,
        metaKey: false,
        altKey: false,
        shiftKey: false
      })
    ).toBe('[')
    expect(
      normalizeShortcutEvent({
        key: '.',
        code: 'Period',
        ctrlKey: false,
        metaKey: false,
        altKey: false,
        shiftKey: false
      })
    ).toBe('.')
    expect(
      shortcutMatchesEvent(
        {
          key: ']',
          code: 'BracketRight',
          ctrlKey: false,
          metaKey: false,
          altKey: false,
          shiftKey: false
        },
        ']'
      )
    ).toBe(true)
    expect(
      shortcutMatchesEvent(
        {
          key: ' ',
          code: 'Space',
          ctrlKey: false,
          metaKey: false,
          altKey: false,
          shiftKey: false
        },
        'space'
      )
    ).toBe(true)
  })
})

describe('stage render scheduler', () => {
  const originalRaf = globalThis.requestAnimationFrame
  const originalCancel = globalThis.cancelAnimationFrame

  afterEach(() => {
    globalThis.requestAnimationFrame = originalRaf
    globalThis.cancelAnimationFrame = originalCancel
  })

  it('renders on demand and stops when render returns false', () => {
    let nextId = 1
    const callbacks = new Map<number, (now: number) => void>()
    globalThis.requestAnimationFrame = ((cb: (now: number) => void) => {
      const id = nextId++
      callbacks.set(id, cb)
      return id
    }) as typeof requestAnimationFrame
    globalThis.cancelAnimationFrame = ((id: number) => {
      callbacks.delete(id)
    }) as typeof cancelAnimationFrame

    const render = vi.fn(() => false)
    const scheduler = createStageRenderScheduler(render)
    expect(callbacks.size).toBe(0)
    scheduler.invalidate()
    scheduler.invalidate()
    expect(callbacks.size).toBe(1)
    const first = [...callbacks.entries()][0]!
    callbacks.delete(first[0])
    first[1](1000)
    expect(render).toHaveBeenCalledTimes(1)
    expect(callbacks.size).toBe(0)

    const keepGoing = vi.fn(() => true)
    const continuous = createStageRenderScheduler(keepGoing)
    continuous.invalidate()
    const cb = [...callbacks.entries()][0]!
    callbacks.delete(cb[0])
    cb[1](2000)
    expect(keepGoing).toHaveBeenCalledTimes(1)
    expect(callbacks.size).toBe(1)
    continuous.dispose()
    expect(callbacks.size).toBe(0)
    scheduler.dispose()
  })
})
