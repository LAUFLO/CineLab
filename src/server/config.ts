import { randomBytes } from 'node:crypto'
import { promises as fs } from 'node:fs'
import { dirname, join, resolve } from 'node:path'

export const SERVER_VERSION = '0.1.0'

export interface ServerConfig {
  host: string
  port: number
  dataDir: string
  adminName: string
  adminPassword?: string
  version: string
  /** 同时提供证书与私钥时启用 HTTPS；否则用 HTTP。 */
  tlsCertFile?: string
  tlsKeyFile?: string
}

export function loadConfig(): ServerConfig {
  return {
    host: process.env.CINELAB_HOST ?? '0.0.0.0',
    port: Number(process.env.CINELAB_SERVER_PORT ?? 8788),
    dataDir: resolve(process.env.CINELAB_DATA_DIR ?? 'data'),
    adminName: process.env.CINELAB_ADMIN_NAME ?? 'admin',
    adminPassword: process.env.CINELAB_ADMIN_PASSWORD,
    version: SERVER_VERSION,
    tlsCertFile: process.env.CINELAB_TLS_CERT,
    tlsKeyFile: process.env.CINELAB_TLS_KEY
  }
}

interface InviteFile {
  version: 1
  code: string
  updatedAt: string
}

export class InviteStore {
  private readonly file: string
  private code = ''

  constructor(dataDir: string) {
    this.file = join(dataDir, 'config', 'invite.json')
  }

  async load(): Promise<string> {
    if (this.code) return this.code
    try {
      const raw = JSON.parse(await fs.readFile(this.file, 'utf8')) as InviteFile
      if (typeof raw.code === 'string' && raw.code.length >= 8) {
        this.code = raw.code
        return this.code
      }
    } catch {
      // 首次启动或文件损坏时重新生成。
    }
    return this.rotate()
  }

  async rotate(): Promise<string> {
    this.code = randomBytes(9).toString('base64url')
    await fs.mkdir(dirname(this.file), { recursive: true })
    const temp = `${this.file}.tmp`
    await fs.writeFile(
      temp,
      `${JSON.stringify(
        { version: 1, code: this.code, updatedAt: new Date().toISOString() },
        null,
        2
      )}\n`,
      'utf8'
    )
    await fs.rename(temp, this.file)
    return this.code
  }

  matches(input: string): boolean {
    return this.code.length > 0 && input === this.code
  }

  reload(): void {
    this.code = ''
  }
}
