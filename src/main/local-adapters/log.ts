const SECRET_PATTERNS: Array<[RegExp, string]> = [
  [/(sk-[A-Za-z0-9_-]{8,})/g, 'sk-***'],
  [/(Bearer\s+)[A-Za-z0-9._-]{8,}/gi, '$1***'],
  [/(x-api-key["':\s]+)[A-Za-z0-9._-]{8,}/gi, '$1***'],
  [/(api[_-]?key["':\s=]+)[A-Za-z0-9._-]{8,}/gi, '$1***'],
  [/(secret[_-]?key["':\s=]+)[A-Za-z0-9._-]{8,}/gi, '$1***'],
  [/(token["':\s=]+)[A-Za-z0-9._-]{16,}/gi, '$1***']
]

/** 插件日志脱敏：Key/token/Authorization 不能进入日志或 repair-request */
export function redactSecrets(line: string): string {
  return SECRET_PATTERNS.reduce(
    (current, [pattern, replacement]) => current.replace(pattern, replacement),
    line
  )
}

export class AdapterLog {
  private readonly lines: string[] = []

  constructor(private readonly limit = 200) {}

  push(message: string): void {
    this.lines.push(`${new Date().toISOString()} ${redactSecrets(message)}`)
    if (this.lines.length > this.limit) {
      this.lines.splice(0, this.lines.length - this.limit)
    }
  }

  tail(count = 50): string[] {
    return this.lines.slice(-count)
  }
}
