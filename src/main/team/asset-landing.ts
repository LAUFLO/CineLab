import { promises as fs } from 'node:fs'
import { extname, join } from 'node:path'
import { AppError } from '@shared/errors'
import * as store from './store'
import * as client from './client'
import { getLibraryRoot } from '../library/config'

export interface ParsedTeamRef {
  serverId?: string
  assetId: string
}

/**
 * 解析团队资产引用：
 * - `team:<serverId>:<assetId>`（节点快照完整形态）
 * - `team:<assetId>`（组内数据相对形态，生成链不使用）
 */
export function parseTeamRef(path: string): ParsedTeamRef | null {
  if (!path.startsWith('team:')) return null
  const rest = path.slice('team:'.length)
  const sep = rest.indexOf(':')
  if (sep < 0) return { assetId: rest }
  return { serverId: rest.slice(0, sep), assetId: rest.slice(sep + 1) }
}

/**
 * 把团队资产字节下载并落到本地全局库 `.team-cache/<assetId><ext>`，
 * 返回相对库根的 POSIX 路径（命中缓存则直接返回，不重复下载）。
 * 与 team:download-library-asset 的区别：不经 addAsset 再入库，直接供生成读图。
 */
export async function landTeamAsset(
  serverId: string,
  assetId: string
): Promise<string> {
  const server = await store.getServer(serverId)
  if (!server) throw new AppError('team.serverNotFound')
  const session = await store.getSession(serverId)
  if (!session) throw new AppError('team.notSignedIn')

  const libraryRoot = await getLibraryRoot()
  const cacheDir = join(libraryRoot, '.team-cache')
  await fs.mkdir(cacheDir, { recursive: true })
  const existing = (await fs.readdir(cacheDir)).find((name) =>
    name.startsWith(`${assetId}.`)
  )
  if (existing) return `.team-cache/${existing}`

  const assets = await client.listLibrary(server.url, session.token)
  const asset = assets.find((item) => item.id === assetId)
  if (!asset) throw new AppError('team.requestFailed', { message: 'asset_not_found' })
  const ext = extname(asset.name) || '.bin'
  const bytes = await client.downloadLibraryBytes(
    server.url,
    session.token,
    assetId
  )
  await fs.writeFile(join(cacheDir, `${assetId}${ext}`), bytes)
  return `.team-cache/${assetId}${ext}`
}
