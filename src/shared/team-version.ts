/** 团队服务器 API 版本；破坏性变更时递增。 */
export const TEAM_API_VERSION = 1

/** 允许写入的最低客户端 API 版本；更旧客户端只读。 */
export const MIN_CLIENT_API_VERSION = 1

/** 兼容的最近两个客户端大版本的最低版本号。 */
export const MIN_CLIENT_VERSION = '0.6.0'

/** 客户端能力标记：支持项目管理员（manager）角色。 */
export const CLIENT_FEATURE_PROJECT_MANAGER = 'project-manager'

export function compareVersions(a: string, b: string): number {
  const parse = (value: string): number[] =>
    value
      .replace(/^v/i, '')
      .split(/[.-]/)
      .slice(0, 3)
      .map((part) => {
        const number = Number.parseInt(part, 10)
        return Number.isFinite(number) ? number : 0
      })
  const left = parse(a)
  const right = parse(b)
  for (let index = 0; index < 3; index += 1) {
    const difference = (left[index] ?? 0) - (right[index] ?? 0)
    if (difference !== 0) return difference > 0 ? 1 : -1
  }
  return 0
}

export function isClientVersionCompatible(
  apiVersion: number | undefined,
  clientVersion: string | undefined
): boolean {
  if (
    typeof apiVersion !== 'number' ||
    !Number.isFinite(apiVersion) ||
    apiVersion < MIN_CLIENT_API_VERSION
  ) {
    return false
  }
  if (clientVersion && compareVersions(clientVersion, MIN_CLIENT_VERSION) < 0) {
    return false
  }
  return true
}
