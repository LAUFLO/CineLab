import { createServer, type IncomingMessage, type Server as HttpServer, type ServerResponse } from 'node:http'
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs'
import { readFile, rm } from 'node:fs/promises'
import { extname, join, normalize } from 'node:path'
import { gzipSync } from 'node:zlib'
import { WebSocketServer, type WebSocket } from 'ws'
import { AppError } from '../../shared/errors'
import { log } from '../logger'
import { getCurrentProjectRoot } from '../project/manager'
import { ingestAsset, saveModelThumbnail } from '../assets/ingest'
import { importFiles } from '../library/store'
import { MobilePairingStore } from './pairing'
import type { MobileBridge } from './bridge'
import type { MobileDeviceInfo } from '../../shared/mobile-schema'
import { dispatchRpc, dispatchRpcSend } from './rpc'
import { listRpcChannels } from './rpc-registry'
import { resolveScopedMedia, type MediaScope } from './media-scope'
import {
  ingestIntoProject,
  keepTempForPath,
  removeTempDir,
  saveRequestToNamedTemp,
  saveRequestToTemp
} from './uploads'
import { resolveRemoteDownload } from './downloads'

const COOKIE_NAME = 'cinelab_mobile'
const SESSION_COOKIE_MAX_AGE = 30 * 24 * 60 * 60
const MAX_BODY_BYTES = 4 * 1024 * 1024
const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json',
  '.wasm': 'application/wasm',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.bin': 'application/octet-stream',
  '.obj': 'text/plain; charset=utf-8',
  '.vtt': 'text/vtt; charset=utf-8',
  '.srt': 'text/plain; charset=utf-8'
}
const COMPRESSIBLE_EXTS = new Set([
  '.html',
  '.js',
  '.mjs',
  '.css',
  '.json',
  '.svg',
  '.webmanifest',
  '.gltf'
])
const MAX_GZIP_CACHE_ENTRIES = 32
const gzipCache = new Map<string, { mtimeMs: number; size: number; data: Buffer }>()

function acceptsGzip(req: IncomingMessage): boolean {
  const header = req.headers['accept-encoding']
  return typeof header === 'string' && /\bgzip\b/i.test(header)
}

function etagOf(stat: { size: number; mtimeMs: number }, suffix = ''): string {
  return `W/"${stat.size.toString(16)}-${Math.floor(stat.mtimeMs).toString(16)}${suffix}"`
}

export interface MobileServerDeps {
  pairing: MobilePairingStore
  bridge: MobileBridge
  staticDir: string
}

export class MobileServer {
  private httpServer: HttpServer | null = null
  private wss: WebSocketServer | null = null
  private readonly clients = new Map<string, Set<WebSocket>>()
  private _port: number | null = null

  constructor(private readonly deps: MobileServerDeps) {}

  get port(): number | null {
    return this._port
  }

  get running(): boolean {
    return this.httpServer !== null
  }

  async start(): Promise<number> {
    if (this.httpServer) return this._port!
    const server = createServer((req, res) => {
      void this.handle(req, res).catch((error) => {
        log.warn(`mobile server request failed: ${String(error)}`)
        if (!res.headersSent) this.sendJson(res, 500, { error: '服务内部错误' })
      })
    })
    const port = await this.listen(server)
    this.httpServer = server
    this._port = port
    const wss = new WebSocketServer({ noServer: true })
    server.on('upgrade', (req, socket, head) => {
      void this.handleUpgrade(req, socket, head, wss)
    })
    this.wss = wss
    log.info(`mobile server listening on 127.0.0.1:${port}`)
    return port
  }

  private async listen(server: HttpServer): Promise<number> {
    const tryPort = (port: number) =>
      new Promise<number>((resolve, reject) => {
        const onError = (error: NodeJS.ErrnoException) => {
          server.off('listening', onListening)
          reject(error)
        }
        const onListening = () => {
          server.off('error', onError)
          const addr = server.address()
          resolve(typeof addr === 'object' && addr ? addr.port : port)
        }
        server.once('error', onError)
        server.once('listening', onListening)
        server.listen(port, '127.0.0.1')
      })
    if (process.platform === 'win32') {
      try {
        return await tryPort(28894)
      } catch {
        // 默认端口被占则用系统随机端口
      }
    }
    return tryPort(0)
  }

  async stop(): Promise<void> {
    for (const sockets of this.clients.values()) {
      for (const socket of sockets) {
        try {
          socket.close(1001, '远程访问已关闭')
        } catch {
          // 已关闭
        }
      }
    }
    this.clients.clear()
    if (this.wss) {
      this.wss.close()
      this.wss = null
    }
    const server = this.httpServer
    this.httpServer = null
    this._port = null
    if (server) {
      await new Promise<void>((resolve) => server.close(() => resolve()))
    }
  }

  broadcast(payload: Record<string, unknown>): void {
    const text = JSON.stringify(payload)
    for (const sockets of this.clients.values()) {
      for (const socket of sockets) {
        if (socket.readyState === socket.OPEN) socket.send(text)
      }
    }
  }

  disconnectDevice(deviceId: string): void {
    const sockets = this.clients.get(deviceId)
    if (!sockets) return
    for (const socket of sockets) {
      try {
        socket.close(1008, '设备已被撤销')
      } catch {
        // 已关闭
      }
    }
    this.clients.delete(deviceId)
  }

  // ---- 鉴权 ----

  private sessionDevice(req: IncomingMessage): MobileDeviceInfo | null {
    const auth = req.headers.authorization
    if (auth?.startsWith('Bearer ')) {
      return this.deps.pairing.validateSession(auth.slice(7).trim())
    }
    const cookieHeader = req.headers.cookie ?? ''
    for (const part of cookieHeader.split(';')) {
      const [name, ...rest] = part.trim().split('=')
      if (name === COOKIE_NAME) {
        return this.deps.pairing.validateSession(decodeURIComponent(rest.join('=')))
      }
    }
    return null
  }

  private requireDevice(req: IncomingMessage, res: ServerResponse): MobileDeviceInfo | null {
    const device = this.sessionDevice(req)
    if (!device) {
      this.sendJson(res, 401, { error: '未配对或会话已失效' })
      return null
    }
    return device
  }

  // ---- 路由 ----

  private async handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const url = new URL(req.url ?? '/', 'http://127.0.0.1')
    const path = url.pathname
    const method = req.method ?? 'GET'

    if (path.startsWith('/auth/connect/')) {
      this.handleConnect(req, res, decodeURIComponent(path.slice('/auth/connect/'.length)))
      return
    }
    if (path === '/api/health' && method === 'GET') {
      this.sendJson(res, 200, { ok: true, app: 'cinelab' })
      return
    }
    if (path === '/api/me' && method === 'GET') {
      const device = this.requireDevice(req, res)
      if (device) this.sendJson(res, 200, device)
      return
    }
    if (path === '/api/rpc/channels' && method === 'GET') {
      if (!this.requireDevice(req, res)) return
      this.sendJson(res, 200, listRpcChannels())
      return
    }
    if (path === '/rpc' && method === 'POST') {
      const device = this.requireDevice(req, res)
      if (!device) return
      const body = await this.readJson<{ channel?: string; args?: unknown[] }>(req)
      if (typeof body.channel !== 'string' || !body.channel) {
        this.sendJson(res, 400, { error: '缺少 channel' })
        return
      }
      const args = Array.isArray(body.args) ? body.args : []
      const result = await dispatchRpc(body.channel, args, {
        deviceId: device.id,
        deviceName: device.name
      })
      this.sendJson(res, 200, result)
      return
    }
    if (path === '/api/rpc/send' && method === 'POST') {
      const device = this.requireDevice(req, res)
      if (!device) return
      const body = await this.readJson<{ channel?: string; args?: unknown[] }>(req)
      if (typeof body.channel !== 'string' || !body.channel) {
        this.sendJson(res, 400, { error: '缺少 channel' })
        return
      }
      const ok = dispatchRpcSend(
        body.channel,
        Array.isArray(body.args) ? body.args : [],
        { deviceId: device.id, deviceName: device.name }
      )
      this.sendJson(res, 200, ok)
      return
    }
    if (path === '/api/upload/project' && method === 'POST') {
      if (!this.requireDevice(req, res)) return
      const name = req.headers['x-cinelab-name']
      const temp = await saveRequestToTemp(
        req,
        typeof name === 'string' && name ? name : 'upload.bin'
      )
      const imported = await ingestIntoProject(temp)
      this.sendJson(res, 200, imported)
      return
    }
    if (path === '/api/upload/temp' && method === 'POST') {
      if (!this.requireDevice(req, res)) return
      const name = req.headers['x-cinelab-name']
      const temp = await saveRequestToTemp(
        req,
        typeof name === 'string' && name ? decodeURIComponent(name) : 'upload.bin'
      )
      this.sendJson(res, 200, await keepTempForPath(temp))
      return
    }
    if (path === '/api/upload/asset' && method === 'POST') {
      if (!this.requireDevice(req, res)) return
      try {
        const kind = url.searchParams.get('kind') ?? 'image'
        if (!['image', 'video', 'audio', 'model'].includes(kind)) {
          this.sendJson(res, 400, { error: '不支持的素材类型' })
          return
        }
        const mime = url.searchParams.get('mime') ?? ''
        const model = url.searchParams.get('model') ?? '本地上传'
        const rawName = req.headers['x-cinelab-name']
        const fallbackExt =
          kind === 'image' ? 'png' : kind === 'video' ? 'mp4' : kind === 'audio' ? 'mp3' : 'glb'
        const name =
          typeof rawName === 'string' && rawName
            ? decodeURIComponent(rawName)
            : `upload-${kind}.${fallbackExt}`
        const temp = await saveRequestToTemp(req, name)
        try {
          const root = getCurrentProjectRoot()
          if (!root) throw new AppError('project.notOpenCurrent')
          const data = await readFile(temp.path)
          const asset = await ingestAsset({
            projectPath: root,
            data,
            kind: kind as 'image' | 'video' | 'audio' | 'model',
            mime:
              mime ||
              (kind === 'image'
                ? 'image/png'
                : kind === 'video'
                  ? 'video/mp4'
                  : kind === 'audio'
                    ? 'audio/mpeg'
                    : 'model/gltf-binary'),
            model,
            filename: temp.name
          })
          this.sendJson(res, 200, asset)
        } finally {
          await rm(temp.path, { force: true }).catch(() => undefined)
        }
      } catch (error) {
        log.warn(`mobile asset upload failed: ${String(error)}`)
        if (!res.headersSent) {
          this.sendJson(res, 500, {
            error: error instanceof Error ? error.message : '上传失败'
          })
        }
      }
      return
    }
    if (path === '/api/upload/library' && method === 'POST') {
      if (!this.requireDevice(req, res)) return
      try {
        const folder = url.searchParams.get('folder') ?? ''
        const rawName = req.headers['x-cinelab-name']
        const name =
          typeof rawName === 'string' && rawName
            ? decodeURIComponent(rawName)
            : 'upload.bin'
        const temp = await saveRequestToNamedTemp(req, name)
        try {
          const imported = await importFiles(folder, [temp.path])
          this.sendJson(res, 200, imported)
        } finally {
          await removeTempDir(temp.dir)
        }
      } catch (error) {
        log.warn(`mobile library upload failed: ${String(error)}`)
        if (!res.headersSent) {
          this.sendJson(res, 500, {
            error: error instanceof Error ? error.message : '上传失败'
          })
        }
      }
      return
    }
    if (path === '/api/scene/model-thumb' && method === 'POST') {
      if (!this.requireDevice(req, res)) return
      try {
        const modelPath = url.searchParams.get('path') ?? ''
        if (!modelPath) {
          this.sendJson(res, 400, { error: '缺少模型路径' })
          return
        }
        const temp = await saveRequestToTemp(req, 'model-thumb.png')
        try {
          const root = getCurrentProjectRoot()
          if (!root) throw new AppError('project.notOpenCurrent')
          const png = await readFile(temp.path)
          const thumbPath = await saveModelThumbnail(root, modelPath, png)
          this.sendJson(res, 200, { thumbPath })
        } finally {
          await rm(temp.path, { force: true }).catch(() => undefined)
        }
      } catch (error) {
        log.warn(`mobile model thumb upload failed: ${String(error)}`)
        if (!res.headersSent) {
          this.sendJson(res, 500, {
            error: error instanceof Error ? error.message : '保存缩略图失败'
          })
        }
      }
      return
    }
    if (path.startsWith('/api/download/') && method === 'GET') {
      if (!this.requireDevice(req, res)) return
      const token = path.slice('/api/download/'.length)
      const entry = resolveRemoteDownload(token)
      if (!entry) {
        this.sendJson(res, 404, { error: '下载内容不存在或已过期' })
        return
      }
      let stat
      try {
        stat = statSync(entry.filePath)
      } catch {
        this.sendJson(res, 404, { error: '文件不存在' })
        return
      }
      const contentType =
        MIME_TYPES[extname(entry.fileName).toLowerCase()] ?? 'application/octet-stream'
      res.writeHead(200, {
        'Content-Type': contentType,
        'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(entry.fileName)}`,
        'Content-Length': stat.size,
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff'
      })
      createReadStream(entry.filePath).pipe(res)
      return
    }
    if (path.startsWith('/api/media/')) {
      const scoped = /^\/api\/media\/(project|global|style|pose)\/(.+)$/.exec(path)
      if (scoped && (req.method ?? 'GET') === 'GET') {
        if (!this.requireDevice(req, res)) return
        const scope = scoped[1] as MediaScope
        const rel = decodeURIComponent(scoped[2])
        const resolved = await resolveScopedMedia(scope, rel)
        if (!resolved) {
          this.sendJson(res, 404, { error: '媒体不存在' })
          return
        }
        if (url.searchParams.get('thumb') === '1' && resolved.isVideo) {
          const proc = this.deps.bridge.spawnThumbnailProcess(resolved.path)
          if (!proc || !proc.stdout) {
            this.sendJson(res, 500, { error: '缩略图生成不可用' })
            return
          }
          res.writeHead(200, {
            'Content-Type': 'image/jpeg',
            'Cache-Control': 'public, max-age=3600',
            'X-Content-Type-Options': 'nosniff'
          })
          proc.stdout.pipe(res)
          proc.on('error', () => res.destroy())
          res.on('close', () => {
            try {
              proc.kill()
            } catch {
              // 已结束
            }
          })
          return
        }
        this.serveFile(req, res, resolved.path)
        return
      }
      this.sendJson(res, 404, { error: '媒体不存在' })
      return
    }
    if (path.startsWith('/api/')) {
      this.sendJson(res, 404, { error: '接口不存在' })
      return
    }
    await this.serveStatic(req, res, path)
  }

  private handleConnect(req: IncomingMessage, res: ServerResponse, code: string): void {
    const deviceName = req.headers['user-agent']?.slice(0, 40) ?? '移动设备'
    const redeemed = this.deps.pairing.redeemPairingCode(code, deviceName)
    if (!redeemed) {
      res.writeHead(401, { 'Content-Type': 'text/html; charset=utf-8' })
      res.end(
        '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>配对失败</title></head><body style="font-family:system-ui;padding:24px">配对链接已失效或已被使用，请回到电脑端「移动端配对」重新生成二维码。</body></html>'
      )
      return
    }
    res.setHeader(
      'Set-Cookie',
      `${COOKIE_NAME}=${encodeURIComponent(redeemed.token)}; Path=/; Max-Age=${SESSION_COOKIE_MAX_AGE}; HttpOnly; SameSite=Lax`
    )
    res.writeHead(302, { Location: '/' })
    res.end()
  }

  private matchesEtag(req: IncomingMessage, etag: string): boolean {
    const header = req.headers['if-none-match']
    if (!header) return false
    const raw = Array.isArray(header) ? header.join(',') : header
    return raw
      .split(',')
      .map((value) => value.trim())
      .some((value) => value === etag || value === '*')
  }

  private serveFile(req: IncomingMessage, res: ServerResponse, filePath: string): void {
    let stat
    try {
      stat = statSync(filePath)
    } catch {
      this.sendJson(res, 404, { error: '文件不存在' })
      return
    }
    const ext = extname(filePath).toLowerCase()
    const contentType = MIME_TYPES[ext] ?? 'application/octet-stream'
    const etag = etagOf(stat)
    const lastModified = stat.mtime.toUTCString()
    const posixPath = filePath.replace(/\\/g, '/').toLowerCase()
    const cacheControl = posixPath.includes('/assets/thumb/')
      ? 'public, max-age=31536000, immutable'
      : 'private, no-cache'
    const rangeHeader = req.headers.range
    const rangeMatch = typeof rangeHeader === 'string' ? /^bytes=(\d*)-(\d*)$/.exec(rangeHeader) : null
    if (!rangeMatch && this.matchesEtag(req, etag)) {
      res.writeHead(304, {
        ETag: etag,
        'Last-Modified': lastModified,
        'Cache-Control': cacheControl,
        'Accept-Ranges': 'bytes',
        'X-Content-Type-Options': 'nosniff'
      })
      res.end()
      return
    }
    if (rangeMatch) {
      const start = rangeMatch[1] ? Number(rangeMatch[1]) : 0
      const end = rangeMatch[2] ? Number(rangeMatch[2]) : stat.size - 1
      if (Number.isNaN(start) || Number.isNaN(end) || start > end || end >= stat.size) {
        res.writeHead(416, { 'Content-Range': `bytes */${stat.size}` })
        res.end()
        return
      }
      res.writeHead(206, {
        'Content-Type': contentType,
        'Content-Range': `bytes ${start}-${end}/${stat.size}`,
        'Accept-Ranges': 'bytes',
        'Content-Length': end - start + 1,
        'Cache-Control': cacheControl,
        ETag: etag,
        'Last-Modified': lastModified,
        'X-Content-Type-Options': 'nosniff'
      })
      createReadStream(filePath, { start, end }).pipe(res)
      return
    }
    res.writeHead(200, {
      'Content-Type': contentType,
      'Content-Length': stat.size,
      'Accept-Ranges': 'bytes',
      'Cache-Control': cacheControl,
      ETag: etag,
      'Last-Modified': lastModified,
      'X-Content-Type-Options': 'nosniff'
    })
    createReadStream(filePath).pipe(res)
  }

  private gzipStaticFile(
    filePath: string,
    stat: { size: number; mtimeMs: number }
  ): Buffer {
    const cached = gzipCache.get(filePath)
    if (cached && cached.mtimeMs === stat.mtimeMs && cached.size === stat.size) {
      return cached.data
    }
    const data = gzipSync(readFileSync(filePath))
    if (gzipCache.size >= MAX_GZIP_CACHE_ENTRIES) {
      const oldest = gzipCache.keys().next().value
      if (oldest) gzipCache.delete(oldest)
    }
    gzipCache.set(filePath, { mtimeMs: stat.mtimeMs, size: stat.size, data })
    return data
  }

  private async serveStatic(
    req: IncomingMessage,
    res: ServerResponse,
    path: string
  ): Promise<void> {
    const staticDir = this.deps.staticDir
    const clean = normalize(path).replace(/^(\.\.(\/|\\|$))+/, '')
    const filePath = join(staticDir, clean === '.' || clean === sepSafe() ? 'index.html' : clean)
    if (existsSync(filePath) && statSync(filePath).isFile()) {
      const stat = statSync(filePath)
      const ext = extname(filePath).toLowerCase()
      const posixPath = clean.replace(/\\/g, '/').replace(/^\/+/, '')
      const isHtml = ext === '.html'
      const cacheControl = isHtml
        ? 'no-store'
        : posixPath === 'sw.js'
          ? 'no-cache'
          : posixPath.startsWith('assets/')
            ? 'public, max-age=31536000, immutable'
            : 'public, max-age=3600'
      const compressible = COMPRESSIBLE_EXTS.has(ext) && stat.size > 512
      const useGzip = compressible && acceptsGzip(req)
      const etag = etagOf(stat, useGzip ? '-gz' : '')
      if (!isHtml && this.matchesEtag(req, etag)) {
        res.writeHead(304, {
          ETag: etag,
          'Cache-Control': cacheControl,
          Vary: 'Accept-Encoding'
        })
        res.end()
        return
      }
      const headers: Record<string, string | number> = {
        'Content-Type': MIME_TYPES[ext] ?? 'application/octet-stream',
        'Cache-Control': cacheControl,
        'X-Content-Type-Options': 'nosniff'
      }
      if (compressible) headers['Vary'] = 'Accept-Encoding'
      if (!isHtml) {
        headers['ETag'] = etag
        headers['Last-Modified'] = stat.mtime.toUTCString()
      }
      if (useGzip) {
        const data = this.gzipStaticFile(filePath, stat)
        headers['Content-Encoding'] = 'gzip'
        headers['Content-Length'] = data.length
        res.writeHead(200, headers)
        res.end(data)
        return
      }
      headers['Content-Length'] = stat.size
      res.writeHead(200, headers)
      createReadStream(filePath).pipe(res)
      return
    }
    // 带扩展名的静态资源缺失时明确返回 404，避免把 index.html 当作解码器等资源返回
    if (extname(clean.replace(/\\/g, '/'))) {
      res.writeHead(404, {
        'Content-Type': 'text/plain; charset=utf-8',
        'Cache-Control': 'no-store'
      })
      res.end('Not Found')
      return
    }
    const indexPath = join(staticDir, 'index.html')
    if (existsSync(indexPath)) {
      res.writeHead(200, { 'Content-Type': MIME_TYPES['.html']!, 'Cache-Control': 'no-store' })
      createReadStream(indexPath).pipe(res)
      return
    }
    res.writeHead(503, { 'Content-Type': 'text/html; charset=utf-8' })
    res.end('<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>CineLab 移动端</title></head><body style="font-family:system-ui;padding:24px">移动端页面尚未构建。请先在电脑端运行构建（pnpm build:mobile）后重试。</body></html>')
  }

  private async handleUpgrade(
    req: IncomingMessage,
    socket: import('node:stream').Duplex,
    head: Buffer,
    wss: WebSocketServer
  ): Promise<void> {
    const url = new URL(req.url ?? '/', 'http://127.0.0.1')
    if (url.pathname !== '/ws') {
      socket.destroy()
      return
    }
    const device = this.sessionDevice(req)
    if (!device) {
      socket.destroy()
      return
    }
    wss.handleUpgrade(req, socket, head, (ws) => {
      const set = this.clients.get(device.id) ?? new Set<WebSocket>()
      set.add(ws)
      this.clients.set(device.id, set)
      ws.on('close', () => {
        set.delete(ws)
        if (set.size === 0) this.clients.delete(device.id)
      })
      ws.send(JSON.stringify({ type: 'hello', device }))
    })
  }

  private sendJson(res: ServerResponse, status: number, payload: unknown): void {
    const body = JSON.stringify(payload ?? null)
    res.writeHead(status, {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff'
    })
    res.end(body)
  }

  private async readJson<T>(req: IncomingMessage): Promise<T> {
    const chunks: Buffer[] = []
    let total = 0
    for await (const chunk of req) {
      const buf = chunk as Buffer
      total += buf.length
      if (total > MAX_BODY_BYTES) throw new Error('请求体过大')
      chunks.push(buf)
    }
    const text = Buffer.concat(chunks).toString('utf8')
    return (text ? JSON.parse(text) : {}) as T
  }
}

function sepSafe(): string {
  return '\\'
}