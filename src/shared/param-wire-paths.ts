import type { ModelDef, ParamDef, ParamTransport } from './provider-schema'
import defaults from './model-param-defaults.json'

interface ParamWireRule {
  match?: string
  protocol?: string
  fields: Record<
    string,
    { wirePath?: string; transport?: ParamTransport }
  >
}

interface CompiledRule extends ParamWireRule {
  regex?: RegExp
}

const RULES: CompiledRule[] = (defaults as unknown as ParamWireRule[]).map((rule) => ({
  ...rule,
  ...(rule.match ? { regex: new RegExp(rule.match, 'i') } : {})
}))

function matches(model: ModelDef, rule: CompiledRule): boolean {
  if (rule.protocol && model.protocol === rule.protocol) return true
  return Boolean(rule.regex && rule.regex.test(model.remoteModel))
}

/**
 * 给内置模型的参数补最终发送路径。
 *
 * 规则存放在 model-param-defaults.json，是模型参数数据，不是按供应商
 * 写死的运行时代码。用户显式设置的 wirePath / transport 优先。
 */
function fieldsFor(model: ModelDef): Record<
  string,
  { wirePath?: string; transport?: ParamTransport }
> {
  const matched = RULES.filter((rule) => matches(model, rule))
  return Object.assign(
    {},
    ...matched.map((rule) => rule.fields)
  ) as Record<string, { wirePath?: string; transport?: ParamTransport }>
}

/**
 * 按模型 wire 规则解析一个语义参数名的最终字段。
 *
 * 常用参数模板只带语义 key（duration / ratio / size），由这里统一映射成
 * 当前模型真正发送的字段名。这样自定义模型即使没有内置预设，也不会把
 * 旧字段名直接写进配置。
 */
export function resolveParamWireField(
  model: Pick<ModelDef, 'remoteModel'> & Partial<Pick<ModelDef, 'protocol'>>,
  key: string
): { key: string; transport?: ParamTransport } {
  const patch = fieldsFor(model as ModelDef)[key]
  const wirePath = patch?.wirePath?.trim()
  return {
    key: wirePath && wirePath !== key ? wirePath : key,
    ...(patch?.transport ? { transport: patch.transport } : {})
  }
}

/** 只迁移旧 key，不套用 control/transport 等内置默认值 */
export function migrateParamKeys(
  model: ModelDef,
  params: ParamDef[]
): ParamDef[] {
  const fields = fieldsFor(model)
  let changed = false
  const next = params.map((param) => {
    const patch = fields[param.key]
    const target = param.wirePath?.trim() || patch?.wirePath
    if (!target || target === param.key) return param
    changed = true
    return {
      ...param,
      key: target,
      legacyKey: param.legacyKey ?? param.key,
      wirePath: undefined
    }
  })
  return changed ? next : params
}

export function applyParamWirePaths(model: ModelDef): ModelDef {
  const fields = fieldsFor(model)
  if (Object.keys(fields).length === 0) return model

  let changed = false
  const params = model.params.map((param) => {
    // 用户参数不套用内置 control/transport 默认值
    if (param.origin === 'user') return param
    const patch = fields[param.key]
    if (!patch) return param

    const next: ParamDef = { ...param }
    let touched = false

    if (patch.transport && param.transport === undefined) {
      next.transport = patch.transport
      touched = true
    }

    const targetPath = param.wirePath?.trim() || patch.wirePath
    if (targetPath) {
      if (targetPath !== param.key) {
        next.key = targetPath
        next.legacyKey = param.legacyKey ?? param.key
        delete next.wirePath
        touched = true
      } else if (next.wirePath !== undefined) {
        delete next.wirePath
        touched = true
      }
    }

    if (!touched) return param
    changed = true
    return next
  })

  return changed ? { ...model, params } : model
}
