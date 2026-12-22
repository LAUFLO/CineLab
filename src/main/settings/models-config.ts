import { app } from 'electron'
import { promises as fs } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { dirname, join } from 'node:path'
import type {
  ModelsConfigStatus,
  ModelsFile,
  ModelsFileProvider
} from '@shared/models-file'
import { migrateModelsFileOnDisk } from '../migrations/model-params'
import {
  parseModelsFile,
  resolveModels,
  toModelsProvider
} from '@shared/models-file-parse'

export { parseModelsFile, resolveModels, toModelsProvider } from '@shared/models-file-parse'

export function modelsFilePath(): string {
  return join(app.getPath('userData'), 'models.json')
}

export function pendingModelsFilePath(): string {
  return join(app.getPath('userData'), 'models.pending.json')
}

export interface PendingModelsConfig {
  file: string
  exists: boolean
  providers: ModelsFileProvider[]
  errors: string[]
  warnings: string[]
}

export async function loadPendingModels(): Promise<PendingModelsConfig> {
  const file = pendingModelsFilePath()

  let raw: string
  try {
    raw = await fs.readFile(file, 'utf8')
  } catch {
    return { file, exists: false, providers: [], errors: [], warnings: [] }
  }

  let json: unknown
  try {
    json = JSON.parse(raw) as ModelsFile
  } catch (error) {
    return {
      file,
      exists: true,
      providers: [],
      errors: [`${file}: JSON 解析失败：${String(error)}`],
      warnings: []
    }
  }

  const migration = await migrateModelsFileOnDisk(file, json as ModelsFile)
  const parsed = parseModelsFile(json, file)
  return {
    file,
    exists: true,
    providers: parsed.providers,
    errors: parsed.errors,
    warnings: [...migration.warnings, ...parsed.warnings]
  }
}

/** 备份现有 models.json，然后把 pending 文件应用为正式配置 */
export async function applyPendingModels(): Promise<{
  applied: boolean
  message?: string
  providers?: number
}> {
  const pending = pendingModelsFilePath()
  const target = modelsFilePath()

  let raw: string
  try {
    raw = await fs.readFile(pending, 'utf8')
  } catch {
    return { applied: false, message: '没有找到待应用的配置' }
  }

  let json: unknown
  try {
    json = JSON.parse(raw)
  } catch (error) {
    return { applied: false, message: `JSON 解析失败：${String(error)}` }
  }

  const parsed = parseModelsFile(json, pending)
  if (parsed.errors.length > 0) {
    return { applied: false, message: parsed.errors[0] }
  }

  try {
    await fs.access(target)
    await fs.copyFile(target, `${target}.bak`)
  } catch {
    // 没有旧文件时不备份
  }

  await fs.mkdir(dirname(target), { recursive: true })
  await fs.writeFile(target, raw, 'utf8')
  await fs.unlink(pending).catch(() => undefined)
  return { applied: true, providers: parsed.providers.length }
}

/**
 * Agent 写完 pending 后直接应用。
 * 只拦截解析失败、字段错误和空配置；正常配置不再要求用户二次确认。
 */
export async function autoApplyPendingModels(): Promise<{
  applied: boolean
  message?: string
  providers?: number
}> {
  const pending = await loadPendingModels()
  if (!pending.exists) return { applied: false }
  if (pending.errors.length > 0) {
    return { applied: false, message: pending.errors[0] }
  }
  if (pending.providers.length === 0) {
    return {
      applied: false,
      message: '待应用配置没有供应商，已保留在 models.pending.json'
    }
  }
  return applyPendingModels()
}

export async function discardPendingModels(): Promise<void> {
  await fs.unlink(pendingModelsFilePath()).catch(() => undefined)
}

export interface LoadedModelsConfig {
  file: string
  exists: boolean
  providers: ModelsFileProvider[]
  errors: string[]
  warnings: string[]
}

export async function loadModelsConfig(): Promise<LoadedModelsConfig> {
  const file = modelsFilePath()

  let raw: string
  try {
    raw = await fs.readFile(file, 'utf8')
  } catch {
    return { file, exists: false, providers: [], errors: [], warnings: [] }
  }

  let json: unknown
  try {
    json = JSON.parse(raw) as ModelsFile
  } catch (error) {
    return {
      file,
      exists: true,
      providers: [],
      errors: [`${file}: JSON 解析失败：${String(error)}`],
      warnings: []
    }
  }

  const migration = await migrateModelsFileOnDisk(file, json as ModelsFile)
  const parsed = parseModelsFile(json, file)
  return {
    file,
    exists: true,
    providers: parsed.providers,
    errors: parsed.errors,
    warnings: [...migration.warnings, ...parsed.warnings]
  }
}

/** 把 provider 列表原子写入 models.json；永远不会写入 apiKey 明文字段 */
export async function saveModelsConfig(
  providers: ModelsFileProvider[]
): Promise<void> {
  const file = modelsFilePath()
  await fs.mkdir(dirname(file), { recursive: true })

  const safeProviders = providers.map((provider) => {
    const copy = { ...provider }
    delete copy.apiKey
    return copy
  })
  const payload: ModelsFile = { version: 1, providers: safeProviders }

  const tmp = `${file}.${process.pid}.${randomUUID().slice(0, 8)}.tmp`
  await fs.writeFile(tmp, JSON.stringify(payload, null, 2), 'utf8')

  try {
    await fs.rename(tmp, file)
  } catch {
    await fs.rm(file, { force: true })
    await fs.rename(tmp, file)
  }
}

let writeChain: Promise<unknown> = Promise.resolve()

/** 串行执行 models.json 写操作，避免并发保存互相覆盖 */
export function enqueueModelsWrite<T>(task: () => Promise<T>): Promise<T> {
  const next = writeChain.then(task, task)
  writeChain = next.catch(() => undefined)
  return next
}

export function upsertModelsProvider(
  providers: ModelsFileProvider[],
  provider: ModelsFileProvider
): ModelsFileProvider[] {
  const index = providers.findIndex((item) => item.id === provider.id)
  if (index < 0) return [...providers, provider]
  return providers.map((item, itemIndex) =>
    itemIndex === index ? provider : item
  )
}

export function removeModelsProvider(
  providers: ModelsFileProvider[],
  id: string
): ModelsFileProvider[] {
  return providers.filter((provider) => provider.id !== id)
}

/**
 * 参数合并：预设当底稿，用户同 key 覆盖，预设新增的 key 自动补上。
 * 用户完全删除某个预设参数时，升级后会被重新加回来（见 docs/model-config-merge-plan.md）。
 */
export async function modelsConfigStatus(): Promise<ModelsConfigStatus> {
  const config = await loadModelsConfig()
  return {
    files: [config.file],
    activeFile: config.file,
    errors: config.errors,
    warnings: config.warnings,
    providerCount: config.providers.length,
    modelCount: config.providers.reduce(
      (total, provider) => total + provider.models.length,
      0
    )
  }
}

export async function ensureModelsFile(): Promise<string> {
  const file = modelsFilePath()
  try {
    await fs.access(file)
    return file
  } catch {
    await fs.mkdir(dirname(file), { recursive: true })
    await fs.writeFile(
      file,
      JSON.stringify({ version: 1, providers: [] }, null, 2),
      'utf8'
    )
    return file
  }
}
