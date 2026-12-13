export type LogLevel = 'info' | 'warn' | 'error'

export interface LogFields {
  requestId?: string
  method?: string
  path?: string
  status?: number
  durationMs?: number
  userId?: string
  code?: string
  [key: string]: unknown
}

/** 服务端结构化日志：每行一个 JSON，便于采集与按 requestId 追踪。 */
export function logJson(
  level: LogLevel,
  message: string,
  fields: LogFields = {}
): void {
  const entry = {
    ts: new Date().toISOString(),
    level,
    msg: message,
    ...fields
  }
  process.stdout.write(`${JSON.stringify(entry)}\n`)
}
