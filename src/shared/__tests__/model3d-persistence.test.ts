import { describe, expect, it } from 'vitest'
import { canvasDataSchema } from '../project-schema'

describe('model3d node persistence', () => {
  it('keeps model3d node fields, view memory and model outputs', () => {
    const view = {
      path: 'assets/model/x.glb',
      position: [1, 2, 3] as [number, number, number],
      target: [0, 0, 0] as [number, number, number]
    }
    const canvas = {
      schemaVersion: 1 as const,
      id: 'canvas',
      name: 'c',
      viewport: { x: 0, y: 0, zoom: 1 },
      nodes: [
        {
          id: 'node-1',
          type: 'cine' as const,
          position: { x: 0, y: 0 },
          data: {
            kind: 'model3d' as const,
            title: '3D 模型 1',
            status: 'done' as const,
            templates: [],
            model3dSource: 'image' as const,
            model3dSourcePath: 'assets/img/a.png',
            model3dSourceNodeId: 'node-0',
            inputMode: 'image-to-3d' as const,
            model3dCaptureBg: 'white' as const,
            model3dRefViews: { 'assets/img/a.png': 'front' as const },
            model3dView: view,
            outputs: [
              {
                id: 'o1',
                path: 'assets/model/x.glb',
                kind: 'model' as const,
                createdAt: '2026-12-17T00:00:00.000Z',
                model: 'Seed3D 2.0 图生3D'
              }
            ],
            selectedOutputId: 'o1'
          }
        }
      ],
      edges: []
    }
    const parsed = canvasDataSchema.parse(canvas)
    const node = parsed.nodes[0] as {
      data: {
        kind: string
        inputMode: string
        model3dSource: string
        model3dSourcePath: string
        model3dView: typeof view
        model3dCaptureBg: string
        model3dRefViews: Record<string, string>
        outputs: Array<{ kind: string }>
      }
    }
    expect(node.data.kind).toBe('model3d')
    expect(node.data.inputMode).toBe('image-to-3d')
    expect(node.data.model3dSource).toBe('image')
    expect(node.data.model3dSourcePath).toBe('assets/img/a.png')
    expect(node.data.model3dView).toEqual(view)
    expect(node.data.model3dCaptureBg).toBe('white')
    expect(node.data.model3dRefViews).toEqual({ 'assets/img/a.png': 'front' })
    expect(node.data.outputs[0]!.kind).toBe('model')
  })
})
