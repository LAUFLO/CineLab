/**
 * 团队服务器共享类型。
 *
 * 客户端只保存连接配置与会话 token；项目数据仍以 `.cinelab` 文件形式存在服务器上。
 */

import type {
  AnnotationAnchorType,
  AnnotationRegion
} from './annotation-schema'
import type { NodeKind } from './canvas-schema'
import type { PromptTemplate } from './library-schema'
import type { PaletteCard } from './palette-schema'
import type { PoseAngle, PoseCategoryEntry } from './pose-schema'
import type { StyleCard } from './style-schema'
import type { WorkflowMeta } from './workflow-schema'

export type ServerRole = 'admin' | 'member'
export type ProjectRole = 'owner' | 'manager' | 'editor' | 'viewer'
export type ProjectTransferInput = {
  targetUserId: string
  previousOwnerRole?: 'editor' | 'manager'
}

export interface ServerConfig {
  id: string
  name: string
  url: string
  createdAt: string
  lastConnectedAt?: string
}

export interface ServerUser {
  id: string
  name: string
  role: ServerRole
}

export interface ServerSession {
  serverId: string
  token: string
  user: ServerUser
}

export interface ServerProject {
  id: string
  name: string
  updatedAt: string
  role: ProjectRole
  canvasCount: number
  cover?: string
}

export interface ProjectCoverCandidateInfo {
  path: string
  title: string
  canvasId: string
  canvasName: string
}

export interface ServerConnectionResult {
  ok: boolean
  message?: string
  version?: string
}

export interface ServerLoginInput {
  name: string
  password: string
}

export interface ServerRegisterInput extends ServerLoginInput {
  inviteCode: string
}

export interface ServerAddInput {
  name: string
  url: string
}

export interface ServerProjectSnapshot {
  project: ServerProject
  meta: unknown
  canvas: unknown
  canvasHash: string
}

export interface RemoteProject {
  serverId: string
  projectId: string
  role: ProjectRole
  assetBaseUrl: string
  assetToken: string
  /** 已下载到本地投影（或本地已上传）的相对资产路径 */
  cachedAssetPaths?: string[]
}

/** 团队资产同步状态；cached 是最近完成上传或已下载到本地投影的路径增量。 */
export interface AssetSyncState {
  pending: string[]
  failed: string[]
  cached: string[]
}

export interface ProjectAcl {
  ownerId: string
  visibility: 'private' | 'members' | 'team'
  editPolicy: 'owner' | 'members' | 'team'
  concurrentEdit: boolean
  members: Array<{ userId: string; role: ProjectRole }>
  createdAt?: string
  updatedAt?: string
}

export interface LeaseInfo {
  userId: string
  userName?: string
  expiresAt: number
  updatedAt: number
}

export type ReadOnlyReason =
  | 'viewer'
  | 'lease-held'
  | 'client-outdated'
  | 'member-removed'
  | 'project-deleted'
  | 'server-offline'
  | 'auth-expired'

export interface ProjectAccessState {
  role: ProjectRole
  concurrentEdit: boolean
  leaseOwnerId?: string
  leaseOwnerName?: string
  readOnly: boolean
  readOnlyReason?: ReadOnlyReason
}

export interface ImportCanvasFile {
  file: string
  data: unknown
}

export interface ImportDocFile {
  id: string
  data: unknown
}

export interface ImportProjectBundle {
  meta: unknown
  canvases: ImportCanvasFile[]
  timelines?: ImportDocFile[]
  stages?: ImportDocFile[]
  studies?: ImportDocFile[]
  /** 相对项目 assets/ 的路径 + base64 内容。 */
  assets?: ImportAssetFile[]
  /** 项目封面 PNG 的 base64 内容。 */
  cover?: string
}

export interface ImportAssetFile {
  path: string
  data: string
}

export type TeamAssetKind = 'image' | 'video' | 'audio' | 'model' | 'text'
export type TeamAssetSection = 'official' | 'team'
export type TeamAssetCategory =
  | 'workflow'
  | 'style'
  | 'template'
  | 'project'
  | 'model'

export interface TeamAsset {
  id: string
  hash: string
  kind: TeamAssetKind
  name: string
  size: number
  tags: string[]
  ownerId: string
  section: TeamAssetSection
  category?: TeamAssetCategory
  /** 所属文件夹路径（相对路径，缺省 = 根目录），与本地资产库目录同款命名 */
  folder?: string
  createdAt: string
  updatedAt: string
  deletedAt?: string
  /** 被画布节点引用的次数（由服务器扫描 project canvases 计算） */
  refCount?: number
}

export interface TeamLibraryUpload {
  name: string
  kind: TeamAssetKind
  data: string
  tags?: string[]
  section?: TeamAssetSection
  category?: TeamAssetCategory
  /** 落盘文件夹路径（相对路径，缺省 = 根目录） */
  folder?: string
}

export interface TeamLibraryImportResult {
  category: TeamAssetCategory
  name: string
  warnings?: string[]
}

/**
 * 团队资产库结构化实体（与本地特殊库同构）。
 * 二进制（视角图/封面/工作流包体）走内容寻址资产存储，
 * 实体内以 `team:<assetId>` 引用；source 恒为 'user'（官方预置只存在于本地打包资源）。
 */
export interface TeamPoseView {
  id: string
  angle: PoseAngle
  /** `team:<assetId>` */
  image: string
  /** 与 image 同值（团队版直接用原图） */
  cover: string
}

export interface TeamPoseGroup {
  id: string
  name: string
  nameEn: string
  series: 'custom'
  category: string
  cover: string
  views: TeamPoseView[]
  source: 'user'
  version: number
  ownerId: string
  section: TeamAssetSection
  createdAt: string
  updatedAt: string
  deletedAt?: string
}

export interface TeamPoseCategory {
  entry: PoseCategoryEntry
  ownerId: string
  section: TeamAssetSection
  createdAt: string
}

/** 服务端收到的姿势保存入参（图片已由客户端上传为资产并引用）。 */
export interface TeamPoseSaveInput {
  id?: string
  name: string
  nameEn?: string
  category: string
  views: { angle: PoseAngle; image: string }[]
  coverAngle?: PoseAngle
}

export interface TeamStyleCard extends Omit<StyleCard, 'source'> {
  source: 'user'
  ownerId: string
  section: TeamAssetSection
  createdAt: string
  updatedAt: string
  deletedAt?: string
}

/** 服务端收到的风格保存入参（cover 为 `team:<assetId>`，编辑保留时可省略）。 */
export interface TeamStyleSaveInput {
  id?: string
  name: string
  category: string
  prompt: string
  cover?: string
}

export interface TeamPromptTemplate extends Omit<PromptTemplate, 'source'> {
  source: 'user'
  ownerId: string
  section: TeamAssetSection
  deletedAt?: string
}

export interface TeamTemplateSaveInput {
  id?: string
  name: string
  kind: NodeKind
  prompt: string
}

export interface TeamPaletteCard extends Omit<PaletteCard, 'source'> {
  source: 'user'
  ownerId: string
  section: TeamAssetSection
  createdAt: string
  updatedAt: string
  deletedAt?: string
}

export interface TeamPaletteSaveInput {
  id?: string
  name: string
  nameEn?: string
  colors: string[]
  rule: PaletteCard['rule']
}

export interface TeamWorkflowEntry {
  id: string
  name: string
  description?: string
  createdAt: string
  updatedAt: string
  deletedAt?: string
  ownerId: string
  section: TeamAssetSection
  meta: WorkflowMeta
  /** 包体缩略图 SVG 原文（小文件内嵌；缺省 = 占位图） */
  thumbnailSvg?: string
  /** files/ 内的 sha256（内容寻址） */
  packageHash: string
}

export interface TeamAssetPatch {
  name?: string
  folder?: string
  tags?: string[]
}

export type MediaTaskKind =
  | 'frame'
  | 'transcode'
  | 'render'
  | 'transcribe'
  | 'matte'
export type MediaTaskStatus =
  | 'queued'
  | 'running'
  | 'done'
  | 'failed'
  | 'cancelled'

export interface MediaTask {
  id: string
  projectId: string
  userId: string
  kind: MediaTaskKind
  status: MediaTaskStatus
  progress: number
  message?: string
  error?: string
  mime?: string
  fileName?: string
  createdAt: string
  updatedAt: string
}

export type NotificationKind = 'comment' | 'mention' | 'system'

export interface ProjectComment {
  id: string
  projectId: string
  canvasId?: string
  nodeId?: string
  timecode?: number
  /** 画布批注锚点；未设置时是普通评论。 */
  anchorType?: AnnotationAnchorType
  /** `anchorType=nodes` 时，区域按节点当前位置实时计算。 */
  nodeIds?: string[]
  /** `anchorType=area` 时的固定画布坐标。 */
  region?: AnnotationRegion
  /** 回复的父评论 ID。 */
  parentId?: string
  version: number
  authorId: string
  body: string
  mentions: string[]
  resolved: boolean
  createdAt: string
  /** 最近一次编辑时间；未编辑时为空。 */
  updatedAt?: string
}

export interface TeamNotification {
  id: string
  userId: string
  projectId?: string
  kind: NotificationKind
  /** 旧版/兜底标题；新通知优先用 titleKey 按客户端语言渲染。 */
  title: string
  body: string
  /** i18n 模板键（common 命名空间 notification.*）；存在时优先于 title。 */
  titleKey?: string
  titleParams?: Record<string, string>
  bodyKey?: string
  bodyParams?: Record<string, string>
  read: boolean
  createdAt: string
  /** 关联评论；点击通知时可定位到该批注。 */
  commentId?: string
  canvasId?: string
  /** 通知发起者（权限申请等系统通知）；点击时可定位到发起者行。 */
  actorId?: string
}

export type AccessRequestStatus = 'pending' | 'approved' | 'denied'

/** 只读成员向项目 Owner 申请编辑权限的记录（服务端持久化）。 */
export interface AccessRequestRecord {
  id: string
  projectId: string
  userId: string
  ownerId: string
  status: AccessRequestStatus
  createdAt: string
  updatedAt: string
}

export interface AuditEntry {
  id: string
  at: string
  userId: string
  action: string
  projectId?: string
  target?: string
  detail?: string
}

export interface PresenceViewport {
  x: number
  y: number
  zoom: number
}

export interface PresenceCursor {
  x: number
  y: number
}

export interface ConflictBefore {
  data?: Record<string, unknown>
  position?: { x: number; y: number }
  style?: { width?: number; height?: number }
}

export interface ConflictNodeSnapshot {
  id: string
  kind: 'node-add' | 'node-patch' | 'node-remove'
  before?: ConflictBefore
  node?: Record<string, unknown>
  actorName?: string
}

export interface PresenceUser {
  userId: string
  name: string
  canvasId?: string
  nodeId?: string
  viewport?: PresenceViewport
  cursor?: PresenceCursor
  connectionId?: string
  updatedAt?: number
  /** 正在编辑的节点（PromptBar 聚焦/文本编辑器打开/拖拽中），用于节点徽标与文本冲突延迟合并。 */
  editingNodeId?: string
}

export type TeamRealtimeEvent =
  | { type: 'connected' }
  | { type: 'disconnected' }
  | { type: 'presence'; users: PresenceUser[] }
  | { type: 'op'; actorId: string; actorName: string; op: unknown }
  | { type: 'conflict'; nodeIds: string[]; snapshot?: ConflictNodeSnapshot[] }
  | { type: 'notification'; notification: TeamNotification }
  | { type: 'comment-created'; comment: ProjectComment }
  | { type: 'comment-updated'; comment: ProjectComment }
  | { type: 'comment-resolved'; comment: ProjectComment }
  | { type: 'comment-deleted'; projectId: string; commentIds: string[] }
  | { type: 'team_updated'; team: ProjectAcl; actorName?: string }
  | { type: 'lease_updated'; lease: LeaseInfo | null }
  | { type: 'member_removed'; projectId: string; userId: string }
  | { type: 'project_deleted'; projectId: string }
  | { type: 'project_renamed'; projectId: string; name: string }
  | {
      type: 'project_cover_updated'
      projectId: string
      cover?: string | null
    }
  | { type: 'error'; code: string }
