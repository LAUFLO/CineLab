import { app, safeStorage } from 'electron'
import { AppError } from '@shared/errors'
import { promises as fs } from 'node:fs'
import { dirname, join } from 'node:path'
import { randomUUID } from 'node:crypto'
import type {
  ConnectionTestInput,
  ConnectionTestResult,
  FetchModelsResult,
  ModelDef,
  ProviderConfig,
  ProviderInput,
  ProviderType
} from '@shared/provider-schema'
import type { ProviderAuth } from '@shared/auth-strategy'
import type { RuntimePolicy } from '@shared/runtime-policy'
import type { ModelsFileProvider } from '@shared/models-file'
import { effectiveCapabilities } from '@shared/capabilities'
import { isOfficialModel } from '@shared/model-contracts'
import {
  isVideoOperation,
  type OperationBindings
} from '@shared/operation-schema'
import {
  discoverModels,
  testProviderConnection
} from '../providers/discovery'
import { log } from '../logger'
import {
  declarativeProviderRuntime,
  localAdapterProviders,
  localModelIds,
  localProviderRuntime,
  sidecarProviderRuntime
} from '../local-adapters/registry'
import {
  enqueueModelsWrite,
  loadModelsConfig,
  modelsFilePath,
  removeModelsProvider,
  resolveModels,
  saveModelsConfig,
  toModelsProvider,
  upsertModelsProvider
} from './models-config'
import { migrateModelsToProfileOverrides } from './model-migration'
import { clearTokenCache } from '../auth/token-cache'

interface ProviderKeyEntry {
  encryptedKey?: string
  encryptedSecret?: string
  encryptedSecrets?: Record<string, string>
}

type ProviderKeys = Record<string, ProviderKeyEntry>

interface SettingsFile {
  version: 2
  providerKeys: ProviderKeys
  operationBindings?: OperationBindings
}

interface LegacyStoredProvider {
  id: string
  name: string
  type?: ProviderType
  baseUrl: string
  models: ModelDef[]
  encryptedKey?: string
  encryptedSecret?: string
}

interface RawSettings {
  version: number
  providerKeys: ProviderKeys
  operationBindings: OperationBindings
  legacyProviders: LegacyStoredProvider[]
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function settingsFile(): string {
  return join(app.getPath('userData'), 'settings.json')
}

function readProviderKeys(value: unknown): ProviderKeys {
  if (!isRecord(value)) return {}

  const result: ProviderKeys = {}
  for (const [id, entry] of Object.entries(value)) {
    if (!isRecord(entry)) continue
    const encryptedKey =
      typeof entry.encryptedKey === 'string' ? entry.encryptedKey : undefined
    const encryptedSecret =
      typeof entry.encryptedSecret === 'string'
        ? entry.encryptedSecret
        : undefined
    let encryptedSecrets: Record<string, string> | undefined
    if (isRecord(entry.encryptedSecrets)) {
      const next: Record<string, string> = {}
      for (const [key, value] of Object.entries(entry.encryptedSecrets)) {
        if (typeof value === 'string' && value) next[key] = value
      }
      if (Object.keys(next).length > 0) encryptedSecrets = next
    }
    if (encryptedKey || encryptedSecret || encryptedSecrets) {
      result[id] = {
        ...(encryptedKey ? { encryptedKey } : {}),
        ...(encryptedSecret ? { encryptedSecret } : {}),
        ...(encryptedSecrets ? { encryptedSecrets } : {})
      }
    }
  }
  return result
}

function readOperationBindings(value: unknown): OperationBindings {
  if (!isRecord(value)) return {}

  const result: OperationBindings = {}
  for (const [key, entry] of Object.entries(value)) {
    if (!isVideoOperation(key)) continue
    if (typeof entry === 'string' && entry.trim()) {
      result[key] = entry.trim()
    }
  }
  return result
}

async function readRawSettings(): Promise<RawSettings> {
  let raw: unknown
  try {
    raw = JSON.parse(await fs.readFile(settingsFile(), 'utf8')) as unknown
  } catch {
    return {
      version: 2,
      providerKeys: {},
      operationBindings: {},
      legacyProviders: []
    }
  }

  if (!isRecord(raw)) {
    return {
      version: 2,
      providerKeys: {},
      operationBindings: {},
      legacyProviders: []
    }
  }

  if (Array.isArray(raw.providers)) {
    const legacyProviders = raw.providers.filter(
      (item): item is LegacyStoredProvider =>
        isRecord(item) &&
        typeof item.id === 'string' &&
        typeof item.name === 'string' &&
        typeof item.baseUrl === 'string'
    )
    const providerKeys: ProviderKeys = {}
    for (const provider of legacyProviders) {
      if (provider.encryptedKey || provider.encryptedSecret) {
        providerKeys[provider.id] = {
          ...(provider.encryptedKey
            ? { encryptedKey: provider.encryptedKey }
            : {}),
          ...(provider.encryptedSecret
            ? { encryptedSecret: provider.encryptedSecret }
            : {})
        }
      }
    }
    return {
      version: 1,
      providerKeys,
      operationBindings: readOperationBindings(raw.operationBindings),
      legacyProviders
    }
  }

  return {
    version: 2,
    providerKeys: readProviderKeys(raw.providerKeys),
    operationBindings: readOperationBindings(raw.operationBindings),
    legacyProviders: []
  }
}

async function writeSettings(data: SettingsFile): Promise<void> {
  const file = settingsFile()
  await fs.mkdir(dirname(file), { recursive: true })

  const tmp = `${file}.${process.pid}.${randomUUID().slice(0, 8)}.tmp`
  await fs.writeFile(tmp, JSON.stringify(data, null, 2), 'utf8')

  try {
    await fs.rename(tmp, file)
  } catch {
    await fs.rm(file, { force: true })
    await fs.rename(tmp, file)
  }
}

function encryptKey(key: string): string {
  if (!safeStorage.isEncryptionAvailable()) {
    throw new AppError('common.secureStorageApiKeyUnavailable')
  }
  return safeStorage.encryptString(key).toString('base64')
}

function decryptKey(encrypted: string): string {
  try {
    return safeStorage.decryptString(Buffer.from(encrypted, 'base64'))
  } catch {
    // 系统密钥变化或配置跨机器复制时会解密失败，按未配置处理并提示重填
    return ''
  }
}

let migrationPromise: Promise<void> | null = null

/** 把旧 settings.json 中的供应商迁移到 models.json，只保留加密 Key */
export function ensureMigrated(): Promise<void> {
  if (!migrationPromise) {
    migrationPromise = migrateLegacySettings().catch((error: unknown) => {
      migrationPromise = null
      throw error
    })
  }
  return migrationPromise
}

async function migrateLegacySettings(): Promise<void> {
  const raw = await readRawSettings()
  const config = await loadModelsConfig()
  if (config.errors.length > 0) {
    if (raw.legacyProviders.length > 0) {
      throw new AppError('common.modelsConfigMigrationBlocked', {
        message: config.errors[0]
      })
    }
    return
  }

  const migration = migrateModelsToProfileOverrides(config.providers)
  const providers = [...migration.providers]
  const providerKeys: ProviderKeys = { ...raw.providerKeys }

  for (const legacy of raw.legacyProviders) {
    if (!providers.some((provider) => provider.id === legacy.id)) {
      providers.push({
        id: legacy.id,
        name: legacy.name,
        type: legacy.type ?? 'openai-compat',
        baseUrl: legacy.baseUrl,
        models: Array.isArray(legacy.models) ? legacy.models : []
      })
    }
  }

  if (migration.changed || raw.legacyProviders.length > 0) {
    const target = modelsFilePath()
    try {
      await fs.copyFile(target, `${target}.bak`)
    } catch {
      // 没有旧文件时不备份
    }
    await enqueueModelsWrite(() => saveModelsConfig(providers))
  }

  if (raw.legacyProviders.length > 0) {
    await writeSettings({
      version: 2,
      providerKeys,
      operationBindings: raw.operationBindings
    })
  }
}

export async function listProviders(): Promise<ProviderConfig[]> {
  await ensureMigrated()
  const [config, raw] = await Promise.all([
    loadModelsConfig(),
    readRawSettings()
  ])

  const providers = config.providers.map((provider) => {
    const resolved = toModelsProvider(provider, raw.providerKeys[provider.id])
    const localIds = localModelIds()
    if (localIds.size === 0) return resolved
    return {
      ...resolved,
      models: resolved.models.filter((model) => !localIds.has(model.id))
    }
  })

  return [...providers, ...localAdapterProviders()]
}

export interface ResolvedProvider {
  type: ProviderType
  baseUrl: string
  headers?: Record<string, string>
  apiKey: string
  secretKey: string
  auth?: ProviderAuth
  secrets?: Record<string, string>
  runtime?: RuntimePolicy
  models: ModelDef[]
  /** false 表示本地适配器 / sidecar，不要求 API Key */
  authRequired?: boolean
}

export async function resolveProvider(
  id: string
): Promise<ResolvedProvider | null> {
  if (id.startsWith('local:')) {
    const local = localProviderRuntime(id)
    if (!local) return null
    return {
      type: 'openai-compat',
      baseUrl: local.baseUrl,
      ...(local.headers ? { headers: local.headers } : {}),
      apiKey: local.apiKey,
      secretKey: '',
      models: local.models,
      authRequired: false
    }
  }

  if (id.startsWith('sidecar:')) {
    const sidecar = sidecarProviderRuntime(id)
    if (!sidecar) return null
    return {
      type: 'openai-compat',
      baseUrl: sidecar.baseUrl,
      ...(sidecar.headers ? { headers: sidecar.headers } : {}),
      apiKey: sidecar.apiKey,
      secretKey: '',
      models: sidecar.models,
      authRequired: false
    }
  }

  if (id.startsWith('declarative:')) {
    const runtime = declarativeProviderRuntime(id)
    if (!runtime) return null
    return {
      type: 'openai-compat',
      baseUrl: runtime.baseUrl,
      ...(runtime.headers ? { headers: runtime.headers } : {}),
      apiKey: runtime.apiKey,
      secretKey: '',
      models: runtime.models,
      authRequired: false
    }
  }

  await ensureMigrated()
  const [config, raw] = await Promise.all([
    loadModelsConfig(),
    readRawSettings()
  ])
  const provider = config.providers.find((item) => item.id === id)
  if (!provider) return null

  const stored = raw.providerKeys[id]
  const envKey = provider.apiKeyEnv
    ? process.env[provider.apiKeyEnv]
    : undefined
  const secrets: Record<string, string> = {}
  for (const [key, value] of Object.entries(stored?.encryptedSecrets ?? {})) {
    const decrypted = decryptKey(value)
    if (decrypted) secrets[key] = decrypted
  }

  return {
    type: provider.type ?? 'openai-compat',
    baseUrl: provider.baseUrl,
    ...(provider.headers ? { headers: provider.headers } : {}),
    ...(provider.auth ? { auth: provider.auth } : {}),
    ...(Object.keys(secrets).length > 0 ? { secrets } : {}),
    ...(provider.runtime ? { runtime: provider.runtime } : {}),
    apiKey: stored?.encryptedKey
      ? decryptKey(stored.encryptedKey)
      : envKey || '',
    secretKey: stored?.encryptedSecret
      ? decryptKey(stored.encryptedSecret)
      : '',
    models: resolveModels(provider).filter(
      (model) => !localModelIds().has(model.id)
    )
  }
}

let providerWriteChain: Promise<unknown> = Promise.resolve()

function enqueueProviderWrite<T>(task: () => Promise<T>): Promise<T> {
  const next = providerWriteChain.then(task, task)
  providerWriteChain = next.catch(() => undefined)
  return next
}

export async function saveProvider(
  input: ProviderInput
): Promise<ProviderConfig> {
  await ensureMigrated()

  return enqueueProviderWrite(async () => {
    const config = await loadModelsConfig()
    if (config.errors.length > 0) {
      throw new Error(config.errors[0])
    }

    const blockers: string[] = []
    const warnings: string[] = []
    for (const model of input.models) {
      const gaps = effectiveCapabilities(model).gaps.filter(
        (gap) => gap.kind === 'contract'
      )
      if (gaps.length === 0) continue
      const message = `${model.name || model.id}：${gaps[0].message}`
      if (isOfficialModel(model)) blockers.push(message)
      else warnings.push(message)
    }
    if (blockers.length > 0) {
      throw new AppError('common.modelContractMismatch', {
        message: blockers[0]
      })
    }
    if (warnings.length > 0) {
      log.warn('model contract warnings', { warnings })
    }

    const id = input.id ?? randomUUID()
    const existing = config.providers.find((provider) => provider.id === id)
    const provider: ModelsFileProvider = {
      ...(existing ?? {}),
      id,
      name: input.name.trim() || '未命名供应商',
      type: input.type ?? existing?.type ?? 'openai-compat',
      baseUrl: input.baseUrl.trim().replace(/\/+$/, ''),
      models: input.models
    }
    delete provider.apiKey

    const headers = Object.fromEntries(
      Object.entries(input.headers ?? {})
        .map(([key, value]) => [key.trim(), value] as const)
        .filter(([key, value]) => key.length > 0 && value.length > 0)
    )
    if (Object.keys(headers).length > 0) {
      provider.headers = headers
    } else {
      delete provider.headers
    }
    if (Object.prototype.hasOwnProperty.call(input, 'auth')) {
      if (input.auth) provider.auth = input.auth
      else delete provider.auth
    }
    if (Object.prototype.hasOwnProperty.call(input, 'discovery')) {
      if (input.discovery) provider.discovery = input.discovery
      else delete provider.discovery
    }
    if (Object.prototype.hasOwnProperty.call(input, 'probe')) {
      if (input.probe) provider.probe = input.probe
      else delete provider.probe
    }
    if (Object.prototype.hasOwnProperty.call(input, 'runtime')) {
      if (input.runtime) provider.runtime = input.runtime
      else delete provider.runtime
    }

    await saveModelsConfig(upsertModelsProvider(config.providers, provider))

    const raw = await readRawSettings()
    const providerKeys: ProviderKeys = { ...raw.providerKeys }
    const entry: ProviderKeyEntry = { ...(providerKeys[id] ?? {}) }

    if (input.apiKey && input.apiKey.trim()) {
      entry.encryptedKey = encryptKey(input.apiKey.trim())
    }
    if (input.secretKey && input.secretKey.trim()) {
      entry.encryptedSecret = encryptKey(input.secretKey.trim())
    }
    if (input.secrets !== undefined) {
      const next: Record<string, string> = { ...(entry.encryptedSecrets ?? {}) }
      for (const [key, value] of Object.entries(input.secrets)) {
        if (typeof value === 'string' && value.trim()) {
          next[key] = encryptKey(value.trim())
        }
      }
      if (Object.keys(next).length > 0) entry.encryptedSecrets = next
      else delete entry.encryptedSecrets
    }

    if (entry.encryptedKey || entry.encryptedSecret || entry.encryptedSecrets) {
      providerKeys[id] = entry
    } else {
      delete providerKeys[id]
    }

    await writeSettings({
      version: 2,
      providerKeys,
      operationBindings: raw.operationBindings
    })
    clearTokenCache()
    return toModelsProvider(provider, entry)
  })
}

export async function deleteProvider(id: string): Promise<void> {
  await ensureMigrated()

  await enqueueProviderWrite(async () => {
    const config = await loadModelsConfig()
    if (config.errors.length > 0) {
      throw new Error(config.errors[0])
    }

    await saveModelsConfig(removeModelsProvider(config.providers, id))

    const raw = await readRawSettings()
    const providerKeys: ProviderKeys = { ...raw.providerKeys }
    delete providerKeys[id]
    await writeSettings({
      version: 2,
      providerKeys,
      operationBindings: raw.operationBindings
    })
    clearTokenCache()
  })
}

export async function getOperationBindings(): Promise<OperationBindings> {
  await ensureMigrated()
  const raw = await readRawSettings()
  return raw.operationBindings
}

export async function saveOperationBindings(
  bindings: OperationBindings
): Promise<void> {
  await ensureMigrated()

  await enqueueProviderWrite(async () => {
    const raw = await readRawSettings()
    await writeSettings({
      version: 2,
      providerKeys: raw.providerKeys,
      operationBindings: readOperationBindings(bindings)
    })
  })
}

async function resolveConnectionInput(input: ConnectionTestInput): Promise<{
  provider: ModelsFileProvider | undefined
  type: ProviderType
  headers?: Record<string, string>
  apiKey: string
  secretKey: string
  secrets: Record<string, string>
  baseUrl: string
  auth?: ConnectionTestInput['auth']
  discovery?: ConnectionTestInput['discovery']
  probe?: ConnectionTestInput['probe']
}> {
  const [config, raw] = await Promise.all([loadModelsConfig(), readRawSettings()])
  const provider = input.id
    ? config.providers.find((item) => item.id === input.id)
    : undefined
  const stored = input.id ? raw.providerKeys[input.id] : undefined
  const envKey = provider?.apiKeyEnv ? process.env[provider.apiKeyEnv] : undefined
  const secrets: Record<string, string> = {}
  for (const [key, value] of Object.entries(stored?.encryptedSecrets ?? {})) {
    const decrypted = decryptKey(value)
    if (decrypted) secrets[key] = decrypted
  }
  for (const [key, value] of Object.entries(input.secrets ?? {})) {
    if (typeof value === 'string' && value.trim()) secrets[key] = value.trim()
  }
  return {
    provider,
    type: input.type ?? provider?.type ?? 'openai-compat',
    headers: input.headers ?? provider?.headers,
    apiKey:
      input.apiKey?.trim() ||
      (stored?.encryptedKey ? decryptKey(stored.encryptedKey) : '') ||
      envKey ||
      '',
    secretKey:
      input.secretKey?.trim() ||
      (stored?.encryptedSecret ? decryptKey(stored.encryptedSecret) : ''),
    secrets,
    baseUrl: (input.baseUrl || provider?.baseUrl || '').trim().replace(/\/+$/, ''),
    auth: input.auth ?? provider?.auth,
    discovery: input.discovery ?? provider?.discovery,
    probe: input.probe ?? provider?.probe
  }
}

export async function testConnection(
  input: ConnectionTestInput
): Promise<ConnectionTestResult> {
  try {
    const resolved = await resolveConnectionInput(input)
    if (!resolved.baseUrl) return { ok: false, message: 'Base URL 不能为空' }
    if (!resolved.apiKey && !resolved.auth) {
      return { ok: false, message: 'API Key 不能为空' }
    }
    return await testProviderConnection(
      {
        type: resolved.type,
        baseUrl: resolved.baseUrl,
        headers: resolved.headers,
        apiKey: resolved.apiKey,
        secretKey: resolved.secretKey,
        secrets: resolved.secrets,
        auth: resolved.auth,
        discovery: resolved.discovery,
        probe: resolved.probe
      },
      resolved.provider?.adapter
    )
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : String(error) }
  }
}

export async function fetchModels(
  input: ConnectionTestInput
): Promise<FetchModelsResult> {
  try {
    const resolved = await resolveConnectionInput(input)
    if (resolved.type === 'kling') {
      return {
        ok: false,
        message: '可灵暂不支持通过接口获取模型列表',
        models: []
      }
    }
    return await discoverModels({
      type: resolved.type,
      baseUrl: resolved.baseUrl,
      headers: resolved.headers,
      apiKey: resolved.apiKey,
      secretKey: resolved.secretKey,
      secrets: resolved.secrets,
      auth: resolved.auth,
      discovery: resolved.discovery,
      probe: resolved.probe
    })
  } catch (error) {
    return {
      ok: false,
      message: error instanceof Error ? error.message : String(error),
      models: []
    }
  }
}
