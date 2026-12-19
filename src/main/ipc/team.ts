import { handle } from './handle'
import { dialogText } from './dialog'
import { AppError } from '@shared/errors'
import { app, BrowserWindow, dialog, nativeImage, shell, type OpenDialogOptions } from 'electron'
import { promises as fs, type Dirent } from 'node:fs'
import { join, resolve, relative, isAbsolute, basename, extname, sep } from 'node:path'
import type { LibraryAsset } from '@shared/library-schema'
import type {
  ImportAssetFile,
  ImportCanvasFile,
  ImportDocFile,
  ImportProjectBundle,
  PresenceCursor,
  PresenceViewport,
  ProjectAcl,
  ServerAddInput,
  ServerLoginInput,
  ServerProject,
  ServerRegisterInput,
  ServerUser,
  TeamAsset,
  TeamAssetCategory,
  TeamAssetKind,
  TeamAssetPatch
} from '@shared/team-schema'
import type { PoseSaveInput } from '@shared/pose-schema'
import type { StyleSaveInput } from '@shared/style-schema'
import type { PaletteSaveInput } from '@shared/palette-schema'
import type { TemplateInput } from '@shared/library-schema'
import type {
  WorkflowPackage,
  WorkflowSaveInput
} from '@shared/workflow-schema'
import {
  instantiateTeamWorkflow,
  saveWorkflowToTeam,
  sharePoseToTeam,
  shareWorkflowToTeam
} from '../team/workflow-transfer'
import { addAsset } from '../library/store'
import { getLibraryRoot } from '../library/config'
import type { ExportResult } from '@shared/ipc-contract'
import * as store from '../team/store'
import * as client from '../team/client'
import {
  setActiveRemote,
  clearActiveRemote,
  getActiveRemote
} from '../team/active'
import {
  connectRealtime,
  disconnectRealtime,
  ensureRealtime,
  sendRealtimeOp,
  sendRealtimePresence
} from '../team/realtime'
import { buildSharePayload, importSharePayload } from '../team/config-share'
import { readDeploymentSop } from '../team/deployment-sop'
import { prepareRemoteDownload } from '../mobile/downloads'
import { normalizeProjectCover, setCurrentProjectRoot } from '../project/manager'
import {
  collectAssetPaths,
  ensureWorkspace,
  listLocalAssets
} from '../team/workspace'
import {
  attachWorkspace,
  prefetchAssets,
  reconcileCanvasAssets,
  retryAllUploads
} from '../team/asset-sync'

const MAX_IMPORT_FILE = 20 * 1024 * 1024
const MAX_IMPORT_TOTAL = 45 * 1024 * 1024
const MAX_LIBRARY_FILE = 20 * 1024 * 1024

const IMAGE_EXT = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.bmp'])
const VIDEO_EXT = new Set(['.mp4', '.webm', '.mov', '.mkv'])
const AUDIO_EXT = new Set(['.mp3', '.wav', '.m4a', '.ogg'])
const MODEL_EXT = new Set(['.glb', '.gltf'])
const TEXT_EXT = new Set(['.txt', '.md', '.json'])

/** 由 dataUrl 的 mime 推断图片扩展名（团队特殊库图片上传命名用）。 */
function imageExtFromDataUrl(dataUrl: string): string {
  const mime = /^data:image\/([a-z0-9.+-]+)[;,]/i.exec(dataUrl)?.[1]?.toLowerCase()
  if (mime === 'jpeg' || mime === 'jpg') return '.jpg'
  if (mime === 'webp') return '.webp'
  if (mime === 'gif') return '.gif'
  if (mime === 'bmp') return '.bmp'
  return '.png'
}

function assetKindForPath(file: string): TeamAssetKind | null {
  const ext = extname(file).toLowerCase()
  if (IMAGE_EXT.has(ext)) return 'image'
  if (VIDEO_EXT.has(ext)) return 'video'
  if (AUDIO_EXT.has(ext)) return 'audio'
  if (MODEL_EXT.has(ext)) return 'model'
  if (TEXT_EXT.has(ext)) return 'text'
  return null
}

function isInside(root: string, target: string): boolean {
  const rel = relative(resolve(root), resolve(target))
  return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel))
}

interface SessionInfo {
  serverId: string
  user: ServerUser
}

async function requireServer(serverId: string): Promise<{
  id: string
  url: string
}> {
  const server = await store.getServer(serverId)
  if (!server) throw new AppError('team.serverNotFound')
  return server
}

async function requireSession(serverId: string): Promise<{
  token: string
  user: ServerUser
}> {
  const session = await store.getSession(serverId)
  if (!session) throw new AppError('team.notSignedIn')
  return { token: session.token, user: session.user }
}

export function registerTeamIpc(): void {
  handle('team:list-servers', () => store.listServers())

  handle('team:add-server', (_event, input: ServerAddInput) =>
    store.addServer(input)
  )

  handle('team:remove-server', (_event, id: string) => {
    disconnectRealtime()
    clearActiveRemote()
    return store.removeServer(id)
  })

  handle('team:test-connection', (_event, url: string) =>
    client.testConnection(url)
  )

  handle(
    'team:login',
    async (_event, serverId: string, input: ServerLoginInput) => {
      const server = await requireServer(serverId)
      const result = await client.login(server.url, input)
      const user: ServerUser = {
        id: result.id,
        name: result.name,
        role: result.role
      }
      await store.saveSession(serverId, result.token, user)
      // 服务端重启后旧会话失效：实时连接若还攥着旧 token 会无限 401；
      // 登录换发新 token 后，立即用新 token 重连当前打开的远程项目。
      const active = getActiveRemote()
      if (active?.serverId === serverId) {
        connectRealtime({
          baseUrl: server.url,
          token: result.token,
          projectId: active.projectId,
          serverId
        })
      }
      return { serverId, user } satisfies SessionInfo
    }
  )

  handle(
    'team:register',
    async (_event, serverId: string, input: ServerRegisterInput) => {
      const server = await requireServer(serverId)
      const result = await client.register(server.url, input)
      const user: ServerUser = {
        id: result.id,
        name: result.name,
        role: result.role
      }
      await store.saveSession(serverId, result.token, user)
      const active = getActiveRemote()
      if (active?.serverId === serverId) {
        connectRealtime({
          baseUrl: server.url,
          token: result.token,
          projectId: active.projectId,
          serverId
        })
      }
      return { serverId, user } satisfies SessionInfo
    }
  )

  handle('team:logout', async (_event, serverId: string) => {
    disconnectRealtime()
    // 不清 activeRemote：保留当前打开远程项目的 serverId/projectId，
    // 重新登录时 login handler 据此用新 token 自动重建实时连接（连接已在上方断开，无凭据残留）
    const server = await store.getServer(serverId)
    const session = await store.getSession(serverId)
    if (server && session) {
      await client.logout(server.url, session.token).catch(() => undefined)
    }
    await store.clearSession(serverId)
  })

  handle('team:session', async (_event, serverId: string) => {
    const session = await store.getSession(serverId)
    if (!session) return null
    return { serverId, user: session.user } satisfies SessionInfo
  })

  handle('team:list-projects', async (_event, serverId: string) => {
    const server = await requireServer(serverId)
    const session = await requireSession(serverId)
    return client.listProjects(server.url, session.token)
  })

  handle('team:list-users', async (_event, serverId: string) => {
    const server = await requireServer(serverId)
    const session = await requireSession(serverId)
    return client.listUsers(server.url, session.token)
  })

  handle(
    'team:list-comments',
    async (_event, serverId: string, projectId: string) => {
      const server = await requireServer(serverId)
      const session = await requireSession(serverId)
      return client.listComments(server.url, session.token, projectId)
    }
  )

  handle(
    'team:add-comment',
    async (
      _event,
      serverId: string,
      projectId: string,
      input: unknown
    ) => {
      const server = await requireServer(serverId)
      const session = await requireSession(serverId)
      return client.addComment(
        server.url,
        session.token,
        projectId,
        input as never
      )
    }
  )

  handle(
    'team:resolve-comment',
    async (
      _event,
      serverId: string,
      projectId: string,
      commentId: string,
      resolved: boolean
    ) => {
      const server = await requireServer(serverId)
      const session = await requireSession(serverId)
      return client.resolveComment(
        server.url,
        session.token,
        projectId,
        commentId,
        resolved
      )
    }
  )

  handle(
    'team:delete-comment',
    async (
      _event,
      serverId: string,
      projectId: string,
      commentId: string
    ) => {
      const server = await requireServer(serverId)
      const session = await requireSession(serverId)
      return client.deleteComment(
        server.url,
        session.token,
        projectId,
        commentId
      )
    }
  )

  handle(
    'team:update-comment',
    async (
      _event,
      serverId: string,
      projectId: string,
      commentId: string,
      input: { body: string; mentions?: string[] }
    ) => {
      const server = await requireServer(serverId)
      const session = await requireSession(serverId)
      return client.updateComment(
        server.url,
        session.token,
        projectId,
        commentId,
        input
      )
    }
  )

  handle('team:list-notifications', async (_event, serverId: string) => {
    const server = await requireServer(serverId)
    const session = await requireSession(serverId)
    return client.listNotifications(server.url, session.token)
  })

  handle(
    'team:mark-notifications-read',
    async (_event, serverId: string, ids?: string[]) => {
      const server = await requireServer(serverId)
      const session = await requireSession(serverId)
      await client.markNotificationsRead(server.url, session.token, ids)
    }
  )

  handle(
    'team:realtime-presence',
    (
      _event,
      nodeId?: string,
      canvasId?: string,
      viewport?: PresenceViewport,
      cursor?: PresenceCursor,
      editingNodeId?: string
    ) => {
      sendRealtimePresence(nodeId, canvasId, viewport, cursor, editingNodeId)
    }
  )

  handle('team:realtime-op', (_event, op: unknown) => {
    sendRealtimeOp(op)
  })

  handle('team:realtime-disconnect', () => {
    disconnectRealtime()
  })

  handle(
    'team:list-audit',
    async (
      _event,
      serverId: string,
      scope: 'admin' | 'me',
      limit?: number
    ) => {
      const server = await requireServer(serverId)
      const session = await requireSession(serverId)
      return client.listAudit(server.url, session.token, scope, limit)
    }
  )

  handle(
    'team:list-library',
    async (
      _event,
      serverId: string,
      query?: {
        kind?: TeamAssetKind
        section?: 'official' | 'team'
        category?: TeamAssetCategory
        folder?: string
        q?: string
        includeDeleted?: boolean
      }
    ) => {
      const server = await requireServer(serverId)
      const session = await requireSession(serverId)
      return client.listLibrary(server.url, session.token, query)
    }
  )

  handle('team:upload-library', async (_event, serverId: string, folder?: string) => {
    const server = await requireServer(serverId)
    const session = await requireSession(serverId)
    const picked = await dialog.showOpenDialog({
      title: '上传到团队资产库',
      properties: ['openFile', 'multiSelections']
    })
    if (picked.canceled || picked.filePaths.length === 0) return []

    const uploaded: TeamAsset[] = []
    for (const file of picked.filePaths) {
      const kind = assetKindForPath(file)
      if (!kind) continue
      let stat
      try {
        stat = await fs.stat(file)
      } catch {
        continue
      }
      if (!stat.isFile() || stat.size > MAX_LIBRARY_FILE) continue
      const data = (await fs.readFile(file)).toString('base64')
      uploaded.push(
        await client.uploadLibrary(server.url, session.token, {
          name: basename(file),
          kind,
          ...(folder ? { folder } : {}),
          data
        })
      )
    }
    if (uploaded.length === 0) {
      throw new AppError('team.unsupportedAsset')
    }
    return uploaded
  })

  handle('team:list-folders', async (_event, serverId: string) => {
    const server = await requireServer(serverId)
    const session = await requireSession(serverId)
    return client.listFolders(server.url, session.token)
  })

  handle(
    'team:create-folder',
    async (_event, serverId: string, parent: string, name: string) => {
      const server = await requireServer(serverId)
      const session = await requireSession(serverId)
      return client.createFolder(server.url, session.token, parent, name)
    }
  )

  handle(
    'team:rename-folder',
    async (_event, serverId: string, path: string, name: string) => {
      const server = await requireServer(serverId)
      const session = await requireSession(serverId)
      return client.renameFolder(server.url, session.token, path, name)
    }
  )

  handle(
    'team:delete-folder',
    async (_event, serverId: string, path: string) => {
      const server = await requireServer(serverId)
      const session = await requireSession(serverId)
      await client.deleteFolder(server.url, session.token, path)
    }
  )

  handle(
    'team:delete-library',
    async (_event, serverId: string, assetId: string) => {
      const server = await requireServer(serverId)
      const session = await requireSession(serverId)
      await client.deleteLibrary(server.url, session.token, assetId)
    }
  )

  handle(
    'team:restore-library',
    async (_event, serverId: string, assetId: string) => {
      const server = await requireServer(serverId)
      const session = await requireSession(serverId)
      return client.restoreLibrary(server.url, session.token, assetId)
    }
  )

  // ===== 特殊库结构化实体（与本地同构） =====

  handle('team:update-library-asset', async (
    _event,
    serverId: string,
    assetId: string,
    patch: TeamAssetPatch
  ) => {
    const server = await requireServer(serverId)
    const session = await requireSession(serverId)
    return client.updateLibraryAsset(server.url, session.token, assetId, patch)
  })

  handle('team:list-team-poses', async (_event, serverId: string) => {
    const server = await requireServer(serverId)
    const session = await requireSession(serverId)
    return client.listTeamPoses(server.url, session.token)
  })

  handle('team:save-team-pose', async (
    _event,
    serverId: string,
    input: PoseSaveInput
  ) => {
    const server = await requireServer(serverId)
    const session = await requireSession(serverId)
    const views: { angle: PoseSaveInput['views'][number]['angle']; image: string }[] = []
    for (const view of input.views) {
      if (view.imageDataUrl) {
        const asset = await client.uploadLibrary(server.url, session.token, {
          name: `poses/${input.name || 'pose'}-${view.angle}${imageExtFromDataUrl(view.imageDataUrl)}`,
          kind: 'image',
          data: view.imageDataUrl
        })
        views.push({ angle: view.angle, image: `team:${asset.id}` })
      } else if (view.imageSourcePath) {
        const bytes = await fs.readFile(view.imageSourcePath)
        const asset = await client.uploadLibrary(server.url, session.token, {
          name: `poses/${input.name || 'pose'}-${view.angle}${extname(view.imageSourcePath) || '.png'}`,
          kind: 'image',
          data: bytes.toString('base64')
        })
        views.push({ angle: view.angle, image: `team:${asset.id}` })
      } else if (view.existingPath) {
        views.push({ angle: view.angle, image: view.existingPath })
      }
    }
    return client.saveTeamPose(server.url, session.token, {
      ...(input.id ? { id: input.id } : {}),
      name: input.name,
      ...(input.nameEn ? { nameEn: input.nameEn } : {}),
      category: input.category,
      views,
      ...(input.coverAngle ? { coverAngle: input.coverAngle } : {})
    })
  })

  handle('team:delete-team-pose', async (
    _event,
    serverId: string,
    id: string
  ) => {
    const server = await requireServer(serverId)
    const session = await requireSession(serverId)
    await client.deleteTeamPose(server.url, session.token, id)
  })

  handle('team:list-team-pose-categories', async (_event, serverId: string) => {
    const server = await requireServer(serverId)
    const session = await requireSession(serverId)
    return client.listTeamPoseCategories(server.url, session.token)
  })

  handle('team:save-team-pose-category', async (
    _event,
    serverId: string,
    name: string
  ) => {
    const server = await requireServer(serverId)
    const session = await requireSession(serverId)
    return client.saveTeamPoseCategory(server.url, session.token, name)
  })

  handle('team:rename-team-pose-category', async (
    _event,
    serverId: string,
    name: string,
    newName: string
  ) => {
    const server = await requireServer(serverId)
    const session = await requireSession(serverId)
    return client.renameTeamPoseCategory(server.url, session.token, name, newName)
  })

  handle('team:delete-team-pose-category', async (
    _event,
    serverId: string,
    name: string
  ) => {
    const server = await requireServer(serverId)
    const session = await requireSession(serverId)
    await client.deleteTeamPoseCategory(server.url, session.token, name)
  })

  handle('team:list-team-styles', async (_event, serverId: string) => {
    const server = await requireServer(serverId)
    const session = await requireSession(serverId)
    return client.listTeamStyles(server.url, session.token)
  })

  handle('team:save-team-style', async (
    _event,
    serverId: string,
    input: StyleSaveInput
  ) => {
    const server = await requireServer(serverId)
    const session = await requireSession(serverId)
    let cover: string | undefined
    if (input.coverDataUrl) {
      const asset = await client.uploadLibrary(server.url, session.token, {
        name: `styles/${input.name || 'style'}-cover${imageExtFromDataUrl(input.coverDataUrl)}`,
        kind: 'image',
        data: input.coverDataUrl
      })
      cover = `team:${asset.id}`
    } else if (input.coverSourcePath) {
      const bytes = await fs.readFile(input.coverSourcePath)
      const asset = await client.uploadLibrary(server.url, session.token, {
        name: `styles/${input.name || 'style'}-cover${extname(input.coverSourcePath) || '.png'}`,
        kind: 'image',
        data: bytes.toString('base64')
      })
      cover = `team:${asset.id}`
    }
    return client.saveTeamStyle(server.url, session.token, {
      ...(input.id ? { id: input.id } : {}),
      name: input.name,
      category: input.category,
      prompt: input.prompt,
      ...(cover ? { cover } : {})
    })
  })

  handle('team:delete-team-style', async (
    _event,
    serverId: string,
    id: string
  ) => {
    const server = await requireServer(serverId)
    const session = await requireSession(serverId)
    await client.deleteTeamStyle(server.url, session.token, id)
  })

  handle('team:list-team-templates', async (_event, serverId: string) => {
    const server = await requireServer(serverId)
    const session = await requireSession(serverId)
    return client.listTeamTemplates(server.url, session.token)
  })

  handle('team:save-team-template', async (
    _event,
    serverId: string,
    input: TemplateInput
  ) => {
    const server = await requireServer(serverId)
    const session = await requireSession(serverId)
    return client.saveTeamTemplate(server.url, session.token, {
      ...(input.id ? { id: input.id } : {}),
      name: input.name,
      kind: input.kind,
      prompt: input.prompt
    })
  })

  handle('team:delete-team-template', async (
    _event,
    serverId: string,
    id: string
  ) => {
    const server = await requireServer(serverId)
    const session = await requireSession(serverId)
    await client.deleteTeamTemplate(server.url, session.token, id)
  })

  handle('team:list-team-palettes', async (_event, serverId: string) => {
    const server = await requireServer(serverId)
    const session = await requireSession(serverId)
    return client.listTeamPalettes(server.url, session.token)
  })

  handle('team:save-team-palette', async (
    _event,
    serverId: string,
    input: PaletteSaveInput
  ) => {
    const server = await requireServer(serverId)
    const session = await requireSession(serverId)
    return client.saveTeamPalette(server.url, session.token, {
      ...(input.id ? { id: input.id } : {}),
      name: input.name,
      ...(input.nameEn ? { nameEn: input.nameEn } : {}),
      colors: input.colors,
      rule: input.rule
    })
  })

  handle('team:delete-team-palette', async (
    _event,
    serverId: string,
    id: string
  ) => {
    const server = await requireServer(serverId)
    const session = await requireSession(serverId)
    await client.deleteTeamPalette(server.url, session.token, id)
  })

  handle('team:list-team-workflows', async (_event, serverId: string) => {
    const server = await requireServer(serverId)
    const session = await requireSession(serverId)
    return client.listTeamWorkflows(server.url, session.token)
  })

  handle('team:create-team-workflow', async (
    _event,
    serverId: string,
    input: {
      name: string
      description?: string
      packageData: string
      thumbnailSvg?: string
    }
  ) => {
    const server = await requireServer(serverId)
    const session = await requireSession(serverId)
    return client.createTeamWorkflow(server.url, session.token, input)
  })

  handle('team:update-team-workflow', async (
    _event,
    serverId: string,
    id: string,
    patch: { name?: string; description?: string }
  ) => {
    const server = await requireServer(serverId)
    const session = await requireSession(serverId)
    return client.updateTeamWorkflow(server.url, session.token, id, patch)
  })

  handle('team:delete-team-workflow', async (
    _event,
    serverId: string,
    id: string
  ) => {
    const server = await requireServer(serverId)
    const session = await requireSession(serverId)
    await client.deleteTeamWorkflow(server.url, session.token, id)
  })

  handle('team:save-team-workflow', async (
    _event,
    serverId: string,
    input: WorkflowSaveInput,
    overwriteId?: string
  ) => {
    return saveWorkflowToTeam(serverId, input, overwriteId)
  })

  handle('team:instantiate-team-workflow', async (
    _event,
    serverId: string,
    id: string
  ) => {
    return instantiateTeamWorkflow(serverId, id)
  })

  handle('team:share-team-workflow', async (
    _event,
    serverId: string,
    slug: string
  ) => {
    return shareWorkflowToTeam(serverId, slug)
  })

  handle('team:share-team-pose', async (
    _event,
    serverId: string,
    poseId: string
  ) => {
    return sharePoseToTeam(serverId, poseId)
  })

  handle('team:download-team-workflow-package', async (
    _event,
    serverId: string,
    id: string
  ): Promise<WorkflowPackage> => {
    const server = await requireServer(serverId)
    const session = await requireSession(serverId)
    const bytes = await client.downloadTeamWorkflowPackage(
      server.url,
      session.token,
      id
    )
    return JSON.parse(bytes.toString('utf8')) as WorkflowPackage
  })

  handle(
    'team:download-library-asset',
    async (_event, serverId: string, assetId: string): Promise<LibraryAsset> => {
      const server = await requireServer(serverId)
      const session = await requireSession(serverId)
      const assets = await client.listLibrary(server.url, session.token)
      const asset = assets.find((item) => item.id === assetId)
      if (!asset) throw new AppError('team.unsupportedAsset')

      const response = await fetch(
        `${server.url.replace(/\/+$/, '')}/api/library/assets/${encodeURIComponent(asset.id)}/file`,
        { headers: { Authorization: `Bearer ${session.token}` } }
      )
      if (!response.ok) throw new AppError('team.requestFailed', { message: `HTTP ${response.status}` })
      const bytes = Buffer.from(await response.arrayBuffer())

      const ext = extname(asset.name) || '.bin'
      const cacheDir = join(await getLibraryRoot(), '.team-cache')
      await fs.mkdir(cacheDir, { recursive: true })
      const temp = join(cacheDir, `${asset.hash}${ext}`)
      await fs.writeFile(temp, bytes)
      try {
        return await addAsset({
          sourcePath: `.team-cache/${asset.hash}${ext}`,
          scope: 'global',
          folder: asset.kind === 'audio' ? 'audio' : '',
          name: asset.name.slice(0, Math.max(0, asset.name.length - ext.length))
        })
      } finally {
        await fs.rm(temp, { force: true }).catch(() => undefined)
      }
    }
  )

  handle('team:library-file-url',
    async (_event, serverId: string, assetId: string) => {
      const server = await requireServer(serverId)
      const session = await requireSession(serverId)
      return client.libraryFileUrl(server.url, session.token, assetId)
    }
  )

  handle('team:export-library-asset', async (
    event,
    serverId: string,
    assetId: string
  ): Promise<ExportResult> => {
    const server = await requireServer(serverId)
    const session = await requireSession(serverId)
    const assets = await client.listLibrary(server.url, session.token)
    const asset = assets.find((item) => item.id === assetId)
    if (!asset) throw new AppError('team.unsupportedAsset')
    if ((event as unknown as { __cinelabRemote?: boolean }).__cinelabRemote) {
      const bytes = await client.downloadLibraryBytes(
        server.url,
        session.token,
        assetId
      )
      return prepareRemoteDownload(asset.name || 'asset', bytes)
    }
    const win = BrowserWindow.fromWebContents(event.sender)
    const result = win
      ? await dialog.showSaveDialog(win, {
          title: '导出到本地',
          defaultPath: asset.name
        })
      : await dialog.showSaveDialog({
          title: '导出到本地',
          defaultPath: asset.name
        })
    if (result.canceled || !result.filePath) {
      return { ok: false, canceled: true }
    }
    try {
      const bytes = await client.downloadLibraryBytes(
        server.url,
        session.token,
        assetId
      )
      await fs.writeFile(result.filePath, bytes)
      return { ok: true, path: result.filePath }
    } catch (error) {
      return { ok: false, error: String(error) }
    }
  })

  handle(
    'team:share-library-config',
    async (
      _event,
      serverId: string,
      category: TeamAssetCategory,
      id: string
    ): Promise<TeamAsset> => {
      const server = await requireServer(serverId)
      const session = await requireSession(serverId)
      const { upload } = await buildSharePayload({ category, id })
      return client.uploadLibrary(server.url, session.token, upload)
    }
  )

  handle(
    'team:import-library-config',
    async (_event, serverId: string, assetId: string) => {
      const server = await requireServer(serverId)
      const session = await requireSession(serverId)
      const assets = await client.listLibrary(server.url, session.token)
      const asset = assets.find((item) => item.id === assetId)
      if (!asset?.category) throw new AppError('team.unsupportedAsset')
      if (asset.category === 'project') {
        const project = await client.createProjectFromTemplate(
          server.url,
          session.token,
          assetId
        )
        return { category: 'project' as const, name: project.name }
      }
      const bytes = await client.downloadLibraryBytes(
        server.url,
        session.token,
        assetId
      )
      return importSharePayload({
        category: asset.category,
        assetName: asset.name,
        bytes
      })
    }
  )

  handle(
    'team:share-project-template',
    async (_event, serverId: string, projectId: string): Promise<TeamAsset> => {
      const server = await requireServer(serverId)
      const session = await requireSession(serverId)
      return client.shareProjectTemplate(server.url, session.token, projectId)
    }
  )

  handle(
    'team:create-project-from-template',
    async (
      _event,
      serverId: string,
      assetId: string,
      name?: string
    ): Promise<ServerProject> => {
      const server = await requireServer(serverId)
      const session = await requireSession(serverId)
      return client.createProjectFromTemplate(
        server.url,
        session.token,
        assetId,
        name
      )
    }
  )

  handle(
    'team:get-team',
    async (_event, serverId: string, projectId: string) => {
      const server = await requireServer(serverId)
      const session = await requireSession(serverId)
      return client.getTeam(server.url, session.token, projectId)
    }
  )

  handle(
    'team:get-lease',
    async (_event, serverId: string, projectId: string) => {
      const server = await requireServer(serverId)
      const session = await requireSession(serverId)
      return client.getLease(server.url, session.token, projectId)
    }
  )

  handle(
    'team:acquire-lease',
    async (_event, serverId: string, projectId: string) => {
      const server = await requireServer(serverId)
      const session = await requireSession(serverId)
      return client.acquireLease(server.url, session.token, projectId)
    }
  )

  handle(
    'team:renew-lease',
    async (_event, serverId: string, projectId: string) => {
      const server = await requireServer(serverId)
      const session = await requireSession(serverId)
      return client.renewLease(server.url, session.token, projectId)
    }
  )

  handle(
    'team:release-lease',
    async (_event, serverId: string, projectId: string) => {
      const server = await requireServer(serverId)
      const session = await requireSession(serverId)
      await client.releaseLease(server.url, session.token, projectId)
    }
  )

  handle(
    'team:acquire-generation-lock',
    async (
      _event,
      serverId: string,
      projectId: string,
      nodeId: string,
      originId: string
    ) => {
      const server = await requireServer(serverId)
      const session = await requireSession(serverId)
      return client.acquireGenerationLock(
        server.url,
        session.token,
        projectId,
        nodeId,
        originId
      )
    }
  )

  handle(
    'team:release-generation-lock',
    async (
      _event,
      serverId: string,
      projectId: string,
      nodeId: string,
      originId: string
    ) => {
      const server = await requireServer(serverId)
      const session = await requireSession(serverId)
      await client.releaseGenerationLock(
        server.url,
        session.token,
        projectId,
        nodeId,
        originId
      )
    }
  )

  handle(
    'team:set-team',
    async (
      _event,
      serverId: string,
      projectId: string,
      team: unknown
    ) => {
      const server = await requireServer(serverId)
      const session = await requireSession(serverId)
      return client.setTeam(server.url, session.token, projectId, team)
    }
  )

  handle(
    'team:transfer-project',
    async (
      _event,
      serverId: string,
      projectId: string,
      input: { targetUserId: string; previousOwnerRole?: 'editor' | 'manager' }
    ) => {
      const server = await requireServer(serverId)
      const session = await requireSession(serverId)
      return client.transferProject(
        server.url,
        session.token,
        projectId,
        input
      )
    }
  )

  handle(
    'team:create-project',
    async (
      _event,
      serverId: string,
      name: string,
      visibility?: ProjectAcl['visibility']
    ) => {
      const server = await requireServer(serverId)
      const session = await requireSession(serverId)
      return client.createProject(server.url, session.token, name, visibility)
    }
  )

  handle(
    'team:read-project-cover',
    async (
      _event,
      serverId: string,
      projectId: string,
      version?: string
    ) => {
      const server = await requireServer(serverId)
      const session = await requireSession(serverId)
      const bytes = await client.readProjectCover(
        server.url,
        session.token,
        projectId,
        version
      )
      return bytes ? `data:image/png;base64,${bytes.toString('base64')}` : null
    }
  )

  handle(
    'team:cover-candidates',
    async (_event, serverId: string, projectId: string) => {
      const server = await requireServer(serverId)
      const session = await requireSession(serverId)
      const infos = await client.listProjectCoverCandidates(
        server.url,
        session.token,
        projectId
      )
      const candidates = []
      for (const info of infos) {
        try {
          const bytes = await client.readProjectAsset(
            server.url,
            session.token,
            projectId,
            info.path
          )
          if (!bytes) continue
          const image = nativeImage.createFromBuffer(bytes)
          if (image.isEmpty()) continue
          const thumbnail = image.resize({ width: 320, quality: 'good' })
          candidates.push({
            id: `${info.canvasId}:${info.path}`,
            ...info,
            thumbnail: thumbnail.toDataURL()
          })
        } catch {
          // 跳过无法读取的单张图片。
        }
      }
      return candidates
    }
  )

  handle(
    'team:set-project-cover-local',
    async (event, serverId: string, projectId: string) => {
      const server = await requireServer(serverId)
      const session = await requireSession(serverId)
      const win = BrowserWindow.fromWebContents(event.sender)
      const options: OpenDialogOptions = {
        title: dialogText('chooseProjectCover'),
        properties: ['openFile'],
        filters: [
          {
            name: dialogText('filters.image'),
            extensions: ['png', 'jpg', 'jpeg', 'webp', 'bmp']
          }
        ]
      }
      const result = win
        ? await dialog.showOpenDialog(win, options)
        : await dialog.showOpenDialog(options)
      if (result.canceled || result.filePaths.length === 0) {
        return { ok: false, canceled: true }
      }
      const png = normalizeProjectCover(await fs.readFile(result.filePaths[0]))
      const cover = await client.setProjectCover(
        server.url,
        session.token,
        projectId,
        png.toString('base64')
      )
      return { ok: true, cover }
    }
  )

  handle(
    'team:set-project-cover-asset',
    async (
      _event,
      serverId: string,
      projectId: string,
      assetPath: string
    ) => {
      const server = await requireServer(serverId)
      const session = await requireSession(serverId)
      const bytes = await client.readProjectAsset(
        server.url,
        session.token,
        projectId,
        assetPath
      )
      if (!bytes) throw new AppError('project.invalidAssetPath')
      const png = normalizeProjectCover(bytes)
      const cover = await client.setProjectCover(
        server.url,
        session.token,
        projectId,
        png.toString('base64')
      )
      return { ok: true, cover }
    }
  )

  handle(
    'team:remove-project-cover',
    async (_event, serverId: string, projectId: string) => {
      const server = await requireServer(serverId)
      const session = await requireSession(serverId)
      await client.removeProjectCover(server.url, session.token, projectId)
    }
  )

  handle('team:import-project', async (_event, serverId: string) => {
    const server = await requireServer(serverId)
    const session = await requireSession(serverId)

    const picked = await dialog.showOpenDialog({
      title: '导入本地项目',
      properties: ['openDirectory']
    })
    if (picked.canceled || picked.filePaths.length === 0) return null
    const root = picked.filePaths[0]
    if (!root.toLowerCase().endsWith('.cinelab')) {
      throw new AppError('project.invalidFolder')
    }

    let total = 0
    const readLimited = async (file: string): Promise<unknown | null> => {
      try {
        const stat = await fs.stat(file)
        if (!stat.isFile() || stat.size > MAX_IMPORT_FILE) return null
        total += stat.size
        if (total > MAX_IMPORT_TOTAL) {
          throw new AppError('team.importTooLarge')
        }
        return JSON.parse(await fs.readFile(file, 'utf8')) as unknown
      } catch (error) {
        if (error instanceof AppError) throw error
        return null
      }
    }

    const meta = await readLimited(join(root, 'project.json'))
    if (!meta || typeof meta !== 'object') {
      throw new AppError('project.invalidFolder')
    }

    const canvases: ImportCanvasFile[] = []
    const entries = (meta as { canvases?: unknown }).canvases
    for (const entry of Array.isArray(entries) ? entries : []) {
      if (!entry || typeof entry !== 'object') continue
      const file = (entry as { file?: unknown }).file
      if (typeof file !== 'string') continue
      const target = resolve(root, file)
      if (!isInside(root, target)) continue
      const data = await readLimited(target)
      if (data !== null) canvases.push({ file, data })
    }
    if (canvases.length === 0) throw new AppError('project.invalidFolder')

    const readDocs = async (
      dir: 'timelines' | 'stages' | 'study'
    ): Promise<ImportDocFile[]> => {
      const docs: ImportDocFile[] = []
      let names: string[] = []
      try {
        names = await fs.readdir(join(root, dir))
      } catch {
        return docs
      }
      for (const name of names) {
        if (!name.endsWith('.json')) continue
        const id = name.slice(0, -5)
        if (!/^[A-Za-z0-9_-]{1,120}$/.test(id)) continue
        const data = await readLimited(join(root, dir, name))
        if (data !== null) docs.push({ id, data })
      }
      return docs
    }

    let cover: string | undefined
    try {
      const bytes = await fs.readFile(join(root, 'cover.png'))
      if (bytes.length <= 1.5 * 1024 * 1024) {
        cover = bytes.toString('base64')
      }
    } catch {
      // 没有封面时继续导入。
    }

    const bundle: ImportProjectBundle = {
      meta,
      canvases,
      timelines: await readDocs('timelines'),
      stages: await readDocs('stages'),
      studies: await readDocs('study'),
      ...(cover ? { cover } : {})
    }

    const assets: ImportAssetFile[] = []
    const assetsRoot = join(root, 'assets')
    const walkAssets = async (dir: string): Promise<void> => {
      let entries: Dirent[]
      try {
        entries = await fs.readdir(dir, { withFileTypes: true })
      } catch {
        return
      }
      for (const entry of entries) {
        const target = join(dir, entry.name)
        if (entry.isDirectory()) {
          await walkAssets(target)
          continue
        }
        if (!entry.isFile()) continue
        const stat = await fs.stat(target)
        if (stat.size === 0 || stat.size > MAX_IMPORT_FILE) {
          throw new AppError('team.importTooLarge')
        }
        total += stat.size
        if (total > MAX_IMPORT_TOTAL) {
          throw new AppError('team.importTooLarge')
        }
        const bytes = await fs.readFile(target)
        assets.push({
          path: relative(assetsRoot, target).split(sep).join('/'),
          data: bytes.toString('base64')
        })
      }
    }
    await walkAssets(assetsRoot)
    if (assets.length > 0) bundle.assets = assets

    return client.importProject(server.url, session.token, bundle)
  })

  handle(
    'team:export-project',
    async (
      event,
      serverId: string,
      projectId: string,
      projectName: string
    ): Promise<ExportResult> => {
      const server = await requireServer(serverId)
      const session = await requireSession(serverId)
      const safeName =
        projectName.replace(/[\\/:*?"<>|]/g, '-').slice(0, 80) || 'project'
      if ((event as unknown as { __cinelabRemote?: boolean }).__cinelabRemote) {
        const response = await fetch(
          `${server.url.replace(/\/+$/, '')}/api/projects/${encodeURIComponent(
            projectId
          )}/export`,
          { headers: { Authorization: `Bearer ${session.token}` } }
        )
        if (!response.ok) {
          throw new AppError('team.requestFailed', {
            message: `HTTP ${response.status}`
          })
        }
        const bytes = Buffer.from(await response.arrayBuffer())
        return prepareRemoteDownload(`${safeName}-${Date.now()}.zip`, bytes)
      }
      const options = {
        title: '导出团队项目 / Export team project',
        defaultPath: join(
          app.getPath('documents'),
          `${safeName}-${Date.now()}.zip`
        ),
        filters: [{ name: 'ZIP', extensions: ['zip'] }]
      }
      const win = BrowserWindow.fromWebContents(event.sender)
      const picked = win
        ? await dialog.showSaveDialog(win, options)
        : await dialog.showSaveDialog(options)
      if (picked.canceled || !picked.filePath) {
        return { ok: false, canceled: true }
      }
      const response = await fetch(
        `${server.url.replace(/\/+$/, '')}/api/projects/${encodeURIComponent(
          projectId
        )}/export`,
        { headers: { Authorization: `Bearer ${session.token}` } }
      )
      if (!response.ok) {
        throw new AppError('team.requestFailed', {
          message: `HTTP ${response.status}`
        })
      }
      const bytes = Buffer.from(await response.arrayBuffer())
      await fs.writeFile(picked.filePath, bytes)
      return { ok: true, path: picked.filePath }
    }
  )

  handle(
    'team:extract-frame',
    async (
      event,
      serverId: string,
      projectId: string,
      assetPath: string,
      time: number
    ): Promise<ExportResult> => {
      const server = await requireServer(serverId)
      const session = await requireSession(serverId)
      const options = {
        title: '远程抽帧 / Extract remote frame',
        defaultPath: join(
          app.getPath('pictures'),
          `frame-${Date.now()}.png`
        ),
        filters: [{ name: 'PNG', extensions: ['png'] }]
      }
      const win = BrowserWindow.fromWebContents(event.sender)
      const picked = win
        ? await dialog.showSaveDialog(win, options)
        : await dialog.showSaveDialog(options)
      if (picked.canceled || !picked.filePath) {
        return { ok: false, canceled: true }
      }
      const response = await fetch(
        `${server.url.replace(/\/+$/, '')}/api/projects/${encodeURIComponent(
          projectId
        )}/media/frame`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${session.token}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({ path: assetPath, time })
        }
      )
      if (!response.ok) {
        throw new AppError('team.requestFailed', {
          message: `HTTP ${response.status}`
        })
      }
      await fs.writeFile(
        picked.filePath,
        Buffer.from(await response.arrayBuffer())
      )
      return { ok: true, path: picked.filePath }
    }
  )

  handle(
    'team:transcode-video',
    async (
      event,
      serverId: string,
      projectId: string,
      assetPath: string,
      options?: { start?: number; duration?: number }
    ): Promise<ExportResult> => {
      const server = await requireServer(serverId)
      const session = await requireSession(serverId)
      const dialogOptions = {
        title: '远程转码 / Transcode remote video',
        defaultPath: join(
          app.getPath('videos'),
          `transcoded-${Date.now()}.mp4`
        ),
        filters: [{ name: 'MP4', extensions: ['mp4'] }]
      }
      const win = BrowserWindow.fromWebContents(event.sender)
      const picked = win
        ? await dialog.showSaveDialog(win, dialogOptions)
        : await dialog.showSaveDialog(dialogOptions)
      if (picked.canceled || !picked.filePath) {
        return { ok: false, canceled: true }
      }
      const response = await fetch(
        `${server.url.replace(/\/+$/, '')}/api/projects/${encodeURIComponent(
          projectId
        )}/media/transcode`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${session.token}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            path: assetPath,
            start: options?.start,
            duration: options?.duration
          })
        }
      )
      if (!response.ok) {
        throw new AppError('team.requestFailed', {
          message: `HTTP ${response.status}`
        })
      }
      await fs.writeFile(
        picked.filePath,
        Buffer.from(await response.arrayBuffer())
      )
      return { ok: true, path: picked.filePath }
    }
  )

  handle(
    'team:create-media-task',
    async (
      _event,
      serverId: string,
      projectId: string,
      input: {
        kind: 'frame' | 'transcode' | 'render' | 'transcribe' | 'matte'
        path?: string
        time?: number
        start?: number
        duration?: number
        timelineId?: string
        matteKind?: 'image' | 'video'
      }
    ) => {
      const server = await requireServer(serverId)
      const session = await requireSession(serverId)
      return client.createMediaTask(server.url, session.token, projectId, input)
    }
  )

  handle(
    'team:get-media-task',
    async (_event, serverId: string, taskId: string) => {
      const server = await requireServer(serverId)
      const session = await requireSession(serverId)
      return client.getMediaTask(server.url, session.token, taskId)
    }
  )

  handle(
    'team:cancel-media-task',
    async (_event, serverId: string, taskId: string) => {
      const server = await requireServer(serverId)
      const session = await requireSession(serverId)
      return client.cancelMediaTask(server.url, session.token, taskId)
    }
  )

  handle(
    'team:download-media-task',
    async (
      event,
      serverId: string,
      taskId: string
    ): Promise<ExportResult> => {
      const server = await requireServer(serverId)
      const session = await requireSession(serverId)
      const task = await client.getMediaTask(server.url, session.token, taskId)
      if (task.status !== 'done') {
        throw new AppError('team.requestFailed', {
          message: `task_${task.status}`
        })
      }
      const isFrame = task.mime === 'image/png'
      const isSubtitle = task.mime === 'application/x-subrip'
      const isWebm = task.mime === 'video/webm'
      const fileName =
        task.fileName ??
        `${taskId}.${isFrame ? 'png' : isSubtitle ? 'srt' : isWebm ? 'webm' : 'mp4'}`
      if ((event as unknown as { __cinelabRemote?: boolean }).__cinelabRemote) {
        const bytes = await client.downloadMediaTaskBytes(
          server.url,
          session.token,
          taskId
        )
        return prepareRemoteDownload(fileName, bytes)
      }
      const options = {
        title: '保存媒体结果 / Save media result',
        defaultPath: join(
          isFrame
            ? app.getPath('pictures')
            : isSubtitle
              ? app.getPath('documents')
              : app.getPath('videos'),
          fileName
        ),
        filters: [
          isFrame
            ? { name: 'PNG', extensions: ['png'] }
            : isSubtitle
              ? { name: 'SRT', extensions: ['srt'] }
              : isWebm
                ? { name: 'WebM', extensions: ['webm'] }
                : { name: 'MP4', extensions: ['mp4'] }
        ]
      }
      const win = BrowserWindow.fromWebContents(event.sender)
      const picked = win
        ? await dialog.showSaveDialog(win, options)
        : await dialog.showSaveDialog(options)
      if (picked.canceled || !picked.filePath) {
        return { ok: false, canceled: true }
      }
      const bytes = await client.downloadMediaTaskBytes(
        server.url,
        session.token,
        taskId
      )
      await fs.writeFile(picked.filePath, bytes)
      return { ok: true, path: picked.filePath }
    }
  )

  handle(
    'team:rename-project',
    async (
      _event,
      serverId: string,
      projectId: string,
      name: string
    ) => {
      const server = await requireServer(serverId)
      const session = await requireSession(serverId)
      return client.renameProject(server.url, session.token, projectId, name)
    }
  )

  handle(
    'team:delete-project',
    async (_event, serverId: string, projectId: string) => {
      const server = await requireServer(serverId)
      const session = await requireSession(serverId)
      await client.deleteProject(server.url, session.token, projectId)
    }
  )

  handle(
    'team:save-canvas',
    async (
      _event,
      serverId: string,
      projectId: string,
      canvas: unknown,
      baseHash?: string
    ) => {
      const server = await requireServer(serverId)
      const session = await requireSession(serverId)
      return client.saveCanvas(
        server.url,
        session.token,
        projectId,
        canvas,
        baseHash
      )
    }
  )

  handle(
    'team:open-project',
    async (
      _event,
      serverId: string,
      projectId: string,
      canvasId?: string
    ) => {
      const server = await requireServer(serverId)
      const session = await requireSession(serverId)
      const result = await client.openProject(
        server.url,
        session.token,
        projectId,
        canvasId
      )
      setActiveRemote({
        serverId,
        baseUrl: server.url,
        token: session.token,
        projectId
      })
      // 物化本地投影工作区并设为当前根：远程项目的上传/生成/本地媒体操作统一落在此目录，
      // 文件字节随后由回传泵同步到服务器（杜绝直开时残留旧本地根写错项目）。
      const workspaceRoot = await ensureWorkspace(serverId, projectId)
      setCurrentProjectRoot(workspaceRoot)
      await attachWorkspace({
        serverId,
        baseUrl: server.url,
        token: session.token,
        projectId,
        root: workspaceRoot
      })
      void reconcileCanvasAssets(result.snapshot.canvas)
      void prefetchAssets(collectAssetPaths(result.snapshot.canvas))
      const cachedAssetPaths = await listLocalAssets(workspaceRoot)
      ensureRealtime({
        baseUrl: server.url,
        token: session.token,
        projectId,
        serverId
      })
      return {
        snapshot: result.snapshot,
        remote: { ...result.remote, serverId, cachedAssetPaths }
      }
    }
  )

  // 轻量拉取快照：仅取画布内容，不重连实时通道、不动本地工作区（保存合并用）
  handle(
    'team:fetch-snapshot',
    async (
      _event,
      serverId: string,
      projectId: string,
      canvasId?: string
    ) => {
      const server = await requireServer(serverId)
      const session = await requireSession(serverId)
      const result = await client.openProject(
        server.url,
        session.token,
        projectId,
        canvasId
      )
      return result.snapshot
    }
  )

  handle('team:retry-asset-uploads', async () => {
    retryAllUploads()
  })

  handle(
    'team:create-canvas',
    async (_event, serverId: string, projectId: string, name?: string) => {
      const server = await requireServer(serverId)
      const session = await requireSession(serverId)
      const result = await client.createCanvasRemote(
        server.url,
        session.token,
        projectId,
        name
      )
      return {
        snapshot: result.snapshot,
        remote: { ...result.remote, serverId }
      }
    }
  )

  handle(
    'team:rename-canvas',
    async (
      _event,
      serverId: string,
      projectId: string,
      canvasId: string,
      name: string
    ) => {
      const server = await requireServer(serverId)
      const session = await requireSession(serverId)
      return client.renameCanvasRemote(
        server.url,
        session.token,
        projectId,
        canvasId,
        name
      )
    }
  )

  handle(
    'team:delete-canvas',
    async (_event, serverId: string, projectId: string, canvasId: string) => {
      const server = await requireServer(serverId)
      const session = await requireSession(serverId)
      const result = await client.deleteCanvasRemote(
        server.url,
        session.token,
        projectId,
        canvasId
      )
      return {
        snapshot: result.snapshot,
        remote: { ...result.remote, serverId }
      }
    }
  )

  handle(
    'team:request-project-access',
    async (_event, serverId: string, projectId: string) => {
      const server = await requireServer(serverId)
      const session = await requireSession(serverId)
      return client.requestProjectAccess(server.url, session.token, projectId)
    }
  )

  handle(
    'team:list-access-requests',
    async (_event, serverId: string, projectId: string) => {
      const server = await requireServer(serverId)
      const session = await requireSession(serverId)
      return client.listAccessRequests(server.url, session.token, projectId)
    }
  )

  handle(
    'team:resolve-access-request',
    async (
      _event,
      serverId: string,
      projectId: string,
      userId: string,
      decision: 'approve' | 'deny'
    ) => {
      const server = await requireServer(serverId)
      const session = await requireSession(serverId)
      return client.resolveAccessRequest(
        server.url,
        session.token,
        projectId,
        userId,
        decision
      )
    }
  )

  handle('team:download-deployment-sop', async (event) => {
    let content: string
    try {
      content = await readDeploymentSop()
    } catch {
      throw new AppError('team.deploymentSopMissing')
    }

    const fileName = `CineLab-Server-Deployment-SOP-v${app.getVersion()}.md`
    if ((event as unknown as { __cinelabRemote?: boolean }).__cinelabRemote) {
      return prepareRemoteDownload(fileName, Buffer.from(content, 'utf8'))
    }
    const win = BrowserWindow.fromWebContents(event.sender)
    const options = {
      title: dialogText('saveServerDeploymentSop'),
      defaultPath: join(app.getPath('documents'), fileName),
      filters: [{ name: dialogText('filters.markdown'), extensions: ['md'] }]
    }
    const result = win
      ? await dialog.showSaveDialog(win, options)
      : await dialog.showSaveDialog(options)

    if (result.canceled || !result.filePath) return { canceled: true }

    try {
      await fs.writeFile(result.filePath, content, 'utf8')
    } catch (error) {
      throw new AppError('team.deploymentSopFailed', {
        message: error instanceof Error ? error.message : String(error)
      })
    }

    return { path: result.filePath }
  })

  handle('team:reveal-deployment-sop', async (_event, path: string) => {
    if (!path || !isAbsolute(path)) return
    shell.showItemInFolder(path)
  })
}
