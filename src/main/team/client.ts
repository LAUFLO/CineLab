import { AppError } from '@shared/errors'
import {
  CLIENT_FEATURE_PROJECT_MANAGER,
  TEAM_API_VERSION
} from '@shared/team-version'
import type { AnnotationRegion } from '@shared/annotation-schema'
import { app } from 'electron'
import * as httpModule from 'node:http'
import * as httpsModule from 'node:https'
import { createReadStream, createWriteStream, promises as fs } from 'node:fs'
import { dirname } from 'node:path'
import type {
  AccessRequestRecord,
  AuditEntry,
  ImportProjectBundle,
  LeaseInfo,
  MediaTask,
  ProjectAcl,
  ProjectComment,
  ProjectCoverCandidateInfo,
  RemoteProject,
  ServerConnectionResult,
  ServerLoginInput,
  ServerProject,
  ServerProjectSnapshot,
  ServerRegisterInput,
  ServerSession,
  ServerUser,
  TeamAsset,
  TeamAssetCategory,
  TeamAssetKind,
  TeamAssetPatch,
  TeamAssetSection,
  TeamLibraryUpload,
  TeamNotification,
  TeamPaletteCard,
  TeamPaletteSaveInput,
  TeamPoseCategory,
  TeamPoseGroup,
  TeamPoseSaveInput,
  TeamPromptTemplate,
  TeamStyleCard,
  TeamStyleSaveInput,
  TeamTemplateSaveInput,
  TeamWorkflowEntry
} from '@shared/team-schema'
import type { ProjectMeta, ProjectSnapshot } from '@shared/project-schema'

const TIMEOUT_MS = 8000

async function request<T>(
  baseUrl: string,
  path: string,
  init: RequestInit = {},
  token?: string
): Promise<T> {
  const url = `${baseUrl.replace(/\/+$/, '')}${path}`
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-CineLab-Api-Version': String(TEAM_API_VERSION),
    'X-CineLab-Client-Version': app.getVersion(),
    'X-CineLab-Client-Features': CLIENT_FEATURE_PROJECT_MANAGER,
    ...(init.headers as Record<string, string> | undefined)
  }
  if (token) headers.Authorization = `Bearer ${token}`

  let response: Response
  try {
    response = await fetch(url, {
      ...init,
      headers,
      signal: AbortSignal.timeout(TIMEOUT_MS)
    })
  } catch {
    throw new AppError('team.unreachable', { url })
  }

  const data = (await response.json().catch(() => ({}))) as Record<string, unknown>
  if (!response.ok) {
    if (response.status === 409) {
      // 资产库类 409（重名/被引用/文件夹冲突）直接透传服务端双语 message
      if (
        data.error === 'name_taken' ||
        data.error === 'asset_in_use' ||
        data.error === 'folder_exists' ||
        data.error === 'folder_not_empty' ||
        data.error === 'category_in_use'
      ) {
        throw new AppError('team.requestFailed', {
          message: String(data.message ?? 'HTTP 409')
        })
      }
      if (data.error === 'generation_conflict') {
        const owner = data.owner as Record<string, unknown> | undefined
        const userName =
          owner && typeof owner.userName === 'string' && owner.userName
            ? owner.userName
            : undefined
        throw new AppError(
          userName ? 'team.generationConflictNamed' : 'team.generationConflict',
          userName ? { userName } : undefined
        )
      }
      throw new AppError('project.canvasConflict')
    }
    if (response.status === 401) {
      throw new AppError('team.notSignedIn')
    }
    if (response.status === 403) {
      throw new AppError('team.forbidden')
    }
    if (response.status === 423) {
      throw new AppError('team.leaseHeld')
    }
    if (response.status === 426) {
      throw new AppError('team.clientOutdated')
    }
    throw new AppError(
      'team.requestFailed',
      { message: String(data.message ?? `HTTP ${response.status}`) }
    )
  }
  return data as T
}

async function requestBinary(
  baseUrl: string,
  path: string,
  token?: string
): Promise<Buffer | null> {
  const url = `${baseUrl.replace(/\/+$/, '')}${path}`
  const headers: Record<string, string> = {
    'X-CineLab-Api-Version': String(TEAM_API_VERSION),
    'X-CineLab-Client-Version': app.getVersion()
  }
  if (token) headers.Authorization = `Bearer ${token}`
  let response: Response
  try {
    response = await fetch(url, {
      headers,
      signal: AbortSignal.timeout(TIMEOUT_MS)
    })
  } catch {
    throw new AppError('team.unreachable', { url })
  }
  if (response.status === 404) return null
  if (response.status === 401) throw new AppError('team.notSignedIn')
  if (response.status === 403) throw new AppError('team.forbidden')
  if (!response.ok) {
    throw new AppError('team.requestFailed', {
      message: `HTTP ${response.status}`
    })
  }
  return Buffer.from(await response.arrayBuffer())
}

export function encodedAssetPath(path: string): string {
  return path
    .split('/')
    .filter(Boolean)
    .map((segment) => encodeURIComponent(segment))
    .join('/')
}

export async function readProjectCover(
  baseUrl: string,
  token: string,
  projectId: string,
  version?: string
): Promise<Buffer | null> {
  const query = version ? `?v=${encodeURIComponent(version)}` : ''
  return requestBinary(
    baseUrl,
    `/api/projects/${encodeURIComponent(projectId)}/cover${query}`,
    token
  )
}

export async function readProjectAsset(
  baseUrl: string,
  token: string,
  projectId: string,
  assetPath: string
): Promise<Buffer | null> {
  return requestBinary(
    baseUrl,
    `/api/projects/${encodeURIComponent(projectId)}/${encodedAssetPath(assetPath)}`,
    token
  )
}

function throwForStatus(status: number): never {
  if (status === 401) throw new AppError('team.notSignedIn')
  if (status === 403) throw new AppError('team.forbidden')
  if (status === 409) throw new AppError('project.canvasConflict')
  if (status === 423) throw new AppError('team.leaseHeld')
  if (status === 426) throw new AppError('team.clientOutdated')
  if (status === 413) throw new AppError('team.requestFailed', {
    message: 'HTTP 413'
  })
  throw new AppError('team.requestFailed', { message: `HTTP ${status}` })
}

/** 流式上传单个项目资产到服务器（原始字节 PUT）。 */
export async function uploadProjectAsset(
  baseUrl: string,
  token: string,
  projectId: string,
  assetPath: string,
  filePath: string,
  size: number
): Promise<void> {
  const url = new URL(
    `${baseUrl.replace(/\/+$/, '')}/api/projects/${encodeURIComponent(projectId)}/${encodedAssetPath(assetPath)}`
  )
  const transport = url.protocol === 'https:' ? httpsModule : httpModule
  await new Promise<void>((resolve, reject) => {
    const req = transport.request(
      {
        protocol: url.protocol,
        hostname: url.hostname,
        port: url.port ? Number(url.port) : undefined,
        path: `${url.pathname}${url.search}`,
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/octet-stream',
          'Content-Length': String(size),
          'X-CineLab-Api-Version': String(TEAM_API_VERSION),
          'X-CineLab-Client-Version': app.getVersion()
        }
      },
      (res) => {
        res.resume()
        res.on('end', () => {
          if (res.statusCode && res.statusCode >= 200 && res.statusCode < 300) {
            resolve()
          } else {
            try {
              throwForStatus(res.statusCode ?? 0)
            } catch (error) {
              reject(error)
            }
          }
        })
      }
    )
    req.on('error', (error) => {
      reject(
        (error as NodeJS.ErrnoException).code === 'ECONNREFUSED' ||
          (error as NodeJS.ErrnoException).code === 'ENOTFOUND'
          ? new AppError('team.unreachable', { url: baseUrl })
          : error
      )
    })
    const stream = createReadStream(filePath)
    stream.on('error', reject)
    stream.pipe(req)
  })
}

/** 流式下载单个项目资产到本地文件；404 返回 false。 */
export async function downloadProjectAssetToFile(
  baseUrl: string,
  token: string,
  projectId: string,
  assetPath: string,
  destPath: string
): Promise<boolean> {
  const url = `${baseUrl.replace(/\/+$/, '')}/api/projects/${encodeURIComponent(projectId)}/${encodedAssetPath(assetPath)}`
  let response: Response
  try {
    response = await fetch(url, {
      headers: {
        Authorization: `Bearer ${token}`,
        'X-CineLab-Api-Version': String(TEAM_API_VERSION),
        'X-CineLab-Client-Version': app.getVersion()
      }
    })
  } catch {
    throw new AppError('team.unreachable', { url })
  }
  if (response.status === 404) return false
  if (!response.ok) throwForStatus(response.status)
  if (!response.body) return false
  await fs.mkdir(dirname(destPath), { recursive: true })
  const { pipeline } = await import('node:stream/promises')
  const { Readable } = await import('node:stream')
  await pipeline(
    Readable.fromWeb(response.body as never),
    createWriteStream(destPath)
  )
  return true
}

/** 服务器上已有的项目资产相对路径清单（对账用）。 */
export async function fetchAssetManifest(
  baseUrl: string,
  token: string,
  projectId: string
): Promise<string[]> {
  const result = await request<{ assets?: unknown }>(
    baseUrl,
    `/api/projects/${encodeURIComponent(projectId)}/assets-manifest`,
    {},
    token
  )
  return Array.isArray(result.assets)
    ? result.assets.filter((item): item is string => typeof item === 'string')
    : []
}

export interface AccessRequestResult {
  requested: boolean
  pending?: boolean
  denied?: boolean
  editable?: boolean
}

/** 只读成员向项目 Owner 发起编辑权限申请（服务端通知 Owner）。 */
export async function requestProjectAccess(
  baseUrl: string,
  token: string,
  projectId: string
): Promise<AccessRequestResult> {
  const result = await request<{
    requested?: unknown
    pending?: unknown
    denied?: unknown
    editable?: unknown
  }>(
    baseUrl,
    `/api/projects/${encodeURIComponent(projectId)}/request-access`,
    { method: 'POST', body: JSON.stringify({}) },
    token
  )
  return {
    requested: result.requested === true,
    ...(result.pending === true ? { pending: true } : {}),
    ...(result.denied === true ? { denied: true } : {}),
    ...(result.editable === true ? { editable: true } : {})
  }
}

/** 项目的编辑权限申请记录（Owner 看全部，自己看自己的）。 */
export async function listAccessRequests(
  baseUrl: string,
  token: string,
  projectId: string
): Promise<AccessRequestRecord[]> {
  const result = await request<unknown>(
    baseUrl,
    `/api/projects/${encodeURIComponent(projectId)}/access-requests`,
    {},
    token
  )
  return Array.isArray(result) ? (result as AccessRequestRecord[]) : []
}

/** Owner 批准/拒绝编辑权限申请。 */
export async function resolveAccessRequest(
  baseUrl: string,
  token: string,
  projectId: string,
  userId: string,
  decision: 'approve' | 'deny'
): Promise<{ status: string }> {
  return request<{ status: string }>(
    baseUrl,
    `/api/projects/${encodeURIComponent(projectId)}/access-requests/resolve`,
    { method: 'POST', body: JSON.stringify({ userId, decision }) },
    token
  )
}

/** 删除服务器上的一个项目文档（剪辑/导演台/拉片）。 */
export async function deleteDoc(
  baseUrl: string,
  token: string,
  projectId: string,
  kind: TeamDocKind,
  docId: string
): Promise<void> {
  await request(
    baseUrl,
    `/api/projects/${encodeURIComponent(projectId)}/docs/${kind}/${encodeURIComponent(docId)}`,
    { method: 'DELETE' },
    token
  )
}

export async function setProjectCover(
  baseUrl: string,
  token: string,
  projectId: string,
  data: string
): Promise<string | null> {
  const result = await request<{ cover?: string }>(
    baseUrl,
    `/api/projects/${encodeURIComponent(projectId)}/cover`,
    { method: 'PUT', body: JSON.stringify({ data }) },
    token
  )
  return result.cover ?? null
}

export async function removeProjectCover(
  baseUrl: string,
  token: string,
  projectId: string
): Promise<void> {
  await request(
    baseUrl,
    `/api/projects/${encodeURIComponent(projectId)}/cover`,
    { method: 'DELETE' },
    token
  )
}

export async function listProjectCoverCandidates(
  baseUrl: string,
  token: string,
  projectId: string
): Promise<ProjectCoverCandidateInfo[]> {
  const result = await request<{
    candidates: ProjectCoverCandidateInfo[]
  }>(
    baseUrl,
    `/api/projects/${encodeURIComponent(projectId)}/cover-candidates`,
    {},
    token
  )
  return result.candidates ?? []
}

export async function testConnection(
  baseUrl: string
): Promise<ServerConnectionResult> {
  try {
    const data = await request<{ ok: boolean; version?: string }>(
      baseUrl,
      '/healthz'
    )
    return { ok: data.ok, version: data.version }
  } catch (error) {
    return {
      ok: false,
      message: error instanceof Error ? error.message : String(error)
    }
  }
}

export async function login(
  baseUrl: string,
  input: ServerLoginInput
): Promise<ServerSession['user'] & { token: string }> {
  const data = await request<{ token: string; user: ServerSession['user'] }>(
    baseUrl,
    '/api/auth/login',
    { method: 'POST', body: JSON.stringify(input) }
  )
  return { ...data.user, token: data.token }
}

export async function register(
  baseUrl: string,
  input: ServerRegisterInput
): Promise<ServerSession['user'] & { token: string }> {
  const data = await request<{ token: string; user: ServerSession['user'] }>(
    baseUrl,
    '/api/auth/register',
    { method: 'POST', body: JSON.stringify(input) }
  )
  return { ...data.user, token: data.token }
}

export async function logout(baseUrl: string, token: string): Promise<void> {
  await request(baseUrl, '/api/auth/logout', { method: 'POST' }, token)
}

export async function listProjects(
  baseUrl: string,
  token: string
): Promise<ServerProject[]> {
  return request(baseUrl, '/api/projects', {}, token)
}

export async function listUsers(
  baseUrl: string,
  token: string
): Promise<ServerUser[]> {
  return request(baseUrl, '/api/users', {}, token)
}

export async function listComments(
  baseUrl: string,
  token: string,
  projectId: string
): Promise<ProjectComment[]> {
  return request(
    baseUrl,
    `/api/projects/${encodeURIComponent(projectId)}/comments`,
    {},
    token
  )
}

export async function addComment(
  baseUrl: string,
  token: string,
  projectId: string,
  input: {
    body: string
    mentions?: string[]
    nodeId?: string
    canvasId?: string
    timecode?: number
    anchorType?: 'nodes' | 'area'
    nodeIds?: string[]
    region?: AnnotationRegion
    parentId?: string
  }
): Promise<ProjectComment> {
  return request(
    baseUrl,
    `/api/projects/${encodeURIComponent(projectId)}/comments`,
    { method: 'POST', body: JSON.stringify(input) },
    token
  )
}

export async function resolveComment(
  baseUrl: string,
  token: string,
  projectId: string,
  commentId: string,
  resolved: boolean
): Promise<ProjectComment> {
  return request(
    baseUrl,
    `/api/projects/${encodeURIComponent(projectId)}/comments/${encodeURIComponent(commentId)}`,
    { method: 'PATCH', body: JSON.stringify({ resolved }) },
    token
  )
}

export async function deleteComment(
  baseUrl: string,
  token: string,
  projectId: string,
  commentId: string
): Promise<void> {
  await request(
    baseUrl,
    `/api/projects/${encodeURIComponent(projectId)}/comments/${encodeURIComponent(commentId)}`,
    { method: 'DELETE' },
    token
  )
}

export async function updateComment(
  baseUrl: string,
  token: string,
  projectId: string,
  commentId: string,
  input: { body: string; mentions?: string[] }
): Promise<ProjectComment> {
  return request(
    baseUrl,
    `/api/projects/${encodeURIComponent(projectId)}/comments/${encodeURIComponent(commentId)}`,
    { method: 'PATCH', body: JSON.stringify(input) },
    token
  )
}

export async function listNotifications(
  baseUrl: string,
  token: string
): Promise<TeamNotification[]> {
  return request(baseUrl, '/api/notifications', {}, token)
}

export async function markNotificationsRead(
  baseUrl: string,
  token: string,
  ids?: string[]
): Promise<void> {
  await request(
    baseUrl,
    '/api/notifications/read',
    { method: 'POST', body: JSON.stringify({ ids }) },
    token
  )
}

export async function listAudit(
  baseUrl: string,
  token: string,
  scope: 'admin' | 'me',
  limit = 200
): Promise<AuditEntry[]> {
  const path =
    scope === 'admin' ? `/api/admin/audit?limit=${limit}` : '/api/audit/me'
  return request(baseUrl, path, {}, token)
}

export async function getLease(
  baseUrl: string,
  token: string,
  projectId: string
): Promise<LeaseInfo | null> {
  const data = await request<{ lease: LeaseInfo | null }>(
    baseUrl,
    `/api/projects/${encodeURIComponent(projectId)}/lease`,
    {},
    token
  )
  return data.lease
}

export async function acquireLease(
  baseUrl: string,
  token: string,
  projectId: string
): Promise<LeaseInfo> {
  const data = await request<{ lease: LeaseInfo }>(
    baseUrl,
    `/api/projects/${encodeURIComponent(projectId)}/lease`,
    { method: 'POST' },
    token
  )
  return data.lease
}

export async function renewLease(
  baseUrl: string,
  token: string,
  projectId: string
): Promise<LeaseInfo> {
  const data = await request<{ lease: LeaseInfo }>(
    baseUrl,
    `/api/projects/${encodeURIComponent(projectId)}/lease/renew`,
    { method: 'POST' },
    token
  )
  return data.lease
}

export async function releaseLease(
  baseUrl: string,
  token: string,
  projectId: string
): Promise<void> {
  await request(
    baseUrl,
    `/api/projects/${encodeURIComponent(projectId)}/lease/release`,
    { method: 'POST' },
    token
  )
}

export async function acquireGenerationLock(
  baseUrl: string,
  token: string,
  projectId: string,
  nodeId: string,
  originId: string
): Promise<{ acquired: boolean; originId: string; expiresAt: number }> {
  return request(
    baseUrl,
    `/api/projects/${encodeURIComponent(projectId)}/generation-locks`,
    {
      method: 'POST',
      body: JSON.stringify({ nodeId, originId })
    },
    token
  )
}

export async function releaseGenerationLock(
  baseUrl: string,
  token: string,
  projectId: string,
  nodeId: string,
  originId: string
): Promise<void> {
  await request(
    baseUrl,
    `/api/projects/${encodeURIComponent(projectId)}/generation-locks/${encodeURIComponent(nodeId)}`,
    {
      method: 'DELETE',
      body: JSON.stringify({ originId })
    },
    token
  )
}

export async function getTeam(
  baseUrl: string,
  token: string,
  projectId: string
): Promise<unknown> {
  return request(
    baseUrl,
    `/api/projects/${encodeURIComponent(projectId)}/team`,
    {},
    token
  )
}

export async function setTeam(
  baseUrl: string,
  token: string,
  projectId: string,
  team: unknown
): Promise<unknown> {
  return request(
    baseUrl,
    `/api/projects/${encodeURIComponent(projectId)}/team`,
    {
      method: 'PUT',
      body: JSON.stringify(team)
    },
    token
  )
}

export async function transferProject(
  baseUrl: string,
  token: string,
  projectId: string,
  input: { targetUserId: string; previousOwnerRole?: 'editor' | 'manager' }
): Promise<unknown> {
  return request(
    baseUrl,
    `/api/projects/${encodeURIComponent(projectId)}/transfer`,
    {
      method: 'POST',
      body: JSON.stringify(input)
    },
    token
  )
}

function toRemoteSnapshot(
  payload: ServerProjectSnapshot,
  baseUrl: string,
  token: string,
  projectId: string
): { snapshot: ProjectSnapshot; remote: RemoteProject } {
  const snapshot: ProjectSnapshot = {
    path: `server://${encodeURIComponent(baseUrl)}/${encodeURIComponent(projectId)}`,
    meta: payload.meta as ProjectSnapshot['meta'],
    canvas: payload.canvas as ProjectSnapshot['canvas'],
    canvasHash: payload.canvasHash
  }
  const remote: RemoteProject = {
    serverId: '',
    projectId,
    role: payload.project.role,
    assetBaseUrl: `${baseUrl.replace(/\/+$/, '')}/api/projects/${encodeURIComponent(projectId)}`,
    assetToken: token
  }
  return { snapshot, remote }
}

export async function openProject(
  baseUrl: string,
  token: string,
  projectId: string,
  canvasId?: string
): Promise<{ snapshot: ProjectSnapshot; remote: RemoteProject }> {
  const payload = await request<ServerProjectSnapshot>(
    baseUrl,
    `/api/projects/${encodeURIComponent(projectId)}${
      canvasId ? `?canvasId=${encodeURIComponent(canvasId)}` : ''
    }`,
    {},
    token
  )
  return toRemoteSnapshot(payload, baseUrl, token, projectId)
}

/** 远程新建画布（返回新激活画布快照）。 */
export async function createCanvasRemote(
  baseUrl: string,
  token: string,
  projectId: string,
  name?: string
): Promise<{ snapshot: ProjectSnapshot; remote: RemoteProject }> {
  const payload = await request<ServerProjectSnapshot>(
    baseUrl,
    `/api/projects/${encodeURIComponent(projectId)}/canvases`,
    { method: 'POST', body: JSON.stringify({ name }) },
    token
  )
  return toRemoteSnapshot(payload, baseUrl, token, projectId)
}

/** 远程重命名画布（返回更新后的 meta）。 */
export async function renameCanvasRemote(
  baseUrl: string,
  token: string,
  projectId: string,
  canvasId: string,
  name: string
): Promise<ProjectMeta> {
  return request<ProjectMeta>(
    baseUrl,
    `/api/projects/${encodeURIComponent(projectId)}/canvases/rename`,
    { method: 'POST', body: JSON.stringify({ canvasId, name }) },
    token
  )
}

/** 远程删除画布（返回新激活画布快照）。 */
export async function deleteCanvasRemote(
  baseUrl: string,
  token: string,
  projectId: string,
  canvasId: string
): Promise<{ snapshot: ProjectSnapshot; remote: RemoteProject }> {
  const payload = await request<ServerProjectSnapshot>(
    baseUrl,
    `/api/projects/${encodeURIComponent(projectId)}/canvases/delete`,
    { method: 'POST', body: JSON.stringify({ canvasId }) },
    token
  )
  return toRemoteSnapshot(payload, baseUrl, token, projectId)
}

export async function saveCanvas(
  baseUrl: string,
  token: string,
  projectId: string,
  canvas: unknown,
  baseHash?: string
): Promise<{ hash: string }> {
  return request(
    baseUrl,
    `/api/projects/${encodeURIComponent(projectId)}/canvas`,
    {
      method: 'PUT',
      body: JSON.stringify({ canvas, baseHash })
    },
    token
  )
}

export async function createProject(
  baseUrl: string,
  token: string,
  name: string,
  visibility?: ProjectAcl['visibility']
): Promise<ServerProject> {
  return request(
    baseUrl,
    '/api/projects',
    {
      method: 'POST',
      body: JSON.stringify({ name, ...(visibility ? { visibility } : {}) })
    },
    token
  )
}

export type TeamDocKind = 'timelines' | 'stages' | 'study'

export async function loadDoc(
  baseUrl: string,
  token: string,
  projectId: string,
  kind: TeamDocKind,
  docId: string
): Promise<unknown | null> {
  const data = await request<{ doc: unknown | null }>(
    baseUrl,
    `/api/projects/${encodeURIComponent(projectId)}/docs/${kind}/${encodeURIComponent(docId)}`,
    {},
    token
  )
  return data.doc ?? null
}

export async function saveDoc(
  baseUrl: string,
  token: string,
  projectId: string,
  kind: TeamDocKind,
  docId: string,
  doc: unknown
): Promise<void> {
  await request(
    baseUrl,
    `/api/projects/${encodeURIComponent(projectId)}/docs/${kind}/${encodeURIComponent(docId)}`,
    {
      method: 'PUT',
      body: JSON.stringify({ doc })
    },
    token
  )
}

export async function importProject(
  baseUrl: string,
  token: string,
  bundle: ImportProjectBundle
): Promise<ServerProject> {
  return request(
    baseUrl,
    '/api/projects/import',
    {
      method: 'POST',
      body: JSON.stringify(bundle)
    },
    token
  )
}

export async function shareProjectTemplate(
  baseUrl: string,
  token: string,
  projectId: string
): Promise<TeamAsset> {
  return request(
    baseUrl,
    `/api/projects/${encodeURIComponent(projectId)}/template`,
    { method: 'POST' },
    token
  )
}

export async function createProjectFromTemplate(
  baseUrl: string,
  token: string,
  assetId: string,
  name?: string
): Promise<ServerProject> {
  return request(
    baseUrl,
    `/api/library/assets/${encodeURIComponent(assetId)}/instantiate-project`,
    {
      method: 'POST',
      ...(name ? { body: JSON.stringify({ name }) } : {})
    },
    token
  )
}

export async function listLibrary(
  baseUrl: string,
  token: string,
  query?: {
    kind?: TeamAssetKind
    section?: TeamAssetSection
    category?: TeamAssetCategory
    folder?: string
    q?: string
    includeDeleted?: boolean
  }
): Promise<TeamAsset[]> {
  const params = new URLSearchParams()
  if (query?.kind) params.set('kind', query.kind)
  if (query?.section) params.set('section', query.section)
  if (query?.category) params.set('category', query.category)
  if (query?.folder) params.set('folder', query.folder)
  if (query?.q) params.set('q', query.q)
  if (query?.includeDeleted) params.set('includeDeleted', 'true')
  const suffix = params.size > 0 ? `?${params.toString()}` : ''
  return request(baseUrl, `/api/library/assets${suffix}`, {}, token)
}

export async function uploadLibrary(
  baseUrl: string,
  token: string,
  input: TeamLibraryUpload
): Promise<TeamAsset> {
  return request(
    baseUrl,
    '/api/library/assets',
    {
      method: 'POST',
      body: JSON.stringify(input)
    },
    token
  )
}

export async function listFolders(
  baseUrl: string,
  token: string
): Promise<string[]> {
  return request(baseUrl, '/api/library/folders', {}, token)
}

export async function createFolder(
  baseUrl: string,
  token: string,
  parent: string,
  name: string
): Promise<string> {
  const result = await request<{ path: string }>(
    baseUrl,
    '/api/library/folders',
    { method: 'POST', body: JSON.stringify({ parent, name }) },
    token
  )
  return result.path
}

export async function renameFolder(
  baseUrl: string,
  token: string,
  path: string,
  name: string
): Promise<string> {
  const result = await request<{ path: string }>(
    baseUrl,
    '/api/library/folders',
    { method: 'PATCH', body: JSON.stringify({ path, name }) },
    token
  )
  return result.path
}

export async function deleteFolder(
  baseUrl: string,
  token: string,
  path: string
): Promise<void> {
  await request(
    baseUrl,
    '/api/library/folders',
    { method: 'DELETE', body: JSON.stringify({ path }) },
    token
  )
}

export async function downloadLibraryBytes(
  baseUrl: string,
  token: string,
  assetId: string
): Promise<Buffer> {
  const url = `${baseUrl.replace(/\/+$/, '')}/api/library/assets/${encodeURIComponent(assetId)}/file`
  let response: Response
  try {
    response = await fetch(url, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(TIMEOUT_MS)
    })
  } catch {
    throw new AppError('team.unreachable', { url: baseUrl })
  }
  if (!response.ok) {
    if (response.status === 404) {
      throw new AppError('team.requestFailed', { message: 'asset_not_found' })
    }
    throw new AppError('team.requestFailed', {
      message: `HTTP ${response.status}`
    })
  }
  return Buffer.from(await response.arrayBuffer())
}

export async function deleteLibrary(
  baseUrl: string,
  token: string,
  assetId: string
): Promise<void> {
  await request(
    baseUrl,
    `/api/library/assets/${encodeURIComponent(assetId)}`,
    { method: 'DELETE' },
    token
  )
}

export async function restoreLibrary(
  baseUrl: string,
  token: string,
  assetId: string
): Promise<TeamAsset> {
  return request(
    baseUrl,
    `/api/library/assets/${encodeURIComponent(assetId)}/restore`,
    { method: 'POST' },
    token
  )
}

export function libraryFileUrl(
  baseUrl: string,
  token: string,
  assetId: string
): string {
  return `${baseUrl.replace(/\/+$/, '')}/api/library/assets/${encodeURIComponent(
    assetId
  )}/file?token=${encodeURIComponent(token)}`
}

export async function updateLibraryAsset(
  baseUrl: string,
  token: string,
  assetId: string,
  patch: TeamAssetPatch
): Promise<TeamAsset> {
  return request(
    baseUrl,
    `/api/library/assets/${encodeURIComponent(assetId)}`,
    { method: 'PATCH', body: JSON.stringify(patch) },
    token
  )
}

async function requestLong<T>(
  baseUrl: string,
  path: string,
  init: RequestInit,
  token: string
): Promise<T> {
  const url = `${baseUrl.replace(/\/+$/, '')}${path}`
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-CineLab-Api-Version': String(TEAM_API_VERSION),
    'X-CineLab-Client-Version': app.getVersion(),
    'X-CineLab-Client-Features': CLIENT_FEATURE_PROJECT_MANAGER,
    ...(init.headers as Record<string, string> | undefined),
    Authorization: `Bearer ${token}`
  }
  let response: Response
  try {
    response = await fetch(url, { ...init, headers })
  } catch {
    throw new AppError('team.unreachable', { url })
  }
  const data = (await response.json().catch(() => ({}))) as Record<string, unknown>
  if (!response.ok) {
    if (response.status === 401) throw new AppError('team.notSignedIn')
    if (response.status === 403) throw new AppError('team.forbidden')
    throw new AppError('team.requestFailed', {
      message: String(data.message ?? `HTTP ${response.status}`)
    })
  }
  return data as T
}

export async function listTeamPoses(
  baseUrl: string,
  token: string
): Promise<TeamPoseGroup[]> {
  return request(baseUrl, '/api/library/poses', {}, token)
}

export async function saveTeamPose(
  baseUrl: string,
  token: string,
  input: TeamPoseSaveInput
): Promise<TeamPoseGroup> {
  return request(
    baseUrl,
    '/api/library/poses',
    { method: 'POST', body: JSON.stringify(input) },
    token
  )
}

export async function deleteTeamPose(
  baseUrl: string,
  token: string,
  id: string
): Promise<void> {
  await request(
    baseUrl,
    `/api/library/poses/${encodeURIComponent(id)}`,
    { method: 'DELETE' },
    token
  )
}

export async function listTeamPoseCategories(
  baseUrl: string,
  token: string
): Promise<TeamPoseCategory[]> {
  return request(baseUrl, '/api/library/pose-categories', {}, token)
}

export async function saveTeamPoseCategory(
  baseUrl: string,
  token: string,
  name: string
): Promise<TeamPoseCategory> {
  return request(
    baseUrl,
    '/api/library/pose-categories',
    { method: 'POST', body: JSON.stringify({ name }) },
    token
  )
}

export async function renameTeamPoseCategory(
  baseUrl: string,
  token: string,
  name: string,
  newName: string
): Promise<TeamPoseCategory> {
  return request(
    baseUrl,
    '/api/library/pose-categories',
    { method: 'PATCH', body: JSON.stringify({ name, newName }) },
    token
  )
}

export async function deleteTeamPoseCategory(
  baseUrl: string,
  token: string,
  name: string
): Promise<void> {
  await request(
    baseUrl,
    `/api/library/pose-categories/${encodeURIComponent(name)}`,
    { method: 'DELETE' },
    token
  )
}

export async function listTeamStyles(
  baseUrl: string,
  token: string
): Promise<TeamStyleCard[]> {
  return request(baseUrl, '/api/library/styles', {}, token)
}

export async function saveTeamStyle(
  baseUrl: string,
  token: string,
  input: TeamStyleSaveInput
): Promise<TeamStyleCard> {
  return request(
    baseUrl,
    '/api/library/styles',
    { method: 'POST', body: JSON.stringify(input) },
    token
  )
}

export async function deleteTeamStyle(
  baseUrl: string,
  token: string,
  id: string
): Promise<void> {
  await request(
    baseUrl,
    `/api/library/styles/${encodeURIComponent(id)}`,
    { method: 'DELETE' },
    token
  )
}

export async function listTeamTemplates(
  baseUrl: string,
  token: string
): Promise<TeamPromptTemplate[]> {
  return request(baseUrl, '/api/library/templates', {}, token)
}

export async function saveTeamTemplate(
  baseUrl: string,
  token: string,
  input: TeamTemplateSaveInput
): Promise<TeamPromptTemplate> {
  return request(
    baseUrl,
    '/api/library/templates',
    { method: 'POST', body: JSON.stringify(input) },
    token
  )
}

export async function deleteTeamTemplate(
  baseUrl: string,
  token: string,
  id: string
): Promise<void> {
  await request(
    baseUrl,
    `/api/library/templates/${encodeURIComponent(id)}`,
    { method: 'DELETE' },
    token
  )
}

export async function listTeamPalettes(
  baseUrl: string,
  token: string
): Promise<TeamPaletteCard[]> {
  return request(baseUrl, '/api/library/palettes', {}, token)
}

export async function saveTeamPalette(
  baseUrl: string,
  token: string,
  input: TeamPaletteSaveInput
): Promise<TeamPaletteCard> {
  return request(
    baseUrl,
    '/api/library/palettes',
    { method: 'POST', body: JSON.stringify(input) },
    token
  )
}

export async function deleteTeamPalette(
  baseUrl: string,
  token: string,
  id: string
): Promise<void> {
  await request(
    baseUrl,
    `/api/library/palettes/${encodeURIComponent(id)}`,
    { method: 'DELETE' },
    token
  )
}

export async function listTeamWorkflows(
  baseUrl: string,
  token: string
): Promise<TeamWorkflowEntry[]> {
  return request(baseUrl, '/api/library/workflows', {}, token)
}

/** 工作流包体不限大小：专用长请求通道（不套 8 秒超时）。 */
export async function createTeamWorkflow(
  baseUrl: string,
  token: string,
  input: {
    name: string
    description?: string
    packageData: string
    thumbnailSvg?: string
  }
): Promise<TeamWorkflowEntry> {
  return requestLong(
    baseUrl,
    '/api/library/workflows',
    { method: 'POST', body: JSON.stringify(input) },
    token
  )
}

export async function updateTeamWorkflow(
  baseUrl: string,
  token: string,
  id: string,
  patch: { name?: string; description?: string }
): Promise<TeamWorkflowEntry> {
  return request(
    baseUrl,
    `/api/library/workflows/${encodeURIComponent(id)}`,
    { method: 'PATCH', body: JSON.stringify(patch) },
    token
  )
}

export async function deleteTeamWorkflow(
  baseUrl: string,
  token: string,
  id: string
): Promise<void> {
  await request(
    baseUrl,
    `/api/library/workflows/${encodeURIComponent(id)}`,
    { method: 'DELETE' },
    token
  )
}

export async function downloadTeamWorkflowPackage(
  baseUrl: string,
  token: string,
  id: string
): Promise<Buffer> {
  const url = `${baseUrl.replace(/\/+$/, '')}/api/library/workflows/${encodeURIComponent(id)}/package`
  let response: Response
  try {
    response = await fetch(url, {
      headers: { Authorization: `Bearer ${token}` }
    })
  } catch {
    throw new AppError('team.unreachable', { url: baseUrl })
  }
  if (!response.ok) {
    if (response.status === 404) {
      throw new AppError('team.requestFailed', { message: 'workflow_not_found' })
    }
    throw new AppError('team.requestFailed', {
      message: `HTTP ${response.status}`
    })
  }
  return Buffer.from(await response.arrayBuffer())
}

export async function renameProject(
  baseUrl: string,
  token: string,
  projectId: string,
  name: string
): Promise<string> {
  const data = await request<{ name: string }>(
    baseUrl,
    `/api/projects/${encodeURIComponent(projectId)}/rename`,
    {
      method: 'POST',
      body: JSON.stringify({ name })
    },
    token
  )
  return data.name
}

export async function deleteProject(
  baseUrl: string,
  token: string,
  projectId: string
): Promise<void> {
  await request(
    baseUrl,
    `/api/projects/${encodeURIComponent(projectId)}/delete`,
    { method: 'POST' },
    token
  )
}

export async function createMediaTask(
  baseUrl: string,
  token: string,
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
): Promise<MediaTask> {
  return request(
    baseUrl,
    `/api/projects/${encodeURIComponent(projectId)}/media/tasks`,
    { method: 'POST', body: JSON.stringify(input) },
    token
  )
}

export async function getMediaTask(
  baseUrl: string,
  token: string,
  taskId: string
): Promise<MediaTask> {
  return request(
    baseUrl,
    `/api/media/tasks/${encodeURIComponent(taskId)}`,
    {},
    token
  )
}

export async function cancelMediaTask(
  baseUrl: string,
  token: string,
  taskId: string
): Promise<MediaTask> {
  return request(
    baseUrl,
    `/api/media/tasks/${encodeURIComponent(taskId)}/cancel`,
    { method: 'POST' },
    token
  )
}

export async function downloadMediaTaskBytes(
  baseUrl: string,
  token: string,
  taskId: string
): Promise<Buffer> {
  const url = `${baseUrl.replace(/\/+$/, '')}/api/media/tasks/${encodeURIComponent(taskId)}/file`
  let response: Response
  try {
    response = await fetch(url, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(TIMEOUT_MS)
    })
  } catch {
    throw new AppError('team.unreachable', { url: baseUrl })
  }
  if (!response.ok) {
    throw new AppError('team.requestFailed', {
      message: `HTTP ${response.status}`
    })
  }
  return Buffer.from(await response.arrayBuffer())
}
