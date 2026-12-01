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
  type RecentProject
} from '@shared/project-schema'
import {
  buildTemplateCanvas,
  type ProjectTemplateId
} from '@shared/project-templates'
import { getPreferences } from '../settings/preferences'
import { readWorkflow } from '../library/workflows'
import { instantiateWorkflow } from '../workflows/instantiate'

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
): Promise<{ canvas: CanvasData; notices: string[] }> {
  const migrated = migrateLegacyCanvas(await readJson(join(projectPath, file)))
  return {
    canvas: canvasDataSchema.parse(migrated.value),
    notices: migrated.notices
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

const savedCanvasHashes = new Map<string, string>()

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
        return hasCover ? { ...item, cover: COVER_FILE } : item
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

export async function removeProjectCover(path: string): Promise<void> {
  const root = assertProjectPath(path)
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

  return { path, meta, canvas }
}

export async function openProject(path: string): Promise<ProjectSnapshot> {
  const projectPath = assertProjectPath(path)
  const meta = projectMetaSchema.parse(
    await readJson(join(projectPath, 'project.json'))
  )

  const active =
    meta.canvases.find((canvas) => canvas.id === meta.activeCanvasId) ??
    meta.canvases[0]

  const { canvas, notices } = await readCanvasData(projectPath, active.file)
  await fs.mkdir(join(projectPath, 'timelines'), { recursive: true })
  await fs.mkdir(join(projectPath, 'stages'), { recursive: true })
  await addRecent(projectPath, meta.name)
  setCurrentProjectRoot(projectPath)

  return {
    path: projectPath,
    meta,
    canvas,
    ...(notices.length ? { notices } : {})
  }
}

export async function saveCanvas(
  projectPath: string,
  canvas: CanvasData
): Promise<void> {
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

  // 自动保存可能在没有改动时反复触发，内容未变时不重复写画布和项目元数据。
  if (savedCanvasHashes.get(file) === hash) return

  await writeTextAtomic(file, text)
  savedCanvasHashes.set(file, hash)

  meta.updatedAt = new Date().toISOString()
  await writeJsonAtomic(join(path, 'project.json'), meta)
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
): Promise<ProjectMeta> {
  const path = assertProjectPath(projectPath)
  const meta = projectMetaSchema.parse(
    await readJson(join(path, 'project.json'))
  )

  meta.name = sanitizeName(name)
  meta.updatedAt = new Date().toISOString()
  await writeJsonAtomic(join(path, 'project.json'), meta)
  await addRecent(path, meta.name)
  return meta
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
  return { path, meta, canvas }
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
  const { canvas, notices } = await readCanvasData(path, entry.file)

  meta.activeCanvasId = canvasId
  meta.updatedAt = new Date().toISOString()
  await writeJsonAtomic(join(path, 'project.json'), meta)
  return { path, meta, canvas, ...(notices.length ? { notices } : {}) }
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
  const { canvas, notices } = await readCanvasData(path, active.file)
  return { path, meta, canvas, ...(notices.length ? { notices } : {}) }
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
