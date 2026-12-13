import { AppError } from '@shared/errors'
import { promises as fs } from 'node:fs'
import { resolve } from 'node:path'
import type { ReferenceScope } from '@shared/asset-schema'
import { getLibraryRoot } from '../library/config'
import { officialPosesRoot } from '../library/poses'
import { landTeamAsset, parseTeamRef } from '../team/asset-landing'

export function resolveInside(root: string, relative: string): string {
  const absolute = resolve(root, relative)
  const rootResolved = resolve(root)

  const inside =
    absolute === rootResolved ||
    absolute.startsWith(`${rootResolved}\\`) ||
    absolute.startsWith(`${rootResolved}/`)

  if (!inside)
    throw new AppError('media.pathOutsideProject', undefined, '路径不在当前项目内')
  return absolute
}

/**
 * 媒体输入路径解析：优先项目内，找不到再按全局资产库根解析。
 * 画布节点的 output 可能来自全局资产库，调用方只带相对路径。
 */
export async function resolveMediaPath(
  projectRoot: string,
  relative: string,
  scope?: ReferenceScope
): Promise<string> {
  const libraryRoot = await getLibraryRoot()
  // 团队引用：先下载落地到本地缓存再解析
  if (scope === 'team' || relative.startsWith('team:')) {
    const parsed = parseTeamRef(relative)
    if (!parsed?.serverId) {
      throw new AppError('media.assetFileMissing', undefined, '团队素材引用缺少服务器信息')
    }
    const landed = await landTeamAsset(parsed.serverId, parsed.assetId)
    return resolveInside(libraryRoot, landed)
  }
  const candidates =
    scope === 'official'
      ? [resolveInside(officialPosesRoot(), relative)]
      : scope === 'global'
        ? [resolveInside(libraryRoot, relative), resolveInside(projectRoot, relative)]
        : [resolveInside(projectRoot, relative), resolveInside(libraryRoot, relative)]

  for (const candidate of candidates) {
    try {
      await fs.access(candidate)
      return candidate
    } catch {
      // 继续尝试下一个根目录
    }
  }

  throw new AppError('media.assetFileMissing', undefined, '素材文件不存在或已被移动')
}
