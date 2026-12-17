import { describe, expect, it } from 'vitest'
import type { ModelDef } from '@shared/provider-schema'
import {
  allowedModel3dViewRoles,
  defaultModel3dViewRole,
  effectiveModel3dViewRole,
  normalizeModel3dRefViews,
  supportsModel3dViewRoles
} from '../model3d-roles'

function model(overrides: Partial<ModelDef>): ModelDef {
  return {
    id: 'test-model',
    name: 'Test',
    capability: 'model3d.generate',
    remoteModel: 'test',
    adapter: 'meshy-3d',
    params: [],
    ...overrides
  }
}

const hyper = model({ id: 'hyper3d-gen2', adapter: 'volcengine-3d', maxImages: 5 })
const hitem = model({ id: 'hitem3d-2-0', adapter: 'volcengine-3d', maxImages: 4 })
const tripo = model({ id: 'tripo-h3-5', adapter: 'tripo-3d', remoteModel: 'v3.5-20261108', maxImages: 4 })
const meshy75 = model({ id: 'meshy-7-5', adapter: 'meshy-3d', remoteModel: 'meshy-7.5', maxImages: 4 })
const meshy6 = model({ id: 'meshy-6-lite', adapter: 'meshy-3d', remoteModel: 'meshy-6-lite', maxImages: 4 })

describe('model3d view roles', () => {
  it('assigns default view roles in front/back/left/right order', () => {
    expect(defaultModel3dViewRole(0)).toBe('front')
    expect(defaultModel3dViewRole(1)).toBe('back')
    expect(defaultModel3dViewRole(2)).toBe('left')
    expect(defaultModel3dViewRole(3)).toBe('right')
    expect(defaultModel3dViewRole(9)).toBe('front')
  })

  it('limits view roles per model', () => {
    expect(supportsModel3dViewRoles(hyper)).toBe(false)
    expect(supportsModel3dViewRoles(hitem)).toBe(true)
    expect(allowedModel3dViewRoles(hitem)).toEqual(['front', 'back', 'left', 'right'])
    expect(allowedModel3dViewRoles(tripo)).toEqual(['front', 'left', 'back', 'right'])
    expect(allowedModel3dViewRoles(meshy75)).toContain('top')
    expect(allowedModel3dViewRoles(meshy6)).not.toContain('top')
  })

  it('resolves effective view roles within the model allow-list', () => {
    expect(effectiveModel3dViewRole(meshy75, 'a.png', 0, { 'a.png': 'top' })).toBe('top')
    expect(effectiveModel3dViewRole(meshy6, 'a.png', 0, { 'a.png': 'top' })).toBe('front')
    expect(effectiveModel3dViewRole(tripo, 'a.png', 2, { 'a.png': 'top' })).toBe('left')
    expect(effectiveModel3dViewRole(hitem, 'a.png', 4, undefined)).toBe('front')
  })

  it('normalizes all refs in image order so display and submit agree', () => {
    expect(
      normalizeModel3dRefViews(meshy6, ['a.png', 'b.png'], {
        'a.png': 'top',
        'b.png': 'back'
      })
    ).toEqual({ 'a.png': 'front', 'b.png': 'back' })

    const paths = Array.from({ length: 7 }, (_, index) => 'p' + index + '.png')
    const normalized = normalizeModel3dRefViews(meshy75, paths, { 'p1.png': 'top' })
    expect(Object.keys(normalized)).toHaveLength(7)
    expect(normalized['p1.png']).toBe('top')
  })
})
