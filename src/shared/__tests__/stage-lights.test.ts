import { describe, expect, it } from 'vitest'
import { applyStageCommand, applyStageCommands } from '../stage-commands'
import {
  createStageDoc,
  validateStageDoc,
  type StageLight
} from '../stage-schema'

function light(patch: Partial<StageLight> = {}): StageLight {
  return {
    id: 'light_1',
    name: '主光',
    kind: 'point',
    color: '#ffffff',
    intensity: 3,
    position: [2, 2.5, 2],
    range: 10,
    ...patch
  }
}

describe('stage light commands', () => {
  it('adds, updates and removes lights', () => {
    let doc = createStageDoc('stage_light', '灯光测试')
    const added = applyStageCommand(doc, {
      type: 'addLight',
      light: light()
    })
    expect(added.ok).toBe(true)
    expect(added.doc.lights).toHaveLength(1)
    expect(added.change.lightsChanged).toBe(true)
    doc = added.doc

    const updated = applyStageCommand(doc, {
      type: 'updateLight',
      lightId: 'light_1',
      patch: { kind: 'spot', intensity: 6, target: [0, 1, 0], angle: 0.6 }
    })
    expect(updated.ok).toBe(true)
    expect(updated.doc.lights?.[0]?.kind).toBe('spot')
    expect(updated.doc.lights?.[0]?.intensity).toBe(6)
    doc = updated.doc

    const removed = applyStageCommand(doc, {
      type: 'removeLight',
      lightId: 'light_1'
    })
    expect(removed.ok).toBe(true)
    expect(removed.doc.lights).toHaveLength(0)
  })

  it('rejects duplicate ids and invalid values without touching the doc', () => {
    const base = createStageDoc('stage_light_fail', '灯光校验')
    const first = applyStageCommand(base, {
      type: 'addLight',
      light: light()
    })
    expect(first.ok).toBe(true)
    const duplicate = applyStageCommand(first.doc, {
      type: 'addLight',
      light: light({ name: '重复' })
    })
    expect(duplicate.ok).toBe(false)
    expect(duplicate.doc).toBe(first.doc)

    const badColor = applyStageCommand(first.doc, {
      type: 'addLight',
      light: light({ id: 'light_2', color: 'red' })
    })
    expect(badColor.ok).toBe(false)
    expect(badColor.doc).toBe(first.doc)

    const missing = applyStageCommand(first.doc, {
      type: 'removeLight',
      lightId: 'missing'
    })
    expect(missing.ok).toBe(false)
    expect(missing.doc).toBe(first.doc)
  })

  it('enforces the max light limit', () => {
    let doc = createStageDoc('stage_light_limit', '灯光上限')
    for (let index = 0; index < 16; index += 1) {
      const result = applyStageCommand(doc, {
        type: 'addLight',
        light: light({ id: `light_${index}`, name: `灯 ${index}` })
      })
      expect(result.ok).toBe(true)
      doc = result.doc
    }
    const over = applyStageCommand(doc, {
      type: 'addLight',
      light: light({ id: 'light_16', name: '灯 16' })
    })
    expect(over.ok).toBe(false)
  })

  it('validates lights in stage docs', () => {
    const doc = createStageDoc('stage_light_doc', '文档校验')
    const withLight = applyStageCommands(doc, [
      { type: 'addLight', light: light() }
    ])
    expect(withLight.ok).toBe(true)
    expect(validateStageDoc(withLight.doc)).toEqual([])

    const invalid = {
      ...withLight.doc,
      lights: [{ ...light(), intensity: -1 }]
    }
    expect(validateStageDoc(invalid).length).toBeGreaterThan(0)
  })

  it('lighting preset changes do not touch custom lights', () => {
    const doc = createStageDoc('stage_light_preset', '预设隔离')
    const withLight = applyStageCommand(doc, {
      type: 'addLight',
      light: light()
    })
    expect(withLight.ok).toBe(true)
    const preset = applyStageCommand(withLight.doc, {
      type: 'setLighting',
      lighting: { exposure: 1.4, weather: 'rain' }
    })
    expect(preset.ok).toBe(true)
    expect(preset.doc.lights).toEqual(withLight.doc.lights)
  })
})
