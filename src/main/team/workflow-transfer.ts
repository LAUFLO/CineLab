import { randomUUID } from 'node:crypto'
import { promises as fs } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, extname, join } from 'node:path'
import { AppError } from '@shared/errors'
import type {
  TeamAssetKind,
  TeamWorkflowEntry
} from '@shared/team-schema'
import type {
  WorkflowPackage,
  WorkflowSaveInput,
  WorkflowSummary
} from '@shared/workflow-schema'
import * as store from './store'
import * as client from './client'
import { landTeamAsset, parseTeamRef } from './asset-landing'
import { buildWorkflow } from '../workflows/build'
import { buildWorkflowThumbnail } from '../workflows/thumbnail'
import { importWorkflowZip, readWorkflow } from '../library/workflows'
import { listPoses } from '../library/poses'
import type { TeamPoseGroup } from '@shared/team-schema'
import { zipDirectory } from '../export/zip'
import { getLibraryRoot } from '../library/config'
import { resolveInside } from '../media/paths'
import { getCurrentProjectRoot } from '../project/manager'

const IMAGE_EXT = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.bmp'])
const VIDEO_EXT = new Set(['.mp4', '.webm', '.mov', '.mkv'])
const AUDIO_EXT = new Set(['.mp3', '.wav', '.m4a', '.ogg'])
const MODEL_EXT = new Set(['.glb', '.gltf'])
const TEXT_EXT = new Set(['.txt', '.md', '.json'])

function kindForPath(file: string): TeamAssetKind | null {
  const ext = extname(file).toLowerCase()
  if (IMAGE_EXT.has(ext)) return 'image'
  if (VIDEO_EXT.has(ext)) return 'video'
  if (AUDIO_EXT.has(ext)) return 'audio'
  if (MODEL_EXT.has(ext)) return 'model'
  if (TEXT_EXT.has(ext)) return 'text'
  return null
}

/** 上传一个本地全局库文件为团队资产（同路径缓存复用）；失败返回 null。 */
async function uploadGlobalFile(
  baseUrl: string,
  token: string,
  libraryRoot: string,
  relPath: string,
  cache: Map<string, string>
): Promise<string | null> {
  const hit = cache.get(relPath)
  if (hit) return hit
  const kind = kindForPath(relPath)
  if (!kind) return null
  try {
    const absolute = resolveInside(libraryRoot, relPath)
    const bytes = await fs.readFile(absolute)
    const asset = await client.uploadLibrary(baseUrl, token, {
      name: basename(relPath),
      kind,
      data: bytes.toString('base64')
    })
    cache.set(relPath, asset.id)
    return asset.id
  } catch {
    return null
  }
}

/** 包内全局素材上传并重绑（global: → global:team:、sourceScope global → team）。 */
async function rebindPackageAssets(
  built: WorkflowPackage,
  serverId: string,
  baseUrl: string,
  token: string,
  libraryRoot: string
): Promise<WorkflowPackage> {
  const cache = new Map<string, string>()
  let missing = built.meta.missingGlobalAssets
  for (const node of built.canvas.nodes) {
    const data = node.data as Record<string, unknown>
    if (Array.isArray(data.refOrder)) {
      const next: string[] = []
      for (const entry of data.refOrder) {
        if (
          typeof entry !== 'string' ||
          !entry.startsWith('global:') ||
          entry.startsWith('global:team:')
        ) {
          next.push(entry as string)
          continue
        }
        const relPath = entry.slice('global:'.length)
        const assetId = await uploadGlobalFile(
          baseUrl,
          token,
          libraryRoot,
          relPath,
          cache
        )
        if (assetId) next.push(`global:team:${assetId}`)
        else {
          missing += 1
          next.push(entry)
        }
      }
      data.refOrder = next
    }
    if (
      data.sourceScope === 'global' &&
      typeof data.sourcePath === 'string'
    ) {
      const assetId = await uploadGlobalFile(
        baseUrl,
        token,
        libraryRoot,
        data.sourcePath,
        cache
      )
      if (assetId) {
        data.sourcePath = `team:${serverId}:${assetId}`
        data.sourceScope = 'team'
      } else {
        missing += 1
      }
    }
  }
  return { ...built, meta: { ...built.meta, missingGlobalAssets: missing } }
}

/**
 * 保存工作流到团队：与本地保存同一 buildWorkflow 产物，
 * 包内全局素材逐个上传为团队资产并重绑引用（global: → global:team: / scope team）。
 */
export async function saveWorkflowToTeam(
  serverId: string,
  input: WorkflowSaveInput,
  overwriteId?: string
): Promise<TeamWorkflowEntry> {
  const server = await store.getServer(serverId)
  if (!server) throw new AppError('team.serverNotFound')
  const session = await store.getSession(serverId)
  if (!session) throw new AppError('team.notSignedIn')

  const projectPath = getCurrentProjectRoot()
  if (!projectPath) throw new AppError('project.openFirst')
  const { package: built, thumbnail } = await buildWorkflow({
    ...input,
    projectPath
  })

  const libraryRoot = await getLibraryRoot()
  const pkg = await rebindPackageAssets(
    built,
    serverId,
    server.url,
    session.token,
    libraryRoot
  )

  if (overwriteId) {
    await client.deleteTeamWorkflow(server.url, session.token, overwriteId)
  }
  return client.createTeamWorkflow(server.url, session.token, {
    name: pkg.name,
    ...(input.description ? { description: input.description } : {}),
    packageData: Buffer.from(JSON.stringify(pkg), 'utf8').toString('base64'),
    thumbnailSvg: thumbnail
  })
}

/** 已存本地工作流一键分享到团队（结构化复制，替换旧信封链路）。 */
export async function shareWorkflowToTeam(
  serverId: string,
  slug: string
): Promise<TeamWorkflowEntry> {
  const server = await store.getServer(serverId)
  if (!server) throw new AppError('team.serverNotFound')
  const session = await store.getSession(serverId)
  if (!session) throw new AppError('team.notSignedIn')

  const built = await readWorkflow(slug)
  const libraryRoot = await getLibraryRoot()
  const pkg = await rebindPackageAssets(
    built,
    serverId,
    server.url,
    session.token,
    libraryRoot
  )
  const thumbnail = buildWorkflowThumbnail(pkg.canvas.nodes, pkg.canvas.edges)
  return client.createTeamWorkflow(server.url, session.token, {
    name: pkg.name,
    ...(pkg.description ? { description: pkg.description } : {}),
    packageData: Buffer.from(JSON.stringify(pkg), 'utf8').toString('base64'),
    thumbnailSvg: thumbnail
  })
}

/** 本地用户姿势组一键分享到团队（视角图逐个上传；分类不存在时先在服务器建分类）。 */
export async function sharePoseToTeam(
  serverId: string,
  poseId: string
): Promise<TeamPoseGroup> {
  const server = await store.getServer(serverId)
  if (!server) throw new AppError('team.serverNotFound')
  const session = await store.getSession(serverId)
  if (!session) throw new AppError('team.notSignedIn')

  const groups = await listPoses()
  const group = groups.find((item) => item.id === poseId)
  if (!group || group.source !== 'user') {
    throw new AppError('team.unsupportedAsset')
  }
  const libraryRoot = await getLibraryRoot()
  const views: { angle: (typeof group.views)[number]['angle']; image: string }[] =
    []
  for (const view of group.views) {
    const absolute = resolveInside(libraryRoot, view.image)
    const bytes = await fs.readFile(absolute)
    const asset = await client.uploadLibrary(server.url, session.token, {
      name: `${group.name}-${view.angle}${extname(view.image) || '.png'}`,
      kind: 'image',
      data: bytes.toString('base64')
    })
    views.push({ angle: view.angle, image: `team:${asset.id}` })
  }
  const coverIndex = group.views.findIndex(
    (view) => view.image === group.cover
  )
  try {
    await client.saveTeamPoseCategory(server.url, session.token, group.category)
  } catch {
    // 分类已存在（官方常量或已建）时忽略
  }
  return client.saveTeamPose(server.url, session.token, {
    name: group.name,
    ...(group.nameEn ? { nameEn: group.nameEn } : {}),
    category: group.category,
    views,
    ...(coverIndex >= 0 && views[coverIndex]
      ? { coverAngle: views[coverIndex].angle }
      : {})
  })
}

export interface TeamWorkflowInstantiateResult {
  slug: string
  summary: WorkflowSummary
  warnings: string[]
}

/**
 * 实例化团队工作流：下载包体 → 团队素材落地为本地 global 引用 →
 * 打 ZIP 走既有 importWorkflowZip 落成本地工作流（深拷贝语义，与本地 apply 一致）。
 */
export async function instantiateTeamWorkflow(
  serverId: string,
  entryId: string
): Promise<TeamWorkflowInstantiateResult> {
  const server = await store.getServer(serverId)
  if (!server) throw new AppError('team.serverNotFound')
  const session = await store.getSession(serverId)
  if (!session) throw new AppError('team.notSignedIn')

  const entries = await client.listTeamWorkflows(server.url, session.token)
  const entry = entries.find((item) => item.id === entryId)
  if (!entry) {
    throw new AppError('team.requestFailed', { message: 'workflow_not_found' })
  }
  const bytes = await client.downloadTeamWorkflowPackage(
    server.url,
    session.token,
    entryId
  )
  const pkg = JSON.parse(bytes.toString('utf8')) as WorkflowPackage
  const warnings: string[] = []

  for (const node of pkg.canvas.nodes) {
    const data = node.data as Record<string, unknown>
    if (Array.isArray(data.refOrder)) {
      const next: string[] = []
      for (const refEntry of data.refOrder) {
        if (
          typeof refEntry !== 'string' ||
          !refEntry.startsWith('global:team:')
        ) {
          next.push(refEntry as string)
          continue
        }
        const assetId = refEntry.slice('global:team:'.length)
        try {
          const rel = await landTeamAsset(serverId, assetId)
          next.push(`global:${rel}`)
        } catch {
          warnings.push(`引用的团队素材下载失败：${assetId}`)
          next.push(refEntry)
        }
      }
      data.refOrder = next
    }
    if (
      typeof data.sourcePath === 'string' &&
      (data.sourceScope === 'team' || data.sourcePath.startsWith('team:'))
    ) {
      const parsed = parseTeamRef(data.sourcePath)
      const assetId = parsed?.assetId ?? ''
      try {
        const rel = await landTeamAsset(parsed?.serverId ?? serverId, assetId)
        data.sourcePath = rel
        data.sourceScope = 'global'
      } catch {
        warnings.push(`引用的团队素材下载失败：${assetId}`)
        delete data.sourcePath
        delete data.sourceScope
      }
    }
  }

  const tempDir = join(tmpdir(), `cinelab-team-workflow-${randomUUID()}`)
  const zipPath = join(tmpdir(), `cinelab-team-workflow-${randomUUID()}.zip`)
  try {
    await fs.mkdir(tempDir, { recursive: true })
    await fs.writeFile(
      join(tempDir, 'workflow.json'),
      `${JSON.stringify(pkg, null, 2)}\n`,
      'utf8'
    )
    const thumbnail =
      entry.thumbnailSvg ??
      buildWorkflowThumbnail(pkg.canvas.nodes, pkg.canvas.edges)
    await fs.writeFile(join(tempDir, 'thumbnail.svg'), thumbnail, 'utf8')
    const rootName =
      pkg.name.replace(/[\\/:*?"<>|.]/g, '-').slice(0, 60) || 'workflow'
    await zipDirectory(tempDir, zipPath, { rootName })
    const result = await importWorkflowZip(zipPath)
    return {
      slug: result.summary.slug,
      summary: result.summary,
      warnings: [...warnings, ...result.warnings]
    }
  } finally {
    await fs.rm(tempDir, { recursive: true, force: true }).catch(() => undefined)
    await fs.rm(zipPath, { force: true }).catch(() => undefined)
  }
}
