import { app, nativeImage } from 'electron'
import { promises as fs } from 'node:fs'
import { AppError } from '@shared/errors'
import { translate } from '../i18n'
import { basename, dirname, join, resolve, sep } from 'node:path'
import { createHash, randomUUID } from 'node:crypto'
import {
  canvasDataSchema,
  projectMetaSchema,
  type CanvasData,
  type ProjectMeta,
  type ProjectSnapshot,
  type RecentProject,
  type SaveCanvasResult
} from '@shared/project-schema'
import {
  buildTemplateCanvas,
  type ProjectTemplateId
} from '@shared/project-templates'
import {
  localAnnotationsFileSchema,
  type LocalAnnotationsFile
} from '@shared/annotation-schema'
import { getPreferences } from '../settings/preferences'
import { readWorkflow } from '../library/workflows'
import { instantiateWorkflow } from '../workflows/instantiate'
import type { ProjectCoverCandidate } from '@shared/ipc-contract'

const PROJECT_EXT = '.cinelab'

let currentProjectRoot: string | null = null

export function setCurrentProjectRoot(path: string | null): void {
  currentProjectRoot = path
}

export function getCurrentProjectRoot(): string | null {
  return currentProjectRoot
}

export async function defaultProjectsDir(): Promise<string> {
  const preferences = await getPreferences()
  const custom = preferences.project.defaultDir.trim()
  return custom ? resolve(custom) : join(app.getPath('documents'), 'CineLab')
}

function recentFile(): string {
  return join(app.getPath('userData'), 'recent-projects.json')
}

async function readJson(file: string): Promise<unknown> {
  const text = await fs.readFile(file, 'utf8')
  return JSON.parse(text) as unknown
}

const LEGACY_ELEMENT_REPLACE_NOTICE =
  '旧元素替换节点已移除，请用元素编辑重新提交'

/**
 * 旧版「元素替换」操作已删除。加载时移除对应 video-op 节点和连线，
 * 保留它生成的结果节点，避免画布内容丢失。
 */
export function migrateLegacyCanvas(raw: unknown): {
  value: unknown
  notices: string[]
} {
  if (!raw || typeof raw !== 'object') return { value: raw, notices: [] }
  const record = raw as Record<string, unknown>
  if (!Array.isArray(record.nodes)) return { value: raw, notices: [] }

  const removedIds = new Set<string>()
  const nodes = record.nodes.filter((node) => {
    if (!node || typeof node !== 'object') return true
    const entry = node as Record<string, unknown>
    if (entry.type !== 'video-op') return true
    const data = entry.data
    if (!data || typeof data !== 'object') return true
    if ((data as { operation?: unknown }).operation !== 'element-replace') {
      return true
    }
    if (typeof entry.id === 'string') removedIds.add(entry.id)
    return false
  })

  if (removedIds.size === 0) return { value: raw, notices: [] }

  const edges = Array.isArray(record.edges)
    ? record.edges.filter((edge) => {
        if (!edge || typeof edge !== 'object') return true
        const entry = edge as Record<string, unknown>
        return (
          !removedIds.has(String(entry.source)) &&
          !removedIds.has(String(entry.target))
        )
      })
    : record.edges

  return {
    value: { ...record, nodes, edges },
    notices: [LEGACY_ELEMENT_REPLACE_NOTICE]
  }
}

async function readCanvasData(
  projectPath: string,
  file: string
): Promise<{ canvas: CanvasData; notices: string[]; hash: string }> {
  const target = join(projectPath, file)
  const text = await fs.readFile(target, 'utf8')
  const hash = createHash('sha1').update(text).digest('hex')
  const migrated = migrateLegacyCanvas(JSON.parse(text) as unknown)
  return {
    canvas: canvasDataSchema.parse(migrated.value),
    notices: migrated.notices,
    hash
  }
}

async function writeTextAtomic(file: string, text: string): Promise<void> {
  const tmp = `${file}.${process.pid}.${randomUUID().slice(0, 8)}.tmp`
  await fs.writeFile(tmp, text, 'utf8')

  try {
    await fs.rename(tmp, file)
  } catch {
    await fs.rm(file, { force: true })
    await fs.rename(tmp, file)
  }
}

async function writeJsonAtomic(file: string, data: unknown): Promise<void> {
  await writeTextAtomic(file, JSON.stringify(data, null, 2))
}

interface CanvasHashEntry {
  hash: string
  mtimeMs: number
  size: number
}

const savedCanvasHashes = new Map<string, CanvasHashEntry>()

/**
 * 读取画布文件的当前 hash。
 *
 * 缓存以磁盘 mtime + size 为准，另一个进程写入后缓存会自动失效；
 * 文件不存在时返回 null，允许首次写入。
 */
async function readCanvasHash(file: string): Promise<CanvasHashEntry | null> {
  try {
    const stat = await fs.stat(file)
    const cached = savedCanvasHashes.get(file)
    if (cached && cached.mtimeMs === stat.mtimeMs && cached.size === stat.size) {
      return cached
    }
    const text = await fs.readFile(file, 'utf8')
    const entry: CanvasHashEntry = {
      hash: createHash('sha1').update(text).digest('hex'),
      mtimeMs: stat.mtimeMs,
      size: stat.size
    }
    savedCanvasHashes.set(file, entry)
    return entry
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      savedCanvasHashes.delete(file)
      return null
    }
    throw error
  }
}

function assertProjectPath(path: string): string {
  const resolved = resolve(path)
  if (!resolved.endsWith(PROJECT_EXT)) {
    throw new AppError('project.invalidFolder')
  }
  return resolved
}

function sanitizeName(name: string): string {
  const trimmed = name.trim().replace(/[<>:"/\\|?*\u0000-\u001f]/g, '-')
  return trimmed.length > 0
    ? trimmed.slice(0, 80)
    : translate('common', 'project.untitled')
}

export async function readRecent(): Promise<RecentProject[]> {
  try {
    const raw = await readJson(recentFile())
    if (!Array.isArray(raw)) return []

    const items = raw
      .filter(
        (item): item is RecentProject =>
          typeof item === 'object' &&
          item !== null &&
          typeof (item as RecentProject).path === 'string' &&
          typeof (item as RecentProject).name === 'string'
      )
      .slice(0, 10)

    return await Promise.all(
      items.map(async (item) => {
        const hasCover = await fs
          .access(join(item.path, COVER_FILE))
          .then(() => true)
          .catch(() => false)
        let canvasCount = item.canvasCount
        try {
          const meta = JSON.parse(
            await fs.readFile(join(item.path, 'project.json'), 'utf8')
          ) as ProjectMeta
          canvasCount = Array.isArray(meta.canvases) ? meta.canvases.length : 0
        } catch {
          // 项目被移动或损坏时保留最近列表里的旧值。
        }
        return {
          ...item,
          ...(hasCover ? { cover: COVER_FILE } : {}),
          ...(canvasCount !== undefined ? { canvasCount } : {})
        }
      })
    )
  } catch {
    return []
  }
}

async function addRecent(path: string, name: string): Promise<void> {
  const list = await readRecent()
  const next: RecentProject[] = [
    { path, name, lastOpenedAt: new Date().toISOString() },
    ...list.filter((item) => item.path !== path)
  ].slice(0, 10)

  await fs.mkdir(dirname(recentFile()), { recursive: true })
  await writeJsonAtomic(recentFile(), next)
}

const COVER_FILE = 'cover.png'

function normalizeCover(bytes: Buffer): Buffer {
  const image = nativeImage.createFromBuffer(bytes)
  if (image.isEmpty()) throw new AppError('project.imageReadFailed')

  const { width, height } = image.getSize()
  if (!width || !height) throw new AppError('project.invalidImageSize')

  const size = Math.min(width, height)
  const cropped = image.crop({
    x: Math.floor((width - size) / 2),
    y: Math.floor((height - size) / 2),
    width: size,
    height: size
  })

  return cropped.resize({ width: 512, height: 512, quality: 'best' }).toPNG()
}

export function normalizeProjectCover(bytes: Buffer): Buffer {
  return normalizeCover(bytes)
}

export async function writeProjectCover(
  path: string,
  bytes: Buffer
): Promise<void> {
  const root = assertProjectPath(path)
  const png = normalizeCover(bytes)
  await fs.writeFile(join(root, COVER_FILE), png)

  const meta = projectMetaSchema.parse(
    await readJson(join(root, 'project.json'))
  )
  meta.cover = COVER_FILE
  await writeJsonAtomic(join(root, 'project.json'), meta)
}

export async function writeProjectCoverFromAsset(
  path: string,
  assetPath: string
): Promise<void> {
  const root = assertProjectPath(path)
  const target = resolve(root, assetPath)
  if (!target.startsWith(`${root}${sep}`) && target !== root) {
    throw new AppError('project.invalidAssetPath')
  }
  await writeProjectCover(path, await fs.readFile(target))
}

export async function readProjectCover(path: string): Promise<string | null> {
  try {
    const root = assertProjectPath(path)
    const bytes = await fs.readFile(join(root, COVER_FILE))
    return `data:image/png;base64,${bytes.toString('base64')}`
  } catch {
    return null
  }
}

export async function listProjectCoverCandidates(
  path: string
): Promise<ProjectCoverCandidate[]> {
  const root = assertProjectPath(path)
  const meta = projectMetaSchema.parse(
    await readJson(join(root, 'project.json'))
  )
  const seen = new Set<string>()
  const candidates: ProjectCoverCandidate[] = []

  for (const canvasEntry of meta.canvases) {
    let canvas: unknown
    try {
      canvas = await readJson(resolve(root, canvasEntry.file))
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
            id?: string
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
        const target = resolve(root, relativePath)
        if (!target.startsWith(`${root}${sep}`) && target !== root) continue
        try {
          const thumbnail = await nativeImage.createThumbnailFromPath(target, {
            width: 320,
            height: 320
          })
          if (thumbnail.isEmpty()) continue
          seen.add(relativePath)
          candidates.push({
            id: `${canvasEntry.id}:${output.id ?? candidates.length}`,
            path: relativePath,
            title:
              node.data.title?.trim() || `${canvasEntry.name} 图片`,
            canvasId: canvasEntry.id,
            canvasName: canvasEntry.name,
            thumbnail: thumbnail.toDataURL()
          })
        } catch {
          // 跳过损坏或不可读的图片。
        }
      }
    }
  }

  return candidates
}

export async function removeProjectCover(path: string): Promise<void> {  const root = assertProjectPath(path)
  await fs.rm(join(root, COVER_FILE), { force: true })

  try {
    const meta = projectMetaSchema.parse(
      await readJson(join(root, 'project.json'))
    )
    if (meta.cover) {
      delete meta.cover
      await writeJsonAtomic(join(root, 'project.json'), meta)
    }
  } catch {
    // project meta missing — nothing else to clean up
  }
}

export async function createProject(
  name: string,
  parentDir?: string,
  templateId: ProjectTemplateId = 'blank'
): Promise<ProjectSnapshot> {
  const safeName = sanitizeName(name)
  const parent = parentDir ? resolve(parentDir) : await defaultProjectsDir()
  await fs.mkdir(parent, { recursive: true })

  const folder = safeName.endsWith(PROJECT_EXT)
    ? safeName
    : `${safeName}${PROJECT_EXT}`
  const path = assertProjectPath(join(parent, folder))

  const exists = await fs
    .access(join(path, 'project.json'))
    .then(() => true)
    .catch(() => false)
  if (exists) {
    throw new AppError('project.exists')
  }

  await fs.mkdir(path, { recursive: true })

  const now = new Date().toISOString()
  const canvasId = randomUUID().slice(0, 8)

  const meta: ProjectMeta = {
    schemaVersion: 1,
    id: randomUUID(),
    name: safeName.endsWith(PROJECT_EXT)
      ? safeName.slice(0, -PROJECT_EXT.length)
      : safeName,
    createdAt: now,
    updatedAt: now,
    canvases: [
      {
        id: canvasId,
        name: translate('canvas', 'titles.canvas', { index: 1 }),
        file: `canvas-${canvasId}.json`
      }
    ],
    activeCanvasId: canvasId
  }

  for (const dir of [
    'assets/img',
    'assets/vid',
    'assets/aud',
    'assets/thumb',
    'exports',
    'timelines',
    'stages'
  ]) {
    await fs.mkdir(join(path, dir), { recursive: true })
  }

  let canvas: CanvasData
  if (templateId && templateId !== 'blank') {
    try {
      const workflow = await readWorkflow(templateId)
      const result = await instantiateWorkflow(workflow, {
        projectPath: path
      })
      canvas = {
        schemaVersion: 1,
        id: canvasId,
        name: translate('canvas', 'titles.canvas', { index: 1 }),
        viewport: { x: 0, y: 0, zoom: 1 },
        nodes: result.nodes,
        edges: result.edges
      }
    } catch (error) {
      console.warn('[project] workflow template failed, using blank', error)
      canvas = buildTemplateCanvas(
      'blank',
      canvasId,
      translate('canvas', 'titles.canvas', { index: 1 })
    )
    }
  } else {
    canvas = buildTemplateCanvas(
      templateId,
      canvasId,
      translate('canvas', 'titles.canvas', { index: 1 })
    )
  }

  await writeJsonAtomic(join(path, 'project.json'), meta)
  await writeJsonAtomic(join(path, meta.canvases[0].file), canvas)
  await addRecent(path, meta.name)
  setCurrentProjectRoot(path)

  const canvasHash = (await readCanvasHash(join(path, meta.canvases[0].file)))
    ?.hash
  return { path, meta, canvas, ...(canvasHash ? { canvasHash } : {}) }
}

export async function openProject(path: string): Promise<ProjectSnapshot> {
  const projectPath = assertProjectPath(path)
  const meta = projectMetaSchema.parse(
    await readJson(join(projectPath, 'project.json'))
  )

  const active =
    meta.canvases.find((canvas) => canvas.id === meta.activeCanvasId) ??
    meta.canvases[0]

  const { canvas, notices, hash } = await readCanvasData(projectPath, active.file)
  await fs.mkdir(join(projectPath, 'timelines'), { recursive: true })
  await fs.mkdir(join(projectPath, 'stages'), { recursive: true })
  await addRecent(projectPath, meta.name)
  setCurrentProjectRoot(projectPath)

  return {
    path: projectPath,
    meta,
    canvas,
    canvasHash: hash,
    ...(notices.length ? { notices } : {})
  }
}

export async function saveCanvas(
  projectPath: string,
  canvas: CanvasData,
  baseHash?: string
): Promise<SaveCanvasResult> {
  const path = assertProjectPath(projectPath)
  const meta = projectMetaSchema.parse(
    await readJson(join(path, 'project.json'))
  )

  const entry = meta.canvases.find((item) => item.id === canvas.id)
  if (!entry) {
    throw new AppError('project.canvasMismatch')
  }

  const validated = canvasDataSchema.parse(canvas)
  const file = join(path, entry.file)
  const text = JSON.stringify(validated, null, 2)
  const hash = createHash('sha1').update(text).digest('hex')

  const disk = await readCanvasHash(file)

  // 乐观并发：带基准 hash 时，磁盘内容必须仍与基准一致。
  // 文件被删除也视为冲突，避免静默重建覆盖外部操作。
  if (baseHash !== undefined && (!disk || disk.hash !== baseHash)) {
    throw new AppError('project.canvasConflict')
  }

  // 自动保存可能在没有改动时反复触发，内容未变时不重复写盘。
  if (disk && disk.hash === hash) {
    return { hash }
  }

  await writeTextAtomic(file, text)
  const stat = await fs.stat(file)
  savedCanvasHashes.set(file, { hash, mtimeMs: stat.mtimeMs, size: stat.size })

  meta.updatedAt = new Date().toISOString()
  await writeJsonAtomic(join(path, 'project.json'), meta)

  return { hash }
}

export async function bootstrap(): Promise<ProjectSnapshot | null> {
  const preferences = await getPreferences()
  if (!preferences.startup.openRecentProject) return null

  const recents = await readRecent()

  for (const recent of recents) {
    try {
      return await openProject(recent.path)
    } catch {
      continue
    }
  }

  return null
}

let bootstrapPromise: Promise<ProjectSnapshot | null> | null = null

export function bootstrapOnce(): Promise<ProjectSnapshot | null> {
  if (!bootstrapPromise) {
    bootstrapPromise = bootstrap().finally(() => {
      bootstrapPromise = null
    })
  }
  return bootstrapPromise
}

export async function renameProject(
  projectPath: string,
  name: string
): Promise<ProjectMeta & { path: string }> {
  const oldPath = assertProjectPath(projectPath)
  const meta = projectMetaSchema.parse(
    await readJson(join(oldPath, 'project.json'))
  )

  const cleanName = sanitizeName(name)
  const newPath = resolve(join(dirname(oldPath), `${cleanName}${PROJECT_EXT}`))
  meta.name = cleanName
  meta.updatedAt = new Date().toISOString()

  if (newPath === oldPath) {
    await writeJsonAtomic(join(oldPath, 'project.json'), meta)
    await addRecent(oldPath, meta.name)
    return { ...meta, path: oldPath }
  }

  const conflict = await fs.stat(newPath).then(
    () => true,
    () => false
  )
  if (conflict) {
    throw new AppError('project.renameConflict')
  }

  await fs.rename(oldPath, newPath)
  await writeJsonAtomic(join(newPath, 'project.json'), meta)
  const recent = await readRecent()
  await writeJsonAtomic(
    recentFile(),
    recent.filter((item) => item.path !== oldPath)
  )
  await addRecent(newPath, meta.name)
  if (currentProjectRoot === oldPath) {
    setCurrentProjectRoot(newPath)
  }
  return { ...meta, path: newPath }
}

export async function saveCanvasCopy(
  projectPath: string,
  canvas: CanvasData
): Promise<ProjectSnapshot> {
  const path = assertProjectPath(projectPath)
  const meta = projectMetaSchema.parse(
    await readJson(join(path, 'project.json'))
  )
  const validated = canvasDataSchema.parse(canvas)
  const canvasId = `canvas_${randomUUID().slice(0, 8)}`
  const canvasName = translate('canvas', 'titles.localCopy', {
    name: validated.name || translate('canvas', 'titles.canvas', { index: 1 })
  })
  const file = `canvas-${canvasId}.json`
  const copy: CanvasData = {
    ...validated,
    id: canvasId,
    name: canvasName
  }

  meta.canvases.push({ id: canvasId, name: canvasName, file })
  meta.activeCanvasId = canvasId
  meta.updatedAt = new Date().toISOString()

  await writeJsonAtomic(join(path, file), copy)
  await writeJsonAtomic(join(path, 'project.json'), meta)
  const canvasHash = (await readCanvasHash(join(path, file)))?.hash
  return { path, meta, canvas: copy, ...(canvasHash ? { canvasHash } : {}) }
}

/** 读取指定画布及磁盘 hash，用于冲突时做三方合并。 */
export async function readCanvasSnapshot(
  projectPath: string,
  canvasId: string
): Promise<{ canvas: CanvasData; hash: string }> {
  const path = assertProjectPath(projectPath)
  const meta = projectMetaSchema.parse(
    await readJson(join(path, 'project.json'))
  )
  const entry = meta.canvases.find((item) => item.id === canvasId)
  if (!entry) throw new AppError('project.canvasNotFound')
  const { canvas, hash } = await readCanvasData(path, entry.file)
  return { canvas, hash }
}

export async function createCanvas(
  projectPath: string,
  name?: string
): Promise<ProjectSnapshot> {
  const path = assertProjectPath(projectPath)
  const meta = projectMetaSchema.parse(
    await readJson(join(path, 'project.json'))
  )
  const canvasId = randomUUID().slice(0, 8)
  const canvasName =
    name?.trim() ||
    translate('canvas', 'titles.canvas', {
      index: meta.canvases.length + 1
    })
  const file = `canvas-${canvasId}.json`

  const canvas: CanvasData = {
    schemaVersion: 1,
    id: canvasId,
    name: canvasName,
    viewport: { x: 0, y: 0, zoom: 1 },
    nodes: [],
    edges: []
  }

  meta.canvases.push({ id: canvasId, name: canvasName, file })
  meta.activeCanvasId = canvasId
  meta.updatedAt = new Date().toISOString()

  await writeJsonAtomic(join(path, file), canvas)
  await writeJsonAtomic(join(path, 'project.json'), meta)
  const canvasHash = (await readCanvasHash(join(path, file)))?.hash
  return { path, meta, canvas, ...(canvasHash ? { canvasHash } : {}) }
}

export async function switchCanvas(
  projectPath: string,
  canvasId: string
): Promise<ProjectSnapshot> {
  const path = assertProjectPath(projectPath)
  const meta = projectMetaSchema.parse(
    await readJson(join(path, 'project.json'))
  )
  const entry = meta.canvases.find((item) => item.id === canvasId)

  if (!entry) throw new AppError('project.canvasNotFound')
  const { canvas, notices, hash } = await readCanvasData(path, entry.file)

  meta.activeCanvasId = canvasId
  meta.updatedAt = new Date().toISOString()
  await writeJsonAtomic(join(path, 'project.json'), meta)
  return {
    path,
    meta,
    canvas,
    canvasHash: hash,
    ...(notices.length ? { notices } : {})
  }
}

export async function renameCanvas(
  projectPath: string,
  canvasId: string,
  name: string
): Promise<ProjectMeta> {
  const path = assertProjectPath(projectPath)
  const meta = projectMetaSchema.parse(
    await readJson(join(path, 'project.json'))
  )
  const entry = meta.canvases.find((item) => item.id === canvasId)

  if (!entry) throw new AppError('project.canvasNotFound')
  entry.name = name.trim() || entry.name
  meta.updatedAt = new Date().toISOString()

  const { canvas } = await readCanvasData(path, entry.file)
  canvas.name = entry.name

  await writeJsonAtomic(join(path, entry.file), canvas)
  await writeJsonAtomic(join(path, 'project.json'), meta)
  return meta
}

export async function deleteCanvas(
  projectPath: string,
  canvasId: string
): Promise<ProjectSnapshot> {
  const path = assertProjectPath(projectPath)
  const meta = projectMetaSchema.parse(
    await readJson(join(path, 'project.json'))
  )

  if (meta.canvases.length <= 1) throw new AppError('project.lastCanvas')

  const entry = meta.canvases.find((item) => item.id === canvasId)
  if (!entry) throw new AppError('project.canvasNotFound')

  meta.canvases = meta.canvases.filter((item) => item.id !== canvasId)

  if (meta.activeCanvasId === canvasId) {
    meta.activeCanvasId = meta.canvases[0].id
  }

  meta.updatedAt = new Date().toISOString()
  await fs.rm(join(path, entry.file), { force: true })
  await writeJsonAtomic(join(path, 'project.json'), meta)

  const active =
    meta.canvases.find((item) => item.id === meta.activeCanvasId) ??
    meta.canvases[0]
  const { canvas, notices, hash } = await readCanvasData(path, active.file)
  return {
    path,
    meta,
    canvas,
    canvasHash: hash,
    ...(notices.length ? { notices } : {})
  }
}

/** 关闭当前项目：清空主进程持有的项目根，不删除任何文件。 */
export function closeProject(): void {
  setCurrentProjectRoot(null)
}

export async function deleteProject(projectPath: string): Promise<void> {
  const path = assertProjectPath(projectPath)
  await fs.rm(path, { recursive: true, force: true })

  setCurrentProjectRoot(null)
  const recent = await readRecent()
  await writeJsonAtomic(
    recentFile(),
    recent.filter((item) => item.path !== path)
  )
}

const ANNOTATIONS_FILE = join(
  '.cinelab',
  'annotations',
  'annotations.json'
)

/** 读取本地项目画布批注；文件不存在时返回空列表。 */
export async function readLocalAnnotations(
  projectPath: string
): Promise<LocalAnnotationsFile> {
  const path = assertProjectPath(projectPath)
  const file = join(path, ANNOTATIONS_FILE)
  try {
    const raw = await readJson(file)
    const parsed = localAnnotationsFileSchema.safeParse(raw)
    if (!parsed.success) throw new AppError('project.annotationsInvalid')
    return parsed.data
  } catch (error) {
    if (
      error &&
      typeof error === 'object' &&
      'code' in error &&
      (error as { code?: string }).code === 'ENOENT'
    ) {
      return { version: 1, items: [] }
    }
    if (error instanceof AppError) throw error
    throw new AppError('project.annotationsInvalid')
  }
}

/** 原子写入本地项目画布批注。 */
export async function writeLocalAnnotations(
  projectPath: string,
  data: LocalAnnotationsFile
): Promise<void> {
  const path = assertProjectPath(projectPath)
  const parsed = localAnnotationsFileSchema.safeParse(data)
  if (!parsed.success) throw new AppError('project.annotationsInvalid')
  const file = join(path, ANNOTATIONS_FILE)
  await fs.mkdir(dirname(file), { recursive: true })
  await writeTextAtomic(file, `${JSON.stringify(parsed.data, null, 2)}\n`)
}
