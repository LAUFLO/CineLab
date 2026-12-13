import type { ReferenceScope } from '@shared/asset-schema'
import { useProjectStore } from '../stores/project'

/**
 * 生成 cinelab-asset:// 地址。
 * 每一段单独编码，避免中文、空格和 # ? 等字符破坏 URL 结构。
 *
 * host 约定：
 * - local：当前项目根目录
 * - global：全局素材库根目录
 * - style：官方风格库根目录
 * - pose：官方动作姿势库根目录
 */
export function assetUrl(
  path: string,
  scope: ReferenceScope | 'style' = 'project'
): string {
  if (scope === 'project') {
    const remote = useProjectStore.getState().remote
    // 已缓存到本地投影的资产直接走本地协议，未命中才走远程 HTTP。
    if (remote && !remote.cachedAssetPaths?.includes(path)) {
      const encoded = path
        .split('/')
        .filter(Boolean)
        .map((segment) => encodeURIComponent(segment))
        .join('/')
      return `${remote.assetBaseUrl}/${encoded}?token=${encodeURIComponent(
        remote.assetToken
      )}`
    }
  }

  const host =
    scope === 'global'
      ? 'global'
      : scope === 'style'
        ? 'style'
        : scope === 'official'
          ? 'pose'
          : 'local'
  const encoded = path
    .split('/')
    .filter(Boolean)
    .map((segment) => encodeURIComponent(segment))
    .join('/')

  return `cinelab-asset://${host}/${encoded}`
}
