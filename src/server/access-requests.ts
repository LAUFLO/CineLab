import { randomUUID } from 'node:crypto'
import { promises as fs } from 'node:fs'
import { dirname, join } from 'node:path'
import type {
  AccessRequestRecord,
  AccessRequestStatus
} from '@shared/team-schema'

interface AccessRequestsFile {
  version: 1
  items: AccessRequestRecord[]
}

/** 编辑权限申请记录（data/access-requests.json 持久化）。 */
export class AccessRequestStore {
  private items: AccessRequestRecord[] | null = null

  constructor(private readonly dataDir: string) {}

  private get file(): string {
    return join(this.dataDir, 'access-requests.json')
  }

  private async load(): Promise<AccessRequestRecord[]> {
    if (this.items) return this.items
    try {
      const raw = JSON.parse(
        await fs.readFile(this.file, 'utf8')
      ) as AccessRequestsFile
      this.items = Array.isArray(raw.items) ? raw.items : []
    } catch {
      this.items = []
    }
    return this.items
  }

  private async persist(): Promise<void> {
    const items = await this.load()
    await fs.mkdir(dirname(this.file), { recursive: true })
    const tmp = `${this.file}.${process.pid}.tmp`
    await fs.writeFile(
      tmp,
      `${JSON.stringify({ version: 1, items } satisfies AccessRequestsFile, null, 2)}\n`,
      'utf8'
    )
    await fs.rename(tmp, this.file)
  }

  /** 该成员在项目上最近一条申请记录。 */
  async latestFor(
    projectId: string,
    userId: string
  ): Promise<AccessRequestRecord | null> {
    const items = await this.load()
    const mine = items.filter(
      (item) => item.projectId === projectId && item.userId === userId
    )
    mine.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    return mine[0] ?? null
  }

  async createPending(input: {
    projectId: string
    userId: string
    ownerId: string
  }): Promise<AccessRequestRecord> {
    const items = await this.load()
    const now = new Date().toISOString()
    const record: AccessRequestRecord = {
      id: `access_${randomUUID()}`,
      projectId: input.projectId,
      userId: input.userId,
      ownerId: input.ownerId,
      status: 'pending',
      createdAt: now,
      updatedAt: now
    }
    items.push(record)
    await this.persist()
    return record
  }

  async setStatus(
    projectId: string,
    userId: string,
    status: AccessRequestStatus
  ): Promise<AccessRequestRecord | null> {
    const latest = await this.latestFor(projectId, userId)
    if (!latest) return null
    latest.status = status
    latest.updatedAt = new Date().toISOString()
    await this.persist()
    return latest
  }

  /** 项目的申请记录：Owner/admin 为全部，他人仅自己的。 */
  async listForProject(
    projectId: string,
    viewer: { userId: string; all: boolean }
  ): Promise<AccessRequestRecord[]> {
    const items = await this.load()
    return items
      .filter(
        (item) =>
          item.projectId === projectId &&
          (viewer.all || item.userId === viewer.userId)
      )
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
  }
}
