export interface RuntimePolicy {
  /** 单次 HTTP 请求总超时（毫秒） */
  timeoutMs?: number
  /** 等待响应头的超时（毫秒） */
  headerTimeoutMs?: number
  /** 轮询间隔（毫秒） */
  pollIntervalMs?: number
  /** 最大轮询次数 */
  pollMaxAttempts?: number
  /** 重试等待序列（毫秒） */
  retryDelaysMs?: number[]
  /** 最大重试次数（缺省按 retryDelaysMs 长度） */
  maxRetries?: number
}

export const RUNTIME_POLICY_LIMITS = {
  timeoutMs: { min: 1000, max: 1_800_000 },
  headerTimeoutMs: { min: 500, max: 1_800_000 },
  pollIntervalMs: { min: 200, max: 60_000 },
  pollMaxAttempts: { min: 1, max: 10_000 },
  retryDelaysMs: { min: 0, max: 60_000, maxItems: 5 },
  maxRetries: { min: 0, max: 5 }
} as const

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function readIntInRange(
  value: unknown,
  min: number,
  max: number
): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value)) return undefined
  const rounded = Math.floor(value)
  if (rounded < min || rounded > max) return undefined
  return rounded
}

/**
 * 校验并规范化运行策略；非法字段写入 errors 并忽略该字段。
 */
export function parseRuntimePolicy(
  value: unknown,
  path: string,
  errors: string[]
): RuntimePolicy | undefined {
  if (value === undefined) return undefined
  if (!isRecord(value)) {
    errors.push(`${path} 必须是对象`)
    return undefined
  }

  const result: RuntimePolicy = {}

  if (value.timeoutMs !== undefined) {
    const v = readIntInRange(
      value.timeoutMs,
      RUNTIME_POLICY_LIMITS.timeoutMs.min,
      RUNTIME_POLICY_LIMITS.timeoutMs.max
    )
    if (v === undefined) {
      errors.push(
        `${path}.timeoutMs 必须在 ${RUNTIME_POLICY_LIMITS.timeoutMs.min}–${RUNTIME_POLICY_LIMITS.timeoutMs.max} 毫秒之间`
      )
    } else result.timeoutMs = v
  }

  if (value.headerTimeoutMs !== undefined) {
    const v = readIntInRange(
      value.headerTimeoutMs,
      RUNTIME_POLICY_LIMITS.headerTimeoutMs.min,
      RUNTIME_POLICY_LIMITS.headerTimeoutMs.max
    )
    if (v === undefined) {
      errors.push(
        `${path}.headerTimeoutMs 必须在 ${RUNTIME_POLICY_LIMITS.headerTimeoutMs.min}–${RUNTIME_POLICY_LIMITS.headerTimeoutMs.max} 毫秒之间`
      )
    } else result.headerTimeoutMs = v
  }

  if (value.pollIntervalMs !== undefined) {
    const v = readIntInRange(
      value.pollIntervalMs,
      RUNTIME_POLICY_LIMITS.pollIntervalMs.min,
      RUNTIME_POLICY_LIMITS.pollIntervalMs.max
    )
    if (v === undefined) {
      errors.push(
        `${path}.pollIntervalMs 必须在 ${RUNTIME_POLICY_LIMITS.pollIntervalMs.min}–${RUNTIME_POLICY_LIMITS.pollIntervalMs.max} 毫秒之间`
      )
    } else result.pollIntervalMs = v
  }

  if (value.pollMaxAttempts !== undefined) {
    const v = readIntInRange(
      value.pollMaxAttempts,
      RUNTIME_POLICY_LIMITS.pollMaxAttempts.min,
      RUNTIME_POLICY_LIMITS.pollMaxAttempts.max
    )
    if (v === undefined) {
      errors.push(
        `${path}.pollMaxAttempts 必须在 ${RUNTIME_POLICY_LIMITS.pollMaxAttempts.min}–${RUNTIME_POLICY_LIMITS.pollMaxAttempts.max} 之间`
      )
    } else result.pollMaxAttempts = v
  }

  if (value.retryDelaysMs !== undefined) {
    if (!Array.isArray(value.retryDelaysMs)) {
      errors.push(`${path}.retryDelaysMs 必须是数字数组`)
    } else if (value.retryDelaysMs.length > RUNTIME_POLICY_LIMITS.retryDelaysMs.maxItems) {
      errors.push(
        `${path}.retryDelaysMs 最多 ${RUNTIME_POLICY_LIMITS.retryDelaysMs.maxItems} 项`
      )
    } else {
      const delays: number[] = []
      let valid = true
      for (const item of value.retryDelaysMs) {
        const v = readIntInRange(
          item,
          RUNTIME_POLICY_LIMITS.retryDelaysMs.min,
          RUNTIME_POLICY_LIMITS.retryDelaysMs.max
        )
        if (v === undefined) {
          valid = false
          break
        }
        delays.push(v)
      }
      if (!valid) {
        errors.push(
          `${path}.retryDelaysMs 每项必须在 ${RUNTIME_POLICY_LIMITS.retryDelaysMs.min}–${RUNTIME_POLICY_LIMITS.retryDelaysMs.max} 毫秒之间`
        )
      } else {
        result.retryDelaysMs = delays
      }
    }
  }

  if (value.maxRetries !== undefined) {
    const v = readIntInRange(
      value.maxRetries,
      RUNTIME_POLICY_LIMITS.maxRetries.min,
      RUNTIME_POLICY_LIMITS.maxRetries.max
    )
    if (v === undefined) {
      errors.push(
        `${path}.maxRetries 必须在 ${RUNTIME_POLICY_LIMITS.maxRetries.min}–${RUNTIME_POLICY_LIMITS.maxRetries.max} 之间`
      )
    } else result.maxRetries = v
  }

  return Object.keys(result).length > 0 ? result : undefined
}

export function mergeRuntimePolicy(
  base?: RuntimePolicy,
  override?: RuntimePolicy
): RuntimePolicy | undefined {
  if (!base && !override) return undefined
  const merged: RuntimePolicy = { ...(base ?? {}), ...(override ?? {}) }
  return Object.keys(merged).length > 0 ? merged : undefined
}
