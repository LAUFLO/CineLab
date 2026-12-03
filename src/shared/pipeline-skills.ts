import {
  SKILL_PIPELINE_ROLES,
  type SkillAdminEntry,
  type SkillPipelineRole,
  type SkillScope
} from './skills'

export interface ResolvedPipelineSkill {
  role: SkillPipelineRole
  name: string
  scope: SkillScope
  version?: string
}

const PRIORITY: Record<SkillScope, number> = {
  builtin: 1,
  global: 2,
  project: 3
}

/**
 * 按用途分类解析流水线要使用的技能：项目级 > 全局级 > 内置。
 * 同层多个候选取第一个；调用方可在计划里提示用户切换。
 */
export function resolvePipelineSkills(
  skills: SkillAdminEntry[]
): Partial<Record<SkillPipelineRole, ResolvedPipelineSkill>> {
  const result: Partial<Record<SkillPipelineRole, ResolvedPipelineSkill>> = {}

  for (const role of SKILL_PIPELINE_ROLES) {
    const candidates = skills
      .filter((skill) => skill.enabled && skill.pipelineRole === role)
      .sort((a, b) => PRIORITY[b.scope] - PRIORITY[a.scope])
    const chosen = candidates[0]
    if (!chosen) continue
    result[role] = {
      role,
      name: chosen.name,
      scope: chosen.scope,
      ...(chosen.version ? { version: chosen.version } : {})
    }
  }

  return result
}
