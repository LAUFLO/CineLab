import { promises as fs } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import type { ModelsFile, ModelsFileModel } from '@shared/models-file'
import { MODEL_PRESETS, findModelPreset } from '@shared/provider-schema'
import { migrateParamKeys } from '@shared/param-wire-paths'

interface ParamMapping {
  paramKey: string
  wirePath: string
}

function collectMappings(
  value: unknown,
  prefix: string,
  mappings: ParamMapping[]
): boolean {
  if (typeof value === 'string') {
    const match = /^\{\{\s*params\.([\w.]+)\s*\}\}$/.exec(value)
    if (!match) return false
    const paramKey = match[1]
    if (paramKey.includes('.')) return false
    mappings.push({ paramKey, wirePath: prefix })
    return true
  }

  if (Array.isArray(value)) {
    let ok = true
    value.forEach((item, index) => {
      const nextPrefix = `${prefix}[${index}]`
      if (!collectMappings(item, nextPrefix, mappings)) ok = false
    })
    return ok
  }

  if (value && typeof value === 'object') {
    let ok = true
    for (const [key, item] of Object.entries(value)) {
      const nextPrefix = prefix ? `${prefix}.${key}` : key
      if (!collectMappings(item, nextPrefix, mappings)) ok = false
    }
    return ok
  }

  return false
}

function migrateModel(model: ModelsFileModel): {
  changed: boolean
  warnings: string[]
} {
  const warnings: string[] = []
  let changed = false

  const preset =
    findModelPreset(model.preset ?? model.id) ??
    MODEL_PRESETS.find((item) => item.remoteModel === model.remoteModel)
  if (preset && model.params?.length) {
    const normalized = migrateParamKeys(preset, model.params)
    if (normalized !== model.params) {
      model.params = normalized
      changed = true
    }
  }

  if (model.extraBody) {
    const mappings: ParamMapping[] = []
    const migratable = collectMappings(model.extraBody, '', mappings)

    for (const mapping of mappings) {
      const param = model.params?.find(
        (item) =>
          item.key === mapping.paramKey || item.legacyKey === mapping.paramKey
      )
      if (!param) {
        warnings.push(
          `${model.id}: 请求扩展 ${mapping.wirePath} 引用的参数 ${mapping.paramKey} 不存在`
        )
        continue
      }
      // 参数 key 已经迁移成 wire 字段时，extraBody 映射已经不需要再写。
      if (param.key === mapping.paramKey && param.wirePath !== mapping.wirePath) {
        param.wirePath = mapping.wirePath
        changed = true
      }
    }

    if (migratable) {
      delete model.extraBody
      changed = true
    } else {
      warnings.push(
        `${model.id}: 请求扩展含固定值，已保留兼容字段，建议在模型配置中改用参数`
      )
    }
  }

  if (model.omitBody?.length) {
    const onlySeedreamN =
      /^doubao-seedream-5/i.test(model.remoteModel ?? '') &&
      model.omitBody.length === 1 &&
      model.omitBody[0] === 'n'
    if (onlySeedreamN) {
      delete model.omitBody
      changed = true
    } else {
      warnings.push(
        `${model.id}: 删除字段 ${model.omitBody.join(', ')} 无法用参数表达，已保留兼容字段`
      )
    }
  }

  return { changed, warnings }
}

export interface ModelsMigrationResult {
  changed: boolean
  warnings: string[]
}

/** 在内存中把旧 extraBody/omitBody 转成参数 wirePath */
export function migrateModelsFile(json: ModelsFile): ModelsMigrationResult {
  const warnings: string[] = []
  let changed = false

  for (const provider of json.providers ?? []) {
    for (const model of provider.models ?? []) {
      const result = migrateModel(model)
      warnings.push(...result.warnings)
      if (result.changed) changed = true
    }
  }

  return { changed, warnings }
}

/**
 * 读取/写入前的一次性迁移：备份后写回新格式。
 * 迁移后正常代码只认 params[].key / legacyKey，不再走 extraBody / omitBody。
 */
export async function migrateModelsFileOnDisk(
  file: string,
  json: ModelsFile
): Promise<ModelsMigrationResult> {
  const result = migrateModelsFile(json)
  if (!result.changed) return result

  try {
    const stamp = new Date()
      .toISOString()
      .replace(/[-:]/g, '')
      .replace(/\..+$/, '')
    const backup = join(dirname(file), `${basename(file)}.bak-${stamp}`)
    await fs.copyFile(file, backup)
    await fs.writeFile(file, JSON.stringify(json, null, 2), 'utf8')
  } catch (error) {
    return {
      changed: false,
      warnings: [
        ...result.warnings,
        `models.json 迁移写回失败：${error instanceof Error ? error.message : String(error)}`
      ]
    }
  }

  return result
}
