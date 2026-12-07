import { describe, expect, it } from 'vitest'
import type { ModelDef } from '@shared/provider-schema'
import { applyModelRequestBody, applyModelRequestForm } from '../model-body'

const model: ModelDef = {
  id: 'test-image',
  name: 'Test Image',
  capability: 'image.t2i',
  remoteModel: 'test-image',
  params: [],
  extraBody: {
    background: '{{params.background}}',
    seed: '{{params.seed}}',
    label: 'seed-{{params.seed}}',
    references: '{{refs.images}}',
    fixed: 3
  },
  omitBody: ['n']
}

const refs = [
  { dataUrl: 'data:image/png;base64,AAAA', role: 'reference' }
]

describe('applyModelRequestBody', () => {
  it('applies declared params by wirePath and removes Seedream n', () => {
    const body: Record<string, unknown> = { n: 1 }
    const model = {
      id: 'seedream',
      name: 'Seedream',
      capability: 'image.t2i' as const,
      remoteModel: 'doubao-seedream-5-5',
      omitBody: ['n'],
      params: [
        {
          key: 'background',
          label: '背景',
          type: 'text' as const,
          wirePath: 'background'
        }
      ]
    }

    applyModelRequestBody(body, model, {
      prompt: 'a cat',
      params: { background: 'transparent' }
    })

    expect(body).toEqual({ background: 'transparent' })
  })

  it('keeps user-configured n after omitBody', () => {
    const body: Record<string, unknown> = { n: 1 }
    const model = {
      id: 'seedream',
      name: 'Seedream',
      capability: 'image.t2i' as const,
      remoteModel: 'doubao-seedream-5-5',
      omitBody: ['n'],
      params: [
        {
          key: 'n',
          label: '数量',
          type: 'number' as const,
          origin: 'user' as const
        }
      ]
    }

    applyModelRequestBody(body, model, {
      prompt: 'a cat',
      params: { n: 3 }
    })

    expect(body.n).toBe(3)
  })
})


describe('applyModelRequestForm', () => {
  it('appends declared params as form values', () => {
    const form = new FormData()
    form.append('model', 'test-image')
    form.append('n', '1')

    const formModel = {
      ...model,
      extraBody: undefined,
      omitBody: undefined,
      params: [
        {
          key: 'background',
          label: '背景',
          type: 'text' as const,
          wirePath: 'background'
        },
        {
          key: 'seed',
          label: '种子',
          type: 'number' as const,
          wirePath: 'seed'
        }
      ]
    }

    applyModelRequestForm(form, formModel, {
      prompt: 'a cat',
      params: { background: 'opaque', seed: 7 },
      refs
    })

    expect(form.get('model')).toBe('test-image')
    expect(form.get('n')).toBe('1')
    expect(form.get('background')).toBe('opaque')
    expect(form.get('seed')).toBe('7')
  })
})
