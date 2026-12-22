import { AppError } from '@shared/errors'
import { app, BrowserWindow } from 'electron'
import {
  existsSync,
  promises as fs,
  watch,
  type FSWatcher
} from 'node:fs'
import { basename, join } from 'node:path'
import type { ModelDef, ProviderConfig } from '@shared/provider-schema'
import type {
  LocalAdapterCaptureAudit,
  LocalAdapterRepairPrompt,
  LocalAdapterStatus,
  LocalAdapterStatusKind
} from '@shared/local-adapter'
import { httpFetch } from '../providers/http'
import { discoverModels } from '../providers/discovery'
import { buildLocalAdapter } from './build'
import { LocalAdapterHost } from './host'
import {
  readLocalAdapter,
  type LocalAdapterData,
} from './manifest'
import { AdapterWatchdog, hashAdapterDir } from './watchdog'
import { redactSecrets } from './log'
import { writeRepairRequest, buildRepairPrompt } from './repair-request'
import { declarativeAdapterDecision } from './declarative'
import { auditLocalAdapterDir } from './source-audit'

export interface LocalProviderRuntime {
  baseUrl: string
  headers?: Record<string, string>
  apiKey: string
  models: ModelDef[]
}

interface SidecarRuntime {
  baseUrl: string
  headers?: Record<string, string>
  apiKeyEnv?: string
  health: { path: string; intervalMs: number }
  timer: NodeJS.Timeout | null
  healthy?: boolean
  version?: string
  lastCheck?: string
}

interface LocalAdapterRecord extends LocalAdapterData {
  dir: string
  status: LocalAdapterStatusKind
  error?: string
  host: LocalAdapterHost | null
  sidecar: SidecarRuntime | null
  updatedAt: string
  hash?: string
  capture?: LocalAdapterCaptureAudit
}

const records = new Map<string, LocalAdapterRecord>()
const logBuffers = new Map<string, string[]>()
const watchdogs = new Map<string, AdapterWatchdog>()
const MAX_LOG_LINES = 200
let watcher: FSWatcher | null = null
const reloadTimers = new Map<string, NodeJS.Timeout>()
let started = false

function watchdogFor(id: string): AdapterWatchdog {
  const existing = watchdogs.get(id)
  if (existing) return existing
  const next = new AdapterWatchdog()
  watchdogs.set(id, next)
  return next
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function recordLog(id: string, message: string): void {
  const line = `${new Date().toISOString()} ${redactSecrets(message)}`
  const list = logBuffers.get(id) ?? []
  list.push(line)
  if (list.length > MAX_LOG_LINES) {
    list.splice(0, list.length - MAX_LOG_LINES)
  }
  logBuffers.set(id, list)
}

export function localAdapterLogs(
  id?: string,
  limit = 50
): Array<{ id: string; lines: string[] }> {
  const ids = id ? [id] : [...records.keys()]
  return ids.map((adapterId) => ({
    id: adapterId,
    lines: (logBuffers.get(adapterId) ?? []).slice(-limit)
  }))
}

export function localAdaptersDir(): string {
  return join(app.getPath('userData'), 'adapters')
}

function configureEsbuildBinary(): void {
  if (!app.isPackaged || process.env.ESBUILD_BINARY_PATH) return

  const platform = `${process.platform}-${process.arch}`
  const binary =
    process.platform === 'win32'
      ? 'esbuild.exe'
      : join('bin', 'esbuild')
  const path = join(
    process.resourcesPath,
    'app.asar.unpacked',
    'node_modules',
    '@esbuild',
    platform,
    binary
  )
  if (existsSync(path)) process.env.ESBUILD_BINARY_PATH = path
}

function notify(): void {
  const statuses = listLocalAdapterStatuses()
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) {
      win.webContents.send('local-adapters:changed', statuses)
    }
  }
}

export function listLocalAdapterStatuses(): LocalAdapterStatus[] {
  return [...records.values()]
    .map((record) => ({
      id: record.manifest.id,
      version: record.sidecar?.version ?? record.manifest.version,
      type: record.manifest.type,
      dir: record.dir,
      status: record.status,
      ...(record.error ? { error: record.error } : {}),
      modelCount: record.models.length,
      models: record.models.map((model) => ({
        id: model.id,
        name: model.name
      })),
      updatedAt: record.updatedAt,
      ...(record.capture ? { capture: record.capture } : {})
    }))
    .sort((a, b) => a.id.localeCompare(b.id))
}

export function localAdapterProviders(): ProviderConfig[] {
  return [...records.values()]
    .filter((record) => record.status !== 'disabled' && record.models.length > 0)
    .map((record) => ({
      id:
        record.manifest.type === 'sidecar'
          ? `sidecar:${record.manifest.id}`
          : record.manifest.type === 'code'
            ? `local:${record.manifest.id}`
            : `declarative:${record.manifest.id}`,
      name: record.provider.name,
      type: 'openai-compat',
      baseUrl: record.provider.baseUrl,
      ...(record.provider.headers ? { headers: record.provider.headers } : {}),
      models: record.models,
      hasKey: false,
      hasSecret: false,
      createdAt: record.updatedAt,
      updatedAt: record.updatedAt
    }))
}

export function localProviderRuntime(id: string): LocalProviderRuntime | null {
  const adapterId = id.replace(/^local:/, '')
  const record = records.get(adapterId)
  if (!record || record.status === 'disabled' || record.manifest.type === 'sidecar') return null

  return {
    baseUrl: record.provider.baseUrl,
    ...(record.provider.headers ? { headers: record.provider.headers } : {}),
    apiKey: record.provider.apiKeyEnv
      ? process.env[record.provider.apiKeyEnv] ?? ''
      : '',
    models: record.models
  }
}

export function sidecarProviderRuntime(id: string): LocalProviderRuntime | null {
  const adapterId = id.replace(/^sidecar:/, '')
  const record = records.get(adapterId)
  if (!record?.sidecar) return null

  return {
    baseUrl: record.sidecar.baseUrl,
    ...(record.sidecar.headers ? { headers: record.sidecar.headers } : {}),
    apiKey: record.sidecar.apiKeyEnv
      ? process.env[record.sidecar.apiKeyEnv] ?? ''
      : '',
    models: record.models
  }
}

/** 声明式 config/template：不跑本地进程，直接按 provider 配置转发 */
export function declarativeProviderRuntime(
  id: string
): LocalProviderRuntime | null {
  const adapterId = id.replace(/^declarative:/, '')
  const record = records.get(adapterId)
  if (
    !record ||
    record.status === 'disabled' ||
    (record.manifest.type !== 'config' && record.manifest.type !== 'template')
  ) {
    return null
  }

  return {
    baseUrl: record.provider.baseUrl,
    ...(record.provider.headers ? { headers: record.provider.headers } : {}),
    apiKey: record.provider.apiKeyEnv
      ? process.env[record.provider.apiKeyEnv] ?? ''
      : '',
    models: record.models
  }
}

/** 本地适配器声明的模型 ID，用于覆盖同名官方模型 */
export function localModelIds(): Set<string> {
  const ids = new Set<string>()
  for (const record of records.values()) {
    if (record.status === 'disabled') continue
    for (const model of record.models) ids.add(model.id)
  }
  return ids
}

export function localAdapterRecord(
  adapterId: string
): LocalAdapterRecord | undefined {
  return records.get(adapterId)
}

/** 生成给 Agent 的修复提示词；调用方负责复制/填入对话，不会自动发送 */
export function localAdapterRepairPrompt(
  adapterId: string
): LocalAdapterRepairPrompt | null {
  const record = records.get(adapterId)
  if (!record) return null

  const repairFile = join(record.dir, 'repair-request.json')
  return {
    prompt: buildRepairPrompt({
      adapterId,
      dir: record.dir,
      type: record.manifest.type,
      version: record.sidecar?.version ?? record.manifest.version,
      ...(record.error ? { error: record.error } : {}),
      logs: localAdapterLogs(adapterId, 50).flatMap((item) => item.lines),
      modelIds: record.models.map((model) => model.id),
      repairFile
    }),
    file: repairFile
  }
}

function isLocalHost(hostname: string): boolean {
  return (
    hostname === '127.0.0.1' ||
    hostname === 'localhost' ||
    hostname === '::1' ||
    hostname === '[::1]'
  )
}

function assertLocalBaseUrl(baseUrl: string): void {
  let url: URL
  try {
    url = new URL(baseUrl)
  } catch {
    throw new AppError(
      'provider.sidecarInvalidUrl',
      undefined,
      'sidecar.baseUrl 不是合法 URL'
    )
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new AppError(
      'provider.sidecarProtocolUnsupported',
      undefined,
      'sidecar.baseUrl 只支持 http / https'
    )
  }
  if (!isLocalHost(url.hostname)) {
    throw new AppError(
      'provider.sidecarLocalhostOnly',
      undefined,
      'sidecar.baseUrl 只允许 127.0.0.1 / localhost'
    )
  }
}

function sidecarHeaders(sidecar: SidecarRuntime): Record<string, string> {
  const headers = { ...(sidecar.headers ?? {}) }
  const key = sidecar.apiKeyEnv ? process.env[sidecar.apiKeyEnv] : undefined
  if (key && !Object.keys(headers).some((name) => name.toLowerCase() === 'authorization')) {
    headers.Authorization = `Bearer ${key}`
  }
  return headers
}

function sidecarHealthUrl(sidecar: SidecarRuntime): string {
  const base = sidecar.baseUrl.endsWith('/')
    ? sidecar.baseUrl
    : `${sidecar.baseUrl}/`
  return new URL(sidecar.health.path, base).toString()
}

async function checkSidecar(record: LocalAdapterRecord): Promise<void> {
  const sidecar = record.sidecar
  if (!sidecar) return

  const wasHealthy = sidecar.healthy
  try {
    const response = await httpFetch(sidecarHealthUrl(sidecar), {
      headers: sidecarHeaders(sidecar),
      signal: AbortSignal.timeout(3_000)
    })
    if (!response.ok) {
      throw new AppError(
        'provider.httpStatus',
        { status: response.status },
        `HTTP ${response.status}`
      )
    }

    const body = (await response.json().catch(() => null)) as
      | { version?: unknown }
      | null
    sidecar.healthy = true
    sidecar.lastCheck = new Date().toISOString()
    sidecar.version =
      body && typeof body.version === 'string'
        ? body.version
        : record.manifest.version
    record.status = 'ready'
    record.error = undefined
    if (wasHealthy !== true) {
      recordLog(record.manifest.id, '健康检查通过')
    }
  } catch (error) {
    sidecar.healthy = false
    sidecar.lastCheck = new Date().toISOString()
    record.status = 'error'
    record.error = `健康检查失败：${errorMessage(error)}`
    if (wasHealthy !== false) {
      recordLog(record.manifest.id, record.error)
    }
  }

  record.updatedAt = new Date().toISOString()
  notify()
}

function stopSidecarTimer(record: LocalAdapterRecord | undefined): void {
  if (!record?.sidecar?.timer) return
  clearInterval(record.sidecar.timer)
  record.sidecar.timer = null
}

function startSidecarTimer(record: LocalAdapterRecord): void {
  const sidecar = record.sidecar
  if (!sidecar) return
  stopSidecarTimer(record)
  sidecar.timer = setInterval(() => {
    void checkSidecar(record)
  }, sidecar.health.intervalMs)
  sidecar.timer.unref?.()
}

async function loadAdapter(dir: string): Promise<void> {
  const id = basename(dir)
  const hash = await hashAdapterDir(dir).catch(() => undefined)
  const watchdog = watchdogFor(id)
  if (!watchdog.allowLoad(hash)) {
    const existing = records.get(id)
    if (existing) {
      existing.status = 'disabled'
      existing.error =
        '连续崩溃，已自动禁用；修改适配器文件（hash 变化）后会自动恢复'
      existing.updatedAt = new Date().toISOString()
      recordLog(id, '连续崩溃，已自动禁用')
      notify()
      return
    }
  }

  const previous = records.get(id)
  previous?.host?.dispose()
  stopSidecarTimer(previous)
  recordLog(id, '开始加载')

  const record: LocalAdapterRecord = {
    manifest: { id, version: '0.0.0', type: 'code' },
    provider: { id: `local:${id}`, name: id, baseUrl: '' },
    models: [],
    dir,
    status: 'loading',
    host: null,
    sidecar: null,
    updatedAt: new Date().toISOString(),
    ...(hash ? { hash } : {})
  }
  records.set(id, record)

  try {
    const data = await readLocalAdapter(dir)
    if (data.manifest.id !== id) {
      throw new AppError(
        'provider.manifestIdMismatch',
        undefined,
        'manifest.id 必须与适配器目录名一致'
      )
    }

    record.manifest = data.manifest
    record.models = data.models
    if (data.manifest.type === 'code') {
      record.capture = auditLocalAdapterDir(dir)
    }

    if (data.manifest.type === 'sidecar') {
      const baseUrl = data.manifest.baseUrl ?? data.provider.baseUrl
      assertLocalBaseUrl(baseUrl)

      const headers = data.provider.headers ?? data.manifest.headers
      const apiKeyEnv = data.provider.apiKeyEnv ?? data.manifest.apiKeyEnv
      if (
        (data.manifest.protocol ?? 'openai') === 'openai' &&
        record.models.length === 0
      ) {
        const discovered = await discoverModels({
          type: 'openai-compat',
          baseUrl,
          headers,
          apiKey: apiKeyEnv ? process.env[apiKeyEnv] ?? '' : '',
          discovery: data.manifest.discovery ?? { format: 'openai' }
        })
        if (discovered.ok && discovered.details && discovered.details.length > 0) {
          const defaults = data.manifest.defaults ?? {}
          record.models = discovered.details.map((item) => ({
            id: item.id,
            name: item.name ?? item.id,
            capability: defaults.capability ?? 'image.t2i',
            remoteModel: item.id,
            inputs: defaults.inputs ?? ['text'],
            ...(defaults.modes ? { modes: defaults.modes } : {}),
            params: [],
            adapter: 'openai-compat',
            localAdapter: id,
            source: {
              kind: 'manual',
              notes: `Sidecar 自动发现 ${id}`
            }
          }))
          recordLog(id, `自动发现 ${record.models.length} 个模型`)
        } else if (!discovered.ok) {
          recordLog(id, `模型发现失败：${discovered.message}`)
        }
      }

      record.provider = {
        ...data.provider,
        id: `sidecar:${id}`,
        baseUrl,
        ...(headers ? { headers } : {}),
        ...(apiKeyEnv ? { apiKeyEnv } : {})
      }
      record.sidecar = {
        baseUrl,
        ...(headers ? { headers } : {}),
        ...(apiKeyEnv ? { apiKeyEnv } : {}),
        health: data.manifest.health ?? {
          path: '/health',
          intervalMs: 30_000
        },
        timer: null,
        version: data.manifest.version
      }

      await checkSidecar(record)
      startSidecarTimer(record)
      recordLog(id, 'Sidecar 已注册')
    } else {
      record.provider = data.provider

      if (data.manifest.type === 'code') {
        const built = await buildLocalAdapter(dir, data.manifest)
        if (!built.ok)
          throw new AppError(
            'provider.adapterBuildFailed',
            { message: built.error },
            built.error
          )

        record.host = new LocalAdapterHost(
          id,
          built.outfile,
          dir,
          (message) => recordLog(id, message),
          (code) => {
            const decision = watchdog.recordCrash(Date.now(), record.hash)
            recordLog(id, `崩溃计数 ${decision.count}（exit=${code}）`)
            if (decision.disabled) {
              record.status = 'disabled'
              record.error =
                '连续崩溃，已自动禁用；修改适配器文件（hash 变化）后会自动恢复'
              recordLog(id, '连续崩溃，已自动禁用')
              void writeRepairRequest({
                adapterId: id,
                dir,
                error: `进程连续崩溃（最后 exit=${code}）`,
                logs: localAdapterLogs(id).flatMap((item) => item.lines),
                manifest: record.manifest,
                models: record.models
              }).catch((error) => {
                recordLog(id, `写入 repair-request 失败：${errorMessage(error)}`)
              })
            } else {
              record.status = 'error'
              record.error = `进程退出（${code}）`
            }
            record.updatedAt = new Date().toISOString()
            notify()
          },
          record.capture?.directClients ?? []
        )
        record.status = 'ready'
        recordLog(id, '已加载')
      } else {
        const decision = declarativeAdapterDecision({
          type: data.manifest.type,
          baseUrl: data.provider.baseUrl,
          modelCount: data.models.length
        })
        if (!decision.ok) {
          const message = decision.error ?? '声明式适配器配置无效'
          throw new AppError(
            'provider.declarativeAdapterInvalid',
            { message },
            message
          )
        }
        record.status = 'ready'
        recordLog(
          id,
          data.manifest.type === 'template'
            ? '声明式模板适配器已注册'
            : '声明式配置适配器已注册'
        )
      }
    }
  } catch (error) {
    record.status = 'error'
    record.error = errorMessage(error)
    recordLog(id, `加载失败：${record.error}`)
    void writeRepairRequest({
      adapterId: id,
      dir,
      error: record.error,
      logs: localAdapterLogs(id).flatMap((item) => item.lines),
      manifest: record.manifest,
      models: record.models
    }).catch((repairError) => {
      recordLog(id, `写入 repair-request 失败：${errorMessage(repairError)}`)
    })
  }

  record.updatedAt = new Date().toISOString()
  notify()
}

async function scanAll(): Promise<void> {
  const root = localAdaptersDir()
  await fs.mkdir(root, { recursive: true })

  const entries = await fs.readdir(root, { withFileTypes: true })
  const dirs = entries
    .filter((entry) => entry.isDirectory() && !entry.name.startsWith('.'))
    .map((entry) => join(root, entry.name))
  const ids = new Set(dirs.map((dir) => basename(dir)))

  for (const [id, record] of records) {
    if (ids.has(id)) continue
    record.host?.dispose()
    stopSidecarTimer(record)
    records.delete(id)
  }

  await Promise.all(dirs.map((dir) => loadAdapter(dir)))
  notify()
}

function scheduleReload(id: string): void {
  if (!id || id.startsWith('.') || id === 'node_modules') return
  const existing = reloadTimers.get(id)
  if (existing) clearTimeout(existing)
  const timer = setTimeout(() => {
    reloadTimers.delete(id)
    const dir = join(localAdaptersDir(), id)
    void fs
      .access(dir)
      .then(() => loadAdapter(dir))
      .catch(() => {
        const record = records.get(id)
        record?.host?.dispose()
        stopSidecarTimer(record)
        records.delete(id)
        watchdogs.delete(id)
        notify()
      })
  }, 500)
  timer.unref?.()
  reloadTimers.set(id, timer)
}

export async function startLocalAdapterRegistry(): Promise<void> {
  if (started) return
  started = true
  configureEsbuildBinary()

  await scanAll()

  try {
    watcher = watch(localAdaptersDir(), { recursive: true }, (_event, filename) => {
      const first = String(filename ?? '').split(/[\\/]/)[0]
      scheduleReload(first)
    })
    watcher.on('error', (error) => {
      console.warn('[local-adapter] watcher failed', error)
    })
  } catch (error) {
    console.warn('[local-adapter] failed to watch adapters directory', error)
  }
}

export function stopLocalAdapterRegistry(): void {
  started = false
  for (const timer of reloadTimers.values()) clearTimeout(timer)
  reloadTimers.clear()
  watcher?.close()
  watcher = null
  for (const record of records.values()) {
    record.host?.dispose()
    stopSidecarTimer(record)
  }
  records.clear()
  watchdogs.clear()
}

export async function reloadLocalAdapter(id: string): Promise<void> {
  const dir = join(localAdaptersDir(), id)
  await fs.access(dir)
  await loadAdapter(dir)
}
