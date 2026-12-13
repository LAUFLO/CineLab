import { afterEach, describe, expect, it } from 'vitest'
import { promises as fs } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import {
  SessionStore,
  UserStore,
  hashPassword,
  verifyPassword
} from '../auth'

const created: string[] = []

async function tempDir(): Promise<string> {
  const dir = await fs.mkdtemp(join(tmpdir(), 'cinelab-server-auth-'))
  created.push(dir)
  return dir
}

afterEach(async () => {
  await Promise.all(
    created.splice(0).map((dir) => fs.rm(dir, { recursive: true, force: true }))
  )
})

describe('server auth', () => {
  it('hashes and verifies passwords without storing plaintext', () => {
    const hash = hashPassword('correct horse battery staple')
    expect(hash).not.toContain('correct horse')
    expect(verifyPassword('correct horse battery staple', hash)).toBe(true)
    expect(verifyPassword('wrong password', hash)).toBe(false)
  })

  it('creates users and rejects duplicates', async () => {
    const dir = await tempDir()
    const users = new UserStore(dir)
    const user = await users.create({
      name: 'alice',
      password: 'password123',
      role: 'member'
    })
    expect(user.name).toBe('alice')
    expect(await users.count()).toBe(1)

    await expect(
      users.create({ name: 'alice', password: 'password123', role: 'member' })
    ).rejects.toThrow('user_exists')
  })

  it('ensures a single admin and persists it', async () => {
    const dir = await tempDir()
    const first = new UserStore(dir)
    const admin = await first.ensureAdmin('admin', 'password123')
    expect(admin.role).toBe('admin')

    const second = new UserStore(dir)
    const same = await second.ensureAdmin('other', 'password456')
    expect(same.id).toBe(admin.id)
    expect(await second.list()).toHaveLength(1)
  })

  it('resolves and revokes session tokens', () => {
    const sessions = new SessionStore()
    const token = sessions.create('user_1')
    expect(sessions.resolve(token)).toBe('user_1')
    expect(sessions.size()).toBe(1)

    sessions.revokeUser('user_1')
    expect(sessions.resolve(token)).toBeNull()
    expect(sessions.size()).toBe(0)
  })

  it('persists hashed sessions across restarts and drops expired ones', async () => {
    const dir = await tempDir()
    const first = new SessionStore(dir)
    const token = first.create('user_1')
    expect(token).toHaveLength(64)

    const fileText = await fs.readFile(
      join(dir, 'config', 'sessions.json'),
      'utf8'
    )
    expect(fileText).not.toContain(token)

    const second = new SessionStore(dir)
    expect(second.resolve(token)).toBe('user_1')
    expect(second.size()).toBe(1)

    second.revoke(token)
    const third = new SessionStore(dir)
    expect(third.resolve(token)).toBeNull()
    expect(third.size()).toBe(0)

    // 过期条目在加载时被丢弃
    const expired = new SessionStore(dir)
    const oldToken = expired.create('user_2')
    const file = JSON.parse(
      await fs.readFile(join(dir, 'config', 'sessions.json'), 'utf8')
    ) as { sessions: Array<{ createdAt: number }> }
    file.sessions[0].createdAt = Date.now() - 31 * 24 * 60 * 60 * 1000
    await fs.writeFile(
      join(dir, 'config', 'sessions.json'),
      JSON.stringify(file),
      'utf8'
    )
    const fourth = new SessionStore(dir)
    expect(fourth.resolve(oldToken)).toBeNull()
    expect(fourth.size()).toBe(0)
  })
})
