import type { PoseGroup, PoseView } from '@shared/pose-schema'
import { assetUrl } from './asset-url'
import { isTeamRef, teamAssetUrl } from './team-asset-url'

/** 官方姿势走 pose host，用户姿势走全局素材库，团队姿势走服务器直链。 */
export function poseCoverUrl(group: PoseGroup, view?: PoseView): string {
  const target = view ?? group.views[0]
  if (!target) return ''
  if (isTeamRef(target.cover)) return teamAssetUrl(target.cover)
  return assetUrl(
    target.cover,
    group.source === 'official' ? 'official' : 'global'
  )
}

export function poseImageUrl(group: PoseGroup, view?: PoseView): string {
  const target = view ?? group.views[0]
  if (!target) return ''
  if (isTeamRef(target.image)) return teamAssetUrl(target.image)
  return assetUrl(
    target.image,
    group.source === 'official' ? 'official' : 'global'
  )
}
