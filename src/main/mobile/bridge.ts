import { app, BrowserWindow, ipcMain } from 'electron'
import { spawn } from 'node:child_process'
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative, resolve, sep } from 'node:path'
import type {
  AgentChatRequest,
  AgentConfirmInput,
  AgentEvent,
  AgentToolCallRequest,
  AgentToolResultInput
} from '../../shared/agent'
import type { MobileCanvasPush, MobileMediaItem, MobileModelOption, MobileRemoteCommand } from '../../shared/mobile-schema'
import { readRecent } from '../project/manager'
import {
  cancelTurn,
  resolveConfirmation,
  resolveToolResult,
  startTurn
} from '../agent/pi/runtime'
import {
  compactPiSession,
  createPiSession,
  deletePiSession,
  listPiSessions,
  loadPiSession,
  renamePiSession
} from '../agent/pi/session'
import { deleteSessionProposals } from '../agent/proposals'
import { requireProjectRoot } from '../agent/session'
import { ffmpegBinary } from '../media/ffmpeg'
import { log } from '../logger'

/** 手机端发起的回合用保留 windowId 标识：桌面窗口 id 为正数，谁发起谁确认/取消 */
const MOBILE_SENDER_ID = -1001

export type MobileBroadcast = (payload: {
  type: string
  [key: string]: unknown
}) => void

const VIDEO_EXTS = new Set(['.mp4', '.mov', '.webm', '.mkv', '.m4v'])
const IMAGE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif'])

export class MobileBridge {
  private canvasCache: MobileCanvasPush | null = null
  private broadcast: MobileBroadcast | null = null

  constructor(private readonly getWindow: () => BrowserWindow | null) {}

  setBroadcast(broadcast: MobileBroadcast | null): void {
    this.broadcast = broadcast
  }

  listen(): void {
    ipcMain.on('mobile:canvas-state', (_event, payload: unknown) => {
      if (!payload || typeof payload !== 'object') return
      const push = payload as MobileCanvasPush
      if (!Array.isArray(push.nodes) || !Array.isArray(push.edges)) return
      this.canvasCache = push
      log.info(`[mobile] canvas-state received (${push.nodes.length} nodes)`)
      this.broadcast?.({ type: 'canvas.state', state: push })
    })
  }

  getCanvasState(): MobileCanvasPush | null {
    return this.canvasCache
  }

  applyCommand(command: MobileRemoteCommand): { ok: boolean; error?: string } {
    const win = this.getWindow()
    if (!win || win.isDestroyed()) return { ok: false, error: '桌面端未打开' }
    if (command.type === 'canvas') {
      win.webContents.send('mobile:canvas-command', command.commands)
      return { ok: true }
    }
    if (command.type === 'runOperation') {
      win.webContents.send('mobile:run-operation', {
        nodeId: command.nodeId,
        operationId: command.operationId
      })
      return { ok: true }
    }
    win.webContents.send('mobile:select-nodes', command.nodeIds)
    return { ok: true }
  }

  // ---- Agent（与桌面同一会话服务，事件广播给手机端） ----

  private broadcastAgentEvent = (payload: AgentEvent): void => {
    this.broadcast?.({ type: 'agent.event', event: payload })
  }

  private broadcastToolCall = (call: AgentToolCallRequest): void => {
    this.broadcast?.({ type: 'agent.toolCall', call })
  }

  listSessions() {
    return listPiSessions(requireProjectRoot())
  }

  createSession(title: string) {
    return createPiSession(requireProjectRoot(), title || '新对话')
  }

  loadSession(sessionId: string) {
    return loadPiSession(requireProjectRoot(), sessionId)
  }

  async renameSession(sessionId: string, title: string) {
    return renamePiSession(requireProjectRoot(), sessionId, title)
  }

  async deleteSession(sessionId: string): Promise<void> {
    const root = requireProjectRoot()
    await deletePiSession(root, sessionId)
    await deleteSessionProposals(root, sessionId)
  }

  compactSession(sessionId: string, modelKey?: string) {
    return compactPiSession(requireProjectRoot(), sessionId, modelKey)
  }

  chat(input: AgentChatRequest, deviceId: string) {
    return startTurn(
      input,
      { sendEvent: this.broadcastAgentEvent, sendToolCall: this.broadcastToolCall },
      MOBILE_SENDER_ID
    )
  }

  cancelTurn(turnId: string, deviceId: string): void {
    cancelTurn(turnId, MOBILE_SENDER_ID)
  }

  confirm(input: AgentConfirmInput, deviceId: string): void {
    resolveConfirmation(input, MOBILE_SENDER_ID)
  }

  toolResult(input: AgentToolResultInput, deviceId: string): void {
    resolveToolResult(input, MOBILE_SENDER_ID)
  }

  // ---- 媒体（导演台/剪辑室只读结果） ----

  listMediaItems(): MobileMediaItem[] {
    let root: string
    try {
      root = requireProjectRoot()
    } catch {
      return []
    }
    const items: MobileMediaItem[] = []
    const scan = (dir: string, source: MobileMediaItem['source'], depth = 0): void => {
      if (!existsSync(dir) || depth > 4) return
      let names: string[] = []
      try {
        names = readdirSync(dir)
      } catch {
        return
      }
      for (const name of names) {
        const lower = name.toLowerCase()
        const isVideo = [...VIDEO_EXTS].some((ext) => lower.endsWith(ext))
        const isImage = [...IMAGE_EXTS].some((ext) => lower.endsWith(ext))
        const full = join(dir, name)
        if (!isVideo && !isImage) {
          try {
            if (statSync(full).isDirectory()) scan(full, source, depth + 1)
          } catch {
            // 不可读子目录跳过
          }
          continue
        }
        try {
          const stat = statSync(full)
          if (!stat.isFile()) continue
          items.push({
            id: relative(root, full).split(sep).join('/'),
            title: name,
            kind: isVideo ? 'video' : 'image',
            source,
            updatedAt: stat.mtimeMs,
            sizeBytes: stat.size
          })
        } catch {
          // 单个文件不可读时跳过，不中断整个列表
        }
      }
    }
    scan(join(root, 'assets'), 'canvas')
    scan(join(root, 'exports'), 'studio')
    items.sort((a, b) => b.updatedAt - a.updatedAt)
    return items.slice(0, 200)
  }

  /** 安全解析媒体相对路径：只允许当前项目 assets/ 与 exports/ 下的文件 */
  resolveMediaPath(id: string): string | null {
    let root: string
    try {
      root = requireProjectRoot()
    } catch {
      return null
    }
    const normalized = id.split('/').join(sep)
    const full = resolve(root, normalized)
    const rel = relative(root, full)
    if (rel.startsWith(`..${sep}`) || rel === '..') return null
    const top = rel.split(sep)[0]
    if (top !== 'assets' && top !== 'exports') return null
    if (!existsSync(full)) return null
    return full
  }

  /**
   * 转码预览流：ffmpeg 输出 ≤720p MP4 到 stdout（流式分段、可 seek 的
   * frag 模式），手机端边下边播、播完释放，不落盘整片。
   */
  spawnPreviewProcess(filePath: string): ReturnType<typeof spawn> | null {
    try {
      return spawn(
        ffmpegBinary(),
        [
          '-hide_banner',
          '-loglevel',
          'error',
          '-i',
          filePath,
          '-vf',
          'scale=-2:720',
          '-c:v',
          'libx264',
          '-preset',
          'veryfast',
          '-crf',
          '23',
          '-c:a',
          'aac',
          '-b:a',
          '96k',
          '-f',
          'mp4',
          '-movflags',
          'frag_keyframe+empty_moov+default_base_moof',
          'pipe:1'
        ],
        { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }
      )
    } catch (error) {
      log.warn(`mobile preview spawn failed: ${String(error)}`)
      return null
    }
  }
  async listRecentProjects() {
    try {
      const recents = await readRecent()
      return recents.map((item) => ({
        path: item.path,
        name: item.name,
        lastOpenedAt: item.lastOpenedAt,
        canvasCount: item.canvasCount ?? 0
      }))
    } catch {
      return []
    }
  }

  /** 当前项目画布列表（canvases 目录下的 json 文件名即画布 id） */
  listCanvases(): string[] {
    try {
      const root = requireProjectRoot()
      const dir = join(root, 'canvases')
      if (!existsSync(dir)) return []
      return readdirSync(dir)
        .filter((name) => name.endsWith('.json'))
        .map((name) => name.slice(0, -'.json'.length))
    } catch {
      return []
    }
  }

  openProject(path: string): boolean {
    const win = this.getWindow()
    if (!win || win.isDestroyed()) return false
    win.webContents.send('mobile:open-project', path)
    return true
  }

  switchCanvas(canvasId: string): boolean {
    const win = this.getWindow()
    if (!win || win.isDestroyed()) return false
    win.webContents.send('mobile:switch-canvas', canvasId)
    return true
  }

  /** 媒体模型精简列表（读 models.json，容错；抽屉里按 kind 分组） */
  listMediaModels(): MobileModelOption[] {
    try {
      const raw = JSON.parse(
        readFileSync(join(app.getPath('userData'), 'models.json'), 'utf8')
      ) as { providers?: Array<Record<string, unknown>> }
      const out: MobileModelOption[] = []
      for (const provider of raw.providers ?? []) {
        const providerId = String(provider.id ?? '')
        const models = Array.isArray(provider.models) ? provider.models : []
        for (const model of models as Array<Record<string, unknown>>) {
          const modelId = String(model.id ?? model.key ?? '')
          if (!modelId) continue
          out.push({
            key: providerId ? `${providerId}/${modelId}` : modelId,
            label: String(model.label ?? model.name ?? modelId),
            kind: String(model.kind ?? model.type ?? 'image')
          })
        }
      }
      return out
    } catch {
      return []
    }
  }
  spawnThumbnailProcess(filePath: string): ReturnType<typeof spawn> | null {
    try {
      return spawn(
        ffmpegBinary(),
        [
          '-hide_banner',
          '-loglevel',
          'error',
          '-ss',
          '0.5',
          '-i',
          filePath,
          '-frames:v',
          '1',
          '-vf',
          'scale=480:-1',
          '-f',
          'image2pipe',
          '-vcodec',
          'mjpeg',
          'pipe:1'
        ],
        { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }
      )
    } catch (error) {
      log.warn(`mobile thumbnail spawn failed: ${String(error)}`)
      return null
    }
  }
}

  // ---- 项目与画布切换（转发渲染进程既有流程） ----

  /**
   * 视频封面抽帧：取 0.5s 处一帧输出 JPEG（480px 宽）。
   * 节点默认只拉封面，点击播放才走转码流，避免几十个 ffmpeg 常驻抢 CPU。
   */
export function mainWindow(): BrowserWindow | null {
  const windows = BrowserWindow.getAllWindows().filter((win) => !win.isDestroyed())
  return windows[0] ?? null
}