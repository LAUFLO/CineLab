import { promises as fs } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { dirname, join } from 'node:path'

export interface AuditEntry {
  id: string
  at: string
  userId: string
  action: string
  projectId?: string
  target?: string
  detail?: string
}

export interface AuditInput {
  userId: string
  action: string
  projectId?: string
  target?: string
  detail?: string
}

export class AuditLog {
  private readonly file: string
  private writeChain: Promise<void> = Promise.resolve()
  private listener: ((entry: AuditEntry) => void) | null = null

  constructor(dataDir: string) {
    this.file = join(dataDir, 'audit.jsonl')
  }

  /** 注册审计告警监听器；监听器异常不得影响审计写入。 */
  setListener(listener: ((entry: AuditEntry) => void) | null): void {
    this.listener = listener
  }

  async append(input: AuditInput): Promise<AuditEntry> {
    const entry: AuditEntry = {
      id: `audit_${randomUUID()}`,
      at: new Date().toISOString(),
      ...input
    }
    const line = `${JSON.stringify(entry)}\n`
    this.writeChain = this.writeChain
      .then(async () => {
        await fs.mkdir(dirname(this.file), { recursive: true })
        await fs.appendFile(this.file, line, 'utf8')
      })
      .catch(() => undefined)
    await this.writeChain
    try {
      this.listener?.(entry)
    } catch {
      // 告警失败不影响审计主流程
    }
    return entry
  }

  async list(options?: {
    userId?: string
    limit?: number
  }): Promise<AuditEntry[]> {
    let text = ''
    try {
      text = await fs.readFile(this.file, 'utf8')
    } catch {
      return []
    }
    const entries: AuditEntry[] = []
    for (const line of text.split('\n')) {
      if (!line.trim()) continue
      try {
        const entry = JSON.parse(line) as AuditEntry
        if (options?.userId && entry.userId !== options.userId) continue
        entries.push(entry)
      } catch {
        // 跳过损坏行。
      }
    }
    const limit = Math.max(1, Math.min(options?.limit ?? 200, 1000))
    return entries.slice(-limit).reverse()
  }
}
