import {
  POSE_CATEGORIES,
  type PoseCategoryEntry,
  type PoseGroup
} from '@shared/pose-schema'
import type {
  TeamPoseCategory,
  TeamPoseGroup
} from '@shared/team-schema'

/** 团队实体 → 本地组件展示形态（source 恒 'user'，图片引用 `team:<assetId>` 由 pose-url 解析）。 */
export function teamPoseToGroup(group: TeamPoseGroup): PoseGroup {
  return {
    id: group.id,
    name: group.name,
    nameEn: group.nameEn,
    series: group.series,
    category: group.category,
    cover: group.cover,
    views: group.views.map((view) => ({ ...view })),
    source: 'user',
    version: group.version
  }
}

export function teamPosesToGroups(groups: TeamPoseGroup[]): PoseGroup[] {
  return groups.map(teamPoseToGroup)
}

export function isTeamPoseGroup(group: PoseGroup): boolean {
  return group.id.startsWith('pose_')
}

/** 官方常量分类（只读，团队分类表与此合并展示）。 */
export function officialPoseCategoryEntries(): PoseCategoryEntry[] {
  return POSE_CATEGORIES.map((name) => ({ name, source: 'official' as const }))
}

export function teamPoseCategoryEntries(
  categories: TeamPoseCategory[]
): PoseCategoryEntry[] {
  return categories.map((category) => category.entry)
}
