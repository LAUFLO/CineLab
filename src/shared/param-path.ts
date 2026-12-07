import type { ModelDef, ParamDef } from './provider-schema'
import type { ParamRole } from './output/types'

export type ParamPathToken = string | number

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype'])

/**
 * 解析参数字段路径。
 *
 * 支持：
 * - `generate_audio`
 * - `settings.audio`
 * - `response_format[0].duration`
 * - `a[0][1].b`
 *
 * 不支持字段名本身含点号；返回 null 表示非法路径。
 */
export function parseParamPath(path: string): ParamPathToken[] | null {
  if (!path || !path.trim()) return null
  if (!/^[^.[\]]+(?:\.[^.[\]]+|\[\d+\])*$/.test(path)) return null
  const tokens: ParamPathToken[] = []
  let index = 0

  while (index < path.length) {
    const char = path[index]

    if (char === '.') {
      index += 1
      continue
    }

    if (char === '[') {
      const match = /^\[(\d+)\]/.exec(path.slice(index))
      if (!match) return null
      tokens.push(Number(match[1]))
      index += match[0].length
      continue
    }

    if (char === ']') return null

    const start = index
    while (
      index < path.length &&
      path[index] !== '.' &&
      path[index] !== '[' &&
      path[index] !== ']'
    ) {
      index += 1
    }

    const key = path.slice(start, index)
    if (!key || FORBIDDEN_KEYS.has(key)) return null
    tokens.push(key)
  }

  return tokens.length > 0 ? tokens : null
}

export function isForbiddenParamPath(path: string): boolean {
  const tokens = parseParamPath(path)
  if (!tokens) return true
  return tokens.some(
    (token) => typeof token === 'string' && FORBIDDEN_KEYS.has(token)
  )
}

/**
 * 按路径写入请求体，自动创建中间对象/数组。
 * 与已有结构冲突时抛错，不静默覆盖。
 */
export function setParamPath(
  target: Record<string, unknown>,
  path: string,
  value: unknown
): void {
  const tokens = parseParamPath(path)
  if (!tokens) throw new Error(`非法参数字段名：${path}`)

  let current: unknown = target

  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index]
    const last = index === tokens.length - 1
    const nextToken = tokens[index + 1]
    const expectedArray = typeof nextToken === 'number'

    if (typeof token === 'number') {
      if (!Array.isArray(current)) {
        throw new Error(`参数字段冲突：${path} 需要数组`)
      }
      if (last) {
        current[token] = value
        return
      }
      let next = current[token]
      if (next === undefined || next === null) {
        next = expectedArray ? [] : {}
        current[token] = next
      }
      current = next
      continue
    }

    if (
      current === null ||
      typeof current !== 'object' ||
      Array.isArray(current)
    ) {
      throw new Error(`参数字段冲突：${path} 需要对象`)
    }

    const record = current as Record<string, unknown>
    if (last) {
      record[token] = value
      return
    }

    let next = record[token]
    if (next === undefined || next === null) {
      next = expectedArray ? [] : {}
      record[token] = next
    }
    current = next
  }
}

export function paramPathExists(
  target: Record<string, unknown>,
  path: string
): boolean {
  const tokens = parseParamPath(path)
  if (!tokens) return false

  let current: unknown = target
  for (const token of tokens) {
    if (typeof token === 'number') {
      if (!Array.isArray(current)) return false
      if (!(token in current)) return false
      current = current[token]
      continue
    }
    if (
      current === null ||
      typeof current !== 'object' ||
      Array.isArray(current)
    ) {
      return false
    }
    const record = current as Record<string, unknown>
    if (!(token in record)) return false
    current = record[token]
  }
  return true
}

/** 参数最终写入请求体的路径；省略 wirePath 时等于 key */
export function resolveParamWirePath(param: ParamDef): string {
  return param.wirePath?.trim() || param.key
}

/** 参数是否需要进入 body 直传 */
export function isBodyParam(param: ParamDef): boolean {
  return !param.transport || param.transport === 'body'
}

/**
 * 把旧节点/旧配置里的参数 key 归一化为模型当前 key。
 * 新 key 已存在时以新 key 为准，旧 key 删除。
 */
export function normalizeParamKeys(
  model: ModelDef,
  params: Record<string, unknown>
): Record<string, unknown> {
  let next = params
  for (const def of model.params) {
    if (!def.legacyKey) continue
    if (!(def.legacyKey in next)) continue
    if (next === params) next = { ...params }
    if (next[def.key] === undefined) {
      next[def.key] = next[def.legacyKey]
    }
    delete next[def.legacyKey]
  }
  return next
}

export interface ResolvedParam {
  def: ParamDef
  key: string
  value: unknown
}

/**
 * 按语义 role 取参数值。
 *
 * 适配器只负责值转换，不再硬编码参数 key；用户修改字段名不影响取值。
 * 同一个 role 有多个参数时，按参数定义顺序取第一个有值的。
 */
export function findParamByRole(
  model: ModelDef,
  params: Record<string, unknown>,
  role: ParamRole
): ResolvedParam | undefined {
  for (const def of model.params) {
    if (def.disabled || def.role !== role) continue
    const value = params[def.key]
    if (value === undefined || value === null) continue
    return { def, key: def.key, value }
  }
  return undefined
}

export interface ApplyDeclaredParamsOptions {
  /** 适配器已经处理、不需要再透传的参数 key */
  consumed?: Iterable<string>
  /** 禁止覆盖的核心字段（顶层 token） */
  protect?: Iterable<string>
  /**
   * 是否覆盖适配器已写入的字段；默认 false。
   * 适配器可能已经做过值转换（例如 music_length_ms、sound: on/off），
   * 参数直传只负责补缺失字段，避免把转换后的值覆盖成原始值。
   */
  overwrite?: boolean
}

/**
 * 把模型声明的参数按 wirePath 写入请求体。
 *
 * - 只处理 transport=body 的参数；
 * - consumed 中的参数由适配器做值转换/特殊结构，不重复透传；
 * - undefined / null / NaN 不发送；false 和空字符串会发送；
 * - 核心字段禁止覆盖。
 */
export function applyDeclaredParams(
  body: Record<string, unknown>,
  model: ModelDef,
  params: Record<string, unknown>,
  options: ApplyDeclaredParamsOptions = {}
): void {
  const consumed = new Set(options.consumed ?? [])
  const protect = new Set(options.protect ?? [])

  for (const def of model.params) {
    if (def.disabled || !isBodyParam(def)) continue
    if (consumed.has(def.key)) continue

    const value = params[def.key]
    if (value === undefined || value === null) continue
    if (typeof value === 'number' && Number.isNaN(value)) continue

    const path = resolveParamWirePath(def)
    const tokens = parseParamPath(path)
    if (!tokens) {
      throw new Error(`非法参数字段名：${path}`)
    }
    if (typeof tokens[0] === 'string' && protect.has(tokens[0])) continue
    const isUser = def.origin === 'user'
    if (!isUser && !options.overwrite && paramPathExists(body, path)) continue

    setParamPath(body, path, value)
  }
}

/**
 * multipart 版本：把参数按 wirePath append 成表单字段。
 * 表单不支持嵌套结构，含点号/方括号的路径跳过，由适配器内部处理。
 */
export function applyDeclaredParamsForm(
  form: FormData,
  model: ModelDef,
  params: Record<string, unknown>,
  options: ApplyDeclaredParamsOptions = {}
): void {
  const consumed = new Set(options.consumed ?? [])
  const protect = new Set(options.protect ?? [])

  for (const def of model.params) {
    if (def.disabled || !isBodyParam(def)) continue
    if (consumed.has(def.key)) continue

    const value = params[def.key]
    if (value === undefined || value === null) continue
    if (typeof value === 'number' && Number.isNaN(value)) continue

    const path = resolveParamWirePath(def)
    if (path.includes('.') || path.includes('[')) continue
    if (protect.has(path)) continue
    const isUser = def.origin === 'user'
    if (!isUser && !options.overwrite && form.has(path)) continue
    if (isUser) form.delete(path)

    form.append(
      path,
      typeof value === 'object' ? JSON.stringify(value) : String(value)
    )
  }
}
