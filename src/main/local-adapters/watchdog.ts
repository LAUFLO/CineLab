import { createHash } from 'node:crypto'
import { promises as fs } from 'node:fs'
import { join } from 'node:path'

export interface WatchdogOptions {
  windowMs?: number
  maxCrashes?: number
}

export interface CrashDecision {
  count: number
  disabled: boolean
}

/**
 * 崩溃看门狗：窗口期内连续崩溃达到阈值就自动禁用；
 * 只有目录 hash 变化（Agent 重写插件）才允许恢复。
 */
export class AdapterWatchdog {
  private crashes: number[] = []
  private disabled = false
  private disabledHash?: string
  private readonly windowMs: number
  private readonly maxCrashes: number

  constructor(options: WatchdogOptions = {}) {
    this.windowMs = options.windowMs ?? 60_000
    this.maxCrashes = options.maxCrashes ?? 3
  }

  recordCrash(now = Date.now(), hash?: string): CrashDecision {
    this.crashes = this.crashes.filter((time) => now - time <= this.windowMs)
    this.crashes.push(now)
    if (this.crashes.length >= this.maxCrashes) {
      this.disabled = true
      this.disabledHash = hash
    }
    return { count: this.crashes.length, disabled: this.disabled }
  }

  isDisabled(): boolean {
    return this.disabled
  }

  /** hash 变化时自动解除禁用；返回是否允许继续加载 */
  allowLoad(hash?: string): boolean {
    if (!this.disabled) return true
    if (hash && hash !== this.disabledHash) {
      this.reset()
      return true
    }
    return false
  }

  reset(): void {
    this.crashes = []
    this.disabled = false
    this.disabledHash = undefined
  }
}

async function walkFiles(dir: string, prefix = ''): Promise<string[]> {
  const entries = await fs.readdir(dir, { withFileTypes: true })
  const files: string[] = []
  for (const entry of entries) {
    if (entry.name.startsWith('.')) continue
    if (entry.name === 'node_modules' || entry.name === 'dist') continue
    if (entry.name === 'repair-request.json') continue
    const relative = prefix ? `${prefix}/${entry.name}` : entry.name
    if (entry.isDirectory()) {
      files.push(...(await walkFiles(join(dir, entry.name), relative)))
    } else if (entry.isFile()) {
      files.push(relative)
    }
  }
  return files.sort()
}

/** 对适配器目录内容做稳定 hash，用于识别 Agent 重写后的新版本 */
export async function hashAdapterDir(dir: string): Promise<string> {
  const files = await walkFiles(dir)
  const hash = createHash('sha256')
  for (const file of files) {
    hash.update(file)
    hash.update(await fs.readFile(join(dir, file)))
  }
  return hash.digest('hex')
}
