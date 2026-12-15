import { existsSync, statSync } from 'node:fs'
import { extname, relative, resolve, sep } from 'node:path'
import { getCurrentProjectRoot } from '../project/manager'
import { getLibraryRoot } from '../library/config'
import { officialStylesRoot } from '../library/styles'
import { officialPosesRoot } from '../library/poses'

export type MediaScope = 'project' | 'global' | 'style' | 'pose'

export interface ResolvedMedia {
  path: string
  isVideo: boolean
  isImage: boolean
}

const VIDEO_EXTS = new Set(['.mp4', '.mov', '.webm', '.mkv', '.m4v'])
const IMAGE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.bmp', '.svg'])

async function scopeRoot(scope: MediaScope): Promise<string | null> {
  if (scope === 'project') return getCurrentProjectRoot()
  if (scope === 'global') {
    try {
      return await getLibraryRoot()
    } catch {
      return null
    }
  }
  if (scope === 'style') return officialStylesRoot()
  return officialPosesRoot()
}

/** 解析 /api/media/{scope}/{path}，路径必须落在对应根目录内 */
export async function resolveScopedMedia(
  scope: MediaScope,
  relPath: string
): Promise<ResolvedMedia | null> {
  const root = await scopeRoot(scope)
  if (!root) return null
  const normalized = relPath.split('/').filter(Boolean).join(sep)
  const full = resolve(root, normalized)
  const rel = relative(root, full)
  if (rel.startsWith(`..${sep}`) || rel === '..' || rel.startsWith('..')) return null
  if (!existsSync(full)) return null
  try {
    if (!statSync(full).isFile()) return null
  } catch {
    return null
  }
  const ext = extname(full).toLowerCase()
  return {
    path: full,
    isVideo: VIDEO_EXTS.has(ext),
    isImage: IMAGE_EXTS.has(ext)
  }
}