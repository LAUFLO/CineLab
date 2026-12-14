import { promises as fs } from 'node:fs'
import { createHash, randomUUID } from 'node:crypto'
import { join, relative, resolve, isAbsolute, dirname } from 'node:path'
import {
  canvasDataSchema,
  projectMetaSchema,
  type CanvasData,
  type ProjectMeta
} from '@shared/project-schema'
import type {
  ImportCanvasFile,
  ImportDocFile,
  ImportProjectBundle,
  ProjectCoverCandidateInfo,
  ProjectRole,
  ServerProject
} from '@shared/team-schema'
import {
  canAssignManager,
  canEdit,
  canManageTeam,
  canView,
  defaultTeam,
  readTeam,
  roleFor as roleForTeam,
  writeTeam,
  type ProjectTeam,
  type TeamRole,
  type Visibility
} from './acl'

export interface IndexedProject {
  id: string
  name: string
  path: string
  meta: ProjectMeta
  updatedAt: string
  coverVersion?: string
}

export interface ProjectSnapshotPayload {
  project: ServerProject
  meta: ProjectMeta
  canvas: CanvasData
  canvasHash: string
}

export class ProjectError extends Error {
  constructor(
    readonly code:
      | 'not_found'
      | 'forbidden'
      | 'conflict'
      | 'canvas_mismatch'
      | 'invalid_name'
      | 'invalid_bundle'
      | 'invalid_input'
      | 'exists'
  ) {
    super(code)
  }
}

export const PROJECT_EXT = '.cinelab'

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return (
    typeof value === 'object' && value !== null && !Array.isArray(value)
  )
}

/** 与客户端 _mergeDataPatch_ 同语义：普通对象递归合并、数组整值替换、null 删键。 */
function mergeDataPatch(
  target: Record<string, unknown>,
  patch: Record<string, unknown>
): Record<string, unknown> {
  const out: Record<string, unknown> = { ...target }
  for (const [key, value] of Object.entries(patch)) {
    if (value === null) {
      delete out[key]
      continue
    }
    if (isPlainRecord(value) && isPlainRecord(out[key])) {
      out[key] = mergeDataPatch(
        out[key] as Record<string, unknown>,
        value
      )
      continue
    }
    out[key] = value
  }
  return out
}

/** 在存储画布副本上应用一条客户端画布 op（与客户端 applyRemoteOp 同语义）。 */
function applyOpToCanvas(
  canvas: CanvasData,
  op: Record<string, unknown>
): CanvasData {
  const kind = op.kind
  if (kind === 'node-add' && isPlainRecord(op.node)) {
    const node = op.node as CanvasData['nodes'][number]
    const id = (node as { id?: unknown }).id
    if (typeof id !== 'string' || canvas.nodes.some((n) => n.id === id)) {
      return canvas
    }
    const { selected: _s, dragging: _d, measured: _m, ...rest } = node as Record<
      string,
      unknown
    >
    return { ...canvas, nodes: [...canvas.nodes, rest as typeof node] }
  }
  if (kind === 'node-patch' && typeof op.id === 'string') {
    const index = canvas.nodes.findIndex((n) => n.id === op.id)
    if (index < 0) return canvas
    const node = canvas.nodes[index] as Record<string, unknown>
    const next: Record<string, unknown> = { ...node }
    if (isPlainRecord(op.position)) next.position = op.position
    if (isPlainRecord(op.style)) {
      next.style = {
        ...(isPlainRecord(node.style) ? node.style : {}),
        ...op.style
      }
    }
    if (isPlainRecord(op.data)) {
      next.data = mergeDataPatch(
        (node.data ?? {}) as Record<string, unknown>,
        op.data
      )
    }
    const nodes = [...canvas.nodes]
    nodes[index] = next as CanvasData['nodes'][number]
    return { ...canvas, nodes }
  }
  if (kind === 'node-remove' && typeof op.id === 'string') {
    if (!canvas.nodes.some((n) => n.id === op.id)) return canvas
    return {
      ...canvas,
      nodes: canvas.nodes.filter((n) => n.id !== op.id),
      edges: canvas.edges.filter(
        (edge) => edge.source !== op.id && edge.target !== op.id
      )
    }
  }
  if (kind === 'edge-add' && isPlainRecord(op.edge)) {
    const edge = op.edge as CanvasData['edges'][number]
    const id = (edge as { id?: unknown }).id
    if (typeof id !== 'string' || canvas.edges.some((e) => e.id === id)) {
      return canvas
    }
    return { ...canvas, edges: [...canvas.edges, edge] }
  }
  if (kind === 'edge-remove' && typeof op.id === 'string') {
    if (!canvas.edges.some((e) => e.id === op.id)) return canvas
    return { ...canvas, edges: canvas.edges.filter((e) => e.id !== op.id) }
  }
  return canvas
}

function isInside(root: string, target: string): boolean {
  const rel = relative(root, target)
  return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel))
}

function sha1(text: string): string {
  return createHash('sha1').update(text).digest('hex')
}

async function readJson(file: string): Promise<unknown> {
  return JSON.parse(await fs.readFile(file, 'utf8')) as unknown
}

async function writeJsonAtomic(file: string, value: unknown): Promise<void> {
  const text = JSON.stringify(value, null, 2)
  const temp = `${file}.${process.pid}.${randomUUID().slice(0, 8)}.tmp`
  await fs.writeFile(temp, text, 'utf8')
  try {
    await fs.rename(temp, file)
  } catch {
    await fs.rm(file, { force: true })
    await fs.rename(temp, file)
  }
}

async function readDiskHash(file: string): Promise<string | null> {
  try {
    return sha1(await fs.readFile(file, 'utf8'))
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null
    throw error
  }
}

const COVER_FILE = 'cover.png'

export function isPngCover(bytes: Buffer): boolean {
  return (
    bytes.length > 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  )
}

function decodeCover(value: unknown): Buffer | null {
  if (value === undefined) return null
  if (typeof value !== 'string') throw new ProjectError('invalid_bundle')
  const bytes = Buffer.from(value, 'base64')
  if (bytes.length === 0 || bytes.length > 1.5 * 1024 * 1024 || !isPngCover(bytes)) {
    throw new ProjectError('invalid_bundle')
  }
  return bytes
}

async function readCoverVersion(projectPath: string): Promise<string | undefined> {
  try {
    const stat = await fs.stat(join(projectPath, COVER_FILE))
    return `${stat.mtimeMs}-${stat.size}`
  } catch {
    return undefined
  }
}

function sanitizeName(name: string): string {
  return (
    name
      .trim()
      .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '-')
      .slice(0, 60) || 'Untitled'
  )
}

export type ProjectDocKind = 'timelines' | 'stages' | 'study'

/** 管理页回收站条目（软删除的项目）。 */
export interface TrashEntry {
  entry: string
  projectId: string
  name: string
  deletedAt: number
}

export class ProjectIndex {
  private readonly root: string
  private readonly trashRoot: string
  private projects = new Map<string, IndexedProject>()
  private teams = new Map<string, ProjectTeam | null>()
  /** 实时 ops 应用后的画布缓存（key = projectId:canvasId），防抖落盘。 */
  private canvasCache = new Map<string, CanvasData>()
  private canvasPersistTimers = new Map<string, ReturnType<typeof setTimeout>>()

  constructor(projectsRoot: string, trashRoot?: string) {
    this.root = resolve(projectsRoot)
    this.trashRoot = resolve(trashRoot ?? join(this.root, '..', 'trash'))
  }

  get projectsRoot(): string {
    return this.root
  }

  async scan(defaultOwnerId?: string): Promise<IndexedProject[]> {
    this.projects.clear()
    this.teams.clear()
    this.canvasCache.clear()
    for (const timer of this.canvasPersistTimers.values()) clearTimeout(timer)
    this.canvasPersistTimers.clear()
    let entries: string[] = []
    try {
      entries = await fs.readdir(this.root)
    } catch {
      return []
    }

    for (const entry of entries) {
      if (!entry.endsWith(PROJECT_EXT)) continue
      const path = join(this.root, entry)
      try {
        const meta = projectMetaSchema.parse(
          await readJson(join(path, 'project.json'))
        )
        const project: IndexedProject = {
          id: meta.id,
          name: meta.name,
          path,
          meta,
          updatedAt: meta.updatedAt,
          coverVersion: await readCoverVersion(path)
        }
        this.projects.set(meta.id, project)

        let team = await readTeam(path)
        if (!team && defaultOwnerId) {
          team = defaultTeam(defaultOwnerId)
          await writeTeam(path, team)
        }
        this.teams.set(meta.id, team)
      } catch {
        // 跳过损坏/非项目目录，避免一个坏项目拖垮整个列表。
      }
    }

    return this.list()
  }

  list(): IndexedProject[] {
    return [...this.projects.values()].sort((a, b) =>
      b.updatedAt.localeCompare(a.updatedAt)
    )
  }

  get(id: string): IndexedProject | null {
    return this.projects.get(id) ?? null
  }

  async getTeam(id: string): Promise<ProjectTeam | null> {
    if (this.teams.has(id)) return this.teams.get(id) ?? null
    const project = this.get(id)
    if (!project) return null
    const team = await readTeam(project.path)
    this.teams.set(id, team)
    return team
  }

  async roleFor(
    id: string,
    userId: string,
    isAdmin: boolean
  ): Promise<ProjectRole> {
    return roleForTeam(await this.getTeam(id), userId, isAdmin)
  }

  async canViewProject(
    id: string,
    userId: string,
    isAdmin: boolean
  ): Promise<boolean> {
    return canView(await this.getTeam(id), userId, isAdmin)
  }

  async listFor(
    userId: string,
    isAdmin: boolean
  ): Promise<Array<{ project: IndexedProject; role: ProjectRole }>> {
    const result: Array<{ project: IndexedProject; role: ProjectRole }> = []
    for (const project of this.list()) {
      const team = await this.getTeam(project.id)
      if (!canView(team, userId, isAdmin)) continue
      result.push({
        project,
        role: roleForTeam(team, userId, isAdmin)
      })
    }
    return result
  }

  toServerProject(project: IndexedProject, role: ProjectRole): ServerProject {
    return {
      id: project.id,
      name: project.name,
      updatedAt: project.updatedAt,
      role,
      canvasCount: project.meta.canvases.length,
      ...(project.coverVersion ? { cover: project.coverVersion } : {})
    }
  }

  async readCover(id: string): Promise<Buffer | null> {
    const project = this.get(id)
    if (!project || !project.meta.cover) return null
    try {
      return await fs.readFile(join(project.path, COVER_FILE))
    } catch {
      return null
    }
  }

  async coverCandidates(id: string): Promise<ProjectCoverCandidateInfo[]> {
    const project = this.get(id)
    if (!project) throw new ProjectError('not_found')
    const seen = new Set<string>()
    const candidates: ProjectCoverCandidateInfo[] = []

    for (const canvasEntry of project.meta.canvases) {
      if (candidates.length >= 60) break
      let canvas: unknown
      try {
        canvas = await readJson(resolve(project.path, canvasEntry.file))
      } catch {
        continue
      }
      const nodes = (canvas as { nodes?: unknown }).nodes
      if (!Array.isArray(nodes)) continue

      for (const rawNode of nodes) {
        if (candidates.length >= 60) break
        const node = rawNode as {
          type?: string
          data?: {
            kind?: string
            title?: string
            outputs?: Array<{
              kind?: string
              path?: string
              scope?: string
            }>
          }
        }
        if (node.type !== 'cine' || node.data?.kind !== 'image') continue
        for (const output of node.data.outputs ?? []) {
          if (candidates.length >= 60) break
          if (output.kind !== 'image' || output.scope === 'global') continue
          if (typeof output.path !== 'string' || !output.path) continue
          const relativePath = output.path.replace(/\\/g, '/')
          if (seen.has(relativePath)) continue
          seen.add(relativePath)
          candidates.push({
            path: relativePath,
            title: node.data.title?.trim() || `${canvasEntry.name} 图片`,
            canvasId: canvasEntry.id,
            canvasName: canvasEntry.name
          })
        }
      }
    }

    return candidates
  }

  async setCover(id: string, bytes: Buffer): Promise<string> {
    const project = this.get(id)
    if (!project) throw new ProjectError('not_found')
    const target = join(project.path, COVER_FILE)
    const temp = `${target}.tmp`
    await fs.writeFile(temp, bytes)
    await fs.rename(temp, target)
    project.meta.cover = COVER_FILE
    await writeJsonAtomic(join(project.path, 'project.json'), project.meta)
    project.coverVersion = await readCoverVersion(project.path)
    return project.coverVersion ?? ''
  }

  async removeCover(id: string): Promise<void> {
    const project = this.get(id)
    if (!project) throw new ProjectError('not_found')
    await fs.rm(join(project.path, COVER_FILE), { force: true })
    if (project.meta.cover) {
      delete project.meta.cover
      await writeJsonAtomic(join(project.path, 'project.json'), project.meta)
    }
    project.coverVersion = undefined
  }

  async snapshot(
    id: string,
    canvasId?: string,
    role: ProjectRole = 'viewer'
  ): Promise<ProjectSnapshotPayload | null> {
    const project = this.get(id)
    if (!project) return null

    const entry = canvasId
      ? project.meta.canvases.find((item) => item.id === canvasId)
      : (project.meta.canvases.find(
          (item) => item.id === project.meta.activeCanvasId
        ) ?? project.meta.canvases[0])
    if (!entry) return null

    // 实时 ops 已应用到缓存时优先返回缓存（尚未落盘的内容也对新打开者可见）
    const cached = this.canvasCache.get(`${id}:${entry.id}`)
    if (cached) {
      return {
        project: this.toServerProject(project, role),
        meta: project.meta,
        canvas: cached,
        canvasHash: sha1(JSON.stringify(cached, null, 2))
      }
    }

    const file = join(project.path, entry.file)
    const text = await fs.readFile(file, 'utf8')
    const canvasHash = sha1(text)
    const canvas = canvasDataSchema.parse(JSON.parse(text))

    return {
      project: this.toServerProject(project, role),
      meta: project.meta,
      canvas,
      canvasHash
    }
  }

  private readonly writeQueues = new Map<string, Promise<unknown>>()

  /** 同项目写操作串行执行，避免并发读改写互相覆盖。 */
  private enqueueWrite<T>(id: string, task: () => Promise<T>): Promise<T> {
    const previous = this.writeQueues.get(id) ?? Promise.resolve()
    const next = previous.then(task, task)
    this.writeQueues.set(id, next.catch(() => undefined))
    return next
  }

  async saveCanvas(
    id: string,
    canvas: CanvasData,
    baseHash: string | undefined,
    userId: string,
    isAdmin: boolean
  ): Promise<{ hash: string }> {
    return this.enqueueWrite(id, () =>
      this.saveCanvasNow(id, canvas, baseHash, userId, isAdmin)
    )
  }

  private async saveCanvasNow(
    id: string,
    canvas: CanvasData,
    baseHash: string | undefined,
    userId: string,
    isAdmin: boolean
  ): Promise<{ hash: string }> {
    const project = this.get(id)
    if (!project) throw new ProjectError('not_found')

    const role = await this.roleFor(id, userId, isAdmin)
    if (!canEdit(role)) throw new ProjectError('forbidden')

    const entry = project.meta.canvases.find((item) => item.id === canvas.id)
    if (!entry) throw new ProjectError('canvas_mismatch')

    const validated = canvasDataSchema.parse(canvas)
    const file = join(project.path, entry.file)
    const text = JSON.stringify(validated, null, 2)
    const hash = sha1(text)
    const cacheKey = `${id}:${entry.id}`
    const cached = this.canvasCache.get(cacheKey)
    const diskHash = cached
      ? sha1(JSON.stringify(cached, null, 2))
      : await readDiskHash(file)

    // 防写空保护：远端当前画布还有节点、且本次保存会清空全部节点时拒绝，
    // 避免某个窗口在画布加载失败/切换瞬间把空状态当保存内容覆盖（合法删空需先经 ops 移除）。
    if (validated.nodes.length === 0) {
      const current =
        cached ??
        canvasDataSchema.parse(
          JSON.parse(await fs.readFile(file, 'utf8')) as unknown
        )
      if (current.nodes.length > 0) throw new ProjectError('conflict')
    }

    if (baseHash !== undefined && diskHash !== baseHash) {
      throw new ProjectError('conflict')
    }

    // 保存已落盘的最新内容，待落盘的 ops 持久化定时器就此作废（内容以本次保存为准）
    const pendingTimer = this.canvasPersistTimers.get(cacheKey)
    if (pendingTimer) {
      clearTimeout(pendingTimer)
      this.canvasPersistTimers.delete(cacheKey)
    }
    this.canvasCache.set(cacheKey, validated)

    if (diskHash === hash) return { hash }

    await fs.writeFile(file, text, 'utf8')
    project.meta.updatedAt = new Date().toISOString()
    project.meta.rev = (project.meta.rev ?? 0) + 1
    project.updatedAt = project.meta.updatedAt
    await writeJsonAtomic(join(project.path, 'project.json'), project.meta)

    return { hash }
  }

  /**
   * 实时 ops 同步应用到存储画布（服务端成为真相源）：
   * 写队列内修改内存缓存，防抖 500ms 原子落盘；快照优先读缓存。
   */
  async applyOps(
    id: string,
    canvasId: string,
    ops: unknown[],
    userId: string,
    isAdmin: boolean
  ): Promise<void> {
    return this.enqueueWrite(id, async () => {
      const project = this.get(id)
      if (!project) throw new ProjectError('not_found')
      const role = await this.roleFor(id, userId, isAdmin)
      if (!canEdit(role)) throw new ProjectError('forbidden')
      const entry = project.meta.canvases.find((item) => item.id === canvasId)
      if (!entry) throw new ProjectError('not_found')

      const key = `${id}:${canvasId}`
      let canvas = this.canvasCache.get(key)
      if (!canvas) {
        canvas = canvasDataSchema.parse(
          JSON.parse(
            await fs.readFile(join(project.path, entry.file), 'utf8')
          ) as unknown
        )
        this.canvasCache.set(key, canvas)
      }
      let changed = false
      for (const op of ops) {
        if (!isPlainRecord(op)) continue
        const next = applyOpToCanvas(canvas, op)
        if (next !== canvas) {
          canvas = next
          changed = true
        }
      }
      if (!changed) return
      this.canvasCache.set(key, canvas)
      this.scheduleCanvasPersist(project, entry)
    })
  }

  private scheduleCanvasPersist(
    project: IndexedProject,
    entry: { id: string; file: string }
  ): void {
    const key = `${project.id}:${entry.id}`
    const existing = this.canvasPersistTimers.get(key)
    if (existing) clearTimeout(existing)
    const timer = setTimeout(() => {
      this.canvasPersistTimers.delete(key)
      void this.enqueueWrite(project.id, async () => {
        const latest = this.canvasCache.get(key)
        if (!latest) return
        try {
          await fs.writeFile(
            join(project.path, entry.file),
            JSON.stringify(latest, null, 2),
            'utf8'
          )
          project.meta.updatedAt = new Date().toISOString()
          project.meta.rev = (project.meta.rev ?? 0) + 1
          project.updatedAt = project.meta.updatedAt
          await writeJsonAtomic(
            join(project.path, 'project.json'),
            project.meta
          )
        } catch (error) {
          console.warn('[server] canvas ops persist failed', error)
        }
      })
    }, 500)
    timer.unref?.()
    this.canvasPersistTimers.set(key, timer)
  }

  /** 回滚/恢复等直写文件后使对应项目缓存失效（下一次读盘）。 */
  invalidateCanvasCache(projectId: string): void {
    for (const key of [...this.canvasCache.keys()]) {
      if (key.startsWith(`${projectId}:`)) this.canvasCache.delete(key)
    }
    for (const [key, timer] of this.canvasPersistTimers) {
      if (key.startsWith(`${projectId}:`)) {
        clearTimeout(timer)
        this.canvasPersistTimers.delete(key)
      }
    }
  }

  /** 新建画布（空白画布；不改变项目激活画布，创建者经返回值切换）。 */
  async createCanvas(
    id: string,
    name: string | undefined,
    userId: string,
    isAdmin: boolean
  ): Promise<ProjectSnapshotPayload> {
    return this.enqueueWrite(id, async () => {
      const project = this.get(id)
      if (!project) throw new ProjectError('not_found')
      const role = await this.roleFor(id, userId, isAdmin)
      if (!canEdit(role)) throw new ProjectError('forbidden')

      let canvasId = randomUUID().slice(0, 8)
      while (project.meta.canvases.some((entry) => entry.id === canvasId)) {
        canvasId = randomUUID().slice(0, 8)
      }
      const canvasName =
        name?.trim().slice(0, 120) || `Canvas ${project.meta.canvases.length + 1}`
      const file = `canvases/canvas-${canvasId}.json`
      const canvas: CanvasData = {
        schemaVersion: 1,
        id: canvasId,
        name: canvasName,
        viewport: { x: 0, y: 0, zoom: 1 },
        nodes: [],
        edges: []
      }
      project.meta.canvases.push({ id: canvasId, name: canvasName, file })
      // 不改项目级 activeCanvasId：协作下每人停留在自己的画布，仅创建者通过返回值切换
      project.meta.updatedAt = new Date().toISOString()
      project.meta.rev = (project.meta.rev ?? 0) + 1
      project.updatedAt = project.meta.updatedAt

      await fs.mkdir(join(project.path, 'canvases'), { recursive: true })
      await writeJsonAtomic(join(project.path, file), canvas)
      await writeJsonAtomic(
        join(project.path, 'project.json'),
        project.meta
      )
      this.canvasCache.set(`${id}:${canvasId}`, canvas)
      const snap = await this.snapshot(id, canvasId, role)
      if (!snap) throw new ProjectError('not_found')
      return snap
    })
  }

  async renameCanvas(
    id: string,
    canvasId: string,
    name: string,
    userId: string,
    isAdmin: boolean
  ): Promise<ProjectMeta> {
    return this.enqueueWrite(id, async () => {
      const project = this.get(id)
      if (!project) throw new ProjectError('not_found')
      const role = await this.roleFor(id, userId, isAdmin)
      if (!canEdit(role)) throw new ProjectError('forbidden')
      const entry = project.meta.canvases.find((item) => item.id === canvasId)
      if (!entry) throw new ProjectError('not_found')

      entry.name = name.trim().slice(0, 120) || entry.name
      project.meta.updatedAt = new Date().toISOString()
      project.meta.rev = (project.meta.rev ?? 0) + 1
      project.updatedAt = project.meta.updatedAt

      const file = join(project.path, entry.file)
      const cacheKey = `${id}:${canvasId}`
      const canvas =
        this.canvasCache.get(cacheKey) ??
        canvasDataSchema.parse(
          JSON.parse(await fs.readFile(file, 'utf8')) as unknown
        )
      canvas.name = entry.name
      this.canvasCache.set(cacheKey, canvas)
      await writeJsonAtomic(file, canvas)
      await writeJsonAtomic(join(project.path, 'project.json'), project.meta)
      return project.meta
    })
  }

  async deleteCanvas(
    id: string,
    canvasId: string,
    userId: string,
    isAdmin: boolean
  ): Promise<ProjectSnapshotPayload> {
    return this.enqueueWrite(id, async () => {
      const project = this.get(id)
      if (!project) throw new ProjectError('not_found')
      const role = await this.roleFor(id, userId, isAdmin)
      if (!canEdit(role)) throw new ProjectError('forbidden')
      if (project.meta.canvases.length <= 1) {
        throw new ProjectError('conflict')
      }
      const entry = project.meta.canvases.find((item) => item.id === canvasId)
      if (!entry) throw new ProjectError('not_found')

      project.meta.canvases = project.meta.canvases.filter(
        (item) => item.id !== canvasId
      )
      if (project.meta.activeCanvasId === canvasId) {
        project.meta.activeCanvasId = project.meta.canvases[0].id
      }
      project.meta.updatedAt = new Date().toISOString()
      project.meta.rev = (project.meta.rev ?? 0) + 1
      project.updatedAt = project.meta.updatedAt

      this.canvasCache.delete(`${id}:${canvasId}`)
      const pendingTimer = this.canvasPersistTimers.get(`${id}:${canvasId}`)
      if (pendingTimer) {
        clearTimeout(pendingTimer)
        this.canvasPersistTimers.delete(`${id}:${canvasId}`)
      }
      await fs.rm(join(project.path, entry.file), { force: true })
      await writeJsonAtomic(join(project.path, 'project.json'), project.meta)
      const snap = await this.snapshot(
        id,
        project.meta.activeCanvasId,
        role
      )
      if (!snap) throw new ProjectError('not_found')
      return snap
    })
  }

  async createProject(
    name: string,
    ownerId: string,
    visibility: Visibility = 'team'
  ): Promise<IndexedProject> {
    const trimmed = sanitizeName(name)
    const dirName = `${trimmed}${PROJECT_EXT}`
    const path = join(this.root, dirName)
    try {
      await fs.access(path)
      throw new ProjectError('exists')
    } catch (error) {
      if (error instanceof ProjectError) throw error
    }

    await fs.mkdir(join(path, 'canvases'), { recursive: true })
    const now = new Date().toISOString()
    const id = `project_${randomUUID().slice(0, 8)}`
    const canvas: CanvasData = {
      schemaVersion: 1,
      id: 'canvas_1',
      name: 'Canvas 1',
      viewport: { x: 0, y: 0, zoom: 1 },
      nodes: [],
      edges: []
    }
    const meta: ProjectMeta = {
      schemaVersion: 1,
      id,
      name: trimmed,
      createdAt: now,
      updatedAt: now,
      canvases: [{ id: 'canvas_1', name: 'Canvas 1', file: 'canvases/canvas_1.json' }],
      activeCanvasId: 'canvas_1',
      rev: 1
    }
    await writeJsonAtomic(join(path, 'project.json'), meta)
    await writeJsonAtomic(join(path, 'canvases', 'canvas_1.json'), canvas)
    const team = defaultTeam(ownerId, visibility)
    await writeTeam(path, team)

    const project: IndexedProject = {
      id,
      name: trimmed,
      path,
      meta,
      updatedAt: now
    }
    this.projects.set(id, project)
    this.teams.set(id, team)
    return project
  }

  /** 导出项目结构（画布与时间线/导演台/拉片文档），不含媒体资产。 */
  async exportTemplate(id: string): Promise<ImportProjectBundle> {
    const project = this.get(id)
    if (!project) throw new ProjectError('not_found')

    const canvases: ImportCanvasFile[] = []
    for (const entry of project.meta.canvases) {
      const file = join(project.path, entry.file)
      canvases.push({
        file: entry.file,
        data: canvasDataSchema.parse(await readJson(file))
      })
    }

    const readDocs = async (
      dir: 'timelines' | 'stages' | 'study'
    ): Promise<ImportDocFile[]> => {
      let names: string[] = []
      try {
        names = await fs.readdir(join(project.path, dir))
      } catch {
        return []
      }
      const docs: ImportDocFile[] = []
      for (const name of names) {
        if (!name.endsWith('.json')) continue
        const docId = name.slice(0, -'.json'.length)
        if (!/^[A-Za-z0-9_-]{1,120}$/.test(docId)) continue
        try {
          docs.push({
            id: docId,
            data: await readJson(join(project.path, dir, name))
          })
        } catch {
          // 跳过损坏的文档，模板仍可创建
        }
      }
      return docs
    }

    let cover: string | undefined
    try {
      cover = (await fs.readFile(join(project.path, COVER_FILE))).toString(
        'base64'
      )
    } catch {
      // 没有封面时保持可选字段缺省。
    }

    return {
      meta: project.meta,
      canvases,
      timelines: await readDocs('timelines'),
      stages: await readDocs('stages'),
      studies: await readDocs('study'),
      ...(cover ? { cover } : {})
    }
  }

  async importProject(
    bundle: ImportProjectBundle,
    ownerId: string
  ): Promise<IndexedProject> {    if (!bundle || !Array.isArray(bundle.canvases) || bundle.canvases.length === 0) {
      throw new ProjectError('invalid_bundle')
    }
    let meta: ProjectMeta
    try {
      meta = projectMetaSchema.parse(bundle.meta)
    } catch {
      throw new ProjectError('invalid_bundle')
    }
    if (meta.canvases.length === 0) throw new ProjectError('invalid_bundle')
    const cover = decodeCover(bundle.cover)
    if (!cover) delete meta.cover

    const baseName = sanitizeName(meta.name)
    let path = join(this.root, `${baseName}${PROJECT_EXT}`)
    let suffix = 2
    while (true) {
      try {
        await fs.access(path)
        path = join(this.root, `${baseName} (${suffix++})${PROJECT_EXT}`)
      } catch {
        break
      }
    }

    try {
      await fs.mkdir(join(path, 'canvases'), { recursive: true })
      await fs.mkdir(join(path, 'timelines'), { recursive: true })
      await fs.mkdir(join(path, 'stages'), { recursive: true })
      await fs.mkdir(join(path, 'study'), { recursive: true })
      await fs.mkdir(join(path, 'assets'), { recursive: true })

      const id = `project_${randomUUID().slice(0, 8)}`
      const now = new Date().toISOString()
      const nextMeta: ProjectMeta = {
        ...meta,
        id,
        name: baseName,
        createdAt: now,
        updatedAt: now,
        rev: 1
      }

      for (const entry of nextMeta.canvases) {
        const source = bundle.canvases.find((item) => item.file === entry.file)
        if (!source) continue
        const target = resolve(path, entry.file)
        if (!isInside(path, target)) throw new ProjectError('invalid_bundle')
        await fs.mkdir(dirname(target), { recursive: true })
        await writeJsonAtomic(target, canvasDataSchema.parse(source.data))
      }

      const writeDocs = async (
        dir: 'timelines' | 'stages' | 'study',
        docs?: ImportDocFile[]
      ): Promise<void> => {
        for (const doc of docs ?? []) {
          if (!/^[A-Za-z0-9_-]{1,120}$/.test(doc.id)) continue
          await writeJsonAtomic(join(path, dir, `${doc.id}.json`), doc.data)
        }
      }
      await writeDocs('timelines', bundle.timelines)
      await writeDocs('stages', bundle.stages)
      await writeDocs('study', bundle.studies)

      const assetsRoot = join(path, 'assets')
      let assetBytes = 0
      for (const asset of bundle.assets ?? []) {
        if (
          !asset ||
          typeof asset.path !== 'string' ||
          typeof asset.data !== 'string'
        ) {
          throw new ProjectError('invalid_bundle')
        }
        const relativePath = asset.path.replace(/\\/g, '/')
        if (
          relativePath.startsWith('/') ||
          relativePath.split('/').some((part) => part === '' || part === '..')
        ) {
          throw new ProjectError('invalid_bundle')
        }
        const target = resolve(assetsRoot, relativePath)
        if (!isInside(assetsRoot, target)) {
          throw new ProjectError('invalid_bundle')
        }
        const bytes = Buffer.from(asset.data, 'base64')
        assetBytes += bytes.length
        if (
          bytes.length === 0 ||
          bytes.length > 20 * 1024 * 1024 ||
          assetBytes > 80 * 1024 * 1024
        ) {
          throw new ProjectError('invalid_bundle')
        }
        await fs.mkdir(dirname(target), { recursive: true })
        await fs.writeFile(target, bytes)
      }

      if (cover) nextMeta.cover = COVER_FILE
      await writeJsonAtomic(join(path, 'project.json'), nextMeta)
      if (cover) {
        await fs.writeFile(join(path, COVER_FILE), cover)
      }
      const team = defaultTeam(ownerId, 'team')
      await writeTeam(path, team)

      const project: IndexedProject = {
        id,
        name: baseName,
        path,
        meta: nextMeta,
        updatedAt: now,
        coverVersion: cover ? await readCoverVersion(path) : undefined
      }
      this.projects.set(id, project)
      this.teams.set(id, team)
      return project
    } catch (error) {
      await fs.rm(path, { recursive: true, force: true }).catch(() => undefined)
      if (error instanceof ProjectError) throw error
      throw new ProjectError('invalid_bundle')
    }
  }

  async deleteProject(    id: string,
    userId: string,
    isAdmin: boolean
  ): Promise<void> {
    const project = this.get(id)
    if (!project) throw new ProjectError('not_found')
    const role = await this.roleFor(id, userId, isAdmin)
    if (role !== 'owner') throw new ProjectError('forbidden')

    await fs.mkdir(this.trashRoot, { recursive: true })
    const target = join(this.trashRoot, `${id}-${Date.now()}`)
    await fs.rename(project.path, target)
    this.projects.delete(id)
    this.teams.delete(id)
    this.invalidateCanvasCache(id)
  }

  /** 回收站条目：entry 为 trash 目录名，恢复时原样传回。 */
  async listTrash(): Promise<TrashEntry[]> {
    let entries: string[] = []
    try {
      entries = await fs.readdir(this.trashRoot)
    } catch {
      return []
    }
    const items: TrashEntry[] = []
    for (const entry of entries) {
      const dir = join(this.trashRoot, entry)
      try {
        const stat = await fs.stat(dir)
        if (!stat.isDirectory()) continue
        const dash = entry.lastIndexOf('-')
        const suffix = dash > 0 ? entry.slice(dash + 1) : ''
        const deletedAt = /^\d+$/.test(suffix) ? Number(suffix) : stat.mtimeMs
        const projectId = dash > 0 ? entry.slice(0, dash) : entry
        let name = projectId
        try {
          const meta = projectMetaSchema.parse(
            await readJson(join(dir, 'project.json'))
          )
          name = meta.name
        } catch {
          // 元信息损坏时用目录名中的项目 ID 兜底展示
        }
        items.push({ entry, projectId, name, deletedAt })
      } catch {
        // 跳过不可读条目
      }
    }
    return items.sort((a, b) => b.deletedAt - a.deletedAt)
  }

  /** 从回收站恢复项目到项目根并重新注册索引。 */
  async restoreTrash(entry: string): Promise<IndexedProject> {
    if (
      !entry ||
      entry.includes('/') ||
      entry.includes('\\') ||
      entry === '.' ||
      entry === '..'
    ) {
      throw new ProjectError('invalid_bundle')
    }
    const source = join(this.trashRoot, entry)
    if (!isInside(this.trashRoot, source)) throw new ProjectError('invalid_bundle')
    let meta: ReturnType<typeof projectMetaSchema.parse>
    try {
      meta = projectMetaSchema.parse(
        await readJson(join(source, 'project.json'))
      )
    } catch {
      throw new ProjectError('not_found')
    }
    const target = join(this.root, `${meta.id}${PROJECT_EXT}`)
    try {
      await fs.access(target)
      throw new ProjectError('exists')
    } catch (error) {
      if (error instanceof ProjectError) throw error
    }
    await fs.mkdir(this.root, { recursive: true })
    await fs.rename(source, target)
    await this.scan()
    const restored = this.get(meta.id)
    if (!restored) throw new ProjectError('not_found')
    return restored
  }

  /** 彻底删除回收站条目（不可恢复）。校验与 restoreTrash 同口径。 */
  async purgeTrash(entry: string): Promise<string> {
    if (
      !entry ||
      entry.includes('/') ||
      entry.includes('\\') ||
      entry === '.' ||
      entry === '..'
    ) {
      throw new ProjectError('invalid_bundle')
    }
    const source = join(this.trashRoot, entry)
    if (!isInside(this.trashRoot, source) || source === resolve(this.trashRoot)) {
      throw new ProjectError('invalid_bundle')
    }
    let stat: Awaited<ReturnType<typeof fs.stat>>
    try {
      stat = await fs.stat(source)
    } catch {
      throw new ProjectError('not_found')
    }
    if (!stat.isDirectory()) throw new ProjectError('not_found')
    const dash = entry.lastIndexOf('-')
    const suffix = dash > 0 ? entry.slice(dash + 1) : ''
    const projectId =
      dash > 0 && /^\d+$/.test(suffix) ? entry.slice(0, dash) : entry
    await fs.rm(source, { recursive: true, force: true })
    return projectId
  }

  async renameProject(
    id: string,
    name: string,
    userId: string,
    isAdmin: boolean
  ): Promise<IndexedProject> {
    const project = this.get(id)
    if (!project) throw new ProjectError('not_found')
    const role = await this.roleFor(id, userId, isAdmin)
    if (role !== 'owner') throw new ProjectError('forbidden')
    const trimmed = name.trim().slice(0, 120)
    if (!trimmed) throw new ProjectError('invalid_name')
    const meta = {
      ...project.meta,
      name: trimmed,
      updatedAt: new Date().toISOString()
    }
    await writeJsonAtomic(join(project.path, 'project.json'), meta)
    project.meta = meta
    project.name = meta.name
    project.updatedAt = meta.updatedAt
    return project
  }

  async setTeam(
    id: string,
    team: ProjectTeam,
    userId: string,
    isAdmin: boolean
  ): Promise<ProjectTeam> {
    const project = this.get(id)
    if (!project) throw new ProjectError('not_found')
    const current = await this.getTeam(id)
    if (!current) throw new ProjectError('invalid_input')
    const role = roleForTeam(current, userId, isAdmin)
    if (!canManageTeam(role)) throw new ProjectError('forbidden')

    if (team.ownerId !== current.ownerId) {
      throw new ProjectError('invalid_input')
    }

    const previousRoles = new Map(
      current.members.map((member) => [member.userId, member.role])
    )
    const nextMembers = new Map<string, TeamRole>()
    for (const member of team.members) {
      if (!member || typeof member.userId !== 'string') {
        throw new ProjectError('invalid_input')
      }
      if (member.userId === current.ownerId || member.role === 'owner') {
        throw new ProjectError('invalid_input')
      }
      nextMembers.set(member.userId, member.role)
    }

    for (const [memberId, nextRole] of nextMembers) {
      const previousRole = previousRoles.get(memberId)
      if (previousRole === nextRole) continue
      if (!canAssignManager(role)) {
        if (previousRole === 'manager' || nextRole === 'manager') {
          throw new ProjectError('forbidden')
        }
        if (memberId === userId) throw new ProjectError('forbidden')
      }
    }
    for (const [memberId, previousRole] of previousRoles) {
      if (nextMembers.has(memberId)) continue
      if (!canAssignManager(role)) {
        if (previousRole === 'manager') throw new ProjectError('forbidden')
        if (memberId === userId) throw new ProjectError('forbidden')
      }
    }

    const normalized: ProjectTeam = {
      ...team,
      visibility: team.visibility === 'team' ? 'team' : 'private',
      editPolicy: 'members',
      members: [...nextMembers.entries()].map(([memberId, memberRole]) => ({
        userId: memberId,
        role: memberRole
      }))
    }
    await writeTeam(project.path, normalized)
    const saved = { ...normalized, updatedAt: new Date().toISOString() }
    this.teams.set(id, saved)
    return saved
  }

  async transferProject(
    id: string,
    targetUserId: string,
    previousOwnerRole: 'editor' | 'manager',
    userId: string,
    isAdmin: boolean
  ): Promise<ProjectTeam> {
    const project = this.get(id)
    if (!project) throw new ProjectError('not_found')
    const current = await this.getTeam(id)
    if (!current) throw new ProjectError('invalid_input')
    const role = roleForTeam(current, userId, isAdmin)
    if (role !== 'owner') throw new ProjectError('forbidden')
    if (!targetUserId || targetUserId === current.ownerId) {
      throw new ProjectError('invalid_input')
    }

    const members = [
      ...current.members.filter(
        (member) =>
          member.userId !== targetUserId && member.userId !== current.ownerId
      ),
      { userId: current.ownerId, role: previousOwnerRole }
    ]
    const next: ProjectTeam = {
      ...current,
      ownerId: targetUserId,
      editPolicy: 'members',
      members,
      updatedAt: new Date().toISOString()
    }
    await writeTeam(project.path, next)
    const saved = { ...next, updatedAt: new Date().toISOString() }
    this.teams.set(id, saved)
    return saved
  }

  async saveDoc(
    id: string,
    kind: ProjectDocKind,
    docId: string,
    data: unknown,
    userId: string,
    isAdmin: boolean
  ): Promise<void> {
    return this.enqueueWrite(id, () =>
      this.saveDocNow(id, kind, docId, data, userId, isAdmin)
    )
  }

  private async saveDocNow(
    id: string,
    kind: ProjectDocKind,
    docId: string,
    data: unknown,
    userId: string,
    isAdmin: boolean
  ): Promise<void> {
    const project = this.get(id)
    if (!project) throw new ProjectError('not_found')
    const role = await this.roleFor(id, userId, isAdmin)
    if (!canEdit(role)) throw new ProjectError('forbidden')

    const file = this.docFile(project.path, kind, docId)
    if (!file) throw new ProjectError('invalid_bundle')
    await fs.mkdir(dirname(file), { recursive: true })
    await writeJsonAtomic(file, data)
    project.meta.updatedAt = new Date().toISOString()
    project.meta.rev = (project.meta.rev ?? 0) + 1
    project.updatedAt = project.meta.updatedAt
    await writeJsonAtomic(join(project.path, 'project.json'), project.meta)
  }

  async loadDoc(
    id: string,
    kind: ProjectDocKind,
    docId: string
  ): Promise<unknown | null> {
    const project = this.get(id)
    if (!project) throw new ProjectError('not_found')
    const file = this.docFile(project.path, kind, docId)
    if (!file) throw new ProjectError('invalid_bundle')
    try {
      return JSON.parse(await fs.readFile(file, 'utf8')) as unknown
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null
      throw error
    }
  }

  /** 删除文档文件；项目或文件不存在、docId 不合法时返回 false。 */
  async deleteDoc(
    id: string,
    kind: ProjectDocKind,
    docId: string
  ): Promise<boolean> {
    return this.enqueueWrite(id, async () => {
      const project = this.get(id)
      if (!project) return false
      const file = this.docFile(project.path, kind, docId)
      if (!file) return false
      try {
        await fs.unlink(file)
        return true
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false
        throw error
      }
    })
  }

  private docFile(
    root: string,
    kind: ProjectDocKind,
    docId: string
  ): string | null {
    if (!/^[A-Za-z0-9_-]{1,120}$/.test(docId)) return null
    const target = resolve(root, kind, `${docId}.json`)
    return isInside(root, target) ? target : null
  }

  async reload(id: string): Promise<void> {
    const project = this.get(id)
    if (!project) return
    const meta = projectMetaSchema.parse(
      await readJson(join(project.path, 'project.json'))
    )
    this.projects.set(id, {
      ...project,
      name: meta.name,
      meta,
      updatedAt: meta.updatedAt
    })
  }

  async assetRefCounts(): Promise<Map<string, number>> {
    const counts = new Map<string, number>()
    for (const project of this.projects.values()) {
      for (const entry of project.meta.canvases) {
        try {
          const raw = JSON.parse(
            await fs.readFile(join(project.path, entry.file), 'utf8')
          ) as {
            nodes?: Array<{
              data?: { outputs?: Array<{ teamAssetId?: unknown }> }
            }>
          }
          for (const node of raw.nodes ?? []) {
            for (const output of node.data?.outputs ?? []) {
              if (typeof output.teamAssetId === 'string') {
                counts.set(
                  output.teamAssetId,
                  (counts.get(output.teamAssetId) ?? 0) + 1
                )
              }
            }
          }
        } catch {
          // 损坏画布跳过，不影响其他项目引用统计。
        }
      }
    }
    return counts
  }

  async resolveAsset(
    id: string,
    relativePath: string
  ): Promise<string | null> {
    const project = this.get(id)
    if (!project) return null

    const root = resolve(project.path)
    const target = resolve(root, relativePath)
    if (!isInside(root, target)) return null

    try {
      const realRoot = await fs.realpath(root)
      const realTarget = await fs.realpath(target)
      if (!isInside(realRoot, realTarget)) return null
      return realTarget
    } catch {
      return null
    }
  }

  /** 递归列出项目 assets/ 下的文件（posix 相对路径，如 assets/vid/a.mp4），上限 10000 条。 */
  async assetManifest(id: string): Promise<string[]> {
    const project = this.get(id)
    if (!project) return []
    const results: string[] = []

    const readEntries = async (dir: string) => {
      try {
        return await fs.readdir(dir, { withFileTypes: true })
      } catch {
        return null
      }
    }

    const walk = async (dir: string, relativeDir: string): Promise<void> => {
      const entries = await readEntries(dir)
      if (!entries) return
      entries.sort((a, b) => a.name.localeCompare(b.name))
      for (const entry of entries) {
        if (results.length >= 10000) return
        const childRelative = relativeDir
          ? `${relativeDir}/${entry.name}`
          : entry.name
        if (entry.isDirectory()) {
          await walk(join(dir, entry.name), childRelative)
        } else if (entry.isFile()) {
          // 上传临时文件不计入清单
          if (
            entry.name.startsWith('.upload-') &&
            entry.name.endsWith('.tmp')
          ) {
            continue
          }
          results.push(`assets/${childRelative}`)
        }
      }
    }

    await walk(join(project.path, 'assets'), '')
    results.sort()
    return results.slice(0, 10000)
  }
}
