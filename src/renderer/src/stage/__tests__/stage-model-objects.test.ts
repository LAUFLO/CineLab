import { describe, expect, it } from 'vitest'
import { applyStageCommands } from '@shared/stage-commands'
import type { DirectorStageDoc } from '@shared/stage-schema'
import {
  buildStageModelObject,
  isStageGltfPath,
  stageModelObjectCommands
} from '../stage-model-objects'

function emptyDoc(objects: DirectorStageDoc['objects'] = []): DirectorStageDoc {
  return {
    version: 1,
    stageId: 'stage_test',
    name: 'Test Stage',
    background: { kind: 'color', value: '#ffffff' },
    objects,
    cameras: [],
    shots: [],
    updatedAt: '2026-12-17T00:00:00.000Z'
  }
}

describe('stage model objects', () => {
  it('recognizes only glb/gltf as stage model assets', () => {
    expect(isStageGltfPath('assets/model/a.glb')).toBe(true)
    expect(isStageGltfPath('assets/model/a.GLTF')).toBe(true)
    expect(isStageGltfPath('assets/model/a.obj')).toBe(false)
    expect(isStageGltfPath(undefined)).toBe(false)
  })

  it('adds a gltf object linked by sourceNodeId and offsets siblings', () => {
    const doc = emptyDoc()
    const first = stageModelObjectCommands(doc, {
      sourceNodeId: 'model_a',
      title: 'Model A',
      assetPath: 'assets/model/a.glb'
    })
    expect(first.added).toBe(true)
    expect(first.position).toEqual([0, 0, 0])
    expect(first.commands).toMatchObject([
      {
        type: 'addObject',
        object: {
          type: 'gltf',
          name: 'Model A',
          assetPath: 'assets/model/a.glb',
          sourceNodeId: 'model_a'
        }
      }
    ])

    const afterFirst = applyStageCommands(doc, first.commands)
    expect(afterFirst.ok).toBe(true)
    if (!afterFirst.ok) return

    const second = stageModelObjectCommands(afterFirst.doc, {
      sourceNodeId: 'model_b',
      title: 'Model B',
      assetPath: 'assets/model/b.glb'
    })
    expect(second.position).toEqual([1.2, 0, 0])
  })

  it('is idempotent for the same source and asset path', () => {
    const initial = stageModelObjectCommands(emptyDoc(), {
      sourceNodeId: 'model_a',
      title: 'Model A',
      assetPath: 'assets/model/a.glb'
    })
    const doc = emptyDoc([initial.object])
    const again = stageModelObjectCommands(doc, {
      sourceNodeId: 'model_a',
      title: 'Model A',
      assetPath: 'assets/model/a.glb'
    })
    expect(again.added).toBe(false)
    expect(again.commands).toEqual([])
    expect(again.position).toEqual([0, 0, 0])
  })

  it('replaces the object when the model version changes and keeps its position', () => {
    const first = stageModelObjectCommands(emptyDoc(), {
      sourceNodeId: 'model_a',
      title: 'Model A',
      assetPath: 'assets/model/a-v1.glb'
    })
    const other = buildStageModelObject(
      { sourceNodeId: 'model_b', title: 'Model B', assetPath: 'assets/model/b.glb' },
      { position: [12, 0, 0] }
    )
    const doc = emptyDoc([
      { ...first.object, transform: { ...first.object.transform, position: [3.6, 0, 0] } },
      other
    ])
    const replaced = stageModelObjectCommands(doc, {
      sourceNodeId: 'model_a',
      title: 'Model A',
      assetPath: 'assets/model/a-v2.glb'
    })
    expect(replaced.added).toBe(true)
    expect(replaced.position).toEqual([3.6, 0, 0])
    expect(replaced.commands[0]).toEqual({
      type: 'removeObject',
      objectId: first.object.id
    })
    expect(replaced.commands[1]).toMatchObject({
      type: 'addObject',
      object: {
        assetPath: 'assets/model/a-v2.glb',
        sourceNodeId: 'model_a',
        transform: { position: [3.6, 0, 0] }
      }
    })
  })
})
