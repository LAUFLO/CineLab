import { useTeamStore } from '../stores/team'

const TEAM_REF_PREFIX = 'team:'

export function isTeamRef(ref: string | undefined | null): ref is string {
  return typeof ref === 'string' && ref.startsWith(TEAM_REF_PREFIX)
}

export function teamRefAssetId(ref: string): string {
  return ref.slice(TEAM_REF_PREFIX.length)
}

/** 团队实体图片引用（`team:<assetId>`）→ 已缓存直链；未缓存返回空串（组件负责预热）。 */
export function teamAssetUrl(ref: string): string {
  return useTeamStore.getState().fileUrls[teamRefAssetId(ref)] ?? ''
}

/** 收集引用中的团队 assetId，供组件挂载时预热 URL 缓存。 */
export function teamRefIds(refs: readonly (string | undefined | null)[]): string[] {
  const ids: string[] = []
  for (const ref of refs) {
    if (isTeamRef(ref)) ids.push(teamRefAssetId(ref))
  }
  return ids
}
