import type { ServerProject, ServerUser } from './team-schema'

export type AdminUserStatus = 'active' | 'disabled'
export type WatermarkPosition =
  | 'top-left'
  | 'top-right'
  | 'bottom-left'
  | 'bottom-right'

export interface AdminProjectRow extends ServerProject {
  bytes: number
}

export interface AdminUserRow extends ServerUser {
  status: AdminUserStatus
  createdAt: string
}

export interface AdminBackupInfo {
  id: string
  createdAt: string
  reason: string
  bytes: number
  encrypted?: boolean
  offsiteKey?: string
  offsiteBytes?: number
  offsiteError?: string
}

export interface AdminBranding {
  watermarkText: string
  watermarkPosition: WatermarkPosition
  watermarkOpacity: number
  introEnabled: boolean
}

export interface AdminOffsite {
  enabled: boolean
  endpoint: string
  region: string
  bucket: string
  prefix: string
  accessKeyEnv: string
  secretKeyEnv: string
  pathStyle: boolean
}

export interface AdminSettings {
  storageQuotaBytes: number
  quotaAlertPercent: number
  backupEnabled: boolean
  backupIntervalHours: number
  backupRetention: number
  branding: AdminBranding
  offsite: AdminOffsite
}

export interface AdminStorageInfo {
  libraryBytes: number
  projectBytes: number
  backupBytes: number
  quotaBytes: number
  usagePercent: number
  quotaAlertPercent: number
}

export interface AdminOffsiteStatus {
  ready: boolean
  reason?: 'disabled' | 'endpoint_missing' | 'bucket_missing' | 'credentials_missing' | 'unreachable'
}

export interface AdminBrandingIntro {
  exists: boolean
  bytes: number
}

export interface AdminOverview {
  version: string
  https: boolean
  projects: number
  users: number
  sessions: number
  inviteCode: string
  projectList: AdminProjectRow[]
  userList: AdminUserRow[]
  library: { count: number; bytes: number }
  storage: AdminStorageInfo
  settings: AdminSettings
  offsite: AdminOffsiteStatus
  brandingIntro: AdminBrandingIntro
  backups: AdminBackupInfo[]
}

export interface AdminProjectsResponse {
  projects: AdminProjectRow[]
}

export interface AdminLeaseInfo {
  userId: string
  userName?: string
  expiresAt: number
  updatedAt: number
}

export interface AdminProjectDetail {
  project: AdminProjectRow
  meta: unknown
  team: unknown
  lease: AdminLeaseInfo | null
}

export interface AdminTrashEntry {
  entry: string
  projectId: string
  name: string
  deletedAt: number
}

export interface AdminTrashResponse {
  items: AdminTrashEntry[]
}

export interface AdminUsersResponse {
  users: AdminUserRow[]
}

export interface AdminInviteResponse {
  inviteCode: string
}

export interface AdminStorageResponse {
  storage: AdminStorageInfo
  settings: AdminSettings
  offsite: AdminOffsiteStatus
}

export interface AdminBrandingResponse {
  branding: AdminBranding
  intro: AdminBrandingIntro
}

export interface AdminBackupsResponse {
  backups: AdminBackupInfo[]
}

export interface AdminOffsiteBackupsResponse {
  status: AdminOffsiteStatus
  objects: Array<{ key: string; bytes: number; lastModified: string }>
}

export interface AdminSecurityResponse {
  version: string
  https: boolean
  apiVersion: number
  minClientApiVersion: number
  minClientVersion: string
  sessions: number
  features: Record<string, boolean>
  loginLimit: {
    windowMinutes: number
    maxFailures: number
    blocked: boolean
  }
}
