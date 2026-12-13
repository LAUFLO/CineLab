import type { StyleCard } from '@shared/style-schema'
import { assetUrl } from './asset-url'
import { isTeamRef, teamAssetUrl } from './team-asset-url'

/** 官方封面走 style host，自定义封面走全局素材库，团队封面走服务器直链。 */
export function styleCoverUrl(style: StyleCard): string {
  if (isTeamRef(style.cover)) return teamAssetUrl(style.cover)
  return assetUrl(style.cover, style.source === 'official' ? 'style' : 'global')
}
