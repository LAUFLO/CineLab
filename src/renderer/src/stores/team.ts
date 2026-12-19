import { create } from 'zustand'
import type {
  AssetSyncState,
  LeaseInfo,
  PresenceCursor,
  PresenceUser,
  PresenceViewport,
  ProjectAccessState,
  ProjectAcl,
  ProjectComment,
  ProjectTransferInput,
  ServerConfig,
  ServerProject,
  ServerUser,
  TeamAsset,
  TeamAssetKind,
  TeamAssetPatch,
  TeamAssetSection,
  TeamNotification,
  TeamPaletteCard,
  TeamPoseCategory,
  TeamPoseGroup,
  TeamPromptTemplate,
  TeamRealtimeEvent,
  TeamStyleCard,
  TeamWorkflowEntry
} from '@shared/team-schema'
import type { PoseSaveInput } from '@shared/pose-schema'
import type { StyleSaveInput } from '@shared/style-schema'
import type { PaletteSaveInput } from '@shared/palette-schema'
import type { TemplateInput } from '@shared/library-schema'
import { useProjectStore } from './project'
import { useCanvasStore } from './canvas'
import { useUIStore } from './ui'
import i18n from '../i18n'
import { notificationTitle } from '../lib/notification-text'
import { OfflineCanvasQueue } from './team/offline-queue'
import { buildCanvasOps } from './team/canvas-ops'
import {
  clearPendingOps,
  loadPendingOps,
  pendingOpsKey,
  savePendingOps
} from './team/offline-queue-storage'
import { leaseAccess, roleFromTeam } from './team/access'

const et = i18n.getFixedT(null, 'errors')

const ACTIVE_KEY = 'cinelab.team.activeServer'

let leaseTimer: ReturnType<typeof setInterval> | null = null
let accessTimer: ReturnType<typeof setInterval> | null = null

function stopLeaseTimer(): void {
  if (leaseTimer) {
    clearInterval(leaseTimer)
    leaseTimer = null
  }
}

function stopAccessTimer(): void {
  if (accessTimer) {
    clearInterval(accessTimer)
    accessTimer = null
  }
}

function startAccessTimer(serverId: string, projectId: string): void {
  stopAccessTimer()
  accessTimer = setInterval(() => {
    const remote = useProjectStore.getState().remote
    if (
      !remote ||
      remote.serverId !== serverId ||
      remote.projectId !== projectId
    ) {
      stopAccessTimer()
      return
    }
    void useTeamStore.getState().refreshAccess(serverId, projectId)
  }, 60_000)
}



type CanvasSnapshot = Record<string, unknown>

let lastRemoteNodes = new Map<string, CanvasSnapshot>()
let lastRemoteEdges = new Map<string, CanvasSnapshot>()
let canvasSendTimer: ReturnType<typeof setTimeout> | null = null
let suppressCanvasSend = false
let canvasSubscribed = false
let hadRealtimeDisconnect = false
const pendingCanvasOps = new OfflineCanvasQueue()
let pendingQueueKey: string | null = null
let pendingRestoreInFlight = false
let lastCursor: PresenceCursor | null = null
let presenceTimer: ReturnType<typeof setTimeout> | null = null
let lastSentPresenceKey = ''

function reportPresence(): void {
  const project = useProjectStore.getState()
  if (!project.remote || !useTeamStore.getState().realtimeConnected) return
  const canvas = useCanvasStore.getState()
  const selected = canvas.nodes.find((node) => node.selected)?.id
  const editingNodeId =
    canvas.focusedPromptNodeId ?? canvas.nodes.find((node) => node.dragging)?.id
  const viewport = canvas.viewport
  const key = [
    selected ?? '',
    project.canvasId ?? '',
    viewport.x,
    viewport.y,
    viewport.zoom,
    lastCursor?.x ?? '',
    lastCursor?.y ?? '',
    editingNodeId ?? ''
  ].join('|')
  // 位置与视口都没变时不重复发送（静止零流量）
  if (key === lastSentPresenceKey) return
  lastSentPresenceKey = key
  window.api.team.sendPresence(
    selected,
    project.canvasId ?? undefined,
    viewport,
    lastCursor ?? undefined,
    editingNodeId
  )
}

function schedulePresence(): void {
  // 33ms 定时尾节流（约 30fps）：不用 rAF——窗口被遮挡/最小化时 rAF 会挂起且句柄不释放导致停发；
  // 主窗口已禁用后台节流，定时器在后台同样全速。
  if (presenceTimer) return
  presenceTimer = setTimeout(() => {
    presenceTimer = null
    reportPresence()
  }, 33)
}

/**
 * 同一用户多连接（多窗口/重连残留）只保留一条：
 * 优先带光标的最新记录——刚连接但没发过光标的条目 updatedAt 最新也不能盖掉正在移动的光标。
 */
export function dedupePresenceUsers(users: PresenceUser[]): PresenceUser[] {
  const byUser = new Map<string, PresenceUser>()
  for (const user of users) {
    const prev = byUser.get(user.userId)
    if (!prev) {
      byUser.set(user.userId, user)
      continue
    }
    if (Boolean(user.cursor) !== Boolean(prev.cursor)) {
      if (user.cursor) byUser.set(user.userId, user)
      continue
    }
    if ((user.updatedAt ?? 0) > (prev.updatedAt ?? 0)) {
      byUser.set(user.userId, user)
    }
  }
  return [...byUser.values()]
}

function setPendingCount(): void {
  useTeamStore.setState({ pendingOps: pendingCanvasOps.opCount })
}

function resetPendingMemory(): void {
  pendingCanvasOps.clear()
  pendingQueueKey = null
  pendingRestoreInFlight = false
  setPendingCount()
}

function clearPendingCanvasOps(): void {
  if (pendingQueueKey) clearPendingOps(pendingQueueKey)
  resetPendingMemory()
}

function currentQueueKey(): string | null {
  const project = useProjectStore.getState()
  if (!project.remote || !project.canvasId) return null
  return pendingOpsKey(
    project.remote.serverId,
    project.remote.projectId,
    project.canvasId
  )
}

function persistPendingOps(): void {
  const key = pendingQueueKey ?? currentQueueKey()
  if (!key) return
  pendingQueueKey = key
  savePendingOps(key, pendingCanvasOps.snapshot())
}

function enqueueCanvasBatch(batch: Record<string, unknown>): void {
  pendingCanvasOps.push(batch)
  persistPendingOps()
  setPendingCount()
}

function restorePendingCanvasOps(
  serverId: string,
  projectId: string,
  canvasId: string
): Array<Record<string, unknown>> {
  const key = pendingOpsKey(serverId, projectId, canvasId)
  const batches = loadPendingOps(key)
  if (batches.length === 0) return []
  pendingCanvasOps.restore(batches)
  pendingQueueKey = key
  pendingRestoreInFlight = true
  setPendingCount()
  return batches
}

function cloneValue<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

function snapshotCanvasBaseline(): void {
  const state = useCanvasStore.getState()
  lastRemoteNodes = new Map(
    state.nodes.map((node) => [
      node.id,
      cloneValue(node) as unknown as CanvasSnapshot
    ])
  )
  lastRemoteEdges = new Map(
    state.edges.map((edge) => [
      edge.id,
      cloneValue(edge) as unknown as CanvasSnapshot
    ])
  )
}

function scheduleCanvasSend(): void {
  if (canvasSendTimer) clearTimeout(canvasSendTimer)
  canvasSendTimer = setTimeout(() => {
    canvasSendTimer = null
    sendCanvasOps()
  }, 150)
}

function sendCanvasOps(): void {
  const project = useProjectStore.getState()
  if (!project.remote || project.readOnly) {
    resetPendingMemory()
    snapshotCanvasBaseline()
    return
  }

  const state = useCanvasStore.getState()
  const ops = buildCanvasOps(
    lastRemoteNodes,
    lastRemoteEdges,
    state.nodes as unknown as Array<Record<string, unknown>>,
    state.edges as unknown as Array<Record<string, unknown>>
  )

  if (ops.length > 0) {
    const batch = {
      kind: 'canvas-ops',
      canvasId: project.canvasId ?? undefined,
      ops
    }
    // 资产仍在同步时先入离线队列，待 pending 清空后由 flush 一次补发。
    if (
      useTeamStore.getState().realtimeConnected &&
      useTeamStore.getState().assetSyncPending.length === 0
    ) {
      window.api.team.sendOp(batch)
    } else {
      enqueueCanvasBatch(batch)
    }
  }
  snapshotCanvasBaseline()
}

/** 断开宽限：瞬时断开不立即翻只读（会卸载 PromptBar 打断输入），持续断开 1.5s 后才标记离线只读 */
let offlinePublishTimer: ReturnType<typeof setTimeout> | null = null

function clearOfflinePublishTimer(): void {
  if (offlinePublishTimer) {
    clearTimeout(offlinePublishTimer)
    offlinePublishTimer = null
  }
}

/** 文本类字段在节点被任一方编辑时延迟应用，避免打断输入/组字。 */
const TEXT_PATCH_KEYS = ['prompt', 'doc'] as const
const heldTextPatches = new Map<
  string,
  { data: Record<string, unknown>; timer: ReturnType<typeof setTimeout> }
>()

function isNodeTextEditing(nodeId: string): boolean {
  if (useCanvasStore.getState().focusedPromptNodeId === nodeId) return true
  const selfId = useTeamStore.getState().user?.id
  return useTeamStore
    .getState()
    .presenceUsers.some(
      (user) => user.userId !== selfId && user.editingNodeId === nodeId
    )
}

/** 实时连接中远端内容已收敛时清除残留的保存冲突标志并恢复自动保存。 */
function clearStaleSaveConflict(): void {
  const project = useProjectStore.getState()
  if (!project.conflict || !useTeamStore.getState().realtimeConnected) return
  useProjectStore.setState({ conflict: false, conflictNodes: [] })
  project.scheduleSave()
}

function flushHeldTextPatch(nodeId: string): void {
  const held = heldTextPatches.get(nodeId)
  if (!held) return
  if (isNodeTextEditing(nodeId)) {
    held.timer = setTimeout(() => flushHeldTextPatch(nodeId), 800)
    return
  }
  heldTextPatches.delete(nodeId)
  clearTimeout(held.timer)
  useCanvasStore.getState().applyRemoteOp({
    kind: 'node-patch',
    id: nodeId,
    data: held.data
  })
  snapshotCanvasBaseline()
  clearStaleSaveConflict()
}

function holdTextPatch(
  nodeId: string,
  data: Record<string, unknown>
): void {
  const existing = heldTextPatches.get(nodeId)
  if (existing) {
    clearTimeout(existing.timer)
    existing.data = { ...existing.data, ...data }
    existing.timer = setTimeout(() => flushHeldTextPatch(nodeId), 800)
    return
  }
  heldTextPatches.set(nodeId, {
    data: { ...data },
    timer: setTimeout(() => flushHeldTextPatch(nodeId), 800)
  })
}

export function applyRemoteCanvasOps(ops: unknown[]): void {
  suppressCanvasSend = true
  try {
    for (const op of ops) {
      if (!op || typeof op !== 'object') continue
      const record = op as Record<string, unknown>
      let effective = record
      if (
        record.kind === 'node-patch' &&
        typeof record.id === 'string' &&
        record.data &&
        typeof record.data === 'object' &&
        isNodeTextEditing(record.id)
      ) {
        const data = { ...(record.data as Record<string, unknown>) }
        const held: Record<string, unknown> = {}
        for (const key of TEXT_PATCH_KEYS) {
          if (key in data) {
            held[key] = data[key]
            delete data[key]
          }
        }
        if (Object.keys(held).length > 0) {
          holdTextPatch(record.id, held)
          effective = { ...record, data }
          if (
            Object.keys(data).length === 0 &&
            !record.position &&
            !record.style
          ) {
            continue
          }
        }
      }
      useCanvasStore.getState().applyRemoteOp(effective)
    }
  } finally {
    suppressCanvasSend = false
    snapshotCanvasBaseline()
    clearStaleSaveConflict()
  }
}

/** 重连后先确保租约，再按产生顺序补发离线期间的画布变更。 */
async function flushPendingCanvasOps(): Promise<void> {
  if (pendingCanvasOps.batchCount === 0) return
  const project = useProjectStore.getState()
  if (!project.remote || project.readOnly) {
    clearPendingCanvasOps()
    return
  }
  const team = useTeamStore.getState()
  const holdsLease =
    team.lease &&
    team.leaseProjectId === project.remote.projectId &&
    team.leaseServerId === project.remote.serverId
  if (!holdsLease && !team.concurrentEdit) {
    const acquired = await team.acquireLease(
      project.remote.serverId,
      project.remote.projectId
    )
    if (!acquired) return
  }
  for (const batch of pendingCanvasOps.drain()) {
    window.api.team.sendOp(batch)
  }
  if (pendingQueueKey) clearPendingOps(pendingQueueKey)
  pendingQueueKey = null
  setPendingCount()
}

interface TeamState {
  servers: ServerConfig[]
  activeServerId: string | null
  user: ServerUser | null
  /** 登录/注册/登出时递增，供项目中心等订阅者自动刷新团队列表（同账号重新登录也会触发）。 */
  authRevision: number
  projects: ServerProject[]
  users: ServerUser[]
  lease: LeaseInfo | null
  leaseProjectId: string | null
  leaseServerId: string | null
  /** 当前远程项目允许同时编辑时，无需独占租约 */
  concurrentEdit: boolean
  /** 当前远程项目的角色、租约与只读原因 */
  access: ProjectAccessState | null
  /** 当前远程项目的 ACL，用于 @ 成员列表与批注权限 */
  teamAcl: ProjectAcl | null
  libraryAssets: TeamAsset[]
  libraryLoading: boolean
  /** 团队文件夹路径列表（服务端独立实体，空夹也存在） */
  folders: string[]
  /** 团队特殊库结构化实体（与本地同构，数据源切换至服务器） */
  teamPoses: TeamPoseGroup[]
  teamPoseCategories: TeamPoseCategory[]
  teamStyles: TeamStyleCard[]
  teamTemplates: TeamPromptTemplate[]
  teamPalettes: TeamPaletteCard[]
  teamWorkflows: TeamWorkflowEntry[]
  /** 团队远程资产直链缓存（assetId → URL，供封面/姿势图同步渲染） */
  fileUrls: Record<string, string>
  comments: ProjectComment[]
  notifications: TeamNotification[]
  presenceUsers: PresenceUser[]
  realtimeConnected: boolean
  realtimeReady: boolean
  pendingOps: number
  /** 正在上传/下载到本地投影的资产相对路径 */
  assetSyncPending: string[]
  /** 上传失败、等待重试的资产相对路径 */
  assetSyncFailed: string[]
  loading: boolean
  error: string | null

  loadServers: (options?: { refreshProjects?: boolean }) => Promise<void>
  addServer: (input: {
    name: string
    url: string
  }) => Promise<ServerConfig | null>
  removeServer: (id: string) => Promise<void>
  setActive: (id: string) => Promise<void>
  login: (
    serverId: string,
    input: { name: string; password: string }
  ) => Promise<boolean>
  register: (
    serverId: string,
    input: { name: string; password: string; inviteCode: string }
  ) => Promise<boolean>
  logout: (serverId: string) => Promise<void>
  refreshProjects: () => Promise<void>
  createProject: (name: string) => Promise<boolean>
  importProject: () => Promise<boolean>
  deleteProject: (projectId: string) => Promise<void>
  loadUsers: (serverId?: string) => Promise<void>
  loadLibrary: (query?: {
    kind?: TeamAssetKind
    section?: TeamAssetSection
    category?: TeamAsset['category']
    folder?: string
    q?: string
    includeDeleted?: boolean
  }) => Promise<void>
  uploadLibrary: (folder?: string) => Promise<number>
  loadFolders: () => Promise<void>
  createFolder: (parent: string, name: string) => Promise<string | null>
  renameFolder: (path: string, name: string) => Promise<string | null>
  deleteFolder: (path: string) => Promise<void>
  deleteLibrary: (assetId: string) => Promise<void>
  restoreLibrary: (assetId: string) => Promise<void>
  updateLibraryAsset: (
    assetId: string,
    patch: TeamAssetPatch
  ) => Promise<boolean>
  loadTeamPoses: () => Promise<void>
  saveTeamPose: (input: PoseSaveInput) => Promise<TeamPoseGroup | null>
  deleteTeamPose: (id: string) => Promise<void>
  loadTeamPoseCategories: () => Promise<void>
  saveTeamPoseCategory: (name: string) => Promise<boolean>
  renameTeamPoseCategory: (name: string, newName: string) => Promise<boolean>
  deleteTeamPoseCategory: (name: string) => Promise<void>
  loadTeamStyles: () => Promise<void>
  saveTeamStyle: (input: StyleSaveInput) => Promise<TeamStyleCard | null>
  deleteTeamStyle: (id: string) => Promise<void>
  loadTeamTemplates: () => Promise<void>
  saveTeamTemplate: (input: TemplateInput) => Promise<TeamPromptTemplate | null>
  deleteTeamTemplate: (id: string) => Promise<void>
  loadTeamPalettes: () => Promise<void>
  saveTeamPalette: (input: PaletteSaveInput) => Promise<TeamPaletteCard | null>
  deleteTeamPalette: (id: string) => Promise<void>
  loadTeamWorkflows: () => Promise<void>
  createTeamWorkflow: (input: {
    name: string
    description?: string
    packageData: string
    thumbnailSvg?: string
  }) => Promise<TeamWorkflowEntry | null>
  updateTeamWorkflow: (
    id: string,
    patch: { name?: string; description?: string }
  ) => Promise<boolean>
  deleteTeamWorkflow: (id: string) => Promise<void>
  ensureFileUrls: (assetIds: readonly string[]) => Promise<void>
  loadComments: (projectId: string) => Promise<void>
  addComment: (
    projectId: string,
    input: {
      body: string
      mentions?: string[]
      nodeId?: string
      canvasId?: string
      timecode?: number
      anchorType?: 'nodes' | 'area'
      nodeIds?: string[]
      region?: { x: number; y: number; width: number; height: number }
      parentId?: string
    }
  ) => Promise<boolean>
  resolveComment: (
    projectId: string,
    commentId: string,
    resolved: boolean
  ) => Promise<void>
  deleteComment: (projectId: string, commentId: string) => Promise<void>
  updateComment: (
    projectId: string,
    commentId: string,
    body: string,
    mentions?: string[]
  ) => Promise<boolean>
  loadNotifications: () => Promise<void>
  markNotificationsRead: (ids?: string[]) => Promise<void>
  initRealtime: () => void
  sendPresence: (
    nodeId?: string,
    canvasId?: string,
    viewport?: PresenceViewport,
    cursor?: PresenceCursor
  ) => void
  sendCursor: (cursor: PresenceCursor | null) => void
  sendOp: (op: unknown) => void
  acquireLease: (serverId: string, projectId: string) => Promise<boolean>
  releaseLease: () => Promise<void>
  getTeam: (projectId: string, serverId?: string) => Promise<ProjectAcl | null>
  setTeam: (
    projectId: string,
    team: ProjectAcl,
    serverId?: string
  ) => Promise<boolean>
  transferProject: (
    projectId: string,
    input: ProjectTransferInput,
    serverId?: string
  ) => Promise<boolean>
  refreshAccess: (
    serverId?: string,
    projectId?: string
  ) => Promise<ProjectAccessState | null>
  applyTeamUpdated: (team: ProjectAcl) => void
  openProject: (projectId: string, serverId?: string) => Promise<void>
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function publishAccess(access: ProjectAccessState): void {
  useTeamStore.setState({ access })
  const project = useProjectStore.getState()
  if (!project.remote) return
  useProjectStore.setState({
    readOnly: access.readOnly,
    readOnlyReason: access.readOnlyReason,
    remote: { ...project.remote, role: access.role }
  })
}



export const useTeamStore = create<TeamState>((set, get) => ({
  servers: [],
  activeServerId: null,
  user: null,
  authRevision: 0,
  projects: [],
  users: [],
  lease: null,
  leaseProjectId: null,
  leaseServerId: null,
  concurrentEdit: false,
  access: null,
  teamAcl: null,
  libraryAssets: [],
  libraryLoading: false,
  folders: [],
  teamPoses: [],
  teamPoseCategories: [],
  teamStyles: [],
  teamTemplates: [],
  teamPalettes: [],
  teamWorkflows: [],
  fileUrls: {},
  comments: [],
  notifications: [],
  presenceUsers: [],
  realtimeConnected: false,
  realtimeReady: false,
  pendingOps: 0,
  assetSyncPending: [],
  assetSyncFailed: [],
  loading: false,
  error: null,

  loadServers: async (options) => {
    try {
      const servers = await window.api.team.listServers()
      const stored = localStorage.getItem(ACTIVE_KEY)
      const active =
        servers.find((server) => server.id === stored)?.id ??
        servers[0]?.id ??
        null
      set({ servers, activeServerId: active, error: null })
      if (!active) {
        set({ user: null, projects: [] })
        return
      }
      localStorage.setItem(ACTIVE_KEY, active)
      const session = await window.api.team.session(active)
      set({ user: session?.user ?? null })
      // 项目中心只需服务器列表即可渲染，团队项目列表由调用方并行/异步加载，避免不可达服务器阻塞首屏
      if (session && options?.refreshProjects !== false) {
        await get().refreshProjects()
      }
    } catch (error) {
      set({ error: messageOf(error) })
    }
  },

  addServer: async (input) => {
    try {
      const server = await window.api.team.addServer(input)
      await get().loadServers()
      await get().setActive(server.id)
      return server
    } catch (error) {
      set({ error: messageOf(error) })
      return null
    }
  },

  removeServer: async (id) => {
    try {
      await get().releaseLease()
      await window.api.team.removeServer(id)
      if (get().activeServerId === id) {
        localStorage.removeItem(ACTIVE_KEY)
      }
      stopAccessTimer()
      set({ access: null, concurrentEdit: false })
      await get().loadServers()
    } catch (error) {
      set({ error: messageOf(error) })
    }
  },

  setActive: async (id) => {
    await get().releaseLease()
    stopAccessTimer()
    // 切到别的服务器时断开旧服务器实时连接，避免 presence/ops 还挂在旧项目上
    const currentRemote = useProjectStore.getState().remote
    if (currentRemote && currentRemote.serverId !== id) {
      window.api.team.disconnectRealtime()
    }
    localStorage.setItem(ACTIVE_KEY, id)
    set({
      activeServerId: id,
      user: null,
      projects: [],
      access: null,
      concurrentEdit: false,
      error: null
    })
    try {
      const session = await window.api.team.session(id)
      set({ user: session?.user ?? null })
      if (session) await get().refreshProjects()
    } catch (error) {
      set({ error: messageOf(error) })
    }
  },

  login: async (serverId, input) => {
    set({ loading: true, error: null })
    try {
      const session = await window.api.team.login(serverId, input)
      set({
        user: session.user,
        loading: false,
        authRevision: get().authRevision + 1
      })
      await get().refreshProjects()
      return true
    } catch (error) {
      set({ error: messageOf(error), loading: false })
      return false
    }
  },

  register: async (serverId, input) => {
    set({ loading: true, error: null })
    try {
      const session = await window.api.team.register(serverId, input)
      set({
        user: session.user,
        loading: false,
        authRevision: get().authRevision + 1
      })
      await get().refreshProjects()
      return true
    } catch (error) {
      set({ error: messageOf(error), loading: false })
      return false
    }
  },

  logout: async (serverId) => {
    try {
      await get().releaseLease()
      await window.api.team.logout(serverId)
      stopAccessTimer()
      set({
        user: null,
        authRevision: get().authRevision + 1,
        projects: [],
        access: null,
        concurrentEdit: false
      })
    } catch (error) {
      set({ error: messageOf(error) })
    }
  },

  refreshProjects: async () => {
    const serverId = get().activeServerId
    if (!serverId) return
    set({ loading: true, error: null })
    try {
      const projects = await window.api.team.listProjects(serverId)
      set({ projects, loading: false })
    } catch (error) {
      set({ error: messageOf(error), loading: false })
    }
  },

  refreshAccess: async (serverIdArg, projectIdArg) => {
    const project = useProjectStore.getState()
    const remote = project.remote
    const serverId = serverIdArg ?? remote?.serverId ?? get().activeServerId
    const projectId = projectIdArg ?? remote?.projectId
    const user = get().user
    if (!serverId || !projectId || !user) return null
    try {
      const [team, lease] = await Promise.all([
        get().getTeam(projectId, serverId),
        window.api.team.getLease(serverId, projectId).catch(() => null)
      ])
      const concurrentEdit = team?.concurrentEdit === true
      const role = team
        ? roleFromTeam(team, user.id, user.role === 'admin')
        : remote?.role ?? 'viewer'
      let access = leaseAccess(role, concurrentEdit, lease, user.id)
      if (!access.readOnly && !concurrentEdit && !lease) {
        const acquired = await get().acquireLease(serverId, projectId)
        if (!acquired) {
          const latest = await window.api.team
            .getLease(serverId, projectId)
            .catch(() => null)
          access = leaseAccess(role, concurrentEdit, latest, user.id)
        }
      }
      set({ concurrentEdit })
      publishAccess(access)
      return access
    } catch (error) {
      const code = (error as { code?: string })?.code
      const access: ProjectAccessState = {
        role: remote?.role ?? 'viewer',
        concurrentEdit: get().concurrentEdit,
        readOnly: true,
        readOnlyReason:
          code === 'team.notSignedIn' || code === 'team.forbidden'
            ? 'auth-expired'
            : 'server-offline'
      }
      set({ access, error: messageOf(error) })
      publishAccess(access)
      return access
    }
  },

  applyTeamUpdated: (team) => {
    const project = useProjectStore.getState()
    const remote = project.remote
    const user = get().user
    if (!remote || !user) return
    set({ teamAcl: team })
    const concurrentEdit = team.concurrentEdit === true
    const role = roleFromTeam(team, user.id, user.role === 'admin')
    const currentLease = get().lease
    set({ concurrentEdit })

    if (role === 'viewer') {
      void get().releaseLease()
      clearPendingCanvasOps()
      publishAccess({
        role,
        concurrentEdit,
        readOnly: true,
        readOnlyReason: 'viewer'
      })
      useUIStore.getState().showToast(String(et('team.accessRevoked')))
      return
    }

    if (concurrentEdit) {
      if (get().lease) void get().releaseLease()
      publishAccess({ role, concurrentEdit, readOnly: false })
      return
    }

    if (currentLease && currentLease.userId === user.id) {
      publishAccess({ role, concurrentEdit, readOnly: false })
      return
    }

    publishAccess({
      role,
      concurrentEdit,
      readOnly: true,
      readOnlyReason: 'lease-held'
    })
    void (async () => {
      const acquired = await get().acquireLease(remote.serverId, remote.projectId)
      if (acquired) {
        publishAccess({ role, concurrentEdit, readOnly: false })
        return
      }
      const latest = await window.api.team
        .getLease(remote.serverId, remote.projectId)
        .catch(() => null)
      publishAccess(leaseAccess(role, concurrentEdit, latest, user.id))
    })()
  },

  openProject: async (projectId, requestedServerId) => {
    const serverId = requestedServerId ?? get().activeServerId
    if (!serverId) return
    resetPendingMemory()
    stopAccessTimer()
    set({ loading: true, error: null })
    try {
      await get().releaseLease()
      const result = await window.api.team.openProject(serverId, projectId)
      const acl = await get().getTeam(projectId, serverId)
      set({ teamAcl: acl })
      const concurrentEdit = acl?.concurrentEdit === true
      const user = get().user
      const role = acl
        ? roleFromTeam(acl, user?.id ?? '', user?.role === 'admin')
        : result.remote.role
      let access = leaseAccess(role, concurrentEdit, null, user?.id ?? '')
      if (!access.readOnly && !concurrentEdit) {
        const lease = await window.api.team
          .getLease(serverId, projectId)
          .catch(() => null)
        if (lease && lease.userId !== user?.id) {
          access = leaseAccess(role, concurrentEdit, lease, user?.id ?? '')
        } else {
          const acquired = await get().acquireLease(serverId, projectId)
          if (!acquired) {
            const latest = await window.api.team
              .getLease(serverId, projectId)
              .catch(() => null)
            access = leaseAccess(
              role,
              concurrentEdit,
              latest,
              user?.id ?? ''
            )
          }
        }
      }
      set({ concurrentEdit, loading: false, error: null })
      useProjectStore.getState().applySnapshot(result.snapshot, {
        readOnly: access.readOnly,
        readOnlyReason: access.readOnlyReason,
        remote: { ...result.remote, role }
      })
      publishAccess(access)
      if (!access.readOnly) {
        const restored = restorePendingCanvasOps(
          serverId,
          projectId,
          result.snapshot.canvas.id
        )
        if (restored.length > 0) {
          const restoredOps = restored.flatMap((batch) =>
            Array.isArray(batch.ops) ? (batch.ops as unknown[]) : []
          )
          const canvasId = result.snapshot.canvas.id
          const replay = (): void => {
            const current = useProjectStore.getState()
            if (
              !current.remote ||
              current.remote.projectId !== projectId ||
              current.canvasId !== canvasId ||
              pendingCanvasOps.batchCount === 0
            ) {
              pendingRestoreInFlight = false
              return
            }
            applyRemoteCanvasOps(restoredOps)
            pendingRestoreInFlight = false
            if (useTeamStore.getState().realtimeConnected) {
              void flushPendingCanvasOps()
            }
          }
          // 先立即回放一次，再等 React Flow 完成换载后补一次，避免被旧节点同步覆盖。
          applyRemoteCanvasOps(restoredOps)
          setTimeout(replay, 250)
        }
      }
      const selected = useCanvasStore
        .getState()
        .nodes.find((node) => node.selected)
      window.api.team.sendPresence(
        selected?.id,
        result.snapshot.canvas.id,
        useCanvasStore.getState().viewport
      )
      lastCursor = null
      snapshotCanvasBaseline()
      startAccessTimer(serverId, projectId)
      set({ loading: false })
    } catch (error) {
      set({ error: messageOf(error), loading: false })
    }
  },

  createProject: async (name) => {
    const serverId = get().activeServerId
    if (!serverId) return false
    set({ loading: true, error: null })
    try {
      await window.api.team.createProject(serverId, name)
      await get().refreshProjects()
      return true
    } catch (error) {
      set({ error: messageOf(error), loading: false })
      return false
    }
  },

  importProject: async () => {
    const serverId = get().activeServerId
    if (!serverId) return false
    set({ loading: true, error: null })
    try {
      const project = await window.api.team.importProject(serverId)
      if (!project) {
        set({ loading: false })
        return false
      }
      await get().refreshProjects()
      return true
    } catch (error) {
      set({ error: messageOf(error), loading: false })
      return false
    }
  },

  deleteProject: async (projectId) => {
    const serverId = get().activeServerId
    if (!serverId) return
    set({ loading: true, error: null })
    try {
      await window.api.team.deleteProject(serverId, projectId)
      await get().refreshProjects()
    } catch (error) {
      set({ error: messageOf(error), loading: false })
    }
  },

  loadUsers: async (serverIdArg) => {
    const serverId = serverIdArg ?? get().activeServerId
    if (!serverId) return
    try {
      const users = await window.api.team.listUsers(serverId)
      set({ users })
    } catch (error) {
      set({ error: messageOf(error) })
    }
  },

  loadLibrary: async (query) => {
    // 冷启动直接打开资产库时活跃服务器可能尚未初始化，先补拉一次服务器列表定默认服务器
    if (!get().activeServerId) await get().loadServers()
    const serverId = get().activeServerId
    if (!serverId) return
    set({ libraryLoading: true })
    try {
      const libraryAssets = await window.api.team.listLibrary(serverId, query)
      set({ libraryAssets, libraryLoading: false })
      void get().loadFolders()
    } catch (error) {
      set({ error: messageOf(error), libraryLoading: false })
    }
  },

  uploadLibrary: async (folder?: string) => {
    if (!get().activeServerId) await get().loadServers()
    const serverId = get().activeServerId
    if (!serverId) return 0
    try {
      const uploaded = await window.api.team.uploadLibrary(serverId, folder)
      await get().loadLibrary()
      return uploaded.length
    } catch (error) {
      set({ error: messageOf(error) })
      return 0
    }
  },

  loadFolders: async () => {
    if (!get().activeServerId) await get().loadServers()
    const serverId = get().activeServerId
    if (!serverId) return
    try {
      const folders = await window.api.team.listFolders(serverId)
      set({ folders })
    } catch (error) {
      set({ error: messageOf(error) })
    }
  },

  createFolder: async (parent, name) => {
    const serverId = get().activeServerId
    if (!serverId) return null
    try {
      const path = await window.api.team.createFolder(serverId, parent, name)
      await get().loadFolders()
      return path
    } catch (error) {
      set({ error: messageOf(error) })
      return null
    }
  },

  renameFolder: async (path, name) => {
    const serverId = get().activeServerId
    if (!serverId) return null
    try {
      const nextPath = await window.api.team.renameFolder(serverId, path, name)
      await get().loadFolders()
      await get().loadLibrary()
      return nextPath
    } catch (error) {
      set({ error: messageOf(error) })
      return null
    }
  },

  deleteFolder: async (path) => {
    const serverId = get().activeServerId
    if (!serverId) return
    try {
      await window.api.team.deleteFolder(serverId, path)
      await get().loadFolders()
    } catch (error) {
      set({ error: messageOf(error) })
    }
  },

  deleteLibrary: async (assetId) => {
    const serverId = get().activeServerId
    if (!serverId) return
    try {
      await window.api.team.deleteLibrary(serverId, assetId)
      await get().loadLibrary()
    } catch (error) {
      set({ error: messageOf(error) })
    }
  },

  restoreLibrary: async (assetId) => {
    const serverId = get().activeServerId
    if (!serverId) return
    try {
      await window.api.team.restoreLibrary(serverId, assetId)
      await get().loadLibrary()
    } catch (error) {
      set({ error: messageOf(error) })
    }
  },

  updateLibraryAsset: async (assetId, patch) => {
    if (!get().activeServerId) await get().loadServers()
    const serverId = get().activeServerId
    if (!serverId) return false
    try {
      await window.api.team.updateLibraryAsset(serverId, assetId, patch)
      await get().loadLibrary()
      return true
    } catch (error) {
      set({ error: messageOf(error) })
      return false
    }
  },

  loadTeamPoses: async () => {
    if (!get().activeServerId) await get().loadServers()
    const serverId = get().activeServerId
    if (!serverId) return
    try {
      const teamPoses = await window.api.team.listTeamPoses(serverId)
      set({ teamPoses })
    } catch (error) {
      set({ error: messageOf(error) })
    }
  },

  saveTeamPose: async (input) => {
    if (!get().activeServerId) await get().loadServers()
    const serverId = get().activeServerId
    if (!serverId) return null
    try {
      const saved = await window.api.team.saveTeamPose(serverId, input)
      await get().loadTeamPoses()
      return saved
    } catch (error) {
      set({ error: messageOf(error) })
      return null
    }
  },

  deleteTeamPose: async (id) => {
    const serverId = get().activeServerId
    if (!serverId) return
    try {
      await window.api.team.deleteTeamPose(serverId, id)
      await get().loadTeamPoses()
    } catch (error) {
      set({ error: messageOf(error) })
    }
  },

  loadTeamPoseCategories: async () => {
    if (!get().activeServerId) await get().loadServers()
    const serverId = get().activeServerId
    if (!serverId) return
    try {
      const teamPoseCategories =
        await window.api.team.listTeamPoseCategories(serverId)
      set({ teamPoseCategories })
    } catch (error) {
      set({ error: messageOf(error) })
    }
  },

  saveTeamPoseCategory: async (name) => {
    const serverId = get().activeServerId
    if (!serverId) return false
    try {
      await window.api.team.saveTeamPoseCategory(serverId, name)
      await get().loadTeamPoseCategories()
      return true
    } catch (error) {
      set({ error: messageOf(error) })
      return false
    }
  },

  renameTeamPoseCategory: async (name, newName) => {
    const serverId = get().activeServerId
    if (!serverId) return false
    try {
      await window.api.team.renameTeamPoseCategory(serverId, name, newName)
      await get().loadTeamPoseCategories()
      await get().loadTeamPoses()
      return true
    } catch (error) {
      set({ error: messageOf(error) })
      return false
    }
  },

  deleteTeamPoseCategory: async (name) => {
    const serverId = get().activeServerId
    if (!serverId) return
    try {
      await window.api.team.deleteTeamPoseCategory(serverId, name)
      await get().loadTeamPoseCategories()
    } catch (error) {
      set({ error: messageOf(error) })
    }
  },

  loadTeamStyles: async () => {
    if (!get().activeServerId) await get().loadServers()
    const serverId = get().activeServerId
    if (!serverId) return
    try {
      const teamStyles = await window.api.team.listTeamStyles(serverId)
      set({ teamStyles })
    } catch (error) {
      set({ error: messageOf(error) })
    }
  },

  saveTeamStyle: async (input) => {
    if (!get().activeServerId) await get().loadServers()
    const serverId = get().activeServerId
    if (!serverId) return null
    try {
      const saved = await window.api.team.saveTeamStyle(serverId, input)
      await get().loadTeamStyles()
      return saved
    } catch (error) {
      set({ error: messageOf(error) })
      return null
    }
  },

  deleteTeamStyle: async (id) => {
    const serverId = get().activeServerId
    if (!serverId) return
    try {
      await window.api.team.deleteTeamStyle(serverId, id)
      await get().loadTeamStyles()
    } catch (error) {
      set({ error: messageOf(error) })
    }
  },

  loadTeamTemplates: async () => {
    if (!get().activeServerId) await get().loadServers()
    const serverId = get().activeServerId
    if (!serverId) return
    try {
      const teamTemplates = await window.api.team.listTeamTemplates(serverId)
      set({ teamTemplates })
    } catch (error) {
      set({ error: messageOf(error) })
    }
  },

  saveTeamTemplate: async (input) => {
    if (!get().activeServerId) await get().loadServers()
    const serverId = get().activeServerId
    if (!serverId) return null
    try {
      const saved = await window.api.team.saveTeamTemplate(serverId, input)
      await get().loadTeamTemplates()
      return saved
    } catch (error) {
      set({ error: messageOf(error) })
      return null
    }
  },

  deleteTeamTemplate: async (id) => {
    const serverId = get().activeServerId
    if (!serverId) return
    try {
      await window.api.team.deleteTeamTemplate(serverId, id)
      await get().loadTeamTemplates()
    } catch (error) {
      set({ error: messageOf(error) })
    }
  },

  loadTeamPalettes: async () => {
    if (!get().activeServerId) await get().loadServers()
    const serverId = get().activeServerId
    if (!serverId) return
    try {
      const teamPalettes = await window.api.team.listTeamPalettes(serverId)
      set({ teamPalettes })
    } catch (error) {
      set({ error: messageOf(error) })
    }
  },

  saveTeamPalette: async (input) => {
    if (!get().activeServerId) await get().loadServers()
    const serverId = get().activeServerId
    if (!serverId) return null
    try {
      const saved = await window.api.team.saveTeamPalette(serverId, input)
      await get().loadTeamPalettes()
      return saved
    } catch (error) {
      set({ error: messageOf(error) })
      return null
    }
  },

  deleteTeamPalette: async (id) => {
    const serverId = get().activeServerId
    if (!serverId) return
    try {
      await window.api.team.deleteTeamPalette(serverId, id)
      await get().loadTeamPalettes()
    } catch (error) {
      set({ error: messageOf(error) })
    }
  },

  loadTeamWorkflows: async () => {
    if (!get().activeServerId) await get().loadServers()
    const serverId = get().activeServerId
    if (!serverId) return
    try {
      const teamWorkflows = await window.api.team.listTeamWorkflows(serverId)
      set({ teamWorkflows })
    } catch (error) {
      set({ error: messageOf(error) })
    }
  },

  createTeamWorkflow: async (input) => {
    if (!get().activeServerId) await get().loadServers()
    const serverId = get().activeServerId
    if (!serverId) return null
    try {
      const saved = await window.api.team.createTeamWorkflow(serverId, input)
      await get().loadTeamWorkflows()
      return saved
    } catch (error) {
      set({ error: messageOf(error) })
      return null
    }
  },

  updateTeamWorkflow: async (id, patch) => {
    const serverId = get().activeServerId
    if (!serverId) return false
    try {
      await window.api.team.updateTeamWorkflow(serverId, id, patch)
      await get().loadTeamWorkflows()
      return true
    } catch (error) {
      set({ error: messageOf(error) })
      return false
    }
  },

  deleteTeamWorkflow: async (id) => {
    const serverId = get().activeServerId
    if (!serverId) return
    try {
      await window.api.team.deleteTeamWorkflow(serverId, id)
      await get().loadTeamWorkflows()
    } catch (error) {
      set({ error: messageOf(error) })
    }
  },

  ensureFileUrls: async (assetIds) => {
    if (!get().activeServerId) await get().loadServers()
    const serverId = get().activeServerId
    if (!serverId) return
    const cached = get().fileUrls
    const missing = [...new Set(assetIds)].filter((id) => id && !cached[id])
    if (missing.length === 0) return
    const entries = await Promise.all(
      missing.map(async (id) => {
        try {
          const url = await window.api.team.libraryFileUrl(serverId, id)
          return [id, url] as const
        } catch {
          return null
        }
      })
    )
    const resolved = entries.filter(
      (entry): entry is readonly [string, string] => entry !== null
    )
    if (resolved.length === 0) return
    set({ fileUrls: { ...get().fileUrls, ...Object.fromEntries(resolved) } })
  },

  loadComments: async (projectId) => {
    const serverId = get().activeServerId
    if (!serverId) return
    try {
      const comments = await window.api.team.listComments(serverId, projectId)
      set({ comments })
    } catch (error) {
      set({ error: messageOf(error) })
    }
  },

  addComment: async (projectId, input) => {
    const serverId = get().activeServerId
    if (!serverId) return false
    try {
      await window.api.team.addComment(serverId, projectId, input)
      await get().loadComments(projectId)
      return true
    } catch (error) {
      set({ error: messageOf(error) })
      return false
    }
  },

  resolveComment: async (projectId, commentId, resolved) => {
    const serverId = get().activeServerId
    if (!serverId) return
    try {
      await window.api.team.resolveComment(
        serverId,
        projectId,
        commentId,
        resolved
      )
      await get().loadComments(projectId)
    } catch (error) {
      set({ error: messageOf(error) })
    }
  },

  deleteComment: async (projectId, commentId) => {
    const serverId = get().activeServerId
    if (!serverId) return
    try {
      await window.api.team.deleteComment(serverId, projectId, commentId)
      await get().loadComments(projectId)
    } catch (error) {
      set({ error: messageOf(error) })
    }
  },

  updateComment: async (projectId, commentId, body, mentions) => {
    const serverId = get().activeServerId
    if (!serverId) return false
    try {
      await window.api.team.updateComment(
        serverId,
        projectId,
        commentId,
        {
          body,
          ...(mentions && mentions.length > 0 ? { mentions } : {})
        }
      )
      await get().loadComments(projectId)
      return true
    } catch (error) {
      set({ error: messageOf(error) })
      return false
    }
  },

  loadNotifications: async () => {
    const serverId = get().activeServerId
    if (!serverId || !get().user) return
    try {
      const notifications = await window.api.team.listNotifications(serverId)
      set({ notifications })
    } catch {
      // 通知轮询失败不打断主流程。
    }
  },

  markNotificationsRead: async (ids) => {
    const serverId = get().activeServerId
    if (!serverId) return
    try {
      await window.api.team.markNotificationsRead(serverId, ids)
      set({
        notifications: get().notifications.map((item) =>
          !ids || ids.includes(item.id) ? { ...item, read: true } : item
        )
      })
    } catch (error) {
      set({ error: messageOf(error) })
    }
  },

  initRealtime: () => {
    if (get().realtimeReady) return
    set({ realtimeReady: true })
    if (!canvasSubscribed) {
      canvasSubscribed = true
      useCanvasStore.subscribe((state, previous) => {
        if (
          previous.viewport !== state.viewport ||
          previous.focusedPromptNodeId !== state.focusedPromptNodeId
        ) {
          schedulePresence()
        }
        if (
          previous.nodes === state.nodes &&
          previous.edges === state.edges
        ) {
          return
        }
        if (suppressCanvasSend) return
        scheduleCanvasSend()
      })
    }
    snapshotCanvasBaseline()
    window.api.team.onRealtime((event: TeamRealtimeEvent) => {
      if (event.type === 'connected') {
        clearOfflinePublishTimer()
        set({ realtimeConnected: true })
        void (async () => {
          const project = useProjectStore.getState()
          if (project.remote) {
            await get().refreshAccess(project.remote.serverId, project.remote.projectId)
          }
        })()
        if (pendingCanvasOps.batchCount > 0 && !pendingRestoreInFlight) {
          hadRealtimeDisconnect = false
          void flushPendingCanvasOps()
        } else if (hadRealtimeDisconnect) {
          hadRealtimeDisconnect = false
          const project = useProjectStore.getState()
          if (project.remote && !project.dirty) {
            void (async () => {
              try {
                const result = await window.api.team.openProject(
                  project.remote!.serverId,
                  project.remote!.projectId,
                  project.canvasId ?? undefined
                )
                const access = get().access
                useProjectStore.getState().applySnapshot(result.snapshot, {
                  readOnly: access?.readOnly ?? result.remote.role === 'viewer',
                  readOnlyReason: access?.readOnlyReason,
                  remote: result.remote
                })
                snapshotCanvasBaseline()
              } catch {
                // 重连补全失败时保留本地状态，等待下一次重连。
              }
            })()
          }
        }
      } else if (event.type === 'disconnected') {
        hadRealtimeDisconnect = true
        set({ realtimeConnected: false, presenceUsers: [] })
        clearOfflinePublishTimer()
        offlinePublishTimer = setTimeout(() => {
          offlinePublishTimer = null
          if (get().realtimeConnected) return
          const remote = useProjectStore.getState().remote
          const access = get().access
          if (remote && access) {
            publishAccess({
              role: access.role,
              concurrentEdit: get().concurrentEdit,
              readOnly: true,
              readOnlyReason: 'server-offline'
            })
          }
        }, 1500)
      } else if (event.type === 'presence') {
        set({ presenceUsers: dedupePresenceUsers(event.users) })
        // 对方停手后立即尝试应用之前延迟的文本补丁（仍在编辑则继续等待）
        for (const nodeId of [...heldTextPatches.keys()]) {
          if (!isNodeTextEditing(nodeId)) flushHeldTextPatch(nodeId)
        }
      } else if (event.type === 'op') {
        const op = event.op as Record<string, unknown> | null
        if (op?.kind === 'canvas-ops' && Array.isArray(op.ops)) {
          // 画布隔离：对方在别的画布上的操作不落到我当前画布（无 canvasId 的旧批次兼容直接应用）
          const targetCanvasId =
            typeof op.canvasId === 'string' ? op.canvasId : null
          const currentCanvasId = useProjectStore.getState().canvasId
          if (!targetCanvasId || targetCanvasId === currentCanvasId) {
            applyRemoteCanvasOps(op.ops)
          } else {
            snapshotCanvasBaseline()
          }
        }
      } else if (event.type === 'notification') {
        set({
          notifications: [
            event.notification,
            ...get().notifications.filter(
              (item) => item.id !== event.notification.id
            )
          ]
        })
        useUIStore
          .getState()
          .showToast(
            notificationTitle(
              event.notification,
              i18n.getFixedT(null, 'common') as never,
              i18n.language
            )
          )
      } else if (event.type === 'comment-created') {
        const remote = useProjectStore.getState().remote
        if (remote && event.comment.projectId === remote.projectId) {
          set({
            comments: [
              event.comment,
              ...get().comments.filter((item) => item.id !== event.comment.id)
            ]
          })
        }
      } else if (
        event.type === 'comment-updated' ||
        event.type === 'comment-resolved'
      ) {
        const remote = useProjectStore.getState().remote
        if (remote && event.comment.projectId === remote.projectId) {
          set({
            comments: get().comments.map((item) =>
              item.id === event.comment.id ? event.comment : item
            )
          })
        }
      } else if (event.type === 'comment-deleted') {
        const remote = useProjectStore.getState().remote
        if (remote && event.projectId === remote.projectId) {
          const removed = new Set(event.commentIds)
          set({
            comments: get().comments.filter((item) => !removed.has(item.id))
          })
        }
      } else if (event.type === 'team_updated') {
        get().applyTeamUpdated(event.team)
      } else if (event.type === 'lease_updated') {
        const remote = useProjectStore.getState().remote
        const user = get().user
        const lease = event.lease
        set({
          lease,
          leaseProjectId: lease ? remote?.projectId ?? null : null,
          leaseServerId: lease ? remote?.serverId ?? null : null
        })
        if (!remote || get().concurrentEdit) return
        if (!lease) {
          void get().refreshAccess(remote.serverId, remote.projectId)
          return
        }
        const access = get().access
        if (!access) return
        publishAccess(
          leaseAccess(
            access.role,
            false,
            lease,
            user?.id ?? ''
          )
        )
      } else if (event.type === 'member_removed') {
        const user = get().user
        const remote = useProjectStore.getState().remote
        if (remote && user && event.userId === user.id) {
          void get().releaseLease()
          clearPendingCanvasOps()
          publishAccess({
            role: remote.role,
            concurrentEdit: get().concurrentEdit,
            readOnly: true,
            readOnlyReason: 'member-removed'
          })
          useUIStore.getState().showToast(String(et('team.memberRemoved')))
        }
      } else if (event.type === 'project_deleted') {
        const remote = useProjectStore.getState().remote
        if (remote && event.projectId === remote.projectId) {
          publishAccess({
            role: remote.role,
            concurrentEdit: get().concurrentEdit,
            readOnly: true,
            readOnlyReason: 'project-deleted'
          })
          useUIStore.getState().showToast(String(et('team.projectDeleted')))
          void useProjectStore.getState().forceCloseProject().then(() => {
            useUIStore.getState().openProjectCenter()
          })
        }
      } else if (event.type === 'project_renamed') {
        const remote = useProjectStore.getState().remote
        if (remote && event.projectId === remote.projectId) {
          useProjectStore.setState({ name: event.name })
        }
        void get().refreshProjects()
      } else if (event.type === 'error') {
        set({ error: event.code })
      }
    })
    // 可选链防御：开发热更新时渲染层已换新、preload 还是旧进程，缺方法时跳过订阅而非整屏崩溃
    window.api.team.onAssetSyncState?.((state: AssetSyncState) => {
      const project = useProjectStore.getState()
      if (!project.remote) return
      set({
        assetSyncPending: state.pending,
        assetSyncFailed: state.failed
      })
      if (state.cached.length > 0) {
        const cachedAssetPaths = Array.from(
          new Set([...(project.remote.cachedAssetPaths ?? []), ...state.cached])
        )
        useProjectStore.setState({
          remote: { ...project.remote, cachedAssetPaths }
        })
      }
      if (state.pending.length === 0 && pendingCanvasOps.batchCount > 0) {
        void flushPendingCanvasOps()
      }
    })
  },

  sendPresence: (nodeId, canvasId, viewport, cursor) => {
    window.api.team.sendPresence(nodeId, canvasId, viewport, cursor)
  },

  sendCursor: (cursor) => {
    lastCursor = cursor
    schedulePresence()
  },

  sendOp: (op) => {
    window.api.team.sendOp(op)
  },

  acquireLease: async (serverId, projectId) => {
    await get().releaseLease()
    try {
      const lease = await window.api.team.acquireLease(serverId, projectId)
      set({
        lease,
        leaseProjectId: projectId,
        leaseServerId: serverId,
        error: null
      })
      stopLeaseTimer()
      leaseTimer = setInterval(() => {
        void window.api.team
          .renewLease(serverId, projectId)
          .then((next) => set({ lease: next }))
          .catch((error) => {
            stopLeaseTimer()
            set({
              lease: null,
              leaseProjectId: null,
              leaseServerId: null,
              error: messageOf(error)
            })
          })
      }, 10_000)
      return true
    } catch (error) {
      set({
        lease: null,
        leaseProjectId: null,
        leaseServerId: null,
        error: messageOf(error)
      })
      return false
    }
  },

  releaseLease: async () => {
    stopLeaseTimer()
    const serverId = get().leaseServerId
    const projectId = get().leaseProjectId
    set({ lease: null, leaseProjectId: null, leaseServerId: null })
    if (serverId && projectId) {
      await window.api.team
        .releaseLease(serverId, projectId)
        .catch(() => undefined)
    }
  },

  getTeam: async (projectId, serverIdArg) => {
    const serverId = serverIdArg ?? get().activeServerId
    if (!serverId) return null
    try {
      const team = (await window.api.team.getTeam(
        serverId,
        projectId
      )) as ProjectAcl | null
      set({ teamAcl: team })
      return team
    } catch (error) {
      set({ error: messageOf(error) })
      return null
    }
  },

  setTeam: async (projectId, team, serverIdArg) => {
    const serverId = serverIdArg ?? get().activeServerId
    if (!serverId) return false
    set({ loading: true, error: null })
    try {
      const saved = (await window.api.team.setTeam(
        serverId,
        projectId,
        team
      )) as ProjectAcl
      const remote = useProjectStore.getState().remote
      if (remote?.serverId === serverId && remote.projectId === projectId) {
        get().applyTeamUpdated(saved)
      }
      await get().refreshProjects()
      set({ loading: false })
      return true
    } catch (error) {
      set({ error: messageOf(error), loading: false })
      return false
    }
  },

  transferProject: async (projectId, input, serverIdArg) => {
    const serverId = serverIdArg ?? get().activeServerId
    if (!serverId) return false
    set({ loading: true, error: null })
    try {
      const saved = (await window.api.team.transferProject(
        serverId,
        projectId,
        input
      )) as ProjectAcl
      const remote = useProjectStore.getState().remote
      if (remote?.serverId === serverId && remote.projectId === projectId) {
        get().applyTeamUpdated(saved)
      }
      await get().refreshProjects()
      set({ loading: false })
      return true
    } catch (error) {
      set({ error: messageOf(error), loading: false })
      return false
    }
  }
}))

if (import.meta.env.DEV && typeof window !== 'undefined') {
  ;(
    window as unknown as { __teamStore?: typeof useTeamStore }
  ).__teamStore = useTeamStore
}

// 从远程项目切回本地或关闭项目时自动释放租约；远程之间切换由 openProject 主动释放。
useProjectStore.subscribe((state, previous) => {
  if (previous.remote && !state.remote) {
    window.api.team.disconnectRealtime()
    stopAccessTimer()
    void useTeamStore.getState().releaseLease()
    useTeamStore.setState({
      concurrentEdit: false,
      access: null,
      assetSyncPending: [],
      assetSyncFailed: []
    })
  }
})
