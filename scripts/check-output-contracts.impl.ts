import { effectiveCapabilities } from '../src/shared/capabilities'
import { inferOutputContract, resolveGenerationPlan } from '../src/shared/output'
import { validateOutputContract } from '../src/shared/output/validation'
import {
  MODEL_PRESETS,
  applyParamRoles,
  type Capability,
  type ModelDef
} from '../src/shared/provider-schema'
import {
  PROTOCOL_TEMPLATES,
  type ProtocolTemplate
} from '../src/shared/protocol-templates'
import { getModelModeDefinition } from '../src/shared/model-modes'

const GEOMETRY_KEYS = new Set([
  'ratio',
  'aspect_ratio',
  'size',
  'resolution',
  'width',
  'height',
  'duration',
  'seconds'
])

function defaultsFor(model: ModelDef): Record<string, unknown> {
  const values: Record<string, unknown> = {}
  for (const param of model.params) {
    if (param.disabled) continue
    if (param.defaultValue !== undefined) values[param.key] = param.defaultValue
  }
  return values
}

function templateModel(template: ProtocolTemplate): ModelDef {
  const output = getModelModeDefinition(template.modes[0]?.id ?? 't2v')?.output
  return {
    id: template.id,
    name: template.label,
    capability: (output === 'image' ? 'image.t2i' : 'video.t2v') as Capability,
    remoteModel: template.id,
    params: applyParamRoles(template.params),
    protocol: template.id,
    adapter: template.adapter,
    modes: template.modes,
    features: template.features
  }
}

function checkModel(
  source: string,
  model: ModelDef,
  errors: string[]
): void {
  const contract = inferOutputContract(model)
  const modes = (model.modes ?? []).map((mode) =>
    typeof mode === 'string' ? mode : mode.id
  )
  const editOnly =
    modes.length > 0 &&
    modes.every((mode) => mode === 'video-edit' || mode === 'video-extend')
  const isMedia =
    model.capability.startsWith('image.') ||
    model.capability === 'video.t2v'
  if (isMedia && !editOnly && contract.strategy === 'none') {
    errors.push(`${source}/${model.id}: 没有可解析的 OutputContract`)
  }

  const validation = validateOutputContract(model, contract)
  for (const issue of validation.errors) {
    errors.push(
      `${source}/${model.id}: ${issue.code}${issue.detail ? `（${issue.detail}）` : ''}`
    )
  }

  try {
    const plan = resolveGenerationPlan({
      model,
      params: defaultsFor(model),
      prompt: 'contract check'
    })
    if (!plan || typeof plan.strategy !== 'string') {
      errors.push(`${source}/${model.id}: resolveGenerationPlan 返回无效结果`)
    }
  } catch (error) {
    errors.push(
      `${source}/${model.id}: resolveGenerationPlan 抛错：${error instanceof Error ? error.message : String(error)}`
    )
  }

  for (const param of model.params) {
    if (!GEOMETRY_KEYS.has(param.key)) continue
    if (param.role) continue
    errors.push(`${source}/${model.id}: 几何参数 ${param.key} 缺少 role`)
  }

  const gaps = effectiveCapabilities(model).gaps.filter(
    (gap) => gap.kind === 'param'
  )
  for (const gap of gaps) {
    errors.push(`${source}/${model.id}: ${gap.message}`)
  }
}

export function checkOutputContracts(): string[] {
  const errors: string[] = []
  for (const model of MODEL_PRESETS) {
    checkModel('preset', model, errors)
  }
  for (const template of PROTOCOL_TEMPLATES) {
    checkModel('template', templateModel(template), errors)
  }
  return [...new Set(errors)]
}
