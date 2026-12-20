import { create } from 'zustand'
import type {
  CanvasChangedPayload,
  CanvasData,
  PersistedEdge,
  PersistedNode,
  ProjectMeta,
  ProjectSnapshot
} from '@shared/project-schema'
import { mergeCanvasChangesDeep } from '@shared/canvas-merge'
import type { ProjectTemplateId } from '@shared/project-templates'
import type { ReadOnlyReason, RemoteProject } from '@shared/team-schema'
import { sharedT } from '@shared/i18n'
import { useCanvasStore, type CineEdge, type CineNode } from './canvas'
import i18n from '../i18n'

const ft = i18n.getFixedT(null, 'common') as unknown as (
  key: string,
  options?: Record<string, unknown>
) => string
import { usePreferencesStore } from './preferences'
import { useGenerationStore } from './generation'
import { useStudioStore } from './studio'
import { useStageStore } from '../stage/stageStore'
import { useUIStore } from './ui'
import { confirmCancelStemTasks } from './stem-tasks'
import { isMobileWeb } from '../lib/mobile-web'

type Phase = 'loading' | 'ready' | 'welcome' | 'error'

interface ProjectState {
  phase: Phase
  path: string | null
  name: string
  canvasId: string | null
  canvasName: string
  canvases: ProjectMeta['canvases']
  error: string | null
  saving: boolean
  /** 画布有尚未写入磁盘的修改 */
  dirty: boolean
  /** 磁盘画布 hash，保存时作为乐观并发基准 */
  canvasHash: string | null
  /** 检测到另一实例已修改画布，暂停自动保存 */
  conflict: boolean
  /** 冲突的节点/连线 ID，用于提示重叠范围 */
  conflictNodes: string[]
  /** 上次加载/保存的画布，用于三方合并 */
  baseCanvas: CanvasData | null
  /** 团队服务器项目只读；本地项目为 false */
  readOnly: boolean
  /** 团队项目只读原因；本地只读或可编辑时为空 */
  readOnlyReason?: ReadOnlyReason
  /** 远程项目信息；本地项目为 null */
  remote: RemoteProject | null
  lastSavedAt: string | null

  bootstrap: () => Promise<void>
  /** 从错误页 / 慢网提示重试启动：先回到 loading，再重新读取项目 */
  retryBootstrap: () => Promise<void>
  /** 放弃打开失败的项目，回到项目中心 */
  backToProjectCenter: () => void
  applySnapshot: (
    snapshot: ProjectSnapshot,
    options?: {
      readOnly?: boolean
      readOnlyReason?: ReadOnlyReason
      remote?: RemoteProject | null
    }
  ) => void
  startNew: (templateId?: ProjectTemplateId) => Promise<void>
  openExisting: () => Promise<void>
  openPath: (path: string) => Promise<void>
  createByAgent: (input: {
    name: string
    parentDir?: string
    template?: ProjectTemplateId
  }) => Promise<ProjectSnapshot>
  openByAgent: (path: string) => Promise<ProjectSnapshot>
  scheduleSave: () => void
  saveNow: (options?: {
    throwOnError?: boolean
    silentRetries?: number
  }) => Promise<void>
  reloadFromDisk: () => Promise<void>
  /** 另一端保存画布后同步到本地（防回环、脏数据时不覆盖） */
  applyRemoteCanvas: (payload: CanvasChangedPayload) => Promise<void>
  keepLocal: () => void
  saveConflictCopy: () => Promise<void>
  closeProject: () => Promise<void>
  forceCloseProject: () => Promise<void>
  revealInFolder: (path?: string) => Promise<void>
  renameProject: (name: string) => Promise<void>
  createCanvas: (name?: string) => Promise<void>
  switchCanvas: (canvasId: string) => Promise<void>
  renameCanvas: (canvasId: string, name: string) => Promise<void>
  deleteCanvas: (canvasId: string) => Promise<void>
  deleteProject: () => Promise<void>
}

let saveTimer: ReturnType<typeof setTimeout> | null = null
/** 移动 Web 网络中断时的静默重试计时器与退避次数 */
let saveRetryTimer: ReturnType<typeof setTimeout> | null = null
let saveRetryAttempt = 0

function clearSaveRetry(): void {
  if (saveRetryTimer) {
    clearTimeout(saveRetryTimer)
    saveRetryTimer = null
  }
}
/** 应用远端画布期间抑制自动保存，避免广播回环 */
let suppressSave = false
/** 本端最近一次成功保存的时间戳，用于忽略自己的广播 */
let lastLocalSaveMs = 0
/** 最近一次应用远端更新的时间戳：窗口内抑制自动保存，避免回环 */
let lastRemoteApplyMs = 0
/** 启动读取序号：重试 / 返回项目中心后忽略旧 bootstrap 的晚到结果 */
let bootstrapSeq = 0

/**
 * 把合并结果增量应用到当前画布：算 localNow→merged 的 ops 后走远端应用通道，
 * 不整画布重载——避免输入框卸载、草稿回滚、焦点丢失（文本字段在聚焦时自动延迟）。
 */
async function applyMergedCanvas(
  localNow: CanvasData,
  merged: CanvasData
): Promise<void> {
  const { buildCanvasOps } = await import('./team/canvas-ops')
  const { applyRemoteCanvasOps } = await import('./team')
  const prevNodes = new Map(
    localNow.nodes.map((node) => [
      node.id,
      node as unknown as Record<string, unknown>
    ])
  )
  const prevEdges = new Map(
    localNow.edges.map((edge) => [
      edge.id,
      edge as unknown as Record<string, unknown>
    ])
  )
  const ops = buildCanvasOps(
    prevNodes,
    prevEdges,
    merged.nodes as unknown as Array<Record<string, unknown>>,
    merged.edges as unknown as Array<Record<string, unknown>>
  )
  if (ops.length > 0) applyRemoteCanvasOps(ops)
  const viewport = merged.viewport
  if (viewport) {
    const current = useCanvasStore.getState().viewport
    if (
      current.x !== viewport.x ||
      current.y !== viewport.y ||
      current.zoom !== viewport.zoom
    ) {
      useCanvasStore.setState({ viewport })
    }
  }
}

export const useProjectStore = create<ProjectState>((set, get) => ({
  phase: 'loading',
  path: null,
  name: sharedT('common', 'project.untitled', undefined, '未命名项目'),
  canvasId: null,
  canvasName: '画布 1',
  canvases: [],
  error: null,
  saving: false,
  dirty: false,
  canvasHash: null,
  conflict: false,
  conflictNodes: [],
  baseCanvas: null,
  readOnly: false,
  readOnlyReason: undefined,
  remote: null,
  lastSavedAt: null,

  bootstrap: async () => {
    const seq = ++bootstrapSeq
    try {
      const snapshot = await window.api.project.bootstrap()
      if (seq !== bootstrapSeq) return

      if (!snapshot) {
        useCanvasStore.getState().loadCanvas([], [], { x: 0, y: 0, zoom: 1 })
        set({
          phase: 'welcome',
          path: null,
          name: 'CineLab',
          canvasId: null,
          canvasName: '',
          canvases: [],
          error: null,
          dirty: false,
          canvasHash: null,
          conflict: false,
          conflictNodes: [],
          baseCanvas: null,
          readOnly: false,
          readOnlyReason: undefined,
          remote: null
        })
        return
      }

      get().applySnapshot(snapshot)
    } catch (error) {
      if (seq !== bootstrapSeq) return
      set({ phase: 'error', error: String(error) })
    }
  },

  retryBootstrap: async () => {
    set({ phase: 'loading', error: null })
    await get().bootstrap()
  },

  backToProjectCenter: () => {
    bootstrapSeq += 1
    useCanvasStore.getState().loadCanvas([], [], { x: 0, y: 0, zoom: 1 })
    set({
      phase: 'welcome',
      path: null,
      name: 'CineLab',
      canvasId: null,
      canvasName: '',
      canvases: [],
      error: null,
      saving: false,
      dirty: false,
      canvasHash: null,
      conflict: false,
      conflictNodes: [],
      baseCanvas: null,
      readOnly: false,
      readOnlyReason: undefined,
      remote: null,
      lastSavedAt: null
    })
  },

  applySnapshot: (snapshot, options) => {
    if (saveTimer) {
      clearTimeout(saveTimer)
      saveTimer = null
    }
    clearSaveRetry()
    saveRetryAttempt = 0
    useCanvasStore
      .getState()
      .loadCanvas(
        snapshot.canvas.nodes as unknown as CineNode[],
        snapshot.canvas.edges as unknown as CineEdge[],
        snapshot.canvas.viewport
      )

    for (const notice of snapshot.notices ?? []) {
      useUIStore.getState().showToast(notice)
    }

    set({
      phase: 'ready',
      path: snapshot.path,
      name: snapshot.meta.name,
      canvasId: snapshot.canvas.id,
      canvasName: snapshot.canvas.name,
      canvases: snapshot.meta.canvases,
      error: null,
      saving: false,
      dirty: false,
      canvasHash: snapshot.canvasHash ?? null,
      conflict: false,
      conflictNodes: [],
      baseCanvas: snapshot.canvas,
      readOnly: options?.readOnly ?? false,
      readOnlyReason: options?.readOnlyReason,
      remote: options?.remote ?? null,
      lastSavedAt: null
    })
  },

  startNew: async (templateId) => {
    try {
      if (!(await confirmCancelStemTasks())) return
      const snapshot = await window.api.project.pickCreate(templateId)
      if (snapshot) {
        get().applySnapshot(snapshot)
        useUIStore.getState().requestFitView()
      }
    } catch (error) {
      set({ error: String(error) })
    }
  },

  openExisting: async () => {
    try {
      if (!(await confirmCancelStemTasks())) return
      const snapshot = await window.api.project.pickOpen()
      if (snapshot) get().applySnapshot(snapshot)
    } catch (error) {
      set({ error: String(error) })
    }
  },

  openPath: async (path) => {
    try {
      if (!(await confirmCancelStemTasks())) return

      const snapshot = await window.api.project.open(path)

      get().applySnapshot(snapshot)
    } catch (error) {
      set({ error: String(error) })
    }
  },

  createByAgent: async (input) => {
    if (!(await confirmCancelStemTasks())) {
      throw new Error(ft('feedback.projectSwitchCancelled'))
    }
    const snapshot = await window.api.project.create(
      input.name,
      input.parentDir,
      input.template
    )
    get().applySnapshot(snapshot)
    return snapshot
  },

  openByAgent: async (path) => {
    if (!(await confirmCancelStemTasks())) {
      throw new Error(ft('feedback.projectSwitchCancelled'))
    }
    const snapshot = await window.api.project.open(path)
    get().applySnapshot(snapshot)
    return snapshot
  },

  scheduleSave: () => {
    if (suppressSave) return
    // 远端刚更新的短时间内，React Flow 的尺寸/视口变更不应触发回写
    if (Date.now() - lastRemoteApplyMs < 1500) return
    if (get().conflict || get().readOnly) return
    clearSaveRetry()
    if (saveTimer) clearTimeout(saveTimer)
    set({ dirty: true })
    const delay =
      usePreferencesStore.getState().preferences.project.autoSaveDelay
    saveTimer = setTimeout(() => {
      saveTimer = null
      void get().saveNow()
    }, delay)
  },

  saveNow: async (options) => {
    if (suppressSave) return
    const {
      path,
      canvasId,
      canvasName,
      canvasHash,
      conflict,
      readOnly,
      remote
    } = get()
    if (readOnly) return
    if (!path || !canvasId) return
    if (conflict && !remote) {
      if (options?.throwOnError) {
        throw new Error(ft('feedback.projectConflict'))
      }
      return
    }
    // 远程残留冲突标志不阻断保存，静默合并路径会清除
    if (conflict) set({ conflict: false, conflictNodes: [] })

    const canvas = useCanvasStore.getState()
    set({ saving: true })
    const payload: CanvasData = {
      schemaVersion: 1 as const,
      id: canvasId,
      name: canvasName,
      viewport: canvas.viewport,
      nodes: canvas.nodes as unknown as PersistedNode[],
      edges: canvas.edges as unknown as PersistedEdge[]
    }

    try {
      const result = remote
        ? await window.api.team.saveCanvas(
            remote.serverId,
            remote.projectId,
            payload,
            canvasHash ?? undefined
          )
        : await window.api.project.saveCanvas(
            path,
            payload,
            canvasHash ?? undefined
          )

      lastLocalSaveMs = Date.now()
      clearSaveRetry()
      saveRetryAttempt = 0
      set({
        saving: false,
        dirty: false,
        lastSavedAt: new Date().toISOString(),
        canvasHash: result.hash,
        conflict: false,
        conflictNodes: [],
        baseCanvas: payload,
        error: null
      })
    } catch (error) {
      const code = (error as { code?: string })?.code
      const message = error instanceof Error ? error.message : String(error)
      const isConflict =
        code === 'project.canvasConflict' ||
        /canvasConflict|画布已被其他窗口修改|Canvas changed by another window/i.test(
          message
        )
      const isMobileNetworkError =
        isMobileWeb() &&
        (code === 'mobile.networkError' || /Failed to fetch/i.test(message))
      if (!isConflict) {
        if (isMobileNetworkError) {
          // 手机经隧道访问时网络瞬断：保留 dirty，静默退避重试，不把原始 TypeError 弹成错误
          set({ saving: false, dirty: true, error: null })
          if (options?.throwOnError) throw error
          if (!saveRetryTimer) {
            const delay = Math.min(3000 * 2 ** saveRetryAttempt, 15000)
            saveRetryAttempt += 1
            saveRetryTimer = setTimeout(() => {
              saveRetryTimer = null
              if (get().dirty && !get().readOnly && !suppressSave) {
                void get().saveNow()
              }
            }, delay)
          }
          return
        }
        set({ saving: false, error: String(error) })
        if (options?.throwOnError) throw error
        return
      }

      if (options?.throwOnError && !remote) {
        set({ saving: false, error: null, conflict: true })
        throw error
      }

      set({ saving: false, error: null, conflict: false, conflictNodes: [] })
      if (remote) {
        try {
          const latest = await window.api.team.fetchSnapshot(
            remote.serverId,
            remote.projectId,
            canvasId ?? undefined
          )
          const base = get().baseCanvas
          if (!base) {
            set({ saving: false })
            get().scheduleSave()
            return
          }
          // 合并时以当前内存为准（拉快照期间可能又有新输入），不回退到保存开始快照
          const fresh = useCanvasStore.getState()
          const localNow: CanvasData = {
            ...payload,
            viewport: fresh.viewport,
            nodes: fresh.nodes as unknown as PersistedNode[],
            edges: fresh.edges as unknown as PersistedEdge[]
          }
          // 远程走字段级深合并：无冲突时静默同步 hash 重试保存，不弹横幅
          const merged = mergeCanvasChangesDeep(
            base,
            localNow,
            latest.canvas
          )
          await applyMergedCanvas(localNow, merged.canvas)
          const retries = options?.silentRetries ?? 0
          const exhausted = retries >= 3
          // 远程保存冲突静默处理到底：以合并结果为准重试/延后重试，不弹横幅、不挡保存
          set({
            canvasHash: latest.canvasHash ?? null,
            baseCanvas: merged.canvas,
            conflictNodes: [],
            conflict: false,
            dirty: true,
            saving: false,
            error: null
          })
          if (merged.conflicts.length === 0 && !exhausted) {
            await get().saveNow({ silentRetries: retries + 1 })
          } else {
            get().scheduleSave()
          }
        } catch (mergeError) {
          set({ conflict: false, conflictNodes: [], error: String(mergeError) })
          get().scheduleSave()
        }
        return
      }
      if (!path) {
        set({ conflict: true })
        return
      }

      try {
        const disk = await window.api.project.readCanvas(path, canvasId)
        const base = get().baseCanvas
        if (!base) {
          set({ conflict: true })
          return
        }
        const fresh = useCanvasStore.getState()
        const localNow: CanvasData = {
          ...payload,
          viewport: fresh.viewport,
          nodes: fresh.nodes as unknown as PersistedNode[],
          edges: fresh.edges as unknown as PersistedEdge[]
        }
        // 本地同样走字段级深合并静默保存；重试耗尽才落横幅兜底
        const merged = mergeCanvasChangesDeep(base, localNow, disk.canvas)
        await applyMergedCanvas(localNow, merged.canvas)
        const retries = options?.silentRetries ?? 0
        const exhausted = retries >= 3
        set({
          canvasHash: disk.hash,
          baseCanvas: merged.canvas,
          conflictNodes: exhausted ? merged.conflicts : [],
          conflict: exhausted,
          dirty: true,
          saving: false,
          error: null
        })
        if (!exhausted) {
          await get().saveNow({ silentRetries: retries + 1 })
        }
      } catch (mergeError) {
        set({ conflict: true, error: String(mergeError) })
      }
    }
  },

  applyRemoteCanvas: async (payload) => {
    const { path, canvasId, remote, dirty, saving, canvasHash } = get()
    if (remote || !path || path !== payload.path || !canvasId) return
    if (canvasId !== payload.canvasId) return
    if (payload.hash && canvasHash && payload.hash === canvasHash) return
    // 自己的保存刚完成（事件先于 Promise 收尾）或本端有未保存改动时不覆盖
    if (Date.now() - lastLocalSaveMs < 1200) return
    if (dirty || saving) return
    suppressSave = true
    try {
      const { canvas, hash } = await window.api.project.readCanvas(
        path,
        canvasId
      )
      useCanvasStore
        .getState()
        .loadCanvas(
          canvas.nodes as unknown as CineNode[],
          canvas.edges as unknown as CineEdge[],
          canvas.viewport
        )
      if (saveTimer) {
        clearTimeout(saveTimer)
        saveTimer = null
      }
      set({
        canvasHash: hash,
        baseCanvas: canvas,
        dirty: false,
        error: null
      })
      lastRemoteApplyMs = Date.now()
    } catch {
      // 读取失败保持当前画面，下一次保存事件会重试
    } finally {
      suppressSave = false
    }
  },

  reloadFromDisk: async () => {
    const { path, remote } = get()
    if (remote) {
      const { readOnly, readOnlyReason } = get()
      try {
        const result = await window.api.team.openProject(
          remote.serverId,
          remote.projectId,
          get().canvasId ?? undefined
        )
        get().applySnapshot(result.snapshot, {
          readOnly,
          readOnlyReason,
          remote: { ...remote, role: result.remote.role }
        })
      } catch (error) {
        set({ error: String(error) })
      }
      return
    }
    if (!path) return
    try {
      const snapshot = await window.api.project.open(path)
      get().applySnapshot(snapshot)
    } catch (error) {
      set({ error: String(error) })
    }
  },

  keepLocal: () => {
    // 保留本地修改：清除基准 hash，下一次保存会覆盖磁盘。
    set({ conflict: false, conflictNodes: [], canvasHash: null })
    get().scheduleSave()
  },

  saveConflictCopy: async () => {
    const { path, canvasId, canvasName, remote } = get()
    if (remote) {
      if (!canvasId) return
      const { readOnly, readOnlyReason } = get()
      try {
        const copyName = ft('projectConflict.copyName', { name: canvasName })
        const created = await window.api.team.createCanvas(
          remote.serverId,
          remote.projectId,
          copyName
        )
        const newCanvasId = created.snapshot.canvas.id
        const canvas = useCanvasStore.getState()
        const payload = {
          ...created.snapshot.canvas,
          id: newCanvasId,
          name: created.snapshot.canvas.name,
          viewport: canvas.viewport,
          nodes: canvas.nodes as unknown as PersistedNode[],
          edges: canvas.edges as unknown as PersistedEdge[]
        }
        const saved = await window.api.team.saveCanvas(
          remote.serverId,
          remote.projectId,
          payload,
          undefined
        )
        get().applySnapshot(
          { ...created.snapshot, canvas: payload, canvasHash: saved.hash },
          {
            readOnly,
            readOnlyReason,
            remote: { ...remote, role: created.remote.role }
          }
        )
        useCanvasStore.getState().loadCanvas(
          payload.nodes as unknown as CineNode[],
          payload.edges as unknown as CineEdge[],
          payload.viewport
        )
        useUIStore
          .getState()
          .showToast(ft('projectConflict.copySaved', { name: copyName }))
      } catch (error) {
        set({ error: String(error) })
      }
      return
    }
    if (!path || !canvasId) return
    const canvas = useCanvasStore.getState()
    const payload: CanvasData = {
      schemaVersion: 1,
      id: canvasId,
      name: canvasName,
      viewport: canvas.viewport,
      nodes: canvas.nodes as unknown as PersistedNode[],
      edges: canvas.edges as unknown as PersistedEdge[]
    }
    try {
      const snapshot = await window.api.project.saveCanvasCopy(path, payload)
      get().applySnapshot(snapshot)
      useCanvasStore.getState().loadCanvas(
        snapshot.canvas.nodes as unknown as CineNode[],
        snapshot.canvas.edges as unknown as CineEdge[],
        snapshot.canvas.viewport
      )
      useUIStore
        .getState()
        .showToast(ft('projectConflict.copySaved', { name: snapshot.canvas.name }))
    } catch (error) {
      set({ error: String(error) })
    }
  },

  revealInFolder: async (path) => {
    const target = path ?? get().path
    if (target) await window.api.project.reveal(target)
  },

  renameProject: async (name) => {
    const { path, remote } = get()
    if (remote) {
      try {
        const next = await window.api.team.renameProject(
          remote.serverId,
          remote.projectId,
          name
        )
        set({ name: next, error: null })
        // 服务端改名成功后同步本地克隆文件夹（失败不回滚）
        if (path) {
          try {
            const localMeta = await window.api.project.rename(path, name)
            set({ path: localMeta.path })
          } catch {
            // 本地迁移失败只记录，服务端改名结果不受影响
          }
        }
      } catch (error) {
        set({ error: String(error) })
      }
      return
    }
    if (!path) return

    try {
      const meta = await window.api.project.rename(path, name)
      set({ path: meta.path, name: meta.name, canvases: meta.canvases, error: null })
    } catch (error) {
      set({ error: String(error) })
    }
  },

  createCanvas: async (name) => {
    const { path, remote, readOnly, readOnlyReason } = get()
    if (remote) {
      if (readOnly) {
        set({ error: ft('feedback.remoteReadOnly') })
        return
      }
      try {
        if (!(await confirmCancelStemTasks())) return
        await get().saveNow()
        const result = await window.api.team.createCanvas(
          remote.serverId,
          remote.projectId,
          name
        )
        get().applySnapshot(result.snapshot, {
          readOnly,
          readOnlyReason,
          remote: { ...remote, role: result.remote.role }
        })
      } catch (error) {
        set({ error: String(error) })
      }
      return
    }
    if (!path) return

    try {
      if (!(await confirmCancelStemTasks())) return
      await get().saveNow()
      const snapshot = await window.api.project.createCanvas(path, name)
      get().applySnapshot(snapshot)
    } catch (error) {
      set({ error: String(error) })
    }
  },

  switchCanvas: async (canvasId) => {
    const {
      path,
      canvasId: current,
      readOnly,
      readOnlyReason,
      remote
    } = get()
    if (canvasId === current) return
    if (remote) {
      try {
        const result = await window.api.team.openProject(
          remote.serverId,
          remote.projectId,
          canvasId
        )
        get().applySnapshot(result.snapshot, {
          readOnly,
          readOnlyReason,
          remote: { ...remote, role: result.remote.role }
        })
        window.api.team.sendPresence(
          undefined,
          canvasId,
          useCanvasStore.getState().viewport
        )
      } catch (error) {
        set({ error: String(error) })
      }
      return
    }
    if (readOnly) {
      set({ error: ft('feedback.remoteReadOnly') })
      return
    }
    if (!path) return

    try {
      if (!(await confirmCancelStemTasks())) return
      await get().saveNow()
      const snapshot = await window.api.project.switchCanvas(path, canvasId)
      get().applySnapshot(snapshot)
    } catch (error) {
      set({ error: String(error) })
    }
  },

  renameCanvas: async (canvasId, name) => {
    const { path, remote, readOnly } = get()
    if (remote) {
      if (readOnly) {
        set({ error: ft('feedback.remoteReadOnly') })
        return
      }
      try {
        const meta = await window.api.team.renameCanvas(
          remote.serverId,
          remote.projectId,
          canvasId,
          name
        )
        set({
          canvases: meta.canvases,
          canvasName:
            meta.canvases.find((item) => item.id === get().canvasId)?.name ??
            get().canvasName,
          error: null
        })
      } catch (error) {
        set({ error: String(error) })
      }
      return
    }
    if (!path) return

    try {
      const meta = await window.api.project.renameCanvas(path, canvasId, name)
      set({
        canvases: meta.canvases,
        canvasName:
          meta.canvases.find((item) => item.id === get().canvasId)?.name ??
          get().canvasName,
        error: null
      })
    } catch (error) {
      set({ error: String(error) })
    }
  },

  deleteCanvas: async (canvasId) => {
    const { path, canvases, remote, readOnly, readOnlyReason } = get()
    if (canvases.length <= 1) return
    if (remote) {
      if (readOnly) {
        set({ error: ft('feedback.remoteReadOnly') })
        return
      }
      try {
        await get().saveNow()
        const result = await window.api.team.deleteCanvas(
          remote.serverId,
          remote.projectId,
          canvasId
        )
        get().applySnapshot(result.snapshot, {
          readOnly,
          readOnlyReason,
          remote: { ...remote, role: result.remote.role }
        })
      } catch (error) {
        set({ error: String(error) })
      }
      return
    }
    if (!path) return

    try {
      await get().saveNow()
      const snapshot = await window.api.project.deleteCanvas(path, canvasId)
      get().applySnapshot(snapshot)
    } catch (error) {
      set({ error: String(error) })
    }
  },

  closeProject: async () => {
    if (!(await confirmCancelStemTasks())) return

    const runIds = Object.values(useGenerationStore.getState().running)
    if (runIds.length > 0) {
      const confirmed = await new Promise<boolean>((resolve) => {
        useUIStore.getState().requestConfirm({
          title: ft('feedback.projectCloseTitle'),
          message: ft('feedback.projectCloseMessage', {
            count: runIds.length
          }),
          confirmLabel: ft('feedback.projectCloseCancel'),
          danger: true,
          onConfirm: () => resolve(true),
          onCancel: () => resolve(false)
        })
      })
      if (!confirmed) return
      await Promise.all(
        runIds.map((runId) =>
          window.api.generate.cancel(runId).catch(() => undefined)
        )
      )
    }

    try {
      // 只读（Viewer）项目无保存义务：跳过保存直接关，避免切换被服务端写拒绝中断
      // （readOnly 状态位在 access 未返回前可能未置位，用 remote.role 兜底判定）
      const skipSave =
        get().readOnly || get().remote?.role === 'viewer'
      if (!skipSave) {
        await get().saveNow({ throwOnError: true })
      }
      await window.api.project.close()
    } catch (error) {
      set({ error: String(error) })
      return
    }

    useStudioStore.getState().closeStudio()
    useStageStore.getState().closeStage()
    useCanvasStore.getState().loadCanvas([], [], { x: 0, y: 0, zoom: 1 })
    set({
      phase: 'welcome',
      path: null,
      name: 'CineLab',
      canvasId: null,
      canvasName: '',
      canvases: [],
      saving: false,
      dirty: false,
      canvasHash: null,
      conflict: false,
      conflictNodes: [],
      baseCanvas: null,
      readOnly: false,
      readOnlyReason: undefined,
      remote: null,
      lastSavedAt: null,
      error: null
    })
  },

  forceCloseProject: async () => {
    await window.api.project.close().catch(() => undefined)
    useStudioStore.getState().closeStudio()
    useStageStore.getState().closeStage()
    useCanvasStore.getState().loadCanvas([], [], { x: 0, y: 0, zoom: 1 })
    set({
      phase: 'welcome',
      path: null,
      name: 'CineLab',
      canvasId: null,
      canvasName: '',
      canvases: [],
      saving: false,
      dirty: false,
      canvasHash: null,
      conflict: false,
      conflictNodes: [],
      baseCanvas: null,
      readOnly: false,
      readOnlyReason: undefined,
      remote: null,
      lastSavedAt: null,
      error: null
    })
  },

  deleteProject: async () => {
    try {
      const deleted = await window.api.project.delete()
      if (deleted) await get().bootstrap()
    } catch (error) {
      set({ error: String(error) })
    }
  }
}))
if (import.meta.env.DEV && typeof window !== 'undefined') {
  ;(
    window as unknown as { __projectStore?: typeof useProjectStore }
  ).__projectStore = useProjectStore
}
