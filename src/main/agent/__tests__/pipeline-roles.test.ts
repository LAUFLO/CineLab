import { promises as fs } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { SKILL_PIPELINE_ROLES, parseSkillMarkdown } from '@shared/skills'

const root = process.cwd()
const skillsRoot = join(root, 'resources', 'skills')

describe('builtin pipeline roles', () => {
  it('maps every role to an existing skill with a valid SKILL.md', async () => {
    const raw = await fs.readFile(join(skillsRoot, 'pipeline-roles.json'), 'utf8')
    const roles = JSON.parse(raw) as Record<string, string>
    const names = Object.keys(roles)
    expect(names.length).toBeGreaterThanOrEqual(3)

    for (const [name, role] of Object.entries(roles)) {
      expect(SKILL_PIPELINE_ROLES).toContain(role)
      const source = await fs.readFile(join(skillsRoot, name, 'SKILL.md'), 'utf8')
      const parsed = parseSkillMarkdown(source)
      expect(parsed, name).not.toBeNull()
      expect(parsed?.frontmatter.name).toBe(name)
    }
  })
})
