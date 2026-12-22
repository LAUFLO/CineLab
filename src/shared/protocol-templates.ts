import type { ModelFeature, ParamDef, ProviderType } from './provider-schema'
import { applyParamRoles } from './provider-schema'
import type { ModelModeConfig, ModelModeId } from './model-modes'
import protocolTemplatesData from './catalog/protocol-templates.json'
import modelRulesData from './catalog/model-rules.json'
import type { HttpTemplate } from './http-template'

/**
 * 协议模板：按 API 协议聚类的能力默认值。
 *
 * 模板只写「这类接口通常怎么用」，具体模型的差异由 MODEL_RULES 覆盖。
 * 同家族新模型不需要新增模板，只要指纹规则能匹配上。
 */
export interface ProtocolTemplate {
  id: string
  label: string
  /** content namespace 的显示名 key；界面优先用它，label 作为中文回退 */
  labelKey?: string
  adapter?: string
  providerType?: ProviderType
  modes: ModelModeConfig[]
  params: ParamDef[]
  features?: ModelFeature[]
  template?: HttpTemplate
  extraBody?: Record<string, unknown>
  omitBody?: string[]
  /** ready：已有执行器；draft：已有模板但未真机验证；requires-adapter：需要新增代码适配 */
  status?: 'ready' | 'draft' | 'requires-adapter'
}

export interface ModelRule {
  /** 用 remoteModel 匹配，不要带 g 标志 */
  match: RegExp
  template: string
  overrides?: {
    modes?: ModelModeConfig[]
    removeModes?: ModelModeId[]
    params?: Record<string, Partial<ParamDef>>
    features?: ModelFeature[]
  }
}

export interface RawModelRule {
  match: { source: string; flags: string }
  template: string
  overrides?: ModelRule['overrides']
}

export function compileModelRules(raw: readonly RawModelRule[]): ModelRule[] {
  return raw.map((rule) => ({
    ...rule,
    match: new RegExp(rule.match.source, rule.match.flags)
  }))
}

export const PROTOCOL_TEMPLATES: ProtocolTemplate[] = Array.from(
  protocolTemplatesData as unknown as ProtocolTemplate[]
)

export const MODEL_RULES: ModelRule[] = compileModelRules(
  modelRulesData as unknown as RawModelRule[]
)

export function serializeModelRules(): RawModelRule[] {
  return MODEL_RULES.map((rule) => ({
    match: { source: rule.match.source, flags: rule.match.flags },
    template: rule.template,
    ...(rule.overrides ? { overrides: rule.overrides } : {})
  }))
}

export function applyProtocolCatalogOverride(
  templates: readonly ProtocolTemplate[],
  rules: readonly RawModelRule[]
): void {
  PROTOCOL_TEMPLATES.splice(
    0,
    PROTOCOL_TEMPLATES.length,
    ...structuredClone(templates)
  )
  MODEL_RULES.splice(0, MODEL_RULES.length, ...compileModelRules(rules))
}

export function findProtocolTemplate(
  id: string | undefined
): ProtocolTemplate | undefined {
  if (!id) return undefined
  return PROTOCOL_TEMPLATES.find((template) => template.id === id)
}

export function matchModelRule(remoteModel: string): ModelRule | undefined {
  return MODEL_RULES.find((rule) => rule.match.test(remoteModel))
}

export function mergeModeConfigs(
  base: ModelModeConfig[],
  override: ModelModeConfig[]
): ModelModeConfig[] {
  const merged = new Map<ModelModeId, ModelModeConfig>()

  for (const mode of base) {
    merged.set(mode.id, { ...mode })
  }

  for (const mode of override) {
    const existing = merged.get(mode.id)
    merged.set(mode.id, {
      ...existing,
      ...mode,
      ...(existing?.operations || mode.operations
        ? {
            operations: {
              ...(existing?.operations ?? {}),
              ...(mode.operations ?? {})
            }
          }
        : {})
    })
  }

  return [...merged.values()]
}

export function mergeParamDefs(
  base: ParamDef[],
  override: Record<string, Partial<ParamDef>> | undefined
): ParamDef[] {
  if (!override) return base
  return base.map((param) => {
    const patch = override[param.key]
    return patch ? { ...param, ...patch } : param
  })
}

export function applyProtocolTemplate(
  template: ProtocolTemplate,
  rule?: ModelRule
): {
  modes: ModelModeConfig[]
  params: ParamDef[]
  features: ModelFeature[]
  template?: HttpTemplate
  extraBody?: Record<string, unknown>
  omitBody?: string[]
} {
  const overrides = rule?.template === template.id ? rule.overrides : undefined

  return {
    modes: mergeModeConfigs(
      template.modes.filter(
        (mode) => !overrides?.removeModes?.includes(mode.id)
      ),
      overrides?.modes ?? []
    ),
    params: applyParamRoles(mergeParamDefs(template.params, overrides?.params)),
    features: [
      ...new Set([
        ...(template.features ?? []),
        ...(overrides?.features ?? [])
      ])
    ],
    ...(template.template ? { template: template.template } : {}),
    ...(template.extraBody ? { extraBody: template.extraBody } : {}),
    ...(template.omitBody ? { omitBody: template.omitBody } : {})
  }
}
