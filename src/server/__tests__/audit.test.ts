import { afterEach, describe, expect, it } from 'vitest'
import { promises as fs } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { AuditLog } from '../audit'

const created: string[] = []

async function tempDir(): Promise<string> {
  const dir = await fs.mkdtemp(join(tmpdir(), 'cinelab-audit-'))
  created.push(dir)
  return dir
}

afterEach(async () => {
  await Promise.all(
    created.splice(0).map((dir) => fs.rm(dir, { recursive: true, force: true }))
  )
})

describe('audit log', () => {
  it('appends entries and returns newest first', async () => {
    const audit = new AuditLog(await tempDir())
    await audit.append({
      userId: 'user_a',
      action: 'auth.login',
      detail: 'admin'
    })
    await audit.append({
      userId: 'user_a',
      action: 'project.canvas_save',
      projectId: 'project_1'
    })
    await audit.append({
      userId: 'user_b',
      action: 'project.delete',
      projectId: 'project_2'
    })

    const all = await audit.list({ limit: 10 })
    expect(all).toHaveLength(3)
    expect(all[0].action).toBe('project.delete')

    const mine = await audit.list({ userId: 'user_a' })
    expect(mine).toHaveLength(2)
    expect(mine.every((entry) => entry.userId === 'user_a')).toBe(true)
  })
})
