export type FeatureName = 'teamMatting' | 'offsiteBackup' | 'auditAlerts'

const DEFAULT_FLAGS: Record<FeatureName, boolean> = {
  teamMatting: true,
  offsiteBackup: true,
  auditAlerts: true
}

/**
 * 从 CINELAB_FEATURES 读取灰度开关：
 * `teamMatting=0,offsiteBackup=1` 或 `-teamMatting,+offsiteBackup`。
 */
export function featureFlags(
  env: NodeJS.ProcessEnv = process.env
): Record<FeatureName, boolean> {
  const flags = { ...DEFAULT_FLAGS }
  const raw = env.CINELAB_FEATURES?.trim()
  if (!raw) return flags
  for (const token of raw.split(',')) {
    const value = token.trim()
    if (!value) continue
    const match = /^([+-]?)([A-Za-z]+)(?:=(0|1|true|false|on|off))?$/.exec(value)
    if (!match) continue
    const name = match[2] as FeatureName
    if (!(name in flags)) continue
    if (match[1] === '-') flags[name] = false
    else if (match[1] === '+') flags[name] = true
    else if (match[3]) flags[name] = !['0', 'false', 'off'].includes(match[3])
  }
  return flags
}

export function featureEnabled(
  name: FeatureName,
  env: NodeJS.ProcessEnv = process.env
): boolean {
  return featureFlags(env)[name]
}
