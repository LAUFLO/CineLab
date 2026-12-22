export type DiscoveryFormat = 'openai' | 'openrouter' | 'litellm' | 'custom'

export const DISCOVERY_FORMATS: DiscoveryFormat[] = [
  'openai',
  'openrouter',
  'litellm',
  'custom'
]

export interface DiscoveryFields {
  name?: string
  context?: string
  inputModalities?: string
  outputModalities?: string
  maxOutput?: string
  pricing?: string
}

export interface ProviderDiscovery {
  format: DiscoveryFormat
  method?: 'GET' | 'POST'
  /** 模型列表路径：/ 开头相对 origin，其余相对 baseUrl 追加 */
  path?: string
  headers?: Record<string, string>
  query?: Record<string, string>
  body?: unknown
  resultPath?: string
  idPath?: string
  fields?: DiscoveryFields
  timeoutMs?: number
}

export interface ProviderProbe {
  method: 'GET' | 'POST'
  path: string
  headers?: Record<string, string>
  query?: Record<string, string>
  body?: unknown
  acceptStatus?: number[]
  successPath?: string
}

export interface DiscoveredModel {
  id: string
  name?: string
  context?: number
  inputModalities?: string[]
  outputModalities?: string[]
  maxOutput?: number
  pricing?: unknown
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function readString(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined
}

function readStringRecord(
  value: unknown,
  path: string,
  errors: string[]
): Record<string, string> | undefined {
  if (value === undefined) return undefined
  if (!isRecord(value)) {
    errors.push(`${path} 必须是对象`)
    return undefined
  }
  const result: Record<string, string> = {}
  for (const [key, entry] of Object.entries(value)) {
    if (typeof entry !== 'string') {
      errors.push(`${path}.${key} 必须是字符串`)
      continue
    }
    result[key] = entry
  }
  return Object.keys(result).length > 0 ? result : undefined
}

export function parseProviderDiscovery(
  value: unknown,
  path: string,
  errors: string[]
): ProviderDiscovery | undefined {
  if (value === undefined) return undefined
  if (!isRecord(value)) {
    errors.push(`${path} 必须是对象`)
    return undefined
  }
  const format = readString(value.format)
  if (!format || !DISCOVERY_FORMATS.includes(format as DiscoveryFormat)) {
    errors.push(`${path}.format 必须是 ${DISCOVERY_FORMATS.join(' / ')}`)
    return undefined
  }
  const method = value.method === 'POST' ? 'POST' : value.method === 'GET' ? 'GET' : undefined
  const pathValue = readString(value.path)
  const headers = readStringRecord(value.headers, `${path}.headers`, errors)
  const query = readStringRecord(value.query, `${path}.query`, errors)
  const resultPath = readString(value.resultPath)
  const idPath = readString(value.idPath)
  let fields: DiscoveryFields | undefined
  if (value.fields !== undefined) {
    if (!isRecord(value.fields)) {
      errors.push(`${path}.fields 必须是对象`)
    } else {
      fields = {
        ...(readString(value.fields.name) ? { name: readString(value.fields.name) } : {}),
        ...(readString(value.fields.context) ? { context: readString(value.fields.context) } : {}),
        ...(readString(value.fields.inputModalities)
          ? { inputModalities: readString(value.fields.inputModalities) }
          : {}),
        ...(readString(value.fields.outputModalities)
          ? { outputModalities: readString(value.fields.outputModalities) }
          : {}),
        ...(readString(value.fields.maxOutput)
          ? { maxOutput: readString(value.fields.maxOutput) }
          : {}),
        ...(readString(value.fields.pricing) ? { pricing: readString(value.fields.pricing) } : {})
      }
    }
  }
  const timeoutMs =
    typeof value.timeoutMs === 'number' && Number.isFinite(value.timeoutMs)
      ? Math.max(1000, Math.min(120_000, Math.floor(value.timeoutMs)))
      : undefined
  return {
    format: format as DiscoveryFormat,
    ...(method ? { method } : {}),
    ...(pathValue ? { path: pathValue } : {}),
    ...(headers ? { headers } : {}),
    ...(query ? { query } : {}),
    ...(value.body !== undefined ? { body: value.body } : {}),
    ...(resultPath ? { resultPath } : {}),
    ...(idPath ? { idPath } : {}),
    ...(fields ? { fields } : {}),
    ...(timeoutMs ? { timeoutMs } : {})
  }
}

export function parseProviderProbe(
  value: unknown,
  path: string,
  errors: string[]
): ProviderProbe | undefined {
  if (value === undefined) return undefined
  if (!isRecord(value)) {
    errors.push(`${path} 必须是对象`)
    return undefined
  }
  const method = value.method === 'POST' ? 'POST' : 'GET'
  const probePath = readString(value.path)
  if (!probePath) {
    errors.push(`${path}.path 不能为空`)
    return undefined
  }
  const headers = readStringRecord(value.headers, `${path}.headers`, errors)
  const query = readStringRecord(value.query, `${path}.query`, errors)
  let acceptStatus: number[] | undefined
  if (value.acceptStatus !== undefined) {
    if (
      !Array.isArray(value.acceptStatus) ||
      value.acceptStatus.some(
        (item) => typeof item !== 'number' || !Number.isInteger(item) || item < 100 || item > 599
      )
    ) {
      errors.push(`${path}.acceptStatus 必须是 HTTP 状态码数组`)
    } else {
      acceptStatus = value.acceptStatus as number[]
    }
  }
  const successPath = readString(value.successPath)
  return {
    method,
    path: probePath,
    ...(headers ? { headers } : {}),
    ...(query ? { query } : {}),
    ...(value.body !== undefined ? { body: value.body } : {}),
    ...(acceptStatus ? { acceptStatus } : {}),
    ...(successPath ? { successPath } : {})
  }
}
