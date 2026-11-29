import { describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({
  app: { getPath: () => 'C:/tmp' },
  nativeImage: { createFromBuffer: () => ({}) }
}))

vi.mock('../settings/preferences', () => ({
  getPreferences: async () => ({ project: { defaultDir: '' } })
}))

import {
  closeProject,
  getCurrentProjectRoot,
  migrateLegacyCanvas,
  projectNameFromPath,
  setCurrentProjectRoot
} from '../manager'

describe('project manager', () => {
  it('derives the project name from a .cinelab path', () => {
    expect(projectNameFromPath('C:/work/Demo.cinelab')).toBe('Demo')
    expect(projectNameFromPath('/home/user/Demo.cinelab')).toBe('Demo')
    expect(projectNameFromPath('C:/work/My.Project.cinelab')).toBe('My.Project')
  })

  it('keeps names without the project extension', () => {
    expect(projectNameFromPath('C:/work/Demo')).toBe('Demo')
  })

  it('tracks the current project root', () => {
    setCurrentProjectRoot('C:/work/Demo.cinelab')
    expect(getCurrentProjectRoot()).toBe('C:/work/Demo.cinelab')
    setCurrentProjectRoot(null)
    expect(getCurrentProjectRoot()).toBeNull()
  })

  it('clears the current project root on close', () => {
    setCurrentProjectRoot('C:/work/Demo.cinelab')
    closeProject()
    expect(getCurrentProjectRoot()).toBeNull()
  })

  it('removes legacy element-replace nodes but keeps their results', () => {
    const raw = {
      version: 1,
      nodes: [
        { id: 'op', type: 'video-op', data: { operation: 'element-replace' } },
        { id: 'result', type: 'cine', data: { kind: 'video' } },
        { id: 'other', type: 'video-op', data: { operation: 'shot-retake' } }
      ],
      edges: [
        { source: 'op', target: 'result' },
        { source: 'other', target: 'result' }
      ]
    }

    const { value, notices } = migrateLegacyCanvas(raw)
    expect(value).toMatchObject({
      nodes: [{ id: 'result' }, { id: 'other' }],
      edges: [{ source: 'other', target: 'result' }]
    })
    expect(notices).toEqual(['旧元素替换节点已移除，请用元素编辑重新提交'])
  })

  it('does not touch canvases without legacy nodes', () => {
    const raw = {
      nodes: [
        { id: 'op', type: 'video-op', data: { operation: 'shot-retake' } }
      ],
      edges: []
    }
    expect(migrateLegacyCanvas(raw)).toEqual({ value: raw, notices: [] })
  })
})
