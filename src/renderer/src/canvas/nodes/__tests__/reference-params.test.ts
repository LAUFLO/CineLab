import type { OutputRef } from '@shared/canvas-schema'
import type { ModelDef } from '@shared/provider-schema'
import { describe, expect, it } from 'vitest'
import { paramsForReference } from '../reference-params'

const model = {
  id: 'test-image',
  name: 'Test Image',
  capability: 'image.i2i',
  remoteModel: 'test-image',
  params: [
    {
      key: 'ratio',
      label: '比例',
      type: 'select',
      options: [
        { value: '1:1', label: '1:1' },
        { value: '4:3', label: '4:3' },
        { value: '16:9', label: '16:9' }
      ]
    },
    {
      key: 'size',
      label: '尺寸',
      type: 'select',
      allowCustom: true,
      options: [{ value: '1024x1024', label: '1024×1024' }]
    },
    {
      key: 'count',
      label: '数量',
      type: 'number',
      defaultValue: 2
    }
  ]
} as unknown as ModelDef

const current = {
  id: 'out',
  path: 'assets/test.png',
  kind: 'image',
  createdAt: new Date().toISOString(),
  model: 'test-image',
  width: 1600,
  height: 900
} as OutputRef

describe('paramsForReference', () => {
  it('picks the closest supported ratio and keeps the source size', () => {
    expect(paramsForReference(model, current)).toMatchObject({
      ratio: '16:9',
      size: '1600x900',
      count: 1
    })
  })

  it('falls back to defaults when the source has no dimensions', () => {
    expect(
      paramsForReference(model, { ...current, width: 0, height: 0 })
    ).toMatchObject({ count: 2 })
  })
})
