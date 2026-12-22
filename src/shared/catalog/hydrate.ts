import type { ModelDef } from '../provider-schema'
import type { ProtocolTemplate } from '../protocol-templates'
import type { RawModelRule } from '../protocol-templates'
import type { ModelContract } from '../model-contracts'

export interface CatalogSnapshot {
  schemaVersion: number
  presets: ModelDef[]
  protocolTemplates: ProtocolTemplate[]
  modelRules: RawModelRule[]
  contracts: Record<string, ModelContract>
}

export interface CatalogOverrideInput {
  schemaVersion?: number
  presets?: unknown
  protocolTemplates?: unknown
  modelRules?: unknown
  contracts?: unknown
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function mergeById<T extends { id: string }>(
  base: readonly T[],
  value: unknown,
  kind: string,
  errors: string[]
): T[] {
  const result = new Map(base.map((item) => [item.id, { ...item }]))
  if (value === undefined) return [...result.values()]
  if (!Array.isArray(value)) {
    errors.push(`${kind} 必须是数组`)
    return [...result.values()]
  }
  for (const item of value) {
    if (!isRecord(item) || typeof item.id !== 'string' || !item.id.trim()) {
      errors.push(`${kind} 每项必须是带 id 的对象`)
      continue
    }
    const id = item.id.trim()
    const existing = result.get(id)
    if (existing) {
      result.set(id, { ...existing, ...item } as T)
    } else {
      if (kind === 'presets') {
        if (
          typeof item.name !== 'string' ||
          typeof item.capability !== 'string' ||
          typeof item.remoteModel !== 'string' ||
          !Array.isArray(item.params)
        ) {
          errors.push(`presets 新增项 ${id} 缺少 name/capability/remoteModel/params`)
          continue
        }
      } else if (kind === 'protocolTemplates') {
        if (typeof item.label !== 'string' || !Array.isArray(item.modes)) {
          errors.push(`protocolTemplates 新增项 ${id} 缺少 label/modes`)
          continue
        }
      }
      result.set(id, { ...(item as T) })
    }
  }
  return [...result.values()]
}

function mergeRules(
  base: readonly RawModelRule[],
  value: unknown,
  errors: string[]
): RawModelRule[] {
  const result = new Map(
    base.map((rule) => [ruleKey(rule.match), { ...rule }])
  )
  if (value === undefined) return [...result.values()]
  if (!Array.isArray(value)) {
    errors.push('modelRules 必须是数组')
    return [...result.values()]
  }
  for (const item of value) {
    if (
      !isRecord(item) ||
      !isRecord(item.match) ||
      typeof item.match.source !== 'string' ||
      typeof item.match.flags !== 'string' ||
      typeof item.template !== 'string'
    ) {
      errors.push('modelRules 每项必须包含 match.source / match.flags / template')
      continue
    }
    try {
      new RegExp(item.match.source, item.match.flags)
    } catch {
      errors.push(`modelRules 正则无效：${item.match.source}`)
      continue
    }
    const rule: RawModelRule = {
      match: { source: item.match.source, flags: item.match.flags },
      template: item.template,
      ...(isRecord(item.overrides)
        ? { overrides: item.overrides as RawModelRule['overrides'] }
        : {})
    }
    result.set(ruleKey(rule.match), rule)
  }
  return [...result.values()]
}

function ruleKey(match: { source: string; flags: string }): string {
  return `${match.flags}/${match.source}`
}

export function mergeCatalogSnapshot(
  base: CatalogSnapshot,
  raw: unknown
): { snapshot: CatalogSnapshot; errors: string[] } {
  const errors: string[] = []
  if (!isRecord(raw)) {
    return { snapshot: base, errors: ['目录覆盖必须是 JSON 对象'] }
  }
  const input = raw as CatalogOverrideInput
  if (
    input.schemaVersion !== undefined &&
    input.schemaVersion !== 1
  ) {
    errors.push('目录覆盖 schemaVersion 只支持 1')
  }
  const presets = mergeById(base.presets, input.presets, 'presets', errors)
  const protocolTemplates = mergeById(
    base.protocolTemplates,
    input.protocolTemplates,
    'protocolTemplates',
    errors
  )
  const modelRules = mergeRules(base.modelRules, input.modelRules, errors)

  const contracts: Record<string, ModelContract> = { ...base.contracts }
  if (input.contracts !== undefined) {
    if (!isRecord(input.contracts)) {
      errors.push('contracts 必须是对象')
    } else {
      for (const [adapter, contract] of Object.entries(input.contracts)) {
        if (
          !isRecord(contract) ||
          !isRecord(contract.fields) ||
          !isRecord(contract.transports) ||
          !Array.isArray(contract.modes)
        ) {
          errors.push(`contracts.${adapter} 缺少 fields/transports/modes`)
          continue
        }
        contracts[adapter] = contract as unknown as ModelContract
      }
    }
  }

  const templateIds = new Set(protocolTemplates.map((item) => item.id))
  for (const rule of modelRules) {
    if (!templateIds.has(rule.template)) {
      errors.push(`模型规则引用了不存在的协议模板：${rule.template}`)
    }
  }

  if (errors.length > 0) return { snapshot: base, errors }
  return {
    snapshot: {
      schemaVersion: 1,
      presets,
      protocolTemplates,
      modelRules,
      contracts
    },
    errors
  }
}
