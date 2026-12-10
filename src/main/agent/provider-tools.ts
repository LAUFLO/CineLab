import type { ProviderConfig } from '@shared/provider-schema'
import {
  modelInputs,
  modelModeIds,
  type ModelDef,
  type ParamDef
} from '@shared/provider-schema'
import { inferOutputContract } from '@shared/output'
import { buildRequestPreview } from '@shared/output'
import { redactSecrets } from '../local-adapters/log'

export interface ProviderInspectInput {
  providerId?: string
  modelKey?: string
  includeModels?: boolean
}

export interface ProviderPreviewInput {
  modelKey: string
  params?: Record<string, unknown>
  prompt?: string
}

function paramSummary(param: ParamDef): Record<string, unknown> {
  return {
    key: param.key,
    label: param.label,
    type: param.type,
    ...(param.role ? { role: param.role } : {}),
    ...(param.defaultValue !== undefined
      ? { defaultValue: param.defaultValue }
      : {}),
    ...(param.options
      ? { options: param.options.map((option) => option.value) }
      : {}),
    ...(param.min !== undefined ? { min: param.min } : {}),
    ...(param.max !== undefined ? { max: param.max } : {}),
    ...(param.allowCustom !== undefined
      ? { allowCustom: param.allowCustom }
      : {})
  }
}

function modelDetail(model: ModelDef): Record<string, unknown> {
  return {
    id: model.id,
    name: model.name,
    capability: model.capability,
    remoteModel: model.remoteModel,
    adapter: model.adapter ?? null,
    preset: model.preset ?? null,
    inputs: model.inputs ?? modelInputs(model),
    modes: modelModeIds(model),
    operations: model.operations ?? [],
    features: model.features ?? [],
    params: model.params
      .filter((param) => !param.disabled)
      .map(paramSummary),
    output: inferOutputContract(model),
    profileOverrides: model.profileOverrides ?? null,
    source: model.source ?? null,
    hasTemplate: Boolean(model.template)
  }
}

function providerSummary(
  provider: ProviderConfig,
  includeModels: boolean
): Record<string, unknown> {
  return {
    id: provider.id,
    name: provider.name,
    type: provider.type,
    baseUrl: provider.baseUrl,
    hasKey: provider.hasKey,
    hasSecret: provider.hasSecret,
    modelCount: provider.models.length,
    ...(includeModels
      ? {
          models: provider.models.map((model) => ({
            id: model.id,
            name: model.name,
            capability: model.capability,
            preset: model.preset ?? null,
            adapter: model.adapter ?? null
          }))
        }
      : {})
  }
}

function findModel(
  providers: ProviderConfig[],
  modelKey: string
): { provider: ProviderConfig; model: ModelDef } | null {
  const slash = modelKey.indexOf('/')
  if (slash <= 0) return null
  const provider = providers.find((item) => item.id === modelKey.slice(0, slash))
  const model = provider?.models.find(
    (item) => item.id === modelKey.slice(slash + 1)
  )
  return provider && model ? { provider, model } : null
}

export function inspectProviderCatalog(
  providers: ProviderConfig[],
  input: ProviderInspectInput
): { ok: true; result: unknown } | { ok: false; error: string } {
  if (input.modelKey) {
    const found = findModel(providers, input.modelKey)
    if (!found) return { ok: false, error: '找不到这个模型' }
    return {
      ok: true,
      result: {
        provider: providerSummary(found.provider, false),
        model: modelDetail(found.model)
      }
    }
  }

  const filtered = input.providerId
    ? providers.filter((provider) => provider.id === input.providerId)
    : providers
  if (input.providerId && filtered.length === 0) {
    return { ok: false, error: '找不到这个供应商' }
  }

  return {
    ok: true,
    result: {
      providers: filtered.map((provider) =>
        providerSummary(provider, Boolean(input.includeModels))
      ),
      total: filtered.length
    }
  }
}

export function providerRequestPreview(
  providers: ProviderConfig[],
  input: ProviderPreviewInput
): { ok: true; result: unknown } | { ok: false; error: string } {
  const found = findModel(providers, input.modelKey)
  if (!found) return { ok: false, error: '找不到这个模型' }

  const defaults: Record<string, unknown> = {}
  for (const param of found.model.params) {
    if (param.disabled) continue
    if (param.defaultValue !== undefined) {
      defaults[param.key] = param.defaultValue
    }
  }

  try {
    return {
      ok: true,
      result: {
        provider: providerSummary(found.provider, false),
        model: {
          id: found.model.id,
          name: found.model.name,
          capability: found.model.capability
        },
        preview: buildRequestPreview({
          model: found.model,
          params: { ...defaults, ...(input.params ?? {}) },
          prompt: input.prompt?.trim() || 'preview',
          baseUrl: found.provider.baseUrl
        })
      }
    }
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : String(error)
    }
  }
}

export function filterProviderLogLines(
  lines: string[],
  keyword?: string,
  limit = 100
): string[] {
  const needle = keyword?.trim().toLowerCase() ?? ''
  const filtered = needle
    ? lines.filter((line) => line.toLowerCase().includes(needle))
    : lines
  return filtered
    .slice(-Math.max(1, Math.min(500, limit)))
    .map(redactSecrets)
}
