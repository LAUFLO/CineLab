import {
  createHash,
  randomBytes,
  randomUUID,
  scryptSync,
  timingSafeEqual
} from 'node:crypto'
import {
  promises as fs,
  mkdirSync,
  readFileSync,
  renameSync,
  writeFileSync
} from 'node:fs'
import { dirname, join } from 'node:path'
import type { ServerRole, ServerUser } from '@shared/team-schema'

export interface StoredUser {
  id: string
  name: string
  passwordHash: string
  role: ServerRole
  status: 'active' | 'disabled'
  createdAt: string
}

interface UsersFile {
  version: 1
  users: StoredUser[]
}

const SCRYPT_KEYLEN = 64

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString('hex')
  const hash = scryptSync(password, salt, SCRYPT_KEYLEN).toString('hex')
  return `${salt}:${hash}`
}

export function verifyPassword(password: string, stored: string): boolean {
  const [salt, expected] = stored.split(':')
  if (!salt || !expected) return false
  const actual = scryptSync(password, salt, SCRYPT_KEYLEN)
  const expectedBytes = Buffer.from(expected, 'hex')
  if (actual.length !== expectedBytes.length) return false
  return timingSafeEqual(actual, expectedBytes)
}

function toPublicUser(user: StoredUser): ServerUser {
  return { id: user.id, name: user.name, role: user.role }
}

export class UserStore {
  private readonly file: string
  private users: StoredUser[] = []
  private loaded = false

  constructor(dataDir: string) {
    this.file = join(dataDir, 'config', 'users.json')
  }

  private async load(): Promise<void> {
    if (this.loaded) return
    try {
      const raw = JSON.parse(await fs.readFile(this.file, 'utf8')) as UsersFile
      this.users = Array.isArray(raw.users) ? raw.users : []
    } catch {
      this.users = []
    }
    this.loaded = true
  }

  private async persist(): Promise<void> {
    await fs.mkdir(dirname(this.file), { recursive: true })
    const temp = `${this.file}.tmp`
    await fs.writeFile(
      temp,
      `${JSON.stringify({ version: 1, users: this.users }, null, 2)}\n`,
      'utf8'
    )
    await fs.rename(temp, this.file)
  }

  async list(): Promise<StoredUser[]> {
    await this.load()
    return this.users.map((user) => ({ ...user }))
  }

  async findByName(name: string): Promise<StoredUser | null> {
    await this.load()
    return this.users.find((user) => user.name === name) ?? null
  }

  async findById(id: string): Promise<StoredUser | null> {
    await this.load()
    return this.users.find((user) => user.id === id) ?? null
  }

  async count(): Promise<number> {
    await this.load()
    return this.users.length
  }

  async create(input: {
    name: string
    password: string
    role: ServerRole
  }): Promise<StoredUser> {
    await this.load()
    if (this.users.some((user) => user.name === input.name)) {
      throw new Error('user_exists')
    }
    const user: StoredUser = {
      id: `user_${randomUUID()}`,
      name: input.name,
      passwordHash: hashPassword(input.password),
      role: input.role,
      status: 'active',
      createdAt: new Date().toISOString()
    }
    this.users.push(user)
    await this.persist()
    return user
  }

  async setStatus(id: string, status: 'active' | 'disabled'): Promise<void> {
    await this.load()
    const user = this.users.find((item) => item.id === id)
    if (!user) throw new Error('user_not_found')
    user.status = status
    await this.persist()
  }

  async setRole(id: string, role: ServerRole): Promise<void> {
    await this.load()
    const user = this.users.find((item) => item.id === id)
    if (!user) throw new Error('user_not_found')
    user.role = role
    await this.persist()
  }

  async countActiveAdmins(): Promise<number> {
    await this.load()
    return this.users.filter(
      (user) => user.role === 'admin' && user.status === 'active'
    ).length
  }

  async ensureAdmin(name: string, password: string): Promise<StoredUser> {
    await this.load()
    const existing = this.users.find((user) => user.role === 'admin')
    if (existing) return existing
    return this.create({ name, password, role: 'admin' })
  }

  async publicList(): Promise<ServerUser[]> {
    await this.load()
    return this.users.map(toPublicUser)
  }

  async adminList(): Promise<
    Array<ServerUser & { status: StoredUser['status']; createdAt: string }>
  > {
    await this.load()
    return this.users.map((user) => ({
      ...toPublicUser(user),
      status: user.status,
      createdAt: user.createdAt
    }))
  }

  async resetPassword(id: string, password: string): Promise<void> {
    await this.load()
    const user = this.users.find((item) => item.id === id)
    if (!user) throw new Error('user_not_found')
    user.passwordHash = hashPassword(password)
    await this.persist()
  }

  reload(): void {
    this.loaded = false
    this.users = []
  }
}

export interface SessionEntry {
  userId: string
  createdAt: number
}

/** 会话有效期 30 天，过期自动失效。 */
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000

interface SessionsFile {
  version: 1
  sessions: Array<{ tokenHash: string; userId: string; createdAt: number }>
}

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex')
}

/**
 * 会话持久化存储：只落盘 token 的 sha256 哈希，服务端重启后登录态保留。
 * 不传 dataDir 时纯内存（单元测试用）。
 */
export class SessionStore {
  private readonly sessions = new Map<string, SessionEntry>()
  private readonly file: string | null

  constructor(dataDir?: string) {
    this.file = dataDir ? join(dataDir, 'config', 'sessions.json') : null
    if (this.file) this.load()
  }

  private load(): void {
    try {
      const raw = JSON.parse(
        readFileSync(this.file as string, 'utf8')
      ) as SessionsFile
      const now = Date.now()
      for (const item of Array.isArray(raw.sessions) ? raw.sessions : []) {
        if (typeof item.tokenHash !== 'string' || typeof item.userId !== 'string') {
          continue
        }
        const createdAt =
          typeof item.createdAt === 'number' ? item.createdAt : now
        if (now - createdAt > SESSION_TTL_MS) continue
        this.sessions.set(item.tokenHash, { userId: item.userId, createdAt })
      }
    } catch {
      // 首次启动或文件损坏时从空会话开始
    }
  }

  private persist(): void {
    if (!this.file) return
    try {
      mkdirSync(dirname(this.file), { recursive: true })
      const data: SessionsFile = {
        version: 1,
        sessions: [...this.sessions.entries()].map(([tokenHash, entry]) => ({
          tokenHash,
          userId: entry.userId,
          createdAt: entry.createdAt
        }))
      }
      const temp = `${this.file}.tmp`
      writeFileSync(temp, `${JSON.stringify(data, null, 2)}\n`, 'utf8')
      renameSync(temp, this.file)
    } catch {
      // 落盘失败不阻断登录流程，内存会话仍有效
    }
  }

  create(userId: string): string {
    const token = randomBytes(32).toString('hex')
    this.sessions.set(hashToken(token), { userId, createdAt: Date.now() })
    this.persist()
    return token
  }

  resolve(token: string): string | null {
    const key = hashToken(token)
    const entry = this.sessions.get(key)
    if (!entry) return null
    if (Date.now() - entry.createdAt > SESSION_TTL_MS) {
      this.sessions.delete(key)
      this.persist()
      return null
    }
    return entry.userId
  }

  revoke(token: string): void {
    if (this.sessions.delete(hashToken(token))) this.persist()
  }

  revokeUser(userId: string): void {
    let changed = false
    for (const [key, entry] of this.sessions) {
      if (entry.userId === userId) {
        this.sessions.delete(key)
        changed = true
      }
    }
    if (changed) this.persist()
  }

  size(): number {
    return this.sessions.size
  }
}
