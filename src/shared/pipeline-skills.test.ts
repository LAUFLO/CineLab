import { describe, expect, it } from 'vitest'
import { resolvePipelineSkills } from './pipeline-skills'
import type { SkillAdminEntry } from './skills'

function skill(
  name: string,
  scope: SkillAdminEntry['scope'],
  pipelineRole: SkillAdminEntry['pipelineRole'],
  enabled = true
): SkillAdminEntry {
  return {
    name,
    description: name,
    scope,
    enabled,
    editable: scope !== 'builtin',
    ...(pipelineRole ? { pipelineRole } : {})
  }
}

describe('resolvePipelineSkills', () => {
  it('按项目 > 全局 > 内置选择', () => {
    const resolved = resolvePipelineSkills([
      skill('official-director', 'builtin', 'director'),
      skill('global-director', 'global', 'director'),
      skill('project-director', 'project', 'director')
    ])

    expect(resolved.director?.name).toBe('project-director')
    expect(resolved.director?.scope).toBe('project')
  })

  it('跳过禁用技能', () => {
    const resolved = resolvePipelineSkills([
      skill('official-director', 'builtin', 'director'),
      skill('disabled-director', 'project', 'director', false)
    ])

    expect(resolved.director?.name).toBe('official-director')
  })

  it('没有分类的技能不进入流水线', () => {
    const resolved = resolvePipelineSkills([
      skill('ordinary', 'global', undefined)
    ])

    expect(resolved.director).toBeUndefined()
    expect(resolved.screenwriting).toBeUndefined()
  })
})
