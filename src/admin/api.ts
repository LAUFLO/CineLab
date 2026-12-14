import type {
  AdminBackupsResponse,
  AdminBrandingResponse,
  AdminInviteResponse,
  AdminOffsiteBackupsResponse,
  AdminOffsiteStatus,
  AdminOverview,
  AdminProjectDetail,
  AdminProjectsResponse,
  AdminSecurityResponse,
  AdminSettings,
  AdminStorageResponse,
  AdminTrashResponse,
  AdminUsersResponse,
  AdminBranding,
  AdminUserStatus
} from '@shared/admin-schema'
import type { ProjectAcl, ServerUser } from '@shared/team-schema'

const TOKEN_KEY = 'cinelab-server-token'
const API_VERSION = '1'
const CLIENT_VERSION = __ADMIN_VERSION__

export class AdminApiError extends Error {
  readonly status: number
  readonly code: string

  constructor(status: number, code: string, message: string) {
    super(message)
    this.name = 'AdminApiError'
    this.status = status
    this.code = code
  }
}

let unauthorizedHandler: (() => void) | null = null

export function setUnauthorizedHandler(handler: (() => void) | null): void {
  unauthorizedHandler = handler
}

export function getToken(): string {
  return localStorage.getItem(TOKEN_KEY) ?? ''
}

export function setToken(token: string): void {
  localStorage.setItem(TOKEN_KEY, token)
}

export function clearToken(): void {
  localStorage.removeItem(TOKEN_KEY)
}

interface RequestOptions {
  method?: string
  body?: unknown
  auth?: boolean
  handleUnauthorized?: boolean
}

async function request<T>(
  path: string,
  options: RequestOptions = {}
): Promise<T> {
  const headers: Record<string, string> = {
    'X-CineLab-Api-Version': API_VERSION,
    'X-CineLab-Client-Version': CLIENT_VERSION
  }
  const token = getToken()
  if (options.auth !== false && token) {
    headers.Authorization = `Bearer ${token}`
  }
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json'
  }
  let response: Response
  try {
    response = await fetch(path, {
      method: options.method ?? 'GET',
      headers,
      cache: 'no-store',
      body:
        options.body === undefined ? undefined : JSON.stringify(options.body)
    })
  } catch {
    throw new AdminApiError(0, 'network', 'network')
  }
  const data = (await response.json().catch(() => ({}))) as Record<
    string,
    unknown
  >
  if (!response.ok) {
    const code =
      typeof data.error === 'string' ? data.error : `http_${response.status}`
    const message =
      typeof data.message === 'string' ? data.message : response.statusText
    if (response.status === 401 && options.handleUnauthorized !== false) {
      unauthorizedHandler?.()
    }
    throw new AdminApiError(response.status, code, message)
  }
  return data as T
}

export interface AdminHealth {
  ok: boolean
  version: string
  apiVersion: number
  minClientVersion: string
  https: boolean
  projects: number
  users: number
}

export function getHealth(): Promise<AdminHealth> {
  return request<AdminHealth>('/healthz', { auth: false })
}

export type AdminSessionUser = ServerUser

export async function login(
  name: string,
  password: string
): Promise<{ token: string; user: AdminSessionUser }> {
  const result = await request<{ token: string; user: AdminSessionUser }>(
    '/api/auth/login',
    {
      method: 'POST',
      body: { name, password },
      auth: false,
      handleUnauthorized: false
    }
  )
  return result
}

export function me(): Promise<AdminSessionUser> {
  return request<AdminSessionUser>('/api/users/me')
}

export async function logout(): Promise<void> {
  try {
    await request('/api/auth/logout', {
      method: 'POST',
      handleUnauthorized: false
    })
  } catch {
    // 退出登录即使网络失败也要清理本地 token。
  }
}

export function getOverview(): Promise<AdminOverview> {
  return request<AdminOverview>('/api/admin/overview')
}

export function getProjects(): Promise<AdminProjectsResponse> {
  return request<AdminProjectsResponse>('/api/admin/projects')
}

export function getProjectDetail(id: string): Promise<AdminProjectDetail> {
  return request<AdminProjectDetail>(
    `/api/admin/projects/${encodeURIComponent(id)}`
  )
}

export function deleteProject(id: string): Promise<void> {
  return request<void>(`/api/projects/${encodeURIComponent(id)}/delete`, {
    method: 'POST'
  })
}

export function renameProject(id: string, name: string): Promise<unknown> {
  return request(`/api/projects/${encodeURIComponent(id)}/rename`, {
    method: 'POST',
    body: { name }
  })
}

/** 保存项目权限（管理员以 Owner 身份调用同一客户端接口）。 */
export function updateProjectTeam(
  id: string,
  team: ProjectAcl
): Promise<ProjectAcl> {
  return request<ProjectAcl>(`/api/projects/${encodeURIComponent(id)}/team`, {
    method: 'PUT',
    body: team
  })
}

export function forceReleaseLease(id: string): Promise<{ ok: boolean }> {
  return request(`/api/projects/${encodeURIComponent(id)}/lease/release`, {
    method: 'POST',
    body: {}
  })
}

/** 以当前令牌下载服务端导出的项目 ZIP。 */
export async function downloadProjectExport(
  id: string,
  fallbackName: string
): Promise<void> {
  let response: Response
  try {
    response = await fetch(
      `/api/projects/${encodeURIComponent(id)}/export`,
      {
        headers: {
          Authorization: `Bearer ${getToken()}`,
          'X-CineLab-Api-Version': API_VERSION,
          'X-CineLab-Client-Version': CLIENT_VERSION
        },
        cache: 'no-store'
      }
    )
  } catch {
    throw new AdminApiError(0, 'network', 'network')
  }
  if (!response.ok) {
    const data = (await response.json().catch(() => ({}))) as Record<
      string,
      unknown
    >
    throw new AdminApiError(
      response.status,
      typeof data.error === 'string' ? data.error : `http_${response.status}`,
      typeof data.message === 'string' ? data.message : response.statusText
    )
  }
  const disposition = response.headers.get('content-disposition') ?? ''
  const matched = /filename="?([^"]+)"?/.exec(disposition)
  const fileName = matched?.[1] ?? `${fallbackName || id}.zip`
  const blob = await response.blob()
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = fileName
  anchor.click()
  URL.revokeObjectURL(url)
}

export function getTrash(): Promise<AdminTrashResponse> {
  return request<AdminTrashResponse>('/api/admin/trash')
}

export function restoreTrash(entry: string): Promise<{ ok: boolean; id: string }> {
  return request('/api/admin/trash/restore', {
    method: 'POST',
    body: { entry }
  })
}

export function purgeTrash(entry: string): Promise<{ ok: boolean; id: string }> {
  return request('/api/admin/trash/purge', {
    method: 'POST',
    body: { entry }
  })
}

export function getUsers(): Promise<AdminUsersResponse> {
  return request<AdminUsersResponse>('/api/admin/users')
}

export function setUserStatus(
  userId: string,
  status: AdminUserStatus
): Promise<{ userId: string; status: AdminUserStatus }> {
  return request('/api/admin/users/status', {
    method: 'POST',
    body: { userId, status }
  })
}

export function setUserRole(
  userId: string,
  role: ServerUser['role']
): Promise<{ userId: string; role: ServerUser['role'] }> {
  return request('/api/admin/users/role', {
    method: 'POST',
    body: { userId, role }
  })
}

export function resetUserPassword(
  userId: string,
  password: string
): Promise<{ userId: string }> {
  return request('/api/admin/users/password', {
    method: 'POST',
    body: { userId, password }
  })
}

export function getInvite(): Promise<AdminInviteResponse> {
  return request<AdminInviteResponse>('/api/admin/invite')
}

export function rotateInvite(): Promise<AdminInviteResponse> {
  return request<AdminInviteResponse>('/api/admin/invite', { method: 'POST' })
}

export function getBackups(): Promise<AdminBackupsResponse> {
  return request<AdminBackupsResponse>('/api/admin/backups')
}

export function createBackup(reason = 'manual'): Promise<{ id: string }> {
  return request('/api/admin/backups', {
    method: 'POST',
    body: { reason }
  })
}

export function restoreBackup(id: string): Promise<{ restored: string }> {
  return request('/api/admin/backups/restore', {
    method: 'POST',
    body: { id, confirm: true }
  })
}

export function getOffsiteBackups(): Promise<AdminOffsiteBackupsResponse> {
  return request<AdminOffsiteBackupsResponse>('/api/admin/backups/offsite')
}

export function restoreOffsite(key: string): Promise<{ restored: number }> {
  return request('/api/admin/backups/offsite/restore', {
    method: 'POST',
    body: { key, confirm: true }
  })
}

export function getStorage(): Promise<AdminStorageResponse> {
  return request<AdminStorageResponse>('/api/admin/storage')
}

export function saveSettings(
  input: Partial<AdminSettings>
): Promise<AdminSettings> {
  return request<AdminSettings>('/api/admin/settings', {
    method: 'PUT',
    body: input
  })
}

export function getBranding(): Promise<AdminBrandingResponse> {
  return request<AdminBrandingResponse>('/api/admin/branding')
}

export function saveBranding(
  branding: AdminBranding
): Promise<AdminSettings> {
  return request<AdminSettings>('/api/admin/settings', {
    method: 'PUT',
    body: { branding }
  })
}

export function uploadIntro(data: string): Promise<{ exists: true; bytes: number }> {
  return request('/api/admin/branding/intro', {
    method: 'POST',
    body: { data }
  })
}

export function removeIntro(): Promise<{ exists: false; bytes: 0 }> {
  return request('/api/admin/branding/intro', { method: 'DELETE' })
}

export function getSecurity(): Promise<AdminSecurityResponse> {
  return request<AdminSecurityResponse>('/api/admin/security')
}

export type { AdminOffsiteStatus }
