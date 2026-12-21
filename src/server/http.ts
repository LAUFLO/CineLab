import { createServer as createHttpServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { createServer as createHttpsServer } from 'node:https'
import { createReadStream, createWriteStream, readFileSync, type Stats } from 'node:fs'
import { promises as fs } from 'node:fs'
import {
  basename,
  dirname,
  extname,
  isAbsolute,
  join,
  relative,
  resolve,
  sep
} from 'node:path'
import { Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { tmpdir } from 'node:os'
import { randomUUID } from 'node:crypto'
import { UserStore, SessionStore, verifyPassword, type StoredUser } from './auth'
import { InviteStore, type ServerConfig } from './config'
import { ProjectError, ProjectIndex, isPngCover, type ProjectDocKind } from './projects'
import { AssetLibrary, LibraryError } from './library'
import { AccessRequestStore } from './access-requests'
import { CollabError, CollabStore } from './collab'
import { AuditLog } from './audit'
import { canEdit, canManageTeam, type Visibility } from './acl'
import { LeaseError, LeaseStore, type Lease } from './lease'
import { BackupStore } from './backup'
import { alertAuditEntry, storagePercent } from './alerts'
import { offsiteStatus } from './offsite'
import { featureEnabled, featureFlags } from './features'
import { SettingsStore, normalizeSettings } from './settings'
import { NotificationHub } from './notification-hub'
import { timelineDocSchema } from '@shared/timeline-schema'
import { zipDirectory } from '../main/export/zip'
import {
  extractFramePng,
  MediaProcessError,
  transcodeToMp4
} from './media'
import {
  MediaTaskNotFoundError,
  MediaTaskQueue
} from './media-tasks'
import { pathSize } from './storage'
import { adminPage } from './admin-page'
import { logJson } from './log'
import {
  CLIENT_FEATURE_PROJECT_MANAGER,
  TEAM_API_VERSION,
  MIN_CLIENT_API_VERSION,
  MIN_CLIENT_VERSION,
  isClientVersionCompatible
} from '@shared/team-version'

export interface ServerContext {
  config: ServerConfig
  users: UserStore
  sessions: SessionStore
  invites: InviteStore
  projects: ProjectIndex
  leases: LeaseStore
  library: AssetLibrary
  collab: CollabStore
  accessRequests: AccessRequestStore
  audit: AuditLog
  settings: SettingsStore
  backups: BackupStore
  notifications: NotificationHub
  mediaTasks: MediaTaskQueue
  loginLimiter: LoginLimiter
  /** 向项目 WebSocket 房间广播服务器侧状态变化；未挂载实时服务时为空。 */
  broadcastProject?: (projectId: string, event: unknown) => void
  /** 上次配额告警时间（毫秒），避免重复刷屏。 */
  quotaAlertAt: number
  /** 项目内节点生成锁：projectId -> nodeId -> lock */
  generationLocks: Map<
    string,
    Map<
      string,
      { originId: string; userId: string; userName: string; expiresAt: number }
    >
  >
}

const LOGIN_WINDOW_MS = 10 * 60 * 1000
const LOGIN_MAX_FAILURES = 20

export class LoginLimiter {
  private readonly failures = new Map<string, { count: number; resetAt: number }>()

  blocked(key: string, now = Date.now()): boolean {
    const entry = this.failures.get(key)
    if (!entry) return false
    if (entry.resetAt <= now) {
      this.failures.delete(key)
      return false
    }
    return entry.count >= LOGIN_MAX_FAILURES
  }

  fail(key: string, now = Date.now()): void {
    const entry = this.failures.get(key)
    if (!entry || entry.resetAt <= now) {
      this.failures.set(key, { count: 1, resetAt: now + LOGIN_WINDOW_MS })
      return
    }
    entry.count += 1
  }

  reset(key: string): void {
    this.failures.delete(key)
  }
}

function clientKey(req: IncomingMessage): string {
  return req.socket.remoteAddress ?? 'unknown'
}

interface AuthedRequest {
  user: StoredUser
  token: string
}

const MIME: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.m4a': 'audio/mp4',
  '.ogg': 'audio/ogg',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.json': 'application/json',
  '.txt': 'text/plain',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf'
}

const ADMIN_ROOT =
  process.env.CINELAB_ADMIN_DIR?.trim() ||
  join(process.cwd(), 'out', 'admin')

const ADMIN_CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "frame-ancestors 'none'"
].join('; ')

/** 打开文件句柄后取 stat：兼容 Windows 透明加密（路径 stat 为密文大小，句柄 stat 为明文大小） */
async function realFileStat(file: string): Promise<Stats> {
  const handle = await fs.open(file, 'r')
  try {
    return await handle.stat()
  } finally {
    await handle.close()
  }
}

async function serveAdminAsset(
  req: IncomingMessage,
  res: ServerResponse,
  relative: string
): Promise<boolean> {
  let decoded = ''
  try {
    decoded = decodeURIComponent(relative)
  } catch {
    return false
  }
  const assetsRoot = resolve(ADMIN_ROOT, 'assets')
  const target = resolve(assetsRoot, decoded)
  if (target !== assetsRoot && !target.startsWith(`${assetsRoot}${sep}`)) {
    return false
  }
  try {
    const stat = await realFileStat(target)
    if (!stat.isFile()) return false
    const range = req.headers.range
    const mime =
      MIME[extname(target).toLowerCase()] ?? 'application/octet-stream'
    if (range) {
      const match = /bytes=(\d*)-(\d*)/.exec(range)
      if (match) {
        const start = match[1] ? Number(match[1]) : 0
        const end = match[2] ? Number(match[2]) : stat.size - 1
        const safeEnd = Math.max(start, Math.min(end, stat.size - 1))
        if (start < stat.size) {
          res.writeHead(206, {
            'Content-Type': mime,
            'Accept-Ranges': 'bytes',
            'Content-Range': `bytes ${start}-${safeEnd}/${stat.size}`,
            'Content-Length': safeEnd - start + 1,
            'Cache-Control': 'public, max-age=31536000, immutable'
          })
          createReadStream(target, { start, end: safeEnd }).pipe(res)
          return true
        }
      }
    }
    res.writeHead(200, {
      'Content-Type': mime,
      'Content-Length': stat.size,
      'Cache-Control': 'public, max-age=31536000, immutable'
    })
    createReadStream(target).pipe(res)
    return true
  } catch {
    return false
  }
}

function json(res: ServerResponse, status: number, data: unknown): void {
  const text = JSON.stringify(data)
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(text),
    'Cache-Control': 'no-store'
  })
  res.end(text)
}

function fail(
  res: ServerResponse,
  status: number,
  message: string,
  code = 'request_failed'
): void {
  json(res, status, { error: code, message })
}

function sendProjectError(res: ServerResponse, error: unknown): boolean {
  if (!(error instanceof ProjectError)) return false
  const table: Record<
    ProjectError['code'],
    { status: number; code: string; message: string }
  > = {
    not_found: {
      status: 404,
      code: 'not_found',
      message: '项目不存在 / Project not found'
    },
    forbidden: {
      status: 403,
      code: 'forbidden',
      message: '没有编辑权限 / Edit permission required'
    },
    conflict: {
      status: 409,
      code: 'conflict',
      message: '画布已被其他窗口修改 / Canvas changed by another window'
    },
    canvas_mismatch: {
      status: 400,
      code: 'canvas_mismatch',
      message: '画布不属于当前项目 / Canvas does not belong to the project'
    },
    invalid_name: {
      status: 400,
      code: 'invalid_name',
      message: '项目名称无效 / Invalid project name'
    },
    exists: {
      status: 409,
      code: 'exists',
      message: '同名项目已存在 / Project already exists'
    },
    invalid_bundle: {
      status: 400,
      code: 'invalid_bundle',
      message: '项目文件无效 / Invalid project bundle'
    },
    invalid_input: {
      status: 400,
      code: 'invalid_input',
      message: '操作参数无效 / Invalid input'
    }
  }
  const entry = table[error.code]
  fail(res, entry.status, entry.message, entry.code)
  return true
}

function leasePayload(
  lease: Lease,
  userName?: string
): {
  userId: string
  userName?: string
  expiresAt: number
  updatedAt: number
} {
  return {
    userId: lease.userId,
    ...(userName ? { userName } : {}),
    expiresAt: lease.expiresAt,
    updatedAt: lease.updatedAt
  }
}

function sendLeaseError(res: ServerResponse, error: unknown): boolean {
  if (!(error instanceof LeaseError)) return false
  if (error.code === 'held') {
    json(res, 423, {
      error: 'lease_held',
      holder: error.lease?.userId,
      expiresAt: error.lease?.expiresAt
    })
    return true
  }
  fail(res, 409, '编辑租约已失效 / Lease expired', 'lease_not_held')
  return true
}

function sendLibraryError(res: ServerResponse, error: unknown): boolean {  if (!(error instanceof LibraryError)) return false
  const table: Record<
    LibraryError['code'],
    { status: number; code: string; message: string }
  > = {
    invalid_input: {
      status: 400,
      code: 'invalid_input',
      message: '资产参数无效 / Invalid asset input'
    },
    not_found: {
      status: 404,
      code: 'not_found',
      message: '资产不存在 / Asset not found'
    },
    forbidden: {
      status: 403,
      code: 'forbidden',
      message: '没有权限操作该资产 / Asset permission denied'
    },
    too_large: {
      status: 413,
      code: 'too_large',
      message: '资产超过 20 MB / Asset exceeds 20 MB'
    },
    folder_exists: {
      status: 409,
      code: 'folder_exists',
      message: '同名文件夹已存在 / Folder already exists'
    },
    folder_not_empty: {
      status: 409,
      code: 'folder_not_empty',
      message: '文件夹不为空 / Folder is not empty'
    },
    default_folder: {
      status: 403,
      code: 'default_folder',
      message: '默认文件夹不可修改 / Default folder cannot be modified'
    },
    name_taken: {
      status: 409,
      code: 'name_taken',
      message: '同名条目已存在 / An item with the same name already exists'
    },
    category_in_use: {
      status: 409,
      code: 'category_in_use',
      message: '分类正在被使用，无法删除 / Category is in use and cannot be deleted'
    }
  }
  const entry = table[error.code]
  fail(res, entry.status, entry.message, entry.code)
  return true
}

function sendCollabError(res: ServerResponse, error: unknown): boolean {
  if (!(error instanceof CollabError)) return false
  const table: Record<
    CollabError['code'],
    { status: number; code: string; message: string }
  > = {
    not_found: {
      status: 404,
      code: 'not_found',
      message: '协作记录不存在 / Collaboration item not found'
    },
    invalid_input: {
      status: 400,
      code: 'invalid_input',
      message: '协作记录参数无效 / Invalid collaboration input'
    }
  }
  const entry = table[error.code]
  fail(res, entry.status, entry.message, entry.code)
  return true
}

async function sendFileRange(
  req: IncomingMessage,
  res: ServerResponse,
  file: string,
  mime: string
): Promise<void> {
  const stat = await realFileStat(file)
  if (!stat.isFile()) {
    fail(res, 404, '文件不存在 / File not found', 'not_found')
    return
  }
  const baseHeaders = {
    'Content-Type': mime,
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'private, max-age=3600'
  }
  const range = req.headers.range
  if (range) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(range)
    if (match) {
      const start = match[1] ? Number(match[1]) : 0
      const end = match[2] ? Number(match[2]) : stat.size - 1
      if (start > end || start >= stat.size) {
        res.writeHead(416, { 'Content-Range': `bytes */${stat.size}` })
        res.end()
        return
      }
      const safeEnd = Math.min(end, stat.size - 1)
      res.writeHead(206, {
        ...baseHeaders,
        'Content-Range': `bytes ${start}-${safeEnd}/${stat.size}`,
        'Content-Length': safeEnd - start + 1
      })
      createReadStream(file, { start, end: safeEnd }).pipe(res)
      return
    }
  }
  res.writeHead(200, { ...baseHeaders, 'Content-Length': stat.size })
  createReadStream(file).pipe(res)
}

async function readBody(
  req: IncomingMessage,
  limit = 1024 * 1024
): Promise<unknown> {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of req) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
    size += buffer.length
    if (size > limit) throw new Error('body_too_large')
    chunks.push(buffer)
  }
  if (size === 0) return {}
  return JSON.parse(Buffer.concat(chunks).toString('utf8'))
}

function bearer(req: IncomingMessage): string {
  const header = req.headers.authorization ?? ''
  if (header.startsWith('Bearer ')) return header.slice(7).trim()
  const url = new URL(req.url ?? '/', 'http://localhost')
  return url.searchParams.get('token') ?? ''
}

async function authenticate(
  req: IncomingMessage,
  res: ServerResponse,
  ctx: ServerContext
): Promise<AuthedRequest | null> {
  const token = bearer(req)
  if (!token) {
    fail(res, 401, '未登录 / Not signed in', 'unauthorized')
    return null
  }
  const userId = ctx.sessions.resolve(token)
  if (!userId) {
    fail(res, 401, '会话已失效 / Session expired', 'unauthorized')
    return null
  }
  const user = await ctx.users.findById(userId)
  if (!user || user.status !== 'active') {
    fail(res, 401, '账号不可用 / Account disabled', 'unauthorized')
    return null
  }
  return { user, token }
}

function publicUser(user: StoredUser): {
  id: string
  name: string
  role: StoredUser['role']
} {
  return { id: user.id, name: user.name, role: user.role }
}

async function requireAdmin(
  req: IncomingMessage,
  res: ServerResponse,
  ctx: ServerContext
): Promise<AuthedRequest | null> {
  const auth = await authenticate(req, res, ctx)
  if (!auth) return null
  if (auth.user.role !== 'admin') {
    fail(res, 403, '需要管理员权限 / Admin required', 'forbidden')
    return null
  }
  return auth
}

async function adminProjectRows(
  ctx: ServerContext
): Promise<Array<Record<string, unknown> & { bytes: number }>> {
  return Promise.all(
    ctx.projects.list().map(async (project) => ({
      ...ctx.projects.toServerProject(project, 'viewer'),
      bytes: await pathSize(project.path)
    }))
  )
}

async function adminStorageSnapshot(ctx: ServerContext): Promise<{
  storage: {
    libraryBytes: number
    projectBytes: number
    backupBytes: number
    quotaBytes: number
    usagePercent: number
    quotaAlertPercent: number
  }
  settings: Awaited<ReturnType<SettingsStore['get']>>
  offsite: ReturnType<typeof offsiteStatus>
}> {
  const projectRows = await adminProjectRows(ctx)
  const libraryBytes = await ctx.library.usageBytes()
  const backups = await ctx.backups.list()
  const settings = await ctx.settings.get()
  return {
    storage: {
      libraryBytes,
      projectBytes: projectRows.reduce((sum, row) => sum + row.bytes, 0),
      backupBytes: backups.reduce((sum, item) => sum + item.bytes, 0),
      quotaBytes: settings.storageQuotaBytes,
      usagePercent: storagePercent(libraryBytes, settings.storageQuotaBytes),
      quotaAlertPercent: settings.quotaAlertPercent
    },
    settings,
    offsite: offsiteStatus(settings.offsite)
  }
}

async function adminIntro(ctx: ServerContext): Promise<{
  exists: boolean
  bytes: number
}> {
  try {
    const stat = await realFileStat(
      join(ctx.config.dataDir, 'branding', 'intro.mp4')
    )
    return { exists: true, bytes: stat.size }
  } catch {
    return { exists: false, bytes: 0 }
  }
}

async function canWriteProject(
  ctx: ServerContext,
  res: ServerResponse,
  projectId: string,
  user: StoredUser
): Promise<boolean> {
  const isAdmin = user.role === 'admin'
  const role = await ctx.projects.roleFor(projectId, user.id, isAdmin)
  if (!canEdit(role)) {
    fail(res, 403, '没有编辑权限 / Edit permission required', 'forbidden')
    return false
  }
  const team = await ctx.projects.getTeam(projectId)
  if (team && !team.concurrentEdit && !isAdmin) {
    const lease = ctx.leases.status(projectId)
    if (!lease || lease.userId !== user.id) {
      fail(
        res,
        423,
        '项目正在被其他成员编辑 / Project is being edited by another member',
        'lease_held'
      )
      return false
    }
  }
  return true
}

function validateCredentials(name: unknown, password: unknown): {
  name: string
  password: string
} | null {
  if (typeof name !== 'string' || typeof password !== 'string') return null
  const trimmed = name.trim()
  if (trimmed.length < 2 || trimmed.length > 32) return null
  if (password.length < 8 || password.length > 128) return null
  return { name: trimmed, password }
}

/** 单个项目资产文件上限：500 MB。 */
const MAX_PROJECT_ASSET_BYTES = 500 * 1024 * 1024
/** 编辑权限被拒后的冷却期：24 小时内不可再次申请（pending 状态本身即节流）。 */
const ACCESS_DENIED_COOLDOWN_MS = 24 * 60 * 60 * 1000

/** 与 projects.ts 的 isInside 相同语义：target 必须位于 root 内（含 root 本身）。 */
function isInsidePath(root: string, target: string): boolean {
  const rel = relative(root, target)
  return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel))
}

/** 校验上传相对路径：必须以 assets/ 开头，每段非空且非 . / ..，不含反斜杠。 */
function isValidAssetRelativePath(relativePath: string): boolean {
  if (!relativePath.startsWith('assets/')) return false
  if (relativePath.includes('\\') || relativePath.includes('\0')) return false
  const segments = relativePath.split('/')
  if (segments.length < 2) return false
  return segments.every(
    (segment) => segment.length > 0 && segment !== '.' && segment !== '..'
  )
}

async function handleAsset(
  req: IncomingMessage,
  res: ServerResponse,
  ctx: ServerContext,
  projectId: string,
  relativePath: string
): Promise<void> {
  const target = await ctx.projects.resolveAsset(projectId, relativePath)
  if (!target) {
    fail(res, 404, '资产不存在 / Asset not found', 'not_found')
    return
  }

  const stat = await realFileStat(target)
  if (!stat.isFile()) {
    fail(res, 404, '资产不存在 / Asset not found', 'not_found')
    return
  }

  const mime = MIME[extname(target).toLowerCase()] ?? 'application/octet-stream'
  const baseHeaders = {
    'Content-Type': mime,
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'private, max-age=3600',
    // 渲染进程用 crossOrigin=anonymous 把素材绘制进 canvas；不带 CORS 头会被浏览器拒绝加载。
    'Access-Control-Allow-Origin': '*'
  }
  const range = req.headers.range
  if (range) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(range)
    if (match) {
      const start = match[1] ? Number(match[1]) : 0
      const end = match[2] ? Number(match[2]) : stat.size - 1
      if (start > end || start >= stat.size) {
        res.writeHead(416, { 'Content-Range': `bytes */${stat.size}` })
        res.end()
        return
      }
      const safeEnd = Math.min(end, stat.size - 1)
      res.writeHead(206, {
        ...baseHeaders,
        'Content-Range': `bytes ${start}-${safeEnd}/${stat.size}`,
        'Content-Length': safeEnd - start + 1
      })
      createReadStream(target, { start, end: safeEnd }).pipe(res)
      return
    }
  }

  res.writeHead(200, { ...baseHeaders, 'Content-Length': stat.size })
  createReadStream(target).pipe(res)
}

async function route(
  req: IncomingMessage,
  res: ServerResponse,
  ctx: ServerContext,
  requestId: string
): Promise<void> {
  const url = new URL(req.url ?? '/', 'http://localhost')
  const path = url.pathname
  const method = req.method ?? 'GET'

  res.setHeader('X-Request-Id', requestId)
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Referrer-Policy', 'no-referrer')
  res.setHeader('X-Frame-Options', 'DENY')
  if (ctx.config.tlsCertFile && ctx.config.tlsKeyFile) {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000')
  }

  const apiVersion = Number(req.headers['x-cinelab-api-version'])
  const clientVersion =
    typeof req.headers['x-cinelab-client-version'] === 'string'
      ? req.headers['x-cinelab-client-version']
      : undefined
  if (
    !isClientVersionCompatible(apiVersion, clientVersion) &&
    ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method) &&
    path.startsWith('/api/') &&
    !path.startsWith('/api/auth/')
  ) {
    fail(
      res,
      426,
      '客户端版本过低，请升级后编辑 / Client update required',
      'client_outdated'
    )
    return
  }

  if (
    method === 'GET' &&
    (path === '/admin/favicon.png' ||
      path === '/favicon.png' ||
      path === '/favicon.ico')
  ) {
    try {
      const icon = await fs.readFile(join(ADMIN_ROOT, 'favicon.png'))
      res.writeHead(200, {
        'Content-Type': 'image/png',
        'Content-Length': icon.length,
        'Cache-Control': 'public, max-age=86400'
      })
      res.end(icon)
    } catch {
      fail(res, 404, '管理端资源不存在 / Admin asset not found', 'not_found')
    }
    return
  }

  if (method === 'GET' && path === '/admin/theme-init.js') {
    try {
      const script = await fs.readFile(join(ADMIN_ROOT, 'theme-init.js'))
      res.writeHead(200, {
        'Content-Type': 'text/javascript; charset=utf-8',
        'Content-Length': script.length,
        'Cache-Control': 'no-cache'
      })
      res.end(script)
    } catch {
      fail(res, 404, '管理端资源不存在 / Admin asset not found', 'not_found')
    }
    return
  }

  const adminAssetMatch = /^\/admin\/assets\/(.+)$/.exec(path)
  if (method === 'GET' && adminAssetMatch) {
    if (await serveAdminAsset(req, res, adminAssetMatch[1])) return
    fail(res, 404, '管理端资源不存在 / Admin asset not found', 'not_found')
    return
  }

  if (
    method === 'GET' &&
    (path === '/' || path === '/admin' || path === '/admin/')
  ) {
    try {
      const html = await fs.readFile(join(ADMIN_ROOT, 'index.html'), 'utf8')
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Content-Length': Buffer.byteLength(html),
        'Cache-Control': 'no-store',
        'Content-Security-Policy': ADMIN_CSP
      })
      res.end(html)
    } catch {
      const html = adminPage()
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Content-Length': Buffer.byteLength(html),
        'Content-Security-Policy':
          "default-src 'self'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src 'self' data:"
      })
      res.end(html)
    }
    return
  }

  if (method === 'GET' && path === '/healthz') {
    json(res, 200, {
      ok: true,
      version: ctx.config.version,
      apiVersion: TEAM_API_VERSION,
      minClientApiVersion: MIN_CLIENT_API_VERSION,
      minClientVersion: MIN_CLIENT_VERSION,
      features: featureFlags(),
      projects: ctx.projects.list().length,
      users: await ctx.users.count(),
      https: Boolean(ctx.config.tlsCertFile && ctx.config.tlsKeyFile)
    })
    return
  }

  if (method === 'GET' && path === '/api/features') {
    json(res, 200, featureFlags())
    return
  }

  if (method === 'POST' && path === '/api/auth/login') {
    const key = clientKey(req)
    if (ctx.loginLimiter.blocked(key)) {
      res.setHeader('Retry-After', '600')
      fail(
        res,
        429,
        '登录尝试过多，请稍后再试 / Too many login attempts',
        'rate_limited'
      )
      return
    }
    const body = (await readBody(req)) as Record<string, unknown>
    const credentials = validateCredentials(body.name, body.password)
    if (!credentials) {
      fail(res, 400, '用户名或密码格式无效 / Invalid credentials', 'invalid_input')
      return
    }
    const user = await ctx.users.findByName(credentials.name)
    if (
      !user ||
      user.status !== 'active' ||
      !verifyPassword(credentials.password, user.passwordHash)
    ) {
      ctx.loginLimiter.fail(key)
      await ctx.audit
        .append({
          userId: 'unknown',
          action: 'auth.login_failed',
          detail: credentials.name
        })
        .catch(() => undefined)
      fail(res, 401, '用户名或密码错误 / Wrong username or password', 'unauthorized')
      return
    }
    ctx.loginLimiter.reset(key)
    const token = ctx.sessions.create(user.id)
    await ctx.audit
      .append({ userId: user.id, action: 'auth.login', detail: user.name })
      .catch(() => undefined)
    json(res, 200, { token, user: publicUser(user) })
    return
  }

  if (method === 'POST' && path === '/api/auth/register') {
    const body = (await readBody(req)) as Record<string, unknown>
    const credentials = validateCredentials(body.name, body.password)
    if (!credentials || typeof body.inviteCode !== 'string') {
      fail(res, 400, '注册信息无效 / Invalid registration', 'invalid_input')
      return
    }
    if (!ctx.invites.matches(body.inviteCode.trim())) {
      fail(res, 403, '邀请码无效 / Invalid invite code', 'forbidden')
      return
    }
    try {
      const user = await ctx.users.create({
        name: credentials.name,
        password: credentials.password,
        role: 'member'
      })
      const token = ctx.sessions.create(user.id)
      json(res, 200, { token, user: publicUser(user) })
    } catch (error) {
      if (error instanceof Error && error.message === 'user_exists') {
        fail(res, 409, '用户名已存在 / Username already exists', 'conflict')
        return
      }
      throw error
    }
    return
  }

  if (method === 'POST' && path === '/api/auth/logout') {
    const auth = await authenticate(req, res, ctx)
    if (!auth) return
    ctx.sessions.revoke(auth.token)
    json(res, 200, { ok: true })
    return
  }

  if (method === 'GET' && path === '/api/users/me') {
    const auth = await authenticate(req, res, ctx)
    if (!auth) return
    json(res, 200, publicUser(auth.user))
    return
  }

  if (method === 'GET' && path === '/api/users') {
    const auth = await authenticate(req, res, ctx)
    if (!auth) return
    json(res, 200, await ctx.users.publicList())
    return
  }

  if (method === 'GET' && path === '/api/projects') {
    const auth = await authenticate(req, res, ctx)
    if (!auth) return
    const isAdmin = auth.user.role === 'admin'
    const list = await ctx.projects.listFor(auth.user.id, isAdmin)
    json(
      res,
      200,
      list.map(({ project, role }) =>
        ctx.projects.toServerProject(project, role)
      )
    )
    return
  }

  if (method === 'POST' && path === '/api/projects') {
    const auth = await authenticate(req, res, ctx)
    if (!auth) return
    const body = (await readBody(req)) as Record<string, unknown>
    const name = typeof body.name === 'string' ? body.name.trim() : ''
    if (!name) {
      fail(res, 400, '项目名称不能为空 / Project name is required', 'invalid_name')
      return
    }
    const visibility =
      body.visibility === undefined
        ? undefined
        : body.visibility === 'team' ||
            body.visibility === 'members' ||
            body.visibility === 'private'
          ? (body.visibility as Visibility)
          : null
    if (visibility === null) {
      fail(res, 400, '项目可见性无效 / Invalid visibility', 'invalid_input')
      return
    }
    try {
      const project = await ctx.projects.createProject(
        name,
        auth.user.id,
        visibility
      )
      await ctx.audit
        .append({
          userId: auth.user.id,
          action: 'project.create',
          projectId: project.id
        })
        .catch(() => undefined)
      json(res, 200, ctx.projects.toServerProject(project, 'owner'))
    } catch (error) {
      if (!sendProjectError(res, error)) throw error
    }
    return
  }

  if (method === 'POST' && path === '/api/projects/import') {
    const auth = await authenticate(req, res, ctx)
    if (!auth) return
    try {
      const body = await readBody(req, 90 * 1024 * 1024)
      const project = await ctx.projects.importProject(
        body as never,
        auth.user.id
      )
      json(res, 200, ctx.projects.toServerProject(project, 'owner'))
    } catch (error) {
      if (error instanceof Error && error.message === 'body_too_large') {
        fail(res, 413, '导入文件过大 / Import payload too large', 'body_too_large')
        return
      }
      if (!sendProjectError(res, error)) throw error
    }
    return
  }

  const generationLockMatch =
    /^\/api\/projects\/([^/]+)\/generation-locks(?:\/([^/]+))?$/.exec(path)
  if (
    generationLockMatch &&
    (method === 'GET' || method === 'POST' || method === 'DELETE')
  ) {
    const auth = await authenticate(req, res, ctx)
    if (!auth) return
    const projectId = decodeURIComponent(generationLockMatch[1])
    const role = await ctx.projects.roleFor(
      projectId,
      auth.user.id,
      auth.user.role === 'admin'
    )
    if (!canEdit(role)) {
      fail(res, 403, '没有生成权限 / Generation forbidden', 'forbidden')
      return
    }
    const locks =
      ctx.generationLocks.get(projectId) ??
      new Map<
        string,
        { originId: string; userId: string; userName: string; expiresAt: number }
      >()
    ctx.generationLocks.set(projectId, locks)
    const now = Date.now()
    for (const [nodeId, lock] of locks) {
      if (lock.expiresAt <= now) locks.delete(nodeId)
    }

    if (method === 'GET') {
      json(
        res,
        200,
        [...locks.entries()].map(([nodeId, lock]) => ({ nodeId, ...lock }))
      )
      return
    }

    if (method === 'DELETE') {
      const nodeId = decodeURIComponent(generationLockMatch[2] ?? '')
      const body = (await readBody(req)) as Record<string, unknown>
      const originId = typeof body.originId === 'string' ? body.originId : ''
      const lock = locks.get(nodeId)
      if (
        lock &&
        (lock.originId === originId || auth.user.role === 'admin')
      ) {
        locks.delete(nodeId)
      }
      json(res, 200, { released: true })
      return
    }

    const body = (await readBody(req)) as Record<string, unknown>
    const nodeId = typeof body.nodeId === 'string' ? body.nodeId.trim() : ''
    const originId =
      typeof body.originId === 'string' ? body.originId.trim() : ''
    if (!nodeId || !originId) {
      fail(res, 400, '生成锁参数无效 / Invalid generation lock', 'invalid_input')
      return
    }
    const existing = locks.get(nodeId)
    if (existing && existing.originId !== originId) {
      json(res, 409, {
        error: 'generation_conflict',
        message: '该节点正在其他窗口生成 / Node is generating in another window',
        owner: {
          userId: existing.userId,
          userName: existing.userName,
          originId: existing.originId,
          expiresAt: existing.expiresAt
        }
      })
      return
    }
    const lock = {
      originId,
      userId: auth.user.id,
      userName: auth.user.name,
      expiresAt: now + 10 * 60_000
    }
    locks.set(nodeId, lock)
    json(res, 200, { acquired: true, ...lock })
    return
  }

  const exportMatch = /^\/api\/projects\/([^/]+)\/export$/.exec(path)
  if (method === 'GET' && exportMatch) {
    const auth = await authenticate(req, res, ctx)
    if (!auth) return
    const projectId = decodeURIComponent(exportMatch[1])
    const project = ctx.projects.get(projectId)
    if (!project) {
      fail(res, 404, '项目不存在 / Project not found', 'not_found')
      return
    }
    const visible = await ctx.projects.canViewProject(
      projectId,
      auth.user.id,
      auth.user.role === 'admin'
    )
    if (!visible) {
      fail(res, 403, '没有权限导出该项目 / Export forbidden', 'forbidden')
      return
    }
    const file = join(tmpdir(), `cinelab-export-${randomUUID()}.zip`)
    try {
      const safeName =
        project.name.replace(/[\\/:*?"<>|]/g, '-').slice(0, 80) || 'project'
      await zipDirectory(project.path, file, {
        rootName: `${safeName}.cinelab`,
        ignore: ['.cinelab']
      })
      const stat = await realFileStat(file)
      const asciiName = `${safeName}.zip`.replace(/[^\x20-\x7e]/g, '_')
      res.writeHead(200, {
        'Content-Type': 'application/zip',
        'Content-Length': stat.size,
        'Content-Disposition': `attachment; filename="${asciiName}"; filename*=UTF-8''${encodeURIComponent(
          `${safeName}.zip`
        )}`,
        'Cache-Control': 'no-store'
      })
      const stream = createReadStream(file)
      stream.on('error', () => res.destroy())
      stream.pipe(res)
      res.on('close', () => {
        void fs.rm(file, { force: true }).catch(() => undefined)
      })
      await ctx.audit
        .append({
          userId: auth.user.id,
          action: 'project.export',
          projectId
        })
        .catch(() => undefined)
    } catch (error) {
      await fs.rm(file, { force: true }).catch(() => undefined)
      throw error
    }
    return
  }

  const projectTemplateMatch = /^\/api\/projects\/([^/]+)\/template$/.exec(path)
  if (method === 'POST' && projectTemplateMatch) {
    const auth = await authenticate(req, res, ctx)
    if (!auth) return
    const projectId = decodeURIComponent(projectTemplateMatch[1])
    const project = ctx.projects.get(projectId)
    if (!project) {
      fail(res, 404, '项目不存在 / Project not found', 'not_found')
      return
    }
    const role = await ctx.projects.roleFor(
      projectId,
      auth.user.id,
      auth.user.role === 'admin'
    )
    if (!canEdit(role)) {
      fail(res, 403, '没有权限分享该项目 / Share forbidden', 'forbidden')
      return
    }
    try {
      const bundle = await ctx.projects.exportTemplate(projectId)
      const payload = {
        version: 1,
        category: 'project',
        name: project.name,
        bundle
      }
      const asset = await ctx.library.add({
        name: `${project.name
          .replace(/[\\/:*?"<>|]/g, '-')
          .slice(0, 80)}.project.json`,
        kind: 'text',
        category: 'project',
        tags: ['project', 'template'],
        ownerId: auth.user.id,
        bytes: Buffer.from(JSON.stringify(payload))
      })
      await ctx.audit
        .append({
          userId: auth.user.id,
          action: 'project.template.share',
          projectId,
          detail: asset.id
        })
        .catch(() => undefined)
      json(res, 201, asset)
    } catch (error) {
      if (!sendProjectError(res, error)) {
        if (!sendLibraryError(res, error)) throw error
      }
    }
    return
  }

  const instantiateMatch =
    /^\/api\/library\/assets\/([^/]+)\/instantiate-project$/.exec(path)
  if (method === 'POST' && instantiateMatch) {
    const auth = await authenticate(req, res, ctx)
    if (!auth) return
    const assetId = decodeURIComponent(instantiateMatch[1])
    const found = await ctx.library.fileFor(assetId)
    if (!found || found.asset.category !== 'project') {
      fail(res, 404, '项目模板不存在 / Project template not found', 'not_found')
      return
    }
    try {
      const raw = JSON.parse(await fs.readFile(found.file, 'utf8')) as {
        version?: number
        category?: string
        name?: string
        bundle?: unknown
      }
      if (
        raw.version !== 1 ||
        raw.category !== 'project' ||
        !raw.bundle ||
        typeof raw.bundle !== 'object'
      ) {
        fail(res, 400, '项目模板无效 / Invalid project template', 'invalid_input')
        return
      }
      const body = (await readBody(req)) as Record<string, unknown>
      const requestedName =
        typeof body.name === 'string' ? body.name.trim() : ''
      const bundle = raw.bundle as Record<string, unknown>
      if (requestedName) {
        bundle.meta = {
          ...(bundle.meta as Record<string, unknown> | undefined),
          name: requestedName
        }
      }
      const project = await ctx.projects.importProject(
        bundle as never,
        auth.user.id
      )
      await ctx.audit
        .append({
          userId: auth.user.id,
          action: 'project.template.instantiate',
          projectId: project.id,
          detail: assetId
        })
        .catch(() => undefined)
      json(res, 200, ctx.projects.toServerProject(project, 'owner'))
    } catch (error) {
      if (!sendProjectError(res, error)) {
        if (!sendLibraryError(res, error)) throw error
      }
    }
    return
  }

  const frameMatch = /^\/api\/projects\/([^/]+)\/media\/frame$/.exec(path)
  if (method === 'POST' && frameMatch) {
    const auth = await authenticate(req, res, ctx)
    if (!auth) return
    const projectId = decodeURIComponent(frameMatch[1])
    const visible = await ctx.projects.canViewProject(
      projectId,
      auth.user.id,
      auth.user.role === 'admin'
    )
    if (!visible) {
      fail(res, 403, '没有权限访问该项目 / Forbidden', 'forbidden')
      return
    }
    try {
      const body = (await readBody(req)) as Record<string, unknown>
      if (typeof body.path !== 'string') {
        fail(res, 400, '资源路径无效 / Invalid media path', 'invalid_input')
        return
      }
      const target = await ctx.projects.resolveAsset(projectId, body.path)
      if (!target) {
        fail(res, 404, '资源不存在 / Media not found', 'not_found')
        return
      }
      const time =
        typeof body.time === 'number' && Number.isFinite(body.time)
          ? Math.min(86_400, Math.max(0, body.time))
          : 0
      const png = await extractFramePng(target, time)
      res.writeHead(200, {
        'Content-Type': 'image/png',
        'Content-Length': png.length,
        'Cache-Control': 'no-store'
      })
      res.end(png)
      await ctx.audit
        .append({
          userId: auth.user.id,
          action: 'media.frame',
          projectId,
          detail: `${body.path}@${time}`
        })
        .catch(() => undefined)
    } catch (error) {
      if (error instanceof MediaProcessError) {
        fail(res, 422, '抽帧失败 / Frame extraction failed', 'media_failed')
        return
      }
      throw error
    }
    return
  }

  const transcodeMatch = /^\/api\/projects\/([^/]+)\/media\/transcode$/.exec(path)
  if (method === 'POST' && transcodeMatch) {
    const auth = await authenticate(req, res, ctx)
    if (!auth) return
    const projectId = decodeURIComponent(transcodeMatch[1])
    const visible = await ctx.projects.canViewProject(
      projectId,
      auth.user.id,
      auth.user.role === 'admin'
    )
    if (!visible) {
      fail(res, 403, '没有权限访问该项目 / Forbidden', 'forbidden')
      return
    }
    const output = join(tmpdir(), `cinelab-transcode-${randomUUID()}.mp4`)
    try {
      const body = (await readBody(req)) as Record<string, unknown>
      if (typeof body.path !== 'string') {
        fail(res, 400, '资源路径无效 / Invalid media path', 'invalid_input')
        return
      }
      const target = await ctx.projects.resolveAsset(projectId, body.path)
      if (!target) {
        fail(res, 404, '资源不存在 / Media not found', 'not_found')
        return
      }
      const start =
        typeof body.start === 'number' && Number.isFinite(body.start)
          ? Math.max(0, body.start)
          : undefined
      const duration =
        typeof body.duration === 'number' && Number.isFinite(body.duration)
          ? Math.min(600, Math.max(0.1, body.duration))
          : undefined
      await transcodeToMp4(target, output, { start, duration })
      const stat = await realFileStat(output)
      const name = `transcoded-${Date.now()}.mp4`
      res.writeHead(200, {
        'Content-Type': 'video/mp4',
        'Content-Length': stat.size,
        'Content-Disposition': `attachment; filename="${name}"`,
        'Cache-Control': 'no-store'
      })
      const stream = createReadStream(output)
      stream.on('error', () => res.destroy())
      stream.pipe(res)
      res.on('close', () => {
        void fs.rm(output, { force: true }).catch(() => undefined)
      })
      await ctx.audit
        .append({
          userId: auth.user.id,
          action: 'media.transcode',
          projectId,
          detail: body.path
        })
        .catch(() => undefined)
    } catch (error) {
      await fs.rm(output, { force: true }).catch(() => undefined)
      if (error instanceof MediaProcessError) {
        fail(res, 422, '转码失败 / Transcode failed', 'media_failed')
        return
      }
      throw error
    }
    return
  }

  const mediaTaskCreateMatch =
    /^\/api\/projects\/([^/]+)\/media\/tasks$/.exec(path)
  if (method === 'POST' && mediaTaskCreateMatch) {
    const auth = await authenticate(req, res, ctx)
    if (!auth) return
    const projectId = decodeURIComponent(mediaTaskCreateMatch[1])
    const visible = await ctx.projects.canViewProject(
      projectId,
      auth.user.id,
      auth.user.role === 'admin'
    )
    if (!visible) {
      fail(res, 403, '没有权限访问该项目 / Forbidden', 'forbidden')
      return
    }
    const body = (await readBody(req)) as Record<string, unknown>
    const kind =
      body.kind === 'frame' ||
      body.kind === 'transcode' ||
      body.kind === 'render' ||
      body.kind === 'transcribe' ||
      body.kind === 'matte'
        ? body.kind
        : null
    if (!kind) {
      fail(res, 400, '媒体任务参数无效 / Invalid media task', 'invalid_input')
      return
    }
    if (kind === 'matte' && !featureEnabled('teamMatting')) {
      fail(
        res,
        503,
        '团队抠像功能未开启 / Team matting is disabled',
        'feature_disabled'
      )
      return
    }
    let task
    if (kind === 'render') {
      if (typeof body.timelineId !== 'string') {
        fail(res, 400, '缺少时间线 / Timeline required', 'invalid_input')
        return
      }
      const project = ctx.projects.get(projectId)
      if (!project) {
        fail(res, 404, '项目不存在 / Project not found', 'not_found')
        return
      }
      const raw = await ctx.projects.loadDoc(
        projectId,
        'timelines',
        body.timelineId
      )
      if (!raw) {
        fail(res, 404, '时间线不存在 / Timeline not found', 'not_found')
        return
      }
      let timeline
      try {
        timeline = timelineDocSchema.parse(raw)
      } catch {
        fail(res, 400, '时间线格式无效 / Invalid timeline', 'invalid_input')
        return
      }
      const brandingSettings = (await ctx.settings.get()).branding
      task = ctx.mediaTasks.create({
        projectId,
        userId: auth.user.id,
        kind,
        target: project.path,
        sourceName: timeline.name || 'timeline',
        timeline,
        branding: {
          watermarkText: brandingSettings.watermarkText,
          watermarkPosition: brandingSettings.watermarkPosition,
          watermarkOpacity: brandingSettings.watermarkOpacity,
          introFile: brandingSettings.introEnabled
            ? join(ctx.config.dataDir, 'branding', 'intro.mp4')
            : undefined
        }
      })
    } else {
      if (typeof body.path !== 'string') {
        fail(res, 400, '媒体任务参数无效 / Invalid media task', 'invalid_input')
        return
      }
      const target = await ctx.projects.resolveAsset(projectId, body.path)
      if (!target) {
        fail(res, 404, '资源不存在 / Media not found', 'not_found')
        return
      }
      if (
        kind === 'matte' &&
        body.matteKind !== 'image' &&
        body.matteKind !== 'video'
      ) {
        fail(res, 400, '缺少抠像类型 / Matte kind required', 'invalid_input')
        return
      }
      task = ctx.mediaTasks.create({
        projectId,
        userId: auth.user.id,
        kind,
        target,
        sourceName: body.path.split('/').pop() ?? body.path,
        matteKind:
          body.matteKind === 'image' || body.matteKind === 'video'
            ? body.matteKind
            : undefined,
        time:
          typeof body.time === 'number' && Number.isFinite(body.time)
            ? Math.min(86_400, Math.max(0, body.time))
            : 0,
        start:
          typeof body.start === 'number' && Number.isFinite(body.start)
            ? Math.max(0, body.start)
            : undefined,
        duration:
          typeof body.duration === 'number' && Number.isFinite(body.duration)
            ? Math.min(600, Math.max(0.1, body.duration))
            : undefined
      })
    }
    await ctx.audit
      .append({
        userId: auth.user.id,
        action: `media.task_${kind}`,
        projectId,
        detail: task.id
      })
      .catch(() => undefined)
    json(res, 202, task)
    return
  }

  const mediaTaskMatch = /^\/api\/media\/tasks\/([^/]+)(\/file|\/cancel)?$/.exec(
    path
  )
  if (
    mediaTaskMatch &&
    ((method === 'GET' && !mediaTaskMatch[2]) ||
      (method === 'POST' && mediaTaskMatch[2] === '/cancel') ||
      (method === 'GET' && mediaTaskMatch[2] === '/file'))
  ) {
    const auth = await authenticate(req, res, ctx)
    if (!auth) return
    const taskId = decodeURIComponent(mediaTaskMatch[1])
    const isAdmin = auth.user.role === 'admin'
    try {
      const task = ctx.mediaTasks.get(taskId)
      if (task.userId !== auth.user.id && !isAdmin) {
        throw new MediaTaskNotFoundError()
      }
      if (mediaTaskMatch[2] === '/cancel') {
        const cancelled = ctx.mediaTasks.cancel(taskId, auth.user.id, isAdmin)
        json(res, 200, cancelled)
        return
      }
      if (mediaTaskMatch[2] === '/file') {
        if (task.status !== 'done') {
          fail(res, 409, '任务尚未完成 / Task not finished', 'conflict')
          return
        }
        const found = ctx.mediaTasks.fileFor(taskId, auth.user.id, isAdmin)
        const stat = await realFileStat(found.file)
        res.writeHead(200, {
          'Content-Type': found.task.mime ?? 'application/octet-stream',
          'Content-Length': stat.size,
          'Content-Disposition': `attachment; filename="${(
            found.task.fileName ?? `${taskId}.bin`
          ).replace(/[^\x20-\x7e]/g, '_')}"`,
          'Cache-Control': 'no-store'
        })
        createReadStream(found.file).pipe(res)
        return
      }
      json(res, 200, task)
    } catch (error) {
      if (error instanceof MediaTaskNotFoundError) {
        fail(res, 404, '任务不存在 / Task not found', 'not_found')
        return
      }
      throw error
    }
    return
  }

  if (method === 'GET' && path === '/api/library/stats') {
    const auth = await authenticate(req, res, ctx)
    if (!auth) return
    json(res, 200, await ctx.library.stats())
    return
  }

  if (method === 'GET' && path === '/api/library/assets') {
    const auth = await authenticate(req, res, ctx)
    if (!auth) return
    const kind = url.searchParams.get('kind') ?? undefined
    const section = url.searchParams.get('section') ?? undefined
    const category = url.searchParams.get('category') ?? undefined
    const query = url.searchParams.get('q') ?? undefined
    const counts = await ctx.projects.assetRefCounts()
    json(
      res,
      200,
      (
        await ctx.library.list({
          kind: kind as never,
          section: section as never,
          category: category as never,
          folder: url.searchParams.get('folder') ?? undefined,
          query,
          includeDeleted: url.searchParams.get('includeDeleted') === 'true'
        })
      ).map((asset) => ({
        ...asset,
        refCount: counts.get(asset.id) ?? 0
      }))
    )
    return
  }

  if (method === 'POST' && path === '/api/library/assets') {
    const auth = await authenticate(req, res, ctx)
    if (!auth) return
    try {
      const body = (await readBody(req, 30 * 1024 * 1024)) as Record<
        string,
        unknown
      >
      if (
        typeof body.name !== 'string' ||
        typeof body.kind !== 'string' ||
        typeof body.data !== 'string'
      ) {
        fail(res, 400, '资产参数无效 / Invalid asset input', 'invalid_input')
        return
      }
      const raw = body.data.includes(',')
        ? body.data.slice(body.data.indexOf(',') + 1)
        : body.data
      const bytes = Buffer.from(raw, 'base64')
      const settings = await ctx.settings.get()
      if (settings.storageQuotaBytes > 0) {
        const used = await ctx.library.usageBytes()
        if (used + bytes.length > settings.storageQuotaBytes) {
          fail(
            res,
            413,
            '团队存储配额已满 / Team storage quota exceeded',
            'quota_exceeded'
          )
          return
        }
      }
      const asset = await ctx.library.add({
        name: body.name,
        kind: body.kind as never,
        bytes,
        ownerId: auth.user.id,
        section:
          auth.user.role === 'admin' && body.section === 'official'
            ? 'official'
            : 'team',
        tags: body.tags,
        category:
          typeof body.category === 'string' ? (body.category as never) : undefined,
        folder: typeof body.folder === 'string' ? body.folder : undefined
      })
      if (
        settings.storageQuotaBytes > 0 &&
        settings.quotaAlertPercent > 0 &&
        Date.now() - ctx.quotaAlertAt > 24 * 3600_000
      ) {
        const percent = storagePercent(
          await ctx.library.usageBytes(),
          settings.storageQuotaBytes
        )
        if (percent >= settings.quotaAlertPercent) {
          ctx.quotaAlertAt = Date.now()
          await ctx.audit
            .append({
              userId: 'system',
              action: 'storage.quota_warning',
              detail: `${percent.toFixed(1)}%`
            })
            .catch(() => undefined)
        }
      }
      json(res, 200, asset)
    } catch (error) {
      if (!sendLibraryError(res, error)) throw error
    }
    return
  }

  if (method === 'GET' && path === '/api/library/folders') {
    const auth = await authenticate(req, res, ctx)
    if (!auth) return
    json(res, 200, await ctx.library.listFolders())
    return
  }

  if (
    path === '/api/library/folders' &&
    (method === 'POST' || method === 'PATCH' || method === 'DELETE')
  ) {
    const auth = await authenticate(req, res, ctx)
    if (!auth) return
    try {
      const body = (await readBody(req)) as Record<string, unknown>
      if (method === 'POST') {
        json(res, 200, {
          path: await ctx.library.createFolder(body.parent, body.name)
        })
      } else if (method === 'PATCH') {
        json(res, 200, {
          path: await ctx.library.renameFolder(body.path, body.name)
        })
      } else {
        await ctx.library.deleteFolder(body.path)
        json(res, 200, { ok: true })
      }
    } catch (error) {
      if (!sendLibraryError(res, error)) throw error
    }
    return
  }

  // 特殊库结构化实体（本地同构）：姿势/风格/提示词/配色/工作流
  const libraryAssetPatchMatch = /^\/api\/library\/assets\/([^/]+)$/.exec(path)
  if (method === 'PATCH' && libraryAssetPatchMatch) {
    const auth = await authenticate(req, res, ctx)
    if (!auth) return
    try {
      const body = (await readBody(req)) as Record<string, unknown>
      json(
        res,
        200,
        await ctx.library.updateAsset(
          decodeURIComponent(libraryAssetPatchMatch[1]),
          {
            ...(typeof body.name === 'string' ? { name: body.name } : {}),
            ...(typeof body.folder === 'string' ? { folder: body.folder } : {}),
            ...(Array.isArray(body.tags)
              ? { tags: body.tags.filter((t): t is string => typeof t === 'string') }
              : {})
          },
          auth.user.id,
          auth.user.role === 'admin'
        )
      )
    } catch (error) {
      if (!sendLibraryError(res, error)) throw error
    }
    return
  }

  if (method === 'GET' && path === '/api/library/poses') {
    const auth = await authenticate(req, res, ctx)
    if (!auth) return
    json(res, 200, await ctx.library.listPoses())
    return
  }

  if (method === 'POST' && path === '/api/library/poses') {
    const auth = await authenticate(req, res, ctx)
    if (!auth) return
    try {
      const body = (await readBody(req)) as Record<string, unknown>
      json(
        res,
        200,
        await ctx.library.savePose(
          body as never,
          auth.user.id,
          auth.user.role === 'admin'
        )
      )
    } catch (error) {
      if (!sendLibraryError(res, error)) throw error
    }
    return
  }

  const poseDeleteMatch = /^\/api\/library\/poses\/([^/]+)$/.exec(path)
  if (method === 'DELETE' && poseDeleteMatch) {
    const auth = await authenticate(req, res, ctx)
    if (!auth) return
    try {
      await ctx.library.deletePose(
        decodeURIComponent(poseDeleteMatch[1]),
        auth.user.id,
        auth.user.role === 'admin'
      )
      json(res, 200, { ok: true })
    } catch (error) {
      if (!sendLibraryError(res, error)) throw error
    }
    return
  }

  if (method === 'GET' && path === '/api/library/pose-categories') {
    const auth = await authenticate(req, res, ctx)
    if (!auth) return
    json(res, 200, await ctx.library.listPoseCategories())
    return
  }

  if (method === 'POST' && path === '/api/library/pose-categories') {
    const auth = await authenticate(req, res, ctx)
    if (!auth) return
    try {
      const body = (await readBody(req)) as Record<string, unknown>
      json(
        res,
        200,
        await ctx.library.savePoseCategory(body.name, auth.user.id)
      )
    } catch (error) {
      if (!sendLibraryError(res, error)) throw error
    }
    return
  }

  if (method === 'PATCH' && path === '/api/library/pose-categories') {
    const auth = await authenticate(req, res, ctx)
    if (!auth) return
    try {
      const body = (await readBody(req)) as Record<string, unknown>
      json(
        res,
        200,
        await ctx.library.renamePoseCategory(body.name, body.newName)
      )
    } catch (error) {
      if (!sendLibraryError(res, error)) throw error
    }
    return
  }

  const poseCategoryDeleteMatch =
    /^\/api\/library\/pose-categories\/(.+)$/.exec(path)
  if (method === 'DELETE' && poseCategoryDeleteMatch) {
    const auth = await authenticate(req, res, ctx)
    if (!auth) return
    try {
      await ctx.library.deletePoseCategory(
        decodeURIComponent(poseCategoryDeleteMatch[1])
      )
      json(res, 200, { ok: true })
    } catch (error) {
      if (!sendLibraryError(res, error)) throw error
    }
    return
  }

  const structuredRoutes: {
    path: string
    list: () => Promise<unknown>
    save: (body: never, userId: string, isAdmin: boolean) => Promise<unknown>
    remove: (id: string, userId: string, isAdmin: boolean) => Promise<void>
  }[] = [
    {
      path: '/api/library/styles',
      list: () => ctx.library.listStyles(),
      save: (body, userId, isAdmin) => ctx.library.saveStyle(body, userId, isAdmin),
      remove: (id, userId, isAdmin) => ctx.library.deleteStyle(id, userId, isAdmin)
    },
    {
      path: '/api/library/templates',
      list: () => ctx.library.listTemplates(),
      save: (body, userId, isAdmin) =>
        ctx.library.saveTemplate(body, userId, isAdmin),
      remove: (id, userId, isAdmin) =>
        ctx.library.deleteTemplate(id, userId, isAdmin)
    },
    {
      path: '/api/library/palettes',
      list: () => ctx.library.listPalettes(),
      save: (body, userId, isAdmin) =>
        ctx.library.savePalette(body, userId, isAdmin),
      remove: (id, userId, isAdmin) =>
        ctx.library.deletePalette(id, userId, isAdmin)
    }
  ]
  for (const route of structuredRoutes) {
    if (method === 'GET' && path === route.path) {
      const auth = await authenticate(req, res, ctx)
      if (!auth) return
      json(res, 200, await route.list())
      return
    }
    if (method === 'POST' && path === route.path) {
      const auth = await authenticate(req, res, ctx)
      if (!auth) return
      try {
        const body = (await readBody(req)) as Record<string, unknown>
        json(
          res,
          200,
          await route.save(body as never, auth.user.id, auth.user.role === 'admin')
        )
      } catch (error) {
        if (!sendLibraryError(res, error)) throw error
      }
      return
    }
    const removeMatch = new RegExp(`^${route.path}/([^/]+)$`).exec(path)
    if (method === 'DELETE' && removeMatch) {
      const auth = await authenticate(req, res, ctx)
      if (!auth) return
      try {
        await route.remove(
          decodeURIComponent(removeMatch[1]),
          auth.user.id,
          auth.user.role === 'admin'
        )
        json(res, 200, { ok: true })
      } catch (error) {
        if (!sendLibraryError(res, error)) throw error
      }
      return
    }
  }

  const workflowPackageMatch =
    /^\/api\/library\/workflows\/([^/]+)\/package$/.exec(path)
  if (method === 'GET' && workflowPackageMatch) {
    const auth = await authenticate(req, res, ctx)
    if (!auth) return
    const bytes = await ctx.library.workflowPackageBytes(
      decodeURIComponent(workflowPackageMatch[1])
    )
    if (!bytes) {
      fail(res, 404, '工作流不存在 / Workflow not found', 'not_found')
      return
    }
    res.writeHead(200, {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Length': bytes.length
    })
    res.end(bytes)
    return
  }

  if (method === 'GET' && path === '/api/library/workflows') {
    const auth = await authenticate(req, res, ctx)
    if (!auth) return
    json(res, 200, await ctx.library.listWorkflows())
    return
  }

  if (method === 'POST' && path === '/api/library/workflows') {
    const auth = await authenticate(req, res, ctx)
    if (!auth) return
    try {
      // 工作流包体不设大小上限（决策 4）：专用端点不限 body 大小
      const body = (await readBody(
        req,
        Number.POSITIVE_INFINITY
      )) as Record<string, unknown>
      if (typeof body.name !== 'string' || typeof body.packageData !== 'string') {
        fail(res, 400, '工作流参数无效 / Invalid workflow input', 'invalid_input')
        return
      }
      const raw = body.packageData.includes(',')
        ? body.packageData.slice(body.packageData.indexOf(',') + 1)
        : body.packageData
      const entry = await ctx.library.createWorkflow(
        {
          name: body.name,
          ...(typeof body.description === 'string'
            ? { description: body.description }
            : {}),
          packageBytes: Buffer.from(raw, 'base64'),
          ...(typeof body.thumbnailSvg === 'string'
            ? { thumbnailSvg: body.thumbnailSvg }
            : {})
        },
        auth.user.id
      )
      json(res, 200, entry)
    } catch (error) {
      if (!sendLibraryError(res, error)) throw error
    }
    return
  }

  const workflowEntryMatch = /^\/api\/library\/workflows\/([^/]+)$/.exec(path)
  if (method === 'PATCH' && workflowEntryMatch) {
    const auth = await authenticate(req, res, ctx)
    if (!auth) return
    try {
      const body = (await readBody(req)) as Record<string, unknown>
      json(
        res,
        200,
        await ctx.library.updateWorkflowMeta(
          decodeURIComponent(workflowEntryMatch[1]),
          {
            ...(typeof body.name === 'string' ? { name: body.name } : {}),
            ...(typeof body.description === 'string'
              ? { description: body.description }
              : {})
          },
          auth.user.id,
          auth.user.role === 'admin'
        )
      )
    } catch (error) {
      if (!sendLibraryError(res, error)) throw error
    }
    return
  }

  if (method === 'DELETE' && workflowEntryMatch) {
    const auth = await authenticate(req, res, ctx)
    if (!auth) return
    try {
      await ctx.library.deleteWorkflow(
        decodeURIComponent(workflowEntryMatch[1]),
        auth.user.id,
        auth.user.role === 'admin'
      )
      json(res, 200, { ok: true })
    } catch (error) {
      if (!sendLibraryError(res, error)) throw error
    }
    return
  }

  const libraryFileMatch = /^\/api\/library\/assets\/([^/]+)\/file$/.exec(path)
  if (method === 'GET' && libraryFileMatch) {
    const auth = await authenticate(req, res, ctx)
    if (!auth) return
    const found = await ctx.library.fileFor(
      decodeURIComponent(libraryFileMatch[1])
    )
    if (!found) {
      fail(res, 404, '资产不存在 / Asset not found', 'not_found')
      return
    }
    const mime =
      MIME[extname(found.asset.name).toLowerCase()] ?? 'application/octet-stream'
    await sendFileRange(req, res, found.file, mime)
    return
  }

  const libraryRestoreMatch = /^\/api\/library\/assets\/([^/]+)\/restore$/.exec(
    path
  )
  if (method === 'POST' && libraryRestoreMatch) {
    const auth = await authenticate(req, res, ctx)
    if (!auth) return
    try {
      json(
        res,
        200,
        await ctx.library.restore(
          decodeURIComponent(libraryRestoreMatch[1]),
          auth.user.id,
          auth.user.role === 'admin'
        )
      )
    } catch (error) {
      if (!sendLibraryError(res, error)) throw error
    }
    return
  }

  const libraryAssetMatch = /^\/api\/library\/assets\/([^/]+)$/.exec(path)
  if (libraryAssetMatch && (method === 'DELETE' || method === 'POST')) {
    const auth = await authenticate(req, res, ctx)
    if (!auth) return
    const assetId = decodeURIComponent(libraryAssetMatch[1])
    try {
      if (method === 'DELETE') {
        const counts = await ctx.projects.assetRefCounts()
        const refCount = counts.get(assetId) ?? 0
        if (refCount > 0) {
          fail(
            res,
            409,
            `资产被 ${refCount} 个画布节点引用 / Asset is used by ${refCount} canvas node(s)`,
            'asset_in_use'
          )
          return
        }
        await ctx.library.remove(
          assetId,
          auth.user.id,
          auth.user.role === 'admin'
        )
        json(res, 200, { ok: true })
      } else {
        json(
          res,
          200,
          await ctx.library.restore(
            assetId,
            auth.user.id,
            auth.user.role === 'admin'
          )
        )
      }
    } catch (error) {
      if (!sendLibraryError(res, error)) throw error
    }
    return
  }

  // 清单端点必须精确匹配在 assets/(.+) 之前，避免被资产路径吃掉。
  const assetManifestMatch =
    /^\/api\/projects\/([^/]+)\/assets-manifest$/.exec(path)
  if (method === 'GET' && assetManifestMatch) {
    const auth = await authenticate(req, res, ctx)
    if (!auth) return
    let projectId = ''
    try {
      projectId = decodeURIComponent(assetManifestMatch[1])
    } catch {
      fail(res, 400, '资产路径无效 / Invalid asset path', 'invalid_input')
      return
    }
    const visible = await ctx.projects.canViewProject(
      projectId,
      auth.user.id,
      auth.user.role === 'admin'
    )
    if (!visible) {
      fail(res, 404, '项目不存在 / Project not found', 'not_found')
      return
    }
    if (!ctx.projects.get(projectId)) {
      fail(res, 404, '项目不存在 / Project not found', 'not_found')
      return
    }
    json(res, 200, { assets: await ctx.projects.assetManifest(projectId) })
    return
  }

  const assetMatch = /^\/api\/projects\/([^/]+)\/assets\/(.+)$/.exec(path)
  if ((method === 'GET' || method === 'PUT') && assetMatch) {
    const auth = await authenticate(req, res, ctx)
    if (!auth) return
    let projectId = ''
    let rest = ''
    try {
      projectId = decodeURIComponent(assetMatch[1])
      rest = decodeURIComponent(assetMatch[2])
    } catch {
      fail(res, 400, '资产路径无效 / Invalid asset path', 'invalid_input')
      return
    }
    const relativePath = `assets/${rest}`

    if (method === 'GET') {
      const visible = await ctx.projects.canViewProject(
        projectId,
        auth.user.id,
        auth.user.role === 'admin'
      )
      if (!visible) {
        fail(res, 404, '项目不存在 / Project not found', 'not_found')
        return
      }
      await handleAsset(req, res, ctx, projectId, relativePath)
      return
    }

    // PUT：流式上传原始字节到同目录临时文件，计完字节后 rename 覆盖目标。
    if (!(await canWriteProject(ctx, res, projectId, auth.user))) return
    if (!isValidAssetRelativePath(relativePath)) {
      fail(res, 400, '资产路径无效 / Invalid asset path', 'invalid_input')
      return
    }
    const project = ctx.projects.get(projectId)
    if (!project) {
      fail(res, 404, '项目不存在 / Project not found', 'not_found')
      return
    }
    const root = resolve(project.path)
    const target = resolve(root, relativePath)
    if (!isInsidePath(root, target)) {
      fail(res, 400, '资产路径无效 / Invalid asset path', 'invalid_input')
      return
    }

    // 幂等跳过：目标已存在且与 Content-Length 同大小时排空 body 直接成功。
    const declaredRaw = req.headers['content-length']
    const declaredLength = declaredRaw ? Number(declaredRaw) : Number.NaN
    if (
      Number.isFinite(declaredLength) &&
      declaredLength >= 0 &&
      declaredLength <= MAX_PROJECT_ASSET_BYTES
    ) {
      let existing: Awaited<ReturnType<typeof fs.lstat>> | null = null
      try {
        existing = await fs.lstat(target)
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
      }
      if (existing?.isFile() && existing.size === declaredLength) {
        for await (const chunk of req) {
          void chunk
        }
        json(res, 200, { ok: true, skipped: true })
        return
      }
    }

    const parentDir = dirname(target)
    await fs.mkdir(parentDir, { recursive: true })
    let realRoot = ''
    let realParent = ''
    try {
      realRoot = await fs.realpath(root)
      realParent = await fs.realpath(parentDir)
    } catch {
      fail(res, 400, '资产路径无效 / Invalid asset path', 'invalid_input')
      return
    }
    const realTarget = resolve(realParent, basename(target))
    if (realTarget === realRoot || !isInsidePath(realRoot, realTarget)) {
      fail(res, 400, '资产路径无效 / Invalid asset path', 'invalid_input')
      return
    }

    // 目标本身是符号链接时先移除，避免 rename 跟随链接写到项目外。
    let targetStat: Awaited<ReturnType<typeof fs.lstat>> | null = null
    try {
      targetStat = await fs.lstat(target)
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
    }
    if (targetStat?.isSymbolicLink()) {
      await fs.unlink(target)
    } else if (targetStat && !targetStat.isFile()) {
      fail(res, 400, '资产路径无效 / Invalid asset path', 'invalid_input')
      return
    }

    const tmpFile = join(parentDir, `.upload-${randomUUID()}.tmp`)
    let received = 0
    const counter = new Transform({
      transform(chunk, _encoding, callback) {
        const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
        received += buffer.length
        if (received > MAX_PROJECT_ASSET_BYTES) {
          callback(new Error('payload_too_large'))
          return
        }
        callback(null, buffer)
      }
    })
    try {
      await pipeline(req, counter, createWriteStream(tmpFile))
    } catch (error) {
      await fs.rm(tmpFile, { force: true }).catch(() => undefined)
      if (
        received > MAX_PROJECT_ASSET_BYTES ||
        (error instanceof Error && error.message === 'payload_too_large')
      ) {
        fail(
          res,
          413,
          '资产超过 500 MB / Asset exceeds 500 MB',
          'payload_too_large'
        )
        return
      }
      throw error
    }
    try {
      await fs.rename(tmpFile, target)
    } catch {
      await fs.rm(target, { force: true }).catch(() => undefined)
      try {
        await fs.rename(tmpFile, target)
      } catch {
        // Windows 跨卷/透明加密策略可能禁止 .tmp → .txt rename，回退复制后清理临时文件
        await fs.copyFile(tmpFile, target)
        await fs.rm(tmpFile, { force: true }).catch(() => undefined)
      }
    }
    await ctx.audit
      .append({
        userId: auth.user.id,
        action: 'project.asset_upload',
        projectId,
        target: relativePath
      })
      .catch(() => undefined)
    json(res, 200, { ok: true })
    return
  }

  const projectMatch = /^\/api\/projects\/([^/]+)$/.exec(path)
  if (method === 'GET' && projectMatch) {
    const auth = await authenticate(req, res, ctx)
    if (!auth) return
    const projectId = decodeURIComponent(projectMatch[1])
    const isAdmin = auth.user.role === 'admin'
    const visible = await ctx.projects.canViewProject(
      projectId,
      auth.user.id,
      isAdmin
    )
    if (!visible) {
      fail(res, 404, '项目不存在 / Project not found', 'not_found')
      return
    }
    const project = ctx.projects.get(projectId)
    if (!project) {
      fail(res, 404, '项目不存在 / Project not found', 'not_found')
      return
    }
    const role = await ctx.projects.roleFor(projectId, auth.user.id, isAdmin)
    const canvasId = url.searchParams.get('canvasId') ?? undefined
    const snapshot = await ctx.projects.snapshot(projectId, canvasId, role)
    if (!snapshot) {
      fail(res, 404, '项目没有可用画布 / Project has no canvas', 'not_found')
      return
    }
    json(res, 200, snapshot)
    return
  }

  const leaseMatch = /^\/api\/projects\/([^/]+)\/lease(?:\/(renew|release))?$/.exec(path)
  if (leaseMatch && (method === 'GET' || method === 'POST')) {
    const auth = await authenticate(req, res, ctx)
    if (!auth) return
    const projectId = decodeURIComponent(leaseMatch[1])
    const isAdmin = auth.user.role === 'admin'
    const role = await ctx.projects.roleFor(projectId, auth.user.id, isAdmin)
    if (method === 'GET') {
      const lease = ctx.leases.status(projectId)
      const leaseUser = lease ? await ctx.users.findById(lease.userId) : null
      json(res, 200, {
        lease: lease ? leasePayload(lease, leaseUser?.name) : null
      })
      return
    }
    if (!canEdit(role)) {
      fail(res, 403, '没有编辑权限 / Edit permission required', 'forbidden')
      return
    }
    const action = leaseMatch[2]
    try {
      if (action === 'renew') {
        const lease = leasePayload(
          ctx.leases.renew(projectId, auth.user.id),
          auth.user.name
        )
        ctx.broadcastProject?.(projectId, { type: 'lease_updated', lease })
        json(res, 200, { lease })
      } else if (action === 'release') {
        // 管理员可强制释放他人租约（解卡），并记录审计
        const released = isAdmin
          ? ctx.leases.forceRelease(projectId)
          : (ctx.leases.release(projectId, auth.user.id), null)
        if (isAdmin && released && released.userId !== auth.user.id) {
          await ctx.audit
            .append({
              userId: auth.user.id,
              action: 'project.lease_force_release',
              projectId,
              target: released.userId
            })
            .catch(() => undefined)
        }
        ctx.broadcastProject?.(projectId, {
          type: 'lease_updated',
          lease: null
        })
        json(res, 200, { ok: true })
      } else {
        const lease = leasePayload(
          ctx.leases.acquire(projectId, auth.user.id),
          auth.user.name
        )
        ctx.broadcastProject?.(projectId, { type: 'lease_updated', lease })
        json(res, 200, { lease })
      }
    } catch (error) {
      if (!sendLeaseError(res, error)) throw error
    }
    return
  }

  const commentsMatch = /^\/api\/projects\/([^/]+)\/comments$/.exec(path)
  if (commentsMatch && (method === 'GET' || method === 'POST')) {
    const auth = await authenticate(req, res, ctx)
    if (!auth) return
    const projectId = decodeURIComponent(commentsMatch[1])
    const isAdmin = auth.user.role === 'admin'
    if (
      !(await ctx.projects.canViewProject(projectId, auth.user.id, isAdmin))
    ) {
      fail(res, 404, '项目不存在 / Project not found', 'not_found')
      return
    }
    if (method === 'GET') {
      json(res, 200, await ctx.collab.comments(projectId))
      return
    }
    try {
      const body = (await readBody(req)) as Record<string, unknown>
      const team = await ctx.projects.getTeam(projectId)
      const memberIds = new Set<string>(
        (team?.members ?? []).map((member) => member.userId)
      )
      if (team?.ownerId) memberIds.add(team.ownerId)
      if (team?.visibility === 'team') {
        const users = await ctx.users.list()
        for (const user of users) {
          if (user.status === 'active') memberIds.add(user.id)
        }
      }
      const requestedMentions = Array.isArray(body.mentions)
        ? (body.mentions as string[])
        : []
      const mentions = requestedMentions.filter((id) => memberIds.has(id))
      const comment = await ctx.collab.addComment(projectId, auth.user.id, {
        body: typeof body.body === 'string' ? body.body : '',
        mentions,
        canvasId: typeof body.canvasId === 'string' ? body.canvasId : undefined,
        nodeId: typeof body.nodeId === 'string' ? body.nodeId : undefined,
        timecode: typeof body.timecode === 'number' ? body.timecode : undefined,
        anchorType:
          body.anchorType === 'nodes' || body.anchorType === 'area'
            ? body.anchorType
            : undefined,
        nodeIds: Array.isArray(body.nodeIds)
          ? (body.nodeIds as string[])
          : undefined,
        region:
          body.region && typeof body.region === 'object'
            ? (body.region as {
                x: number
                y: number
                width: number
                height: number
              })
            : undefined,
        parentId:
          typeof body.parentId === 'string' ? body.parentId : undefined
      })
      const mentioned = new Set(comment.mentions)
      const notified = new Set<string>()
      for (const userId of mentioned) {
        if (userId === auth.user.id) continue
        const notification = await ctx.collab.notify(userId, {
          kind: 'mention',
          titleKey: 'notification.mentionTitle',
          body: comment.body,
          projectId,
          commentId: comment.id,
          canvasId: comment.canvasId
        })
        ctx.notifications.publish(userId, notification)
        notified.add(userId)
      }
      const parent = comment.parentId
        ? await ctx.collab.getComment(projectId, comment.parentId)
        : null
      if (
        parent &&
        parent.authorId !== auth.user.id &&
        !notified.has(parent.authorId)
      ) {
        const notification = await ctx.collab.notify(parent.authorId, {
          kind: 'comment',
          titleKey: 'notification.replyTitle',
          body: comment.body,
          projectId,
          commentId: comment.id,
          canvasId: comment.canvasId
        })
        ctx.notifications.publish(parent.authorId, notification)
        notified.add(parent.authorId)
      }
      if (
        team?.ownerId &&
        team.ownerId !== auth.user.id &&
        !mentioned.has(team.ownerId) &&
        !notified.has(team.ownerId)
      ) {
        const notification = await ctx.collab.notify(team.ownerId, {
          kind: 'comment',
          titleKey: 'notification.commentTitle',
          body: comment.body,
          projectId,
          commentId: comment.id,
          canvasId: comment.canvasId
        })
        ctx.notifications.publish(team.ownerId, notification)
      }
      ctx.broadcastProject?.(projectId, {
        type: 'comment-created',
        comment
      })
      json(res, 200, comment)
    } catch (error) {
      if (!sendCollabError(res, error)) throw error
    }
    return
  }

  const commentMatch =
    /^\/api\/projects\/([^/]+)\/comments\/([^/]+)$/.exec(path)
  if (commentMatch && method === 'PATCH') {
    const auth = await authenticate(req, res, ctx)
    if (!auth) return
    const projectId = decodeURIComponent(commentMatch[1])
    const commentId = decodeURIComponent(commentMatch[2])
    const isAdmin = auth.user.role === 'admin'
    const comment = await ctx.collab.getComment(projectId, commentId)
    if (!comment) {
      fail(res, 404, '评论不存在 / Comment not found', 'not_found')
      return
    }
    const role = await ctx.projects.roleFor(projectId, auth.user.id, isAdmin)
    try {
      const body = (await readBody(req)) as Record<string, unknown>
      const hasBody = typeof body.body === 'string'
      const hasResolved = typeof body.resolved === 'boolean'
      if (!hasBody && !hasResolved) {
        fail(res, 400, '没有可更新的评论字段 / No comment field', 'invalid_input')
        return
      }
      if (hasBody && comment.authorId !== auth.user.id && !isAdmin) {
        fail(res, 403, '没有权限编辑该评论 / Comment edit denied', 'forbidden')
        return
      }
      if (hasResolved && comment.authorId !== auth.user.id && !canEdit(role)) {
        fail(res, 403, '没有权限处理该评论 / Comment permission denied', 'forbidden')
        return
      }

      let latest = comment
      if (hasBody) {
        const team = await ctx.projects.getTeam(projectId)
        const memberIds = new Set<string>(
          (team?.members ?? []).map((member) => member.userId)
        )
        if (team?.ownerId) memberIds.add(team.ownerId)
        if (team?.visibility === 'team') {
          const users = await ctx.users.list()
          for (const user of users) {
            if (user.status === 'active') memberIds.add(user.id)
          }
        }
        const mentions = Array.isArray(body.mentions)
          ? (body.mentions as string[]).filter((id) => memberIds.has(id))
          : undefined
        latest = await ctx.collab.updateComment(projectId, commentId, {
          body: body.body as string,
          ...(mentions ? { mentions } : {})
        })
        ctx.broadcastProject?.(projectId, {
          type: 'comment-updated',
          comment: latest
        })
      }
      if (hasResolved) {
        latest = await ctx.collab.resolveComment(
          projectId,
          commentId,
          body.resolved === true
        )
        ctx.broadcastProject?.(projectId, {
          type: 'comment-resolved',
          comment: latest
        })
      }
      json(res, 200, latest)
    } catch (error) {
      if (!sendCollabError(res, error)) throw error
    }
    return
  }

  if (commentMatch && method === 'DELETE') {
    const auth = await authenticate(req, res, ctx)
    if (!auth) return
    const projectId = decodeURIComponent(commentMatch[1])
    const commentId = decodeURIComponent(commentMatch[2])
    const isAdmin = auth.user.role === 'admin'
    const comment = await ctx.collab.getComment(projectId, commentId)
    if (!comment) {
      fail(res, 404, '评论不存在 / Comment not found', 'not_found')
      return
    }
    if (comment.authorId !== auth.user.id && !isAdmin) {
      fail(res, 403, '没有权限删除该评论 / Comment delete denied', 'forbidden')
      return
    }
    try {
      const commentIds = await ctx.collab.deleteComment(projectId, commentId)
      ctx.broadcastProject?.(projectId, {
        type: 'comment-deleted',
        projectId,
        commentIds
      })
      json(res, 200, { ok: true })
    } catch (error) {
      if (!sendCollabError(res, error)) throw error
    }
    return
  }

  const accessRequestMatch = /^\/api\/projects\/([^/]+)\/request-access$/.exec(path)
  if (method === 'POST' && accessRequestMatch) {
    const auth = await authenticate(req, res, ctx)
    if (!auth) return
    const projectId = decodeURIComponent(accessRequestMatch[1])
    const project = ctx.projects.get(projectId)
    if (!project) {
      fail(res, 404, '项目不存在 / Project not found', 'not_found')
      return
    }
    const isAdmin = auth.user.role === 'admin'
    const visible = await ctx.projects.canViewProject(
      projectId,
      auth.user.id,
      isAdmin
    )
    if (!visible) {
      fail(res, 404, '项目不存在 / Project not found', 'not_found')
      return
    }
    const role = await ctx.projects.roleFor(projectId, auth.user.id, isAdmin)
    if (canEdit(role)) {
      json(res, 200, { ok: true, requested: false, editable: true })
      return
    }
    const team = await ctx.projects.getTeam(projectId)
    if (!team?.ownerId || team.ownerId === auth.user.id) {
      json(res, 200, { ok: true, requested: false, editable: false })
      return
    }
    const latest = await ctx.accessRequests.latestFor(projectId, auth.user.id)
    if (latest?.status === 'pending') {
      json(res, 200, { ok: true, requested: false, pending: true })
      return
    }
    if (
      latest?.status === 'denied' &&
      Date.now() - Date.parse(latest.updatedAt) < ACCESS_DENIED_COOLDOWN_MS
    ) {
      json(res, 200, { ok: true, requested: false, denied: true })
      return
    }
    await ctx.accessRequests.createPending({
      projectId,
      userId: auth.user.id,
      ownerId: team.ownerId
    })
    const notification = await ctx.collab.notify(team.ownerId, {
      kind: 'system',
      titleKey: 'notification.accessRequestedTitle',
      titleParams: { project: project.name },
      bodyKey: 'notification.accessRequestedBody',
      bodyParams: { user: auth.user.name, project: project.name },
      projectId,
      actorId: auth.user.id
    })
    ctx.notifications.publish(team.ownerId, notification)
    await ctx.audit
      .append({
        userId: auth.user.id,
        action: 'project.access_request',
        projectId,
        target: team.ownerId
      })
      .catch(() => undefined)
    json(res, 200, { ok: true, requested: true })
    return
  }

  const accessResolveMatch =
    /^\/api\/projects\/([^/]+)\/access-requests\/resolve$/.exec(path)
  if (method === 'POST' && accessResolveMatch) {
    const auth = await authenticate(req, res, ctx)
    if (!auth) return
    const projectId = decodeURIComponent(accessResolveMatch[1])
    const project = ctx.projects.get(projectId)
    if (!project) {
      fail(res, 404, '项目不存在 / Project not found', 'not_found')
      return
    }
    const isAdmin = auth.user.role === 'admin'
    const role = await ctx.projects.roleFor(projectId, auth.user.id, isAdmin)
    if (role !== 'owner') {
      fail(res, 403, '需要项目所有者权限 / Owner required', 'forbidden')
      return
    }
    const body = (await readBody(req)) as Record<string, unknown>
    const targetUserId = typeof body.userId === 'string' ? body.userId : ''
    const decision = body.decision === 'approve' ? 'approve' : body.decision === 'deny' ? 'deny' : null
    if (!targetUserId || !decision) {
      fail(res, 400, '参数无效 / Invalid input', 'invalid_input')
      return
    }
    const latest = await ctx.accessRequests.latestFor(projectId, targetUserId)
    if (!latest || latest.status !== 'pending') {
      fail(res, 404, '申请不存在或已处理 / Request not found', 'not_found')
      return
    }
    if (decision === 'approve') {
      const team = await ctx.projects.getTeam(projectId)
      if (!team) {
        fail(res, 404, '项目不存在 / Project not found', 'not_found')
        return
      }
      const members = team.members.some((member) => member.userId === targetUserId)
        ? team.members.map((member) =>
            member.userId === targetUserId ? { ...member, role: 'editor' as const } : member
          )
        : [...team.members, { userId: targetUserId, role: 'editor' as const }]
      const saved = await ctx.projects.setTeam(
        projectId,
        { ...team, members },
        auth.user.id,
        isAdmin
      )
      ctx.broadcastProject?.(projectId, {
        type: 'team_updated',
        team: saved,
        actorName: auth.user.name
      })
    }
    await ctx.accessRequests.setStatus(
      projectId,
      targetUserId,
      decision === 'approve' ? 'approved' : 'denied'
    )
    const applicantNotification = await ctx.collab.notify(targetUserId, {
      kind: 'system',
      titleKey:
        decision === 'approve'
          ? 'notification.accessGrantedTitle'
          : 'notification.accessDeniedTitle',
      titleParams: { project: project.name },
      bodyKey:
        decision === 'approve'
          ? 'notification.accessGrantedBody'
          : 'notification.accessDeniedBody',
      bodyParams: { project: project.name },
      projectId,
      actorId: auth.user.id
    })
    ctx.notifications.publish(targetUserId, applicantNotification)
    await ctx.audit
      .append({
        userId: auth.user.id,
        action: 'project.access_resolve',
        projectId,
        target: targetUserId,
        detail: decision
      })
      .catch(() => undefined)
    json(res, 200, { ok: true, status: decision === 'approve' ? 'approved' : 'denied' })
    return
  }

  const accessListMatch = /^\/api\/projects\/([^/]+)\/access-requests$/.exec(path)
  if (method === 'GET' && accessListMatch) {
    const auth = await authenticate(req, res, ctx)
    if (!auth) return
    const projectId = decodeURIComponent(accessListMatch[1])
    const isAdmin = auth.user.role === 'admin'
    const visible = await ctx.projects.canViewProject(
      projectId,
      auth.user.id,
      isAdmin
    )
    if (!visible) {
      fail(res, 404, '项目不存在 / Project not found', 'not_found')
      return
    }
    const role = await ctx.projects.roleFor(projectId, auth.user.id, isAdmin)
    const records = await ctx.accessRequests.listForProject(projectId, {
      userId: auth.user.id,
      all: role === 'owner'
    })
    json(res, 200, records)
    return
  }

  // 远程画布管理（新建/重命名/删除）：与本地语义一致，均走编辑租约校验
  const canvasesMatch = /^\/api\/projects\/([^/]+)\/canvases$/.exec(path)
  if (method === 'POST' && canvasesMatch) {
    const auth = await authenticate(req, res, ctx)
    if (!auth) return
    const projectId = decodeURIComponent(canvasesMatch[1])
    if (!(await canWriteProject(ctx, res, projectId, auth.user))) return
    const body = (await readBody(req)) as Record<string, unknown>
    const name = typeof body.name === 'string' ? body.name : undefined
    try {
      const snap = await ctx.projects.createCanvas(
        projectId,
        name,
        auth.user.id,
        auth.user.role === 'admin'
      )
      await ctx.audit
        .append({
          userId: auth.user.id,
          action: 'project.canvas_create',
          projectId,
          target: snap.canvas.id
        })
        .catch(() => undefined)
      json(res, 200, snap)
    } catch (error) {
      if (!sendProjectError(res, error)) throw error
    }
    return
  }

  const canvasRenameMatch =
    /^\/api\/projects\/([^/]+)\/canvases\/rename$/.exec(path)
  if (method === 'POST' && canvasRenameMatch) {
    const auth = await authenticate(req, res, ctx)
    if (!auth) return
    const projectId = decodeURIComponent(canvasRenameMatch[1])
    if (!(await canWriteProject(ctx, res, projectId, auth.user))) return
    const body = (await readBody(req)) as Record<string, unknown>
    const canvasId = typeof body.canvasId === 'string' ? body.canvasId : ''
    const name = typeof body.name === 'string' ? body.name : ''
    try {
      const meta = await ctx.projects.renameCanvas(
        projectId,
        canvasId,
        name,
        auth.user.id,
        auth.user.role === 'admin'
      )
      json(res, 200, meta)
    } catch (error) {
      if (!sendProjectError(res, error)) throw error
    }
    return
  }

  const canvasDeleteMatch =
    /^\/api\/projects\/([^/]+)\/canvases\/delete$/.exec(path)
  if (method === 'POST' && canvasDeleteMatch) {
    const auth = await authenticate(req, res, ctx)
    if (!auth) return
    const projectId = decodeURIComponent(canvasDeleteMatch[1])
    if (!(await canWriteProject(ctx, res, projectId, auth.user))) return
    const body = (await readBody(req)) as Record<string, unknown>
    const canvasId = typeof body.canvasId === 'string' ? body.canvasId : ''
    try {
      const snap = await ctx.projects.deleteCanvas(
        projectId,
        canvasId,
        auth.user.id,
        auth.user.role === 'admin'
      )
      await ctx.audit
        .append({
          userId: auth.user.id,
          action: 'project.canvas_delete',
          projectId,
          target: canvasId
        })
        .catch(() => undefined)
      json(res, 200, snap)
    } catch (error) {
      if (!sendProjectError(res, error)) throw error
    }
    return
  }

  if (method === 'GET' && path === '/api/notifications') {
    const auth = await authenticate(req, res, ctx)
    if (!auth) return
    json(res, 200, await ctx.collab.notificationsFor(auth.user.id))
    return
  }

  if (method === 'POST' && path === '/api/notifications/read') {
    const auth = await authenticate(req, res, ctx)
    if (!auth) return
    const body = (await readBody(req)) as Record<string, unknown>
    await ctx.collab.markRead(
      auth.user.id,
      Array.isArray(body.ids) ? (body.ids as string[]) : undefined
    )
    json(res, 200, { ok: true })
    return
  }

  if (method === 'GET' && path === '/api/admin/audit') {
    const auth = await authenticate(req, res, ctx)
    if (!auth) return
    if (auth.user.role !== 'admin') {
      fail(res, 403, '需要管理员权限 / Admin required', 'forbidden')
      return
    }
    const limit = Number(url.searchParams.get('limit') ?? 200)
    json(res, 200, await ctx.audit.list({ limit }))
    return
  }

  if (method === 'GET' && path === '/api/audit/me') {
    const auth = await authenticate(req, res, ctx)
    if (!auth) return
    json(
      res,
      200,
      await ctx.audit.list({ userId: auth.user.id, limit: 200 })
    )
    return
  }

  const docMatch =
    /^\/api\/projects\/([^/]+)\/docs\/(timelines|stages|study)\/([^/]+)$/.exec(
      path
    )
  if (docMatch && (method === 'GET' || method === 'PUT' || method === 'DELETE')) {
    const auth = await authenticate(req, res, ctx)
    if (!auth) return
    const projectId = decodeURIComponent(docMatch[1])
    const kind = docMatch[2] as ProjectDocKind
    const docId = decodeURIComponent(docMatch[3])
    const isAdmin = auth.user.role === 'admin'

    if (method === 'GET') {
      const visible = await ctx.projects.canViewProject(
        projectId,
        auth.user.id,
        isAdmin
      )
      if (!visible) {
        fail(res, 404, '项目不存在 / Project not found', 'not_found')
        return
      }
      const doc = await ctx.projects.loadDoc(projectId, kind, docId)
      json(res, 200, { doc })
      return
    }

    if (!(await canWriteProject(ctx, res, projectId, auth.user))) return

    if (method === 'DELETE') {
      try {
        const deleted = await ctx.projects.deleteDoc(projectId, kind, docId)
        if (!deleted) {
          fail(res, 404, '文档不存在 / Document not found', 'not_found')
          return
        }
        await ctx.audit
          .append({
            userId: auth.user.id,
            action: 'project.doc_delete',
            projectId,
            target: `${kind}/${docId}`
          })
          .catch(() => undefined)
        json(res, 200, { ok: true })
      } catch (error) {
        if (!sendProjectError(res, error)) throw error
      }
      return
    }

    const body = (await readBody(req)) as Record<string, unknown>
    if (body.doc === undefined || body.doc === null) {
      fail(res, 400, '缺少文档数据 / Missing document', 'invalid_input')
      return
    }
    try {
      await ctx.projects.saveDoc(
        projectId,
        kind,
        docId,
        body.doc,
        auth.user.id,
        isAdmin
      )
      await ctx.audit
        .append({
          userId: auth.user.id,
          action: 'project.doc_save',
          projectId,
          target: `${kind}/${docId}`
        })
        .catch(() => undefined)
      json(res, 200, { ok: true })
    } catch (error) {
      if (!sendProjectError(res, error)) throw error
    }
    return
  }

  const canvasMatch = /^\/api\/projects\/([^/]+)\/canvas$/.exec(path)
  if (method === 'PUT' && canvasMatch) {
    const auth = await authenticate(req, res, ctx)
    if (!auth) return
    const projectId = decodeURIComponent(canvasMatch[1])
    if (!(await canWriteProject(ctx, res, projectId, auth.user))) return
    const body = (await readBody(req)) as Record<string, unknown>
    if (!body.canvas || typeof body.canvas !== 'object') {
      fail(res, 400, '缺少画布数据 / Missing canvas', 'invalid_input')
      return
    }
    try {
      const result = await ctx.projects.saveCanvas(
        projectId,
        body.canvas as never,
        typeof body.baseHash === 'string' ? body.baseHash : undefined,
        auth.user.id,
        auth.user.role === 'admin'
      )
      await ctx.audit
        .append({
          userId: auth.user.id,
          action: 'project.canvas_save',
          projectId
        })
        .catch(() => undefined)
      json(res, 200, result)
    } catch (error) {
      if (!sendProjectError(res, error)) throw error
    }
    return
  }

  const coverCandidatesMatch =
    /^\/api\/projects\/([^/]+)\/cover-candidates$/.exec(path)
  if (method === 'GET' && coverCandidatesMatch) {
    const auth = await authenticate(req, res, ctx)
    if (!auth) return
    const projectId = decodeURIComponent(coverCandidatesMatch[1])
    if (
      !(await ctx.projects.canViewProject(
        projectId,
        auth.user.id,
        auth.user.role === 'admin'
      ))
    ) {
      fail(res, 404, '项目不存在 / Project not found', 'not_found')
      return
    }
    json(res, 200, {
      candidates: await ctx.projects.coverCandidates(projectId)
    })
    return
  }

  const coverMatch = /^\/api\/projects\/([^/]+)\/cover$/.exec(path)
  if (
    coverMatch &&
    (method === 'GET' || method === 'PUT' || method === 'DELETE')
  ) {
    const auth = await authenticate(req, res, ctx)
    if (!auth) return
    const projectId = decodeURIComponent(coverMatch[1])
    const isAdmin = auth.user.role === 'admin'
    if (
      !(await ctx.projects.canViewProject(projectId, auth.user.id, isAdmin))
    ) {
      fail(res, 404, '项目不存在 / Project not found', 'not_found')
      return
    }

    if (method === 'GET') {
      const bytes = await ctx.projects.readCover(projectId)
      if (!bytes) {
        fail(res, 404, '项目封面不存在 / Project cover not found', 'not_found')
        return
      }
      res.writeHead(200, {
        'Content-Type': 'image/png',
        'Cache-Control': 'private, max-age=3600',
        'Content-Length': String(bytes.length)
      })
      res.end(bytes)
      return
    }

    const role = await ctx.projects.roleFor(projectId, auth.user.id, isAdmin)
    if (!canEdit(role)) {
      fail(res, 403, '没有权限修改封面 / Cover forbidden', 'forbidden')
      return
    }

    try {
      if (method === 'PUT') {
        const body = (await readBody(req, 2.5 * 1024 * 1024)) as Record<
          string,
          unknown
        >
        if (typeof body.data !== 'string') {
          fail(res, 400, '封面数据无效 / Invalid cover', 'invalid_input')
          return
        }
        const bytes = Buffer.from(body.data, 'base64')
        if (
          bytes.length === 0 ||
          bytes.length > 1.5 * 1024 * 1024 ||
          !isPngCover(bytes)
        ) {
          fail(res, 400, '封面必须是 PNG / Cover must be PNG', 'invalid_cover')
          return
        }
        const cover = await ctx.projects.setCover(projectId, bytes)
        ctx.broadcastProject?.(projectId, {
          type: 'project_cover_updated',
          projectId,
          cover
        })
        await ctx.audit
          .append({
            userId: auth.user.id,
            action: 'project.cover_update',
            projectId
          })
          .catch(() => undefined)
        json(res, 200, { cover })
        return
      }

      await ctx.projects.removeCover(projectId)
      ctx.broadcastProject?.(projectId, {
        type: 'project_cover_updated',
        projectId,
        cover: null
      })
      await ctx.audit
        .append({
          userId: auth.user.id,
          action: 'project.cover_remove',
          projectId
        })
        .catch(() => undefined)
      json(res, 200, { ok: true })
    } catch (error) {
      if (!sendProjectError(res, error)) throw error
    }
    return
  }

  const deleteMatch = /^\/api\/projects\/([^/]+)\/delete$/.exec(path)
  if (method === 'POST' && deleteMatch) {
    const auth = await authenticate(req, res, ctx)
    if (!auth) return
    try {
      const projectId = decodeURIComponent(deleteMatch[1])
      await ctx.projects.deleteProject(
        projectId,
        auth.user.id,
        auth.user.role === 'admin'
      )
      ctx.broadcastProject?.(projectId, {
        type: 'project_deleted',
        projectId
      })
      await ctx.audit
        .append({
          userId: auth.user.id,
          action: 'project.delete',
          projectId
        })
        .catch(() => undefined)
      json(res, 200, { ok: true })
    } catch (error) {
      if (!sendProjectError(res, error)) throw error
    }
    return
  }

  const renameMatch = /^\/api\/projects\/([^/]+)\/rename$/.exec(path)
  if (method === 'POST' && renameMatch) {
    const auth = await authenticate(req, res, ctx)
    if (!auth) return
    const projectId = decodeURIComponent(renameMatch[1])
    const body = (await readBody(req)) as Record<string, unknown>
    try {
      const project = await ctx.projects.renameProject(
        projectId,
        typeof body.name === 'string' ? body.name : '',
        auth.user.id,
        auth.user.role === 'admin'
      )
      ctx.broadcastProject?.(projectId, {
        type: 'project_renamed',
        projectId,
        name: project.name
      })
      await ctx.audit
        .append({
          userId: auth.user.id,
          action: 'project.rename',
          projectId,
          detail: project.name
        })
        .catch(() => undefined)
      json(res, 200, { ok: true, name: project.name })
    } catch (error) {
      if (!sendProjectError(res, error)) throw error
    }
    return
  }

  const transferMatch = /^\/api\/projects\/([^/]+)\/transfer$/.exec(path)
  if (method === 'POST' && transferMatch) {
    const auth = await authenticate(req, res, ctx)
    if (!auth) return
    const projectId = decodeURIComponent(transferMatch[1])
    const isAdmin = auth.user.role === 'admin'
    if (
      !(await ctx.projects.canViewProject(projectId, auth.user.id, isAdmin))
    ) {
      fail(res, 404, '项目不存在 / Project not found', 'not_found')
      return
    }
    const role = await ctx.projects.roleFor(projectId, auth.user.id, isAdmin)
    if (role !== 'owner') {
      fail(res, 403, '需要项目所有者权限 / Owner required', 'forbidden')
      return
    }
    const body = (await readBody(req)) as Record<string, unknown>
    const targetUserId =
      typeof body.targetUserId === 'string' ? body.targetUserId : ''
    const previousOwnerRole: 'editor' | 'manager' =
      body.previousOwnerRole === 'manager' ? 'manager' : 'editor'
    if (!targetUserId) {
      fail(res, 400, '目标用户无效 / Invalid target user', 'invalid_input')
      return
    }
    const target = await ctx.users.findById(targetUserId)
    if (!target) {
      fail(res, 404, '用户不存在 / User not found', 'not_found')
      return
    }
    if (target.status !== 'active') {
      fail(res, 400, '目标用户已禁用 / Target user disabled', 'invalid_input')
      return
    }
    const current = await ctx.projects.getTeam(projectId)
    try {
      const saved = await ctx.projects.transferProject(
        projectId,
        targetUserId,
        previousOwnerRole,
        auth.user.id,
        isAdmin
      )
      const released = ctx.leases.forceRelease(projectId)
      ctx.broadcastProject?.(projectId, {
        type: 'team_updated',
        team: saved,
        actorName: auth.user.name
      })
      if (released) {
        ctx.broadcastProject?.(projectId, {
          type: 'lease_updated',
          lease: null
        })
      }
      await ctx.audit
        .append({
          userId: auth.user.id,
          action: 'project.transfer',
          projectId,
          target: targetUserId,
          detail: `${current?.ownerId ?? ''}->${targetUserId}`
        })
        .catch(() => undefined)
      json(res, 200, saved)
    } catch (error) {
      if (!sendProjectError(res, error)) throw error
    }
    return
  }

  const teamMatch = /^\/api\/projects\/([^/]+)\/team$/.exec(path)
  if (teamMatch && (method === 'GET' || method === 'PUT')) {
    const auth = await authenticate(req, res, ctx)
    if (!auth) return
    const projectId = decodeURIComponent(teamMatch[1])
    const isAdmin = auth.user.role === 'admin'
    if (
      !(await ctx.projects.canViewProject(projectId, auth.user.id, isAdmin))
    ) {
      fail(res, 404, '项目不存在 / Project not found', 'not_found')
      return
    }
    if (method === 'GET') {
      json(res, 200, await ctx.projects.getTeam(projectId))
      return
    }
    const role = await ctx.projects.roleFor(projectId, auth.user.id, isAdmin)
    if (!canManageTeam(role)) {
      fail(res, 403, '需要项目所有者权限 / Owner required', 'forbidden')
      return
    }
    const body = (await readBody(req)) as Record<string, unknown>
    try {
      const previous = await ctx.projects.getTeam(projectId)
      const supportsProjectManager = String(
        req.headers['x-cinelab-client-features'] ?? ''
      )
        .split(',')
        .map((item) => item.trim())
        .includes(CLIENT_FEATURE_PROJECT_MANAGER)
      const managerIds = (members: unknown): Set<string> => {
        if (!Array.isArray(members)) return new Set()
        return new Set(
          members
            .filter(
              (member): member is { userId: string; role: string } =>
                !!member &&
                typeof member === 'object' &&
                (member as { role?: unknown }).role === 'manager' &&
                typeof (member as { userId?: unknown }).userId === 'string'
            )
            .map((member) => member.userId)
        )
      }
      const previousManagers = new Set(
        (previous?.members ?? [])
          .filter((member) => member.role === 'manager')
          .map((member) => member.userId)
      )
      const nextManagers = managerIds(body.members)
      const managersChanged =
        previousManagers.size !== nextManagers.size ||
        [...nextManagers].some((memberId) => !previousManagers.has(memberId))
      if (!supportsProjectManager && managersChanged) {
        fail(
          res,
          426,
          '客户端版本过低，请升级后管理项目成员 / Client update required',
          'client_outdated'
        )
        return
      }
      const saved = await ctx.projects.setTeam(
        projectId,
        body as never,
        auth.user.id,
        isAdmin
      )
      ctx.broadcastProject?.(projectId, {
        type: 'team_updated',
        team: saved,
        actorName: auth.user.name
      })
      const nextMembers = new Set(
        saved.members.map((member) => member.userId)
      )
      for (const member of previous?.members ?? []) {
        if (!nextMembers.has(member.userId)) {
          ctx.broadcastProject?.(projectId, {
            type: 'member_removed',
            projectId,
            userId: member.userId
          })
        }
      }
      await ctx.audit
        .append({
          userId: auth.user.id,
          action: 'project.team_update',
          projectId
        })
        .catch(() => undefined)
      json(res, 200, saved)
    } catch (error) {
      if (!sendProjectError(res, error)) throw error
    }
    return
  }

  if (method === 'GET' && path === '/api/admin/projects') {
    const auth = await requireAdmin(req, res, ctx)
    if (!auth) return
    json(res, 200, { projects: await adminProjectRows(ctx) })
    return
  }

  const adminProjectMatch = /^\/api\/admin\/projects\/([^/]+)$/.exec(path)
  if (method === 'GET' && adminProjectMatch) {
    const auth = await requireAdmin(req, res, ctx)
    if (!auth) return
    const projectId = decodeURIComponent(adminProjectMatch[1])
    const project = ctx.projects.get(projectId)
    if (!project) {
      fail(res, 404, '项目不存在 / Project not found', 'not_found')
      return
    }
    const lease = ctx.leases.status(projectId)
    const leaseUser = lease ? await ctx.users.findById(lease.userId) : null
    json(res, 200, {
      project: {
        ...ctx.projects.toServerProject(project, 'viewer'),
        bytes: await pathSize(project.path)
      },
      meta: project.meta,
      team: await ctx.projects.getTeam(projectId),
      lease: lease ? leasePayload(lease, leaseUser?.name) : null
    })
    return
  }

  if (method === 'GET' && path === '/api/admin/trash') {
    const auth = await requireAdmin(req, res, ctx)
    if (!auth) return
    json(res, 200, { items: await ctx.projects.listTrash() })
    return
  }

  if (method === 'POST' && path === '/api/admin/trash/restore') {
    const auth = await requireAdmin(req, res, ctx)
    if (!auth) return
    const body = (await readBody(req)) as Record<string, unknown>
    const entry = typeof body.entry === 'string' ? body.entry : ''
    try {
      const restored = await ctx.projects.restoreTrash(entry)
      await ctx.audit
        .append({
          userId: auth.user.id,
          action: 'project.trash_restore',
          projectId: restored.id,
          target: entry
        })
        .catch(() => undefined)
      json(res, 200, { ok: true, id: restored.id })
    } catch (error) {
      if (!sendProjectError(res, error)) throw error
    }
    return
  }

  if (method === 'POST' && path === '/api/admin/trash/purge') {
    const auth = await requireAdmin(req, res, ctx)
    if (!auth) return
    const body = (await readBody(req)) as Record<string, unknown>
    const entry = typeof body.entry === 'string' ? body.entry : ''
    try {
      const projectId = await ctx.projects.purgeTrash(entry)
      await ctx.audit
        .append({
          userId: auth.user.id,
          action: 'project.trash_purge',
          projectId,
          target: entry
        })
        .catch(() => undefined)
      json(res, 200, { ok: true, id: projectId })
    } catch (error) {
      if (!sendProjectError(res, error)) throw error
    }
    return
  }

  if (method === 'GET' && path === '/api/admin/users') {
    const auth = await requireAdmin(req, res, ctx)
    if (!auth) return
    json(res, 200, { users: await ctx.users.adminList() })
    return
  }

  if (method === 'GET' && path === '/api/admin/invite') {
    const auth = await requireAdmin(req, res, ctx)
    if (!auth) return
    json(res, 200, { inviteCode: await ctx.invites.load() })
    return
  }

  if (method === 'GET' && path === '/api/admin/storage') {
    const auth = await requireAdmin(req, res, ctx)
    if (!auth) return
    json(res, 200, await adminStorageSnapshot(ctx))
    return
  }

  if (method === 'GET' && path === '/api/admin/branding') {
    const auth = await requireAdmin(req, res, ctx)
    if (!auth) return
    const settings = await ctx.settings.get()
    json(res, 200, {
      branding: settings.branding,
      intro: await adminIntro(ctx)
    })
    return
  }

  if (method === 'GET' && path === '/api/admin/security') {
    const auth = await requireAdmin(req, res, ctx)
    if (!auth) return
    json(res, 200, {
      version: ctx.config.version,
      https: Boolean(ctx.config.tlsCertFile && ctx.config.tlsKeyFile),
      apiVersion: TEAM_API_VERSION,
      minClientApiVersion: MIN_CLIENT_API_VERSION,
      minClientVersion: MIN_CLIENT_VERSION,
      sessions: ctx.sessions.size(),
      features: featureFlags(),
      loginLimit: {
        windowMinutes: LOGIN_WINDOW_MS / 60_000,
        maxFailures: LOGIN_MAX_FAILURES,
        blocked: ctx.loginLimiter.blocked(clientKey(req))
      }
    })
    return
  }

  if (method === 'GET' && path === '/api/admin/overview') {
    const auth = await authenticate(req, res, ctx)
    if (!auth) return
    if (auth.user.role !== 'admin') {
      fail(res, 403, '需要管理员权限 / Admin required', 'forbidden')
      return
    }
    const projectList = ctx.projects.list()
    const userList = await ctx.users.adminList()
    const projectRows = await Promise.all(
      projectList.map(async (project) => ({
        ...ctx.projects.toServerProject(project, 'viewer'),
        bytes: await pathSize(project.path)
      }))
    )
    const library = await ctx.library.stats()
    const libraryBytes = await ctx.library.usageBytes()
    const backups = await ctx.backups.list()
    const settings = await ctx.settings.get()
    const introFile = join(ctx.config.dataDir, 'branding', 'intro.mp4')
    let brandingIntro = { exists: false, bytes: 0 }
    try {
      const stat = await realFileStat(introFile)
      brandingIntro = { exists: true, bytes: stat.size }
    } catch {
      // 未上传片头
    }
    json(res, 200, {
      version: ctx.config.version,
      https: Boolean(ctx.config.tlsCertFile && ctx.config.tlsKeyFile),
      projects: projectList.length,
      users: userList.length,
      sessions: ctx.sessions.size(),
      inviteCode: await ctx.invites.load(),
      projectList: projectRows,
      userList,
      library,
      storage: {
        libraryBytes,
        projectBytes: projectRows.reduce((sum, row) => sum + row.bytes, 0),
        backupBytes: backups.reduce((sum, item) => sum + item.bytes, 0),
        quotaBytes: settings.storageQuotaBytes,
        usagePercent: storagePercent(libraryBytes, settings.storageQuotaBytes),
        quotaAlertPercent: settings.quotaAlertPercent
      },
      settings,
      offsite: offsiteStatus(settings.offsite),
      brandingIntro,
      backups: backups.slice(0, 20)
    })
    return
  }

  if (method === 'GET' && path === '/api/admin/settings') {
    const auth = await authenticate(req, res, ctx)
    if (!auth) return
    if (auth.user.role !== 'admin') {
      fail(res, 403, '需要管理员权限 / Admin required', 'forbidden')
      return
    }
    json(res, 200, await ctx.settings.get())
    return
  }

  if (method === 'PUT' && path === '/api/admin/settings') {
    const auth = await authenticate(req, res, ctx)
    if (!auth) return
    if (auth.user.role !== 'admin') {
      fail(res, 403, '需要管理员权限 / Admin required', 'forbidden')
      return
    }
    const body = await readBody(req)
    const current = await ctx.settings.get()
    const settings = normalizeSettings({
      storageQuotaBytes: current.storageQuotaBytes,
      quotaAlertPercent: current.quotaAlertPercent,
      backupEnabled: current.backupEnabled,
      backupIntervalHours: current.backupIntervalHours,
      backupRetention: current.backupRetention,
      branding: current.branding,
      offsite: current.offsite,
      ...(body && typeof body === 'object' ? (body as Record<string, unknown>) : {})
    })
    if (!settings) {
      fail(res, 400, '设置参数无效 / Invalid settings', 'invalid_input')
      return
    }
    const saved = await ctx.settings.save(settings)
    await ctx.audit
      .append({ userId: auth.user.id, action: 'admin.settings' })
      .catch(() => undefined)
    json(res, 200, saved)
    return
  }

  if (method === 'POST' && path === '/api/admin/branding/intro') {
    const auth = await authenticate(req, res, ctx)
    if (!auth) return
    if (auth.user.role !== 'admin') {
      fail(res, 403, '需要管理员权限 / Admin required', 'forbidden')
      return
    }
    const body = (await readBody(req, 90 * 1024 * 1024)) as Record<
      string,
      unknown
    >
    if (typeof body.data !== 'string' || body.data.length === 0) {
      fail(res, 400, '片头文件无效 / Invalid intro file', 'invalid_input')
      return
    }
    const bytes = Buffer.from(body.data, 'base64')
    if (bytes.length < 12 || bytes.subarray(4, 8).toString() !== 'ftyp') {
      fail(res, 400, '仅支持 MP4 片头 / MP4 intro required', 'invalid_input')
      return
    }
    const dir = join(ctx.config.dataDir, 'branding')
    const file = join(dir, 'intro.mp4')
    const temp = `${file}.${randomUUID()}.tmp`
    await fs.mkdir(dir, { recursive: true })
    await fs.writeFile(temp, bytes)
    await fs.rm(file, { force: true })
    await fs.rename(temp, file)
    await ctx.audit
      .append({ userId: auth.user.id, action: 'admin.branding.intro' })
      .catch(() => undefined)
    json(res, 200, { exists: true, bytes: bytes.length })
    return
  }

  if (method === 'DELETE' && path === '/api/admin/branding/intro') {
    const auth = await authenticate(req, res, ctx)
    if (!auth) return
    if (auth.user.role !== 'admin') {
      fail(res, 403, '需要管理员权限 / Admin required', 'forbidden')
      return
    }
    await fs.rm(join(ctx.config.dataDir, 'branding', 'intro.mp4'), {
      force: true
    })
    await ctx.audit
      .append({ userId: auth.user.id, action: 'admin.branding.intro.remove' })
      .catch(() => undefined)
    json(res, 200, { exists: false, bytes: 0 })
    return
  }

  if (method === 'GET' && path === '/api/admin/backups') {
    const auth = await authenticate(req, res, ctx)
    if (!auth) return
    if (auth.user.role !== 'admin') {
      fail(res, 403, '需要管理员权限 / Admin required', 'forbidden')
      return
    }
    json(res, 200, { backups: await ctx.backups.list() })
    return
  }

  if (method === 'POST' && path === '/api/admin/backups') {
    const auth = await authenticate(req, res, ctx)
    if (!auth) return
    if (auth.user.role !== 'admin') {
      fail(res, 403, '需要管理员权限 / Admin required', 'forbidden')
      return
    }
    const body = (await readBody(req)) as Record<string, unknown>
    const reason = typeof body.reason === 'string' ? body.reason : 'manual'
    const settings = await ctx.settings.get()
    const backup = await ctx.backups.create(reason, {
      offsite: featureEnabled('offsiteBackup') ? settings.offsite : undefined
    })
    await ctx.backups.prune(settings.backupRetention)
    await ctx.audit
      .append({
        userId: auth.user.id,
        action: 'admin.backup',
        detail: backup.id
      })
      .catch(() => undefined)
    json(res, 200, backup)
    return
  }

  if (method === 'GET' && path === '/api/admin/backups/offsite') {
    const auth = await authenticate(req, res, ctx)
    if (!auth) return
    if (auth.user.role !== 'admin') {
      fail(res, 403, '需要管理员权限 / Admin required', 'forbidden')
      return
    }
    const settings = await ctx.settings.get()
    const status = offsiteStatus(settings.offsite)
    if (!status.ready) {
      json(res, 200, { status, objects: [] })
      return
    }
    try {
      json(res, 200, {
        status,
        objects: await ctx.backups.listOffsite(settings.offsite)
      })
    } catch (error) {
      json(res, 200, { status: { ready: false, reason: 'unreachable' }, objects: [] })
    }
    return
  }

  if (method === 'POST' && path === '/api/admin/backups/offsite/restore') {
    const auth = await authenticate(req, res, ctx)
    if (!auth) return
    if (auth.user.role !== 'admin') {
      fail(res, 403, '需要管理员权限 / Admin required', 'forbidden')
      return
    }
    const body = (await readBody(req)) as Record<string, unknown>
    if (typeof body.key !== 'string' || body.confirm !== true) {
      fail(res, 400, '恢复备份需要确认 / Backup restore needs confirmation', 'invalid_input')
      return
    }
    const settings = await ctx.settings.get()
    try {
      const result = await ctx.backups.restoreOffsite(
        body.key,
        settings.offsite
      )
      ctx.settings.reload()
      ctx.users.reload()
      ctx.library.reload()
      ctx.invites.reload()
      await ctx.projects.scan(auth.user.id)
      await ctx.audit
        .append({
          userId: auth.user.id,
          action: 'admin.offsite_restore',
          detail: `${body.key} -> ${result.restored}`
        })
        .catch(() => undefined)
      json(res, 200, result)
    } catch (error) {
      fail(
        res,
        400,
        `异地恢复失败 / Offsite restore failed: ${
          error instanceof Error ? error.message : String(error)
        }`,
        'offsite_restore_failed'
      )
    }
    return
  }

  if (method === 'POST' && path === '/api/admin/backups/restore') {
    const auth = await authenticate(req, res, ctx)
    if (!auth) return
    if (auth.user.role !== 'admin') {
      fail(res, 403, '需要管理员权限 / Admin required', 'forbidden')
      return
    }
    const body = (await readBody(req)) as Record<string, unknown>
    if (typeof body.id !== 'string' || body.confirm !== true) {
      fail(res, 400, '恢复备份需要确认 / Backup restore needs confirmation', 'invalid_input')
      return
    }
    try {
      const result = await ctx.backups.restore(body.id)
      ctx.settings.reload()
      ctx.users.reload()
      ctx.library.reload()
      ctx.invites.reload()
      await ctx.projects.scan(auth.user.id)
      await ctx.audit
        .append({
          userId: auth.user.id,
          action: 'admin.restore',
          detail: result.restored
        })
        .catch(() => undefined)
      json(res, 200, result)
    } catch (error) {
      if (error instanceof Error && error.message === 'backup_not_found') {
        fail(res, 404, '备份不存在 / Backup not found', 'not_found')
        return
      }
      throw error
    }
    return
  }

  if (method === 'POST' && path === '/api/admin/users/status') {
    const auth = await authenticate(req, res, ctx)
    if (!auth) return
    if (auth.user.role !== 'admin') {
      fail(res, 403, '需要管理员权限 / Admin required', 'forbidden')
      return
    }
    const body = (await readBody(req)) as Record<string, unknown>
    const status = body.status === 'disabled' ? 'disabled' : body.status === 'active' ? 'active' : null
    if (typeof body.userId !== 'string' || !status) {
      fail(res, 400, '用户参数无效 / Invalid user input', 'invalid_input')
      return
    }
    if (body.userId === auth.user.id) {
      fail(res, 400, '不能禁用当前管理员 / Cannot disable yourself', 'invalid_input')
      return
    }
    try {
      await ctx.users.setStatus(body.userId, status)
      if (status === 'disabled') ctx.sessions.revokeUser(body.userId)
      await ctx.audit
        .append({
          userId: auth.user.id,
          action: 'admin.user_status',
          detail: `${body.userId}:${status}`
        })
        .catch(() => undefined)
      json(res, 200, { userId: body.userId, status })
    } catch (error) {
      if (error instanceof Error && error.message === 'user_not_found') {
        fail(res, 404, '用户不存在 / User not found', 'not_found')
        return
      }
      throw error
    }
    return
  }

  if (method === 'POST' && path === '/api/admin/users/role') {
    const auth = await authenticate(req, res, ctx)
    if (!auth) return
    if (auth.user.role !== 'admin') {
      fail(res, 403, '需要管理员权限 / Admin required', 'forbidden')
      return
    }
    const body = (await readBody(req)) as Record<string, unknown>
    const role =
      body.role === 'admin' ? 'admin' : body.role === 'member' ? 'member' : null
    if (typeof body.userId !== 'string' || !role) {
      fail(res, 400, '用户参数无效 / Invalid user input', 'invalid_input')
      return
    }
    if (body.userId === auth.user.id) {
      fail(res, 400, '不能修改自己的角色 / Cannot change your own role', 'invalid_input')
      return
    }
    try {
      const target = await ctx.users.findById(body.userId)
      if (!target) {
        fail(res, 404, '用户不存在 / User not found', 'not_found')
        return
      }
      if (target.status !== 'active') {
        fail(res, 400, '目标用户已禁用 / Target user disabled', 'invalid_input')
        return
      }
      if (role === 'member' && target.role === 'admin') {
        const admins = await ctx.users.countActiveAdmins()
        if (admins <= 1) {
          fail(res, 400, '至少保留一名管理员 / At least one admin required', 'invalid_input')
          return
        }
      }
      await ctx.users.setRole(body.userId, role)
      await ctx.audit
        .append({
          userId: auth.user.id,
          action: 'admin.user_role',
          target: body.userId,
          detail: `${target.role}->${role}`
        })
        .catch(() => undefined)
      json(res, 200, { userId: body.userId, role })
    } catch (error) {
      if (error instanceof Error && error.message === 'user_not_found') {
        fail(res, 404, '用户不存在 / User not found', 'not_found')
        return
      }
      throw error
    }
    return
  }

  if (method === 'POST' && path === '/api/admin/users/password') {
    const auth = await authenticate(req, res, ctx)
    if (!auth) return
    if (auth.user.role !== 'admin') {
      fail(res, 403, '需要管理员权限 / Admin required', 'forbidden')
      return
    }
    const body = (await readBody(req)) as Record<string, unknown>
    if (
      typeof body.userId !== 'string' ||
      typeof body.password !== 'string' ||
      body.password.length < 8 ||
      body.password.length > 128
    ) {
      fail(res, 400, '密码格式无效 / Invalid password', 'invalid_input')
      return
    }
    try {
      await ctx.users.resetPassword(body.userId, body.password)
      ctx.sessions.revokeUser(body.userId)
      await ctx.audit
        .append({
          userId: auth.user.id,
          action: 'admin.user_password',
          detail: body.userId
        })
        .catch(() => undefined)
      json(res, 200, { userId: body.userId })
    } catch (error) {
      if (error instanceof Error && error.message === 'user_not_found') {
        fail(res, 404, '用户不存在 / User not found', 'not_found')
        return
      }
      throw error
    }
    return
  }

  if (method === 'POST' && path === '/api/admin/invite') {
    const auth = await authenticate(req, res, ctx)
    if (!auth) return
    if (auth.user.role !== 'admin') {
      fail(res, 403, '需要管理员权限 / Admin required', 'forbidden')
      return
    }
    json(res, 200, { inviteCode: await ctx.invites.rotate() })
    return
  }

  fail(res, 404, '接口不存在 / Not found', 'not_found')
}

export function createServer(config: ServerConfig): {
  server: ReturnType<typeof createHttpServer>
  ctx: ServerContext
} {
  const ctx: ServerContext = {
    config,
    users: new UserStore(config.dataDir),
    sessions: new SessionStore(config.dataDir),
    invites: new InviteStore(config.dataDir),
    projects: new ProjectIndex(
      join(config.dataDir, 'projects'),
      join(config.dataDir, 'trash')
    ),
    leases: new LeaseStore(),
    library: new AssetLibrary(config.dataDir),
    collab: new CollabStore(config.dataDir),
    accessRequests: new AccessRequestStore(config.dataDir),
    audit: new AuditLog(config.dataDir),
    settings: new SettingsStore(config.dataDir),
    backups: new BackupStore(config.dataDir),
    notifications: new NotificationHub(),
    mediaTasks: new MediaTaskQueue(),
    loginLimiter: new LoginLimiter(),
    quotaAlertAt: 0,
    generationLocks: new Map()
  }

  ctx.audit.setListener((entry) => {
    if (!featureEnabled('auditAlerts')) return
    void alertAuditEntry(ctx, entry).catch(() => undefined)
  })

  const handler = (req: IncomingMessage, res: ServerResponse): void => {
    const started = Date.now()
    const requestId =
      typeof req.headers['x-request-id'] === 'string' &&
      req.headers['x-request-id'].trim()
        ? req.headers['x-request-id'].trim().slice(0, 120)
        : randomUUID()
    const logPath = new URL(req.url ?? '/', 'http://localhost').pathname
    void route(req, res, ctx, requestId)
      .catch((error) => {
        logJson('error', 'request_failed', {
          requestId,
          method: req.method,
          path: logPath,
          error: error instanceof Error ? error.message : String(error)
        })
        console.error('[server] request failed', error)
        if (!res.headersSent) {
          fail(res, 500, '服务器内部错误 / Internal error', 'server_error')
        } else {
          res.end()
        }
      })
      .finally(() => {
        logJson('info', 'request', {
          requestId,
          method: req.method,
          path: logPath,
          status: res.statusCode,
          durationMs: Date.now() - started
        })
      })
  }

  const server =
    config.tlsCertFile && config.tlsKeyFile
      ? createHttpsServer(
          {
            cert: readFileSync(config.tlsCertFile),
            key: readFileSync(config.tlsKeyFile)
          },
          handler
        )
      : createHttpServer(handler)

  return {
    server: server as unknown as ReturnType<typeof createHttpServer>,
    ctx
  }
}
