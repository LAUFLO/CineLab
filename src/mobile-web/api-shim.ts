/**
 * 浏览器端 window.api 垫片：把渲染端的 preload 调用翻译成经隧道的 RPC。
 * 安装顺序要求：本模块必须先于渲染端入口执行。
 */

import i18n from '../renderer/src/i18n'

declare const __MOBILE_VERSION__: string

type AnyFn = (...args: unknown[]) => unknown

/** 运行期取渲染端 i18n 文案（本模块早于 i18n 初始化加载，弹窗调用时已就绪） */
function tm(key: string, options?: Record<string, unknown>): string {
  const t = i18n.t as unknown as (k: string, o?: Record<string, unknown>) => string
  return t(`mobileWeb.${key}`, { ns: 'common', ...(options ?? {}) })
}

const NAMESPACE_PREFIX: Record<string, string> = {
  filmStudy: 'film-study',
  localAdapters: 'local-adapters'
}

const INVOKE_ALIASES: Record<string, string> = {
  'export.saveText': 'export:text',
  'project.readCover': 'project:cover-read',
  'project.coverCandidates': 'project:cover-candidates',
  'project.setCoverFromLocal': 'project:cover-set-local',
  'project.setCoverFromAsset': 'project:cover-set-asset',
  'project.removeCover': 'project:cover-remove',
  'settings.getOperationBindings': 'settings:operation-bindings',
  'settings.saveOperationBindings': 'settings:save-operation-bindings',
  'media.startStemTask': 'media:stem-start',
  'media.cancelStemTask': 'media:stem-cancel',
  'media.startDepthCapture': 'media:depth-capture-start',
  'media.cancelDepthCapture': 'media:depth-capture-cancel',
  'media.startVisionTask': 'media:vision-start',
  'media.cancelVisionTask': 'media:vision-cancel',
  'timeline.cancelExport': 'timeline:export-cancel',
  'timeline.cancelTranscribe': 'timeline:transcribe-cancel',
  'stage.cancelExport': 'stage:export-cancel',
  'storage.getUploads': 'storage:cloud-uploads',
  'library.cancelMigrate': 'library:migrate-cancel',
  'team.sendPresence': 'team:realtime-presence',
  'team.sendOp': 'team:realtime-op',
  'team.disconnectRealtime': 'team:realtime-disconnect',
  'team.setProjectCoverFromLocal': 'team:set-project-cover-local',
  'team.setProjectCoverFromAsset': 'team:set-project-cover-asset',
  'team.extractRemoteFrame': 'team:extract-frame',
  'team.transcodeRemoteVideo': 'team:transcode-video'
}

const EVENT_ALIASES: Record<string, string> = {
  'media.onStemTaskEvent': 'stem-task:event',
  'media.onDepthCaptureEvent': 'depth-task:event',
  'media.onVisionTaskEvent': 'vision-task:event',
  'timeline.onTimelineChanged': 'timeline:changed',
  'generate.onEvent': 'generation:event'
}

const SEND_METHODS: Record<string, string> = {
  'app.confirmClose': 'app:confirm-close',
  'app.notify': 'app:notify',
  'app.minimize': 'window:minimize',
  'app.maximize': 'window:maximize',
  'app.close': 'window:close',
  'app.hideToTray': 'app:hide-to-tray',
  'app.restoreWindow': 'app:restore-window',
  'app.restoreMainWindow': 'app:tray-restore',
  'app.quit': 'app:quit',
  'app.quitFromTray': 'app:tray-quit',
  'app.requestQuit': 'app:request-quit',
  'mcp.sendResult': 'mcp:command-result',
  'mobile.sendCanvasState': 'mobile:canvas-state'
}

function kebab(value: string): string {
  return value.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`)
}

function prefixed(ns: string): string {
  return NAMESPACE_PREFIX[ns] ?? ns
}

class RpcError extends Error {
  readonly code: string
  readonly params?: Record<string, string | number>

  constructor(payload: { code?: string; message?: string; params?: Record<string, string | number> }) {
    super(payload.message ?? 'RPC 调用失败')
    this.name = 'IpcAppError'
    this.code = payload.code ?? 'common.unknown'
    this.params = payload.params
  }
}

/** 隧道/网络瞬断时把浏览器原生 TypeError: Failed to fetch 转成可本地化的连接错误 */
async function fetchWithNetworkError(
  input: RequestInfo | URL,
  init?: RequestInit
): Promise<Response> {
  try {
    return await fetch(input, init)
  } catch {
    throw new RpcError({ code: 'mobile.networkError', message: tm('networkError') })
  }
}

let channelList: Set<string> | null = null

async function getChannels(): Promise<Set<string>> {
  if (channelList) return channelList
  const res = await fetchWithNetworkError('/api/rpc/channels', { credentials: 'same-origin' })
  if (!res.ok) throw new Error('无法获取 RPC 通道列表')
  const list = (await res.json()) as string[]
  channelList = new Set(list)
  return channelList
}

async function resolveInvokeChannel(ns: string, method: string): Promise<string> {
  const key = `${ns}.${method}`
  if (INVOKE_ALIASES[key]) return INVOKE_ALIASES[key]
  const list = await getChannels()
  const direct = `${prefixed(ns)}:${kebab(method)}`
  if (list.has(direct)) return direct
  // 动词前缀回退：saveText -> text、pickImage -> image 等
  const stripped = method.replace(
    /^(save|open|pick|import|export|download|read|write|load|create|delete|remove|add|set|get|list|check|run|start|stop|cancel|update|apply|copy|move|rename|reveal|fetch|test|compact)/,
    ''
  )
  if (stripped && stripped !== method) {
    const normalized = stripped.charAt(0).toLowerCase() + stripped.slice(1)
    const alt = `${prefixed(ns)}:${kebab(normalized)}`
    if (list.has(alt)) return alt
  }
  // 同命名空间内按后缀唯一匹配
  const suffix = `:${kebab(method)}`
  const candidates = [...list].filter(
    (channel) => channel.startsWith(`${prefixed(ns)}:`) && channel.endsWith(suffix)
  )
  if (candidates.length === 1) return candidates[0]
  throw new Error(`[mobile-shim] 未找到通道：${key}（尝试 ${direct}）`)
}

async function rpcInvoke(ns: string, method: string, args: unknown[]): Promise<unknown> {
  const channel = await resolveInvokeChannel(ns, method)
  const res = await fetchWithNetworkError('/rpc', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ channel, args })
  })
  if (res.status === 401) {
    throw new RpcError({ code: 'mobile.sessionExpired', message: tm('sessionExpired') })
  }
  let envelope:
    | { ok: true; data: unknown }
    | { ok: false; error: { code?: string; message?: string; params?: Record<string, string | number> } }
  try {
    envelope = (await res.json()) as typeof envelope
  } catch {
    throw new RpcError({ code: 'mobile.networkError', message: tm('networkError') })
  }
  if (!('ok' in envelope)) throw new Error('[mobile-shim] 非法的 RPC 响应')
  if (!envelope.ok) throw new RpcError(envelope.error ?? {})
  return envelope.data
}

async function rpcSend(channel: string, args: unknown[]): Promise<void> {
  await fetchWithNetworkError('/api/rpc/send', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ channel, args })
  }).catch(() => undefined)
}

// ---------------- 事件订阅 ----------------

type Listener = (...args: unknown[]) => void
const listeners = new Map<string, Set<Listener>>()
let socket: WebSocket | null = null
let reconnectAttempt = 0
let closed = false

function eventChannel(ns: string, method: string): string {
  const key = `${ns}.${method}`
  if (EVENT_ALIASES[key]) return EVENT_ALIASES[key]
  const raw = method.startsWith('on') ? method.slice(2) : method
  const name = raw ? raw.charAt(0).toLowerCase() + raw.slice(1) : raw
  return `${prefixed(ns)}:${kebab(name)}`
}

function ensureSocket(): void {
  if (socket || closed) return
  const protocol = location.protocol === 'https:' ? 'wss:' : 'ws:'
  const ws = new WebSocket(`${protocol}//${location.host}/ws`)
  socket = ws
  ws.onmessage = (message) => {
    try {
      const frame = JSON.parse(String(message.data)) as {
        type?: string
        channel?: string
        args?: unknown[]
      }
      if (frame.type !== 'rpc-event' || !frame.channel) return
      const set = listeners.get(frame.channel)
      if (!set) return
      for (const fn of set) {
        try {
          fn(...(frame.args ?? []))
        } catch {
          // 单个订阅者异常不影响其他订阅
        }
      }
    } catch {
      // 非 JSON 帧忽略
    }
  }
  ws.onclose = () => {
    socket = null
    if (closed) return
    const delay = Math.min(1000 * 2 ** reconnectAttempt, 30_000)
    reconnectAttempt += 1
    setTimeout(ensureSocket, delay)
  }
  ws.onopen = () => {
    reconnectAttempt = 0
  }
}

function subscribe(channel: string, callback: Listener): () => void {
  const set = listeners.get(channel) ?? new Set<Listener>()
  set.add(callback)
  listeners.set(channel, set)
  ensureSocket()
  return () => {
    set.delete(callback)
    if (set.size === 0) listeners.delete(channel)
  }
}

// ---------------- Web 适配器 ----------------

function pickFiles(accept: string, multiple: boolean): Promise<File[]> {
  return new Promise((resolve) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = accept
    input.multiple = multiple
    input.style.display = 'none'
    document.body.appendChild(input)
    const cleanup = (): void => {
      input.remove()
    }
    input.onchange = () => {
      const files = [...(input.files ?? [])]
      cleanup()
      resolve(files)
    }
    input.oncancel = () => {
      cleanup()
      resolve([])
    }
    input.click()
  })
}

function readDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result ?? ''))
    reader.onerror = () => reject(reader.error ?? new Error(tm('fileReadFailed')))
    reader.readAsDataURL(file)
  })
}

async function uploadFile(endpoint: string, file: File): Promise<unknown> {
  const res = await fetchWithNetworkError(endpoint, {
    method: 'POST',
    credentials: 'same-origin',
    headers: {
      'Content-Type': 'application/octet-stream',
      'x-cinelab-name': encodeURIComponent(file.name)
    },
    body: file
  })
  const text = await res.text()
  const payload = text ? JSON.parse(text) : null
  if (!res.ok) {
    throw new RpcError({
      code: 'mobile.uploadFailed',
      message: payload?.error ?? tm('uploadFailed', { status: res.status })
    })
  }
  const data = payload as { name?: string } | null
  if (data?.name && data.name.includes('%')) {
    data.name = decodeURIComponent(data.name)
  }
  return data
}

function buildPanel(title: string): {
  overlay: HTMLDivElement
  panel: HTMLDivElement
  body: HTMLDivElement
  actions: HTMLDivElement
  close: () => void
} {
  const overlay = document.createElement('div')
  overlay.className = 'cm-ask-overlay'
  const panel = document.createElement('div')
  panel.className = 'cm-ask-panel'
  panel.setAttribute('role', 'dialog')
  panel.setAttribute('aria-modal', 'true')
  panel.setAttribute('aria-label', title)
  const heading = document.createElement('div')
  heading.className = 'cm-ask-title'
  heading.textContent = title
  const body = document.createElement('div')
  body.style.display = 'flex'
  body.style.flexDirection = 'column'
  body.style.gap = '10px'
  const actions = document.createElement('div')
  actions.className = 'cm-ask-actions'
  panel.append(heading, body, actions)
  overlay.append(panel)
  document.body.append(overlay)
  const close = (): void => {
    if (overlay.dataset.closing === '1') return
    overlay.dataset.closing = '1'
    overlay.style.animation = 'cm-mobile-fade-out 140ms ease-in forwards'
    panel.style.animation = 'cm-mobile-dialog-out 140ms ease-in forwards'
    const delay =
      document.documentElement.dataset.reduceMotion === 'true' ? 0 : 145
    window.setTimeout(() => overlay.remove(), delay)
  }
  overlay.onclick = (event) => {
    if (event.target === overlay) close()
  }
  return { overlay, panel, body, actions, close }
}

function makeButton(label: string, primary: boolean): HTMLButtonElement {
  const button = document.createElement('button')
  button.type = 'button'
  button.className = primary ? 'cm-ask-btn cm-ask-primary' : 'cm-ask-btn'
  button.textContent = label
  return button
}

interface RecentProjectItem {
  path: string
  name: string
  lastOpenedAt?: string
}

/** 打开已有项目：浏览器没有系统文件框，改为最近项目选择器 */
async function openRecentProject(): Promise<unknown> {
  let recent: RecentProjectItem[] = []
  try {
    recent = (await rpcInvoke('project', 'recent', [])) as RecentProjectItem[]
  } catch {
    recent = []
  }
  return new Promise((resolve) => {
    const { body, actions, close } = buildPanel(tm('openProjectTitle'))
    const list = document.createElement('div')
    list.className = 'cm-picker-list'
    if (!Array.isArray(recent) || recent.length === 0) {
      const empty = document.createElement('div')
      empty.className = 'cm-form-note'
      empty.textContent = tm('openProjectEmpty')
      body.append(empty)
    } else {
      for (const item of recent) {
        const button = document.createElement('button')
        button.type = 'button'
        button.className = 'cm-picker-item'
        const name = document.createElement('span')
        name.textContent = item.name
        const path = document.createElement('small')
        path.textContent = item.path
        button.append(name, path)
        button.onclick = () => {
          close()
          void rpcInvoke('project', 'open', [item.path])
            .then((snapshot) => resolve(snapshot))
            .catch(() => resolve(null))
        }
        list.append(button)
      }
      body.append(list)
    }
    const cancel = makeButton(tm('cancel'), false)
    cancel.onclick = () => {
      close()
      resolve(null)
    }
    actions.append(cancel)
  })
}

/** 新建项目：移动端表单（项目创建在客户端电脑，可选自定义保存目录） */
function createProjectForm(): Promise<unknown> {
  return new Promise((resolve) => {
    const { body, actions, close } = buildPanel(tm('createProjectTitle'))
    const input = document.createElement('input')
    input.className = 'cm-ask-input'
    input.placeholder = tm('projectNamePlaceholder')
    const dirInput = document.createElement('input')
    dirInput.className = 'cm-ask-input'
    dirInput.placeholder = tm('projectDirPlaceholder')
    dirInput.autocomplete = 'off'
    dirInput.spellcheck = false
    const note = document.createElement('div')
    note.className = 'cm-form-note'
    note.textContent = tm('createProjectNote')
    body.append(input, dirInput, note)

    const cancel = makeButton(tm('cancel'), false)
    const create = makeButton(tm('create'), true)
    cancel.onclick = () => {
      close()
      resolve(null)
    }
    const submit = (): void => {
      const name = input.value.trim()
      if (!name) return
      const parentDir = dirInput.value.trim()
      create.disabled = true
      note.textContent = tm('creating')
      void rpcInvoke('project', 'create', parentDir ? [name, parentDir] : [name])
        .then((snapshot) => {
          close()
          resolve(snapshot)
        })
        .catch((error: unknown) => {
          create.disabled = false
          note.textContent = error instanceof Error ? error.message : tm('createFailed')
        })
    }
    create.onclick = submit
    for (const field of [input, dirInput]) {
      field.onkeydown = (event) => {
        if (event.key === 'Enter') submit()
        if (event.key === 'Escape') {
          close()
          resolve(null)
        }
      }
    }
    actions.append(cancel, create)
    input.focus()
  })
}

async function downloadAsset(relPath: unknown, fileName: unknown, scope: unknown): Promise<unknown> {
  const host = scope === 'global' ? 'global' : 'project'
  const encoded = String(relPath ?? '')
    .split('/')
    .filter(Boolean)
    .map((segment) => encodeURIComponent(segment))
    .join('/')
  let res: Response
  try {
    res = await fetchWithNetworkError(`/api/media/${host}/${encoded}`, { credentials: 'same-origin' })
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : tm('networkError') }
  }
  if (!res.ok) return { ok: false, error: tm('downloadFailed', { status: res.status }) }
  const blob = await res.blob()
  const name = String(fileName || 'asset')
  downloadBlob(name, blob)
  return { ok: true, path: name }
}

function downloadBlob(name: string, blob: Blob): void {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = name
  anchor.click()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

async function postUpload(
  endpoint: string,
  body: Blob | ArrayBuffer,
  name: string
): Promise<unknown> {
  const res = await fetchWithNetworkError(endpoint, {
    method: 'POST',
    credentials: 'same-origin',
    headers: {
      'Content-Type': 'application/octet-stream',
      'x-cinelab-name': encodeURIComponent(name)
    },
    body
  })
  const text = await res.text()
  let payload: unknown = null
  try {
    payload = text ? JSON.parse(text) : null
  } catch {
    payload = null
  }
  if (!res.ok) {
    const message =
      payload && typeof payload === 'object' && 'error' in payload
        ? String((payload as { error?: unknown }).error)
        : tm('uploadFailed', { status: res.status })
    throw new RpcError({ code: 'mobile.uploadFailed', message })
  }
  return payload
}

function fileExtensionForMime(mime: string, fallback: string): string {
  const map: Record<string, string> = {
    'image/png': 'png',
    'image/jpeg': 'jpg',
    'image/webp': 'webp',
    'image/gif': 'gif',
    'image/bmp': 'bmp',
    'video/mp4': 'mp4',
    'video/webm': 'webm',
    'audio/mpeg': 'mp3',
    'audio/mp4': 'm4a',
    'audio/wav': 'wav',
    'model/gltf-binary': 'glb',
    'model/gltf+json': 'gltf',
    'model/obj': 'obj'
  }
  return map[mime] ?? fallback
}

interface RemoteDownloadPayload {
  ok?: boolean
  path?: string
  fileName?: string
  downloadUrl?: string
  canceled?: boolean
  error?: string
}

async function remoteDownload(
  ns: string,
  method: string,
  args: unknown[],
  fallbackName: string
): Promise<RemoteDownloadPayload> {
  const data = (await rpcInvoke(ns, method, args)) as RemoteDownloadPayload | null
  if (!data) return { ok: true, path: fallbackName }
  if (data.canceled) return { ok: false, canceled: true }
  if (data.ok === false) return data
  const fileName = data.fileName ?? data.path ?? fallbackName
  if (data.downloadUrl) {
    const anchor = document.createElement('a')
    anchor.href = data.downloadUrl
    anchor.download = fileName
    anchor.style.display = 'none'
    document.body.append(anchor)
    anchor.click()
    anchor.remove()
  }
  return { ...data, ok: true, path: fileName, fileName }
}

const ADAPTERS: Record<string, AnyFn> = {
  'app.getInfo': () => ({
    version: __MOBILE_VERSION__,
    platform: 'web',
    dataDir: ''
  }),
  'app.log': () => undefined,
  'app.openLogs': () => undefined,
  'app.openExternal': (url: unknown) => {
    const target = String(url ?? '')
    if (!/^https?:\/\//i.test(target)) return false
    window.open(target, '_blank', 'noopener,noreferrer')
    return true
  },
  'app.setTheme': (theme: unknown) => {
    if (theme === 'light' || theme === 'dark') {
      document.documentElement.dataset.theme = theme
    }
  },
  'app.setZoom': () => undefined,
  'clipboard.read': async () => {
    try {
      return await navigator.clipboard.readText()
    } catch {
      return ''
    }
  },
  'clipboard.write': async (text: unknown) => {
    await navigator.clipboard.writeText(String(text ?? ''))
  },
  'app.confirmClose': () => undefined,
  'app.notify': (title: unknown, body: unknown) => {
    if (typeof Notification === 'undefined') return
    if (Notification.permission === 'granted') {
      new Notification(String(title ?? ''), { body: String(body ?? '') })
    }
  },
  'project.importAssets': async () => {
    const files = await pickFiles('image/*,video/*,audio/*', true)
    const imported: unknown[] = []
    for (const file of files) {
      imported.push(await uploadFile('/api/upload/project', file))
    }
    return imported
  },
  'project.setCoverFromLocal': async (path: unknown) => {
    const projectPath = String(path ?? '')
    if (!projectPath) return { ok: false, canceled: true }
    const [file] = await pickFiles('image/*', false)
    if (!file) return { ok: false, canceled: true }
    const uploaded = (await uploadFile('/api/upload/temp', file)) as {
      path?: string
    } | null
    if (!uploaded?.path) return { ok: false }
    return rpcInvoke('project', 'setCoverFromLocal', [
      projectPath,
      uploaded.path
    ])
  },
  'project.pickOpen': () => openRecentProject(),
  'project.pickCreate': () => createProjectForm(),
  'export.asset': (relPath: unknown, fileName: unknown, scope: unknown) =>
    downloadAsset(relPath, fileName, scope),
  'export.pickFile': async () => {
    const [file] = await pickFiles('', false)
    if (!file) return null
    const uploaded = (await uploadFile('/api/upload/temp', file)) as { path?: string } | null
    return uploaded?.path ?? null
  },
  'timeline.importSubtitles': async () => {
    const [file] = await pickFiles('.srt,.vtt', false)
    if (!file) return null
    const uploaded = (await uploadFile('/api/upload/temp', file)) as {
      path?: string
    } | null
    if (!uploaded?.path) return null
    const result = (await rpcInvoke('timeline', 'importSubtitles', [
      uploaded.path
    ])) as Record<string, unknown> | null
    if (!result || typeof result !== 'object') return result
    return { ...result, name: file.name }
  },
  'timeline.exportVtt': async (doc: unknown) => {
    const relPath = (await rpcInvoke('timeline', 'exportVtt', [doc])) as string
    const name = String(relPath ?? '').split('/').pop() || 'subtitles.vtt'
    const result = (await downloadAsset(relPath, name, 'project')) as {
      ok?: boolean
      error?: string
    } | null
    if (!result?.ok) {
      throw new RpcError({
        code: 'mobile.downloadFailed',
        message: result?.error || tm('downloadFailed', { status: 0 })
      })
    }
    return relPath
  },
  'library.pickImageDataUrl': async () => {
    const [file] = await pickFiles('image/*', false)
    if (!file) return null
    return { path: file.name, dataUrl: await readDataUrl(file) }
  },
  'library.pickStyleCover': async () => {
    const [file] = await pickFiles('image/*', false)
    if (!file) return null
    return { path: file.name, dataUrl: await readDataUrl(file) }
  },
  'library.pickPoseImage': async () => {
    const [file] = await pickFiles('image/*', false)
    if (!file) return null
    return { path: file.name, dataUrl: await readDataUrl(file) }
  },
  'library.pickPaletteSource': async () => {
    const [file] = await pickFiles('image/*', false)
    if (!file) return null
    return { path: file.name, dataUrl: await readDataUrl(file) }
  },
  'library.pickRoot': async () => null,
  'library.chooseRoot': async () => null,
  'export.saveText': (title: unknown, text: unknown) => {
    const name = String(title || 'export.txt')
    downloadBlob(name, new Blob([String(text ?? '')], { type: 'text/plain;charset=utf-8' }))
    return { ok: true, path: name }
  },
  'scene.uploadImage': (input: unknown) => {
    const { name, mime, data } = (input ?? {}) as {
      name?: string
      mime?: string
      data?: ArrayBuffer
    }
    const resolvedMime = mime || 'image/png'
    return postUpload(
      `/api/upload/asset?kind=image&mime=${encodeURIComponent(resolvedMime)}&model=${encodeURIComponent('拖入')}`,
      data ?? new ArrayBuffer(0),
      name || `image.${fileExtensionForMime(resolvedMime, 'png')}`
    )
  },
  'scene.uploadAsset': (input: unknown) => {
    const { kind, mime, data } = (input ?? {}) as {
      kind?: 'image' | 'video' | 'audio' | 'model'
      mime?: string
      data?: ArrayBuffer
    }
    const resolvedKind = kind ?? 'image'
    const resolvedMime =
      mime ||
      (resolvedKind === 'image'
        ? 'image/png'
        : resolvedKind === 'video'
          ? 'video/mp4'
          : resolvedKind === 'audio'
            ? 'audio/mpeg'
            : 'model/gltf-binary')
    return postUpload(
      `/api/upload/asset?kind=${resolvedKind}&mime=${encodeURIComponent(resolvedMime)}&model=${encodeURIComponent('本地上传')}`,
      data ?? new ArrayBuffer(0),
      `upload-${resolvedKind}.${fileExtensionForMime(resolvedMime, resolvedKind === 'model' ? 'glb' : 'bin')}`
    )
  },
  'scene.pickImage': async () => {
    const [file] = await pickFiles('image/*', false)
    if (!file) return null
    const mime = file.type || 'image/png'
    return postUpload(
      `/api/upload/asset?kind=image&mime=${encodeURIComponent(mime)}&model=${encodeURIComponent('导入')}`,
      file,
      file.name || `image.${fileExtensionForMime(mime, 'png')}`
    )
  },
  'scene.pickModel': async () => {
    const [file] = await pickFiles('.glb,.gltf', false)
    if (!file) return null
    const mime = /\.gltf$/i.test(file.name) ? 'model/gltf+json' : 'model/gltf-binary'
    return postUpload(
      `/api/upload/asset?kind=model&mime=${encodeURIComponent(mime)}&model=${encodeURIComponent('导入')}`,
      file,
      file.name
    )
  },
  'scene.saveModelThumb': async (input: unknown) => {
    const { path, data } = (input ?? {}) as { path?: string; data?: ArrayBuffer }
    if (!path || !data) return ''
    let res: Response
    try {
      res = await fetchWithNetworkError(
        `/api/scene/model-thumb?path=${encodeURIComponent(path)}`,
        {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'image/png' },
          body: data
        }
      )
    } catch {
      return ''
    }
    if (!res.ok) return ''
    const payload = (await res.json().catch(() => null)) as { thumbPath?: string } | null
    return payload?.thumbPath ?? ''
  },
  'library.importAssets': async (folder: unknown) => {
    const files = await pickFiles('', true)
    const imported: unknown[] = []
    for (const file of files) {
      const result = await postUpload(
        `/api/upload/library?folder=${encodeURIComponent(String(folder ?? ''))}`,
        file,
        file.name
      )
      if (Array.isArray(result)) imported.push(...result)
    }
    return imported
  },
  'team.exportLibraryAsset': (serverId: unknown, assetId: unknown) =>
    remoteDownload('team', 'exportLibraryAsset', [serverId, assetId], 'asset'),
  'team.exportProject': (
    serverId: unknown,
    projectId: unknown,
    projectName: unknown
  ) =>
    remoteDownload(
      'team',
      'exportProject',
      [serverId, projectId, projectName],
      `${String(projectName || 'project')}.zip`
    ),
  'team.downloadMediaTask': (serverId: unknown, taskId: unknown) =>
    remoteDownload('team', 'downloadMediaTask', [serverId, taskId], 'media-task'),
  'team.downloadDeploymentSop': () =>
    remoteDownload(
      'team',
      'downloadDeploymentSop',
      [],
      'CineLab-Server-Deployment-SOP.md'
    ),
  // 以下为桌面专属能力（移动端入口已隐藏），返回取消/空值避免误报 RPC 错误
  'skills.pickImport': async () => null,
  'skills.importInstall': async () => null,
  'skills.uploadFiles': async () => null,
  'settings.chooseProjectDir': async () => null,
  'settings.importPreferences': async () => null,
  'settings.exportPreferences': async () => ({ ok: false, canceled: true }),
  'settings.downloadModelSkill': async () => ({ ok: false, canceled: true }),
  'filmStudy.exportBundle': async () => ({ canceled: true }),
  'workflow.import': async () => null,
  'team.importProject': async () => null
}

// ---------------- window.api 构建 ----------------

function makeNamespace(ns: string): Record<string, AnyFn> {
  const cache = new Map<string, AnyFn>()
  return new Proxy({} as Record<string, AnyFn>, {
    get(_target, prop) {
      if (typeof prop !== 'string' || prop === 'then' || prop === 'toJSON') return undefined
      const key = `${ns}.${prop}`
      const cached = cache.get(key)
      if (cached) return cached
      const fn = (...args: unknown[]): unknown => {
        if (key.startsWith('mobile.') && key !== 'mobile.sendCanvasState') {
          // 旧轻量 UI 的订阅在完整渲染端里不是必须的；返回空取消函数
          if (/^mobile\.on/.test(key)) return () => undefined
        }
        const sendChannel = SEND_METHODS[key]
        if (sendChannel) {
          void rpcSend(sendChannel, args)
          return undefined
        }
        if (/^on[A-Z]/.test(prop)) {
          return subscribe(eventChannel(ns, prop), (args[0] as Listener) ?? (() => undefined))
        }
        const adapter = ADAPTERS[key]
        if (adapter) {
          // 渲染端把大多数 API 当 Promise 用（例如 .catch），同步适配器也要包一层
          return Promise.resolve(adapter(...args))
        }
        return rpcInvoke(ns, prop, args)
      }
      cache.set(key, fn)
      return fn
    }
  })
}

const API_NAMESPACES = [
  'app',
  'catalog',
  'project',
  'team',
  'workflow',
  'settings',
  'storage',
  'localAdapters',
  'mcp',
  'generate',
  'library',
  'clipboard',
  'media',
  'timeline',
  'filmStudy',
  'components',
  'export',
  'update',
  'agent',
  'scene',
  'pipeline',
  'skills',
  'stage',
  'mobile'
]

function buildApi(): Record<string, Record<string, AnyFn>> {
  const api: Record<string, Record<string, AnyFn>> = {}
  for (const ns of API_NAMESPACES) api[ns] = makeNamespace(ns)
  return api
}

export function installApiShim(): void {
  if ((window as unknown as { __CINELAB_MOBILE__?: boolean }).__CINELAB_MOBILE__) return
  ;(window as unknown as { __CINELAB_MOBILE__: boolean }).__CINELAB_MOBILE__ = true
  document.documentElement.dataset.mobileWeb = '1'
  ;(window as unknown as { api: unknown }).api = buildApi()
  window.addEventListener('beforeunload', () => {
    closed = true
    socket?.close()
  })
}