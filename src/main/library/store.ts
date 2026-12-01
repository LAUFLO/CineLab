import { promises as fs, type Dirent } from 'node:fs'
import { AppError } from '@shared/errors'
import { basename, dirname, extname, join, resolve, sep } from 'node:path'
import { createHash } from 'node:crypto'
import { nativeImage } from 'electron'
import type {
  AddToLibraryInput,
  CharacterCard,
  LibraryAsset,
  LibraryAssetKind,
  LibraryFolderNode
} from '@shared/library-schema'
import { CHARACTER_FOLDER, DEFAULT_LIBRARY_FOLDERS } from '@shared/library-schema'
import { WORKFLOW_FOLDER } from '@shared/workflow-schema'
import { getCurrentProjectRoot } from '../project/manager'
import { getLibraryRoot } from './config'
import { mapLimit } from './concurrency'
import { runFfmpeg } from '../media/ffmpeg'
import {
  deleteAssetTags,
  deleteFolderTags,
  moveAssetTags,
  readAssetTags
} from './tags'

const IMAGE_EXT = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.bmp'])
const VIDEO_EXT = new Set(['.mp4', '.webm', '.mov', '.mkv'])
const AUDIO_EXT = new Set(['.mp3', '.wav', '.m4a', '.ogg', '.flac'])

function toPosix(path: string): string {
  return path.split(sep).join('/')
}

function toNative(path: string): string {
  return path.split('/').filter(Boolean).join(sep)
}

function safeJoin(root: string, relPath: string): string {
  const rootResolved = resolve(root)
  const target = resolve(rootResolved, toNative(relPath))
  if (target !== rootResolved && !target.startsWith(`${rootResolved}${sep}`)) {
    throw new AppError('library.pathOutsideLibrary')
  }
  return target
}

function isIgnored(name: string): boolean {
  if (name.startsWith('.')) return true
  if (name === 'Thumbs.db' || name === 'desktop.ini') return true
  if (name.endsWith('.prompt.json')) return true
  if (name.endsWith('.meta.json')) return true
  return false
}

function kindFromExt(ext: string): LibraryAssetKind | null {
  if (IMAGE_EXT.has(ext)) return 'image'
  if (VIDEO_EXT.has(ext)) return 'video'
  if (AUDIO_EXT.has(ext)) return 'audio'
  return null
}

function sanitizeName(name: string): string {
  const trimmed = name
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '-')
    .replace(/[. ]+$/g, '')
    .trim()

  if (!trimmed) return '未命名'
  if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i.test(trimmed)) return `${trimmed}-素材`
  return trimmed.slice(0, 80)
}

async function exists(path: string): Promise<boolean> {
  return fs
    .access(path)
    .then(() => true)
    .catch(() => false)
}

async function uniqueTarget(
  dir: string,
  name: string,
  ext: string
): Promise<{ absolute: string; fileName: string }> {
  const safe = sanitizeName(name)
  let index = 1

  for (;;) {
    const fileName = index === 1 ? `${safe}${ext}` : `${safe} (${index})${ext}`
    const absolute = join(dir, fileName)
    if (!(await exists(absolute))) return { absolute, fileName }
    index += 1
    if (index > 9999) throw new AppError('library.tooManyDuplicates')
  }
}

async function ensureThumbnail(
  root: string,
  relPath: string,
  absolute: string,
  kind: LibraryAssetKind,
  mtimeMs: number,
  size: number
): Promise<string | undefined> {
  if (kind !== 'image' && kind !== 'video') return undefined

  const hash = createHash('sha256')
    .update(`${relPath}:${mtimeMs}:${size}`)
    .digest('hex')
    .slice(0, 24)
  const relative = `.thumbs/${hash}.jpg`
  const target = join(root, '.thumbs', `${hash}.jpg`)

  try {
    await fs.access(target)
    return relative
  } catch {
    // 首次访问时生成
  }

  await fs.mkdir(dirname(target), { recursive: true }).catch(() => undefined)

  try {
    if (kind === 'image') {
      const image = nativeImage.createFromPath(absolute)
      if (!image.isEmpty()) {
        const { width } = image.getSize()
        const resized = image.resize({
          width: Math.min(320, Math.max(1, width)),
          quality: 'good'
        })
        await fs.writeFile(target, resized.toJPEG(78))
        return relative
      }
    }

    await runFfmpeg([
      '-y',
      '-v',
      'error',
      '-ss',
      '0.1',
      '-i',
      absolute,
      '-frames:v',
      '1',
      '-vf',
      'scale=320:-2',
      '-q:v',
      '4',
      target
    ])
    return relative
  } catch {
    return undefined
  }
}

async function pathToAsset(root: string, relPath: string): Promise<LibraryAsset> {
  const absolute = safeJoin(root, relPath)
  const info = await fs.stat(absolute)
  const ext = extname(absolute).toLowerCase()
  const kind = kindFromExt(ext)

  if (!kind) {
    throw new AppError(
      ext
        ? 'library.unsupportedAssetFormat'
        : 'library.unsupportedAssetFormatUnknown',
      ext ? { ext } : undefined
    )
  }

  const thumbnail = await ensureThumbnail(
    root,
    toPosix(relPath),
    absolute,
    kind,
    info.mtimeMs,
    info.size
  )

  return {
    path: toPosix(relPath),
    name: basename(absolute, extname(absolute)),
    fileName: basename(absolute),
    kind,
    size: info.size,
    modifiedAt: info.mtime.toISOString(),
    ...(thumbnail ? { thumbnail } : {})
  }
}

export async function listAssets(folder: string): Promise<LibraryAsset[]> {
  if (folder === WORKFLOW_FOLDER || folder.startsWith(`${WORKFLOW_FOLDER}/`)) {
    return []
  }

  const root = await getLibraryRoot()
  const dir = safeJoin(root, folder)

  let entries: Dirent[]
  try {
    entries = await fs.readdir(dir, { withFileTypes: true })
  } catch {
    return []
  }

  const tags = await readAssetTags()
  const files = entries.filter(
    (entry) =>
      entry.isFile() &&
      !isIgnored(entry.name) &&
      Boolean(kindFromExt(extname(entry.name).toLowerCase()))
  )

  // 缩略图解码和写盘较重，限制并发，避免一次打开文件夹时占满主进程。
  const assets = await mapLimit(files, 4, async (entry) => {
    const relPath = toPosix(join(toNative(folder), entry.name))
    return {
      ...(await pathToAsset(root, relPath)),
      tags: tags[relPath] ?? []
    }
  })

  return assets.sort((a, b) => a.name.localeCompare(b.name, 'zh-CN'))
}

async function countAssets(dir: string): Promise<number> {
  try {
    const entries = await fs.readdir(dir, { withFileTypes: true })
    return entries.filter(
      (entry) =>
        entry.isFile() &&
        !isIgnored(entry.name) &&
        Boolean(kindFromExt(extname(entry.name).toLowerCase()))
    ).length
  } catch {
    return 0
  }
}

async function walkFolders(
  root: string,
  parentPath: string,
  depth: number
): Promise<LibraryFolderNode[]> {
  if (depth > 8) return []

  const dir = safeJoin(root, parentPath)
  let entries: Dirent[]
  try {
    entries = await fs.readdir(dir, { withFileTypes: true })
  } catch {
    return []
  }

  const nodes: LibraryFolderNode[] = []
  for (const entry of entries) {
    if (!entry.isDirectory() || isIgnored(entry.name)) continue
    if (entry.name === WORKFLOW_FOLDER) continue

    const childPath = toPosix(join(toNative(parentPath), entry.name))
    const childDir = safeJoin(root, childPath)
    const [children, assetCount] = await Promise.all([
      walkFolders(root, childPath, depth + 1),
      countAssets(childDir)
    ])

    nodes.push({
      path: childPath,
      name: entry.name,
      children,
      assetCount
    })
  }

  return nodes.sort((a, b) => a.name.localeCompare(b.name, 'zh-CN'))
}

export async function listTree(): Promise<LibraryFolderNode[]> {
  const root = await getLibraryRoot()
  return walkFolders(root, '', 0)
}

export async function listAllAssets(): Promise<LibraryAsset[]> {
  const root = await getLibraryRoot()
  const result: LibraryAsset[] = []

  const walk = async (relPath: string, depth: number): Promise<void> => {
    if (depth > 8 || result.length >= 2000) return

    const dir = safeJoin(root, relPath)
    let entries: Dirent[]
    try {
      entries = await fs.readdir(dir, { withFileTypes: true })
    } catch {
      return
    }

    for (const entry of entries) {
      if (result.length >= 2000) break
      if (isIgnored(entry.name)) continue

      const childPath = toPosix(join(toNative(relPath), entry.name))
      if (entry.isDirectory()) {
        if (entry.name === WORKFLOW_FOLDER) continue
        await walk(childPath, depth + 1)
      } else if (kindFromExt(extname(entry.name).toLowerCase())) {
        result.push(await pathToAsset(root, childPath))
      }
    }
  }

  await walk('', 0)
  const tags = await readAssetTags()
  return result
    .map((asset) => ({ ...asset, tags: tags[asset.path] ?? [] }))
    .sort((a, b) => a.name.localeCompare(b.name, 'zh-CN'))
}

export async function createFolder(
  parent: string,
  name: string
): Promise<LibraryFolderNode> {
  const root = await getLibraryRoot()
  const parentDir = safeJoin(root, parent)
  const folderName = sanitizeName(name)
  const target = join(parentDir, folderName)

  if (await exists(target)) {
    throw new AppError('library.folderExists', { name: folderName })
  }
  await fs.mkdir(target, { recursive: true })

  return {
    path: parent ? `${parent}/${folderName}` : folderName,
    name: folderName,
    children: [],
    assetCount: 0
  }
}

function assertEditableFolder(relPath: string): void {
  const normalized = relPath.replace(/^\/+|\/+$/g, '')
  if (!normalized) throw new AppError('library.rootNotEditable')
  if ((DEFAULT_LIBRARY_FOLDERS as readonly string[]).includes(normalized)) {
    throw new AppError('library.defaultFolderNotEditable', {
      name: normalized
    })
  }
}

export async function renameFolder(relPath: string, name: string): Promise<string> {
  const root = await getLibraryRoot()
  assertEditableFolder(relPath)

  const source = safeJoin(root, relPath)
  const folderName = sanitizeName(name)
  const target = join(dirname(source), folderName)

  if (resolve(source) === resolve(target)) return relPath
  if (await exists(target)) {
    throw new AppError('library.folderExists', { name: folderName })
  }

  await fs.rename(source, target)

  const parent = relPath.split('/').slice(0, -1).join('/')
  return parent ? `${parent}/${folderName}` : folderName
}

export async function deleteFolder(relPath: string): Promise<void> {
  const root = await getLibraryRoot()
  assertEditableFolder(relPath)

  const target = safeJoin(root, relPath)
  const entries = await fs.readdir(target)
  if (entries.length > 0) {
    throw new AppError('library.folderNotEmpty', { name: relPath })
  }

  await fs.rmdir(target)
  await deleteFolderTags(relPath)
}

export async function importFiles(
  folder: string,
  sourcePaths: string[]
): Promise<LibraryAsset[]> {
  const root = await getLibraryRoot()
  const targetDir = safeJoin(root, folder)
  await fs.mkdir(targetDir, { recursive: true })

  const imported: LibraryAsset[] = []
  for (const sourcePath of sourcePaths) {
    const ext = extname(sourcePath).toLowerCase()
    if (!kindFromExt(ext)) continue

    const target = await uniqueTarget(
      targetDir,
      basename(sourcePath, extname(sourcePath)),
      ext
    )
    await fs.copyFile(sourcePath, target.absolute)

    const relPath = toPosix(join(toNative(folder), target.fileName))
    imported.push(await pathToAsset(root, relPath))
  }

  return imported
}

export async function addAsset(input: AddToLibraryInput): Promise<LibraryAsset> {
  const root = await getLibraryRoot()
  const sourceBase = input.scope === 'global' ? root : getCurrentProjectRoot()
  if (!sourceBase) throw new AppError('project.notOpen')

  const source = safeJoin(sourceBase, input.sourcePath)
  const ext = extname(source).toLowerCase()
  if (!kindFromExt(ext)) throw new AppError('library.unsupportedAssetKind')

  const targetDir = safeJoin(root, input.folder)
  await fs.mkdir(targetDir, { recursive: true })

  const target = await uniqueTarget(targetDir, input.name, ext)
  if (resolve(source) !== resolve(target.absolute)) {
    await fs.copyFile(source, target.absolute)
  }

  const relPath = toPosix(join(toNative(input.folder), target.fileName))
  return pathToAsset(root, relPath)
}

export async function renameAsset(relPath: string, name: string): Promise<string> {
  const root = await getLibraryRoot()
  const source = safeJoin(root, relPath)
  const ext = extname(source)
  const target = await uniqueTarget(dirname(source), name, ext)

  if (resolve(source) !== resolve(target.absolute)) {
    await fs.rename(source, target.absolute)
  }

  const folder = relPath.split('/').slice(0, -1).join('/')
  return toPosix(join(toNative(folder), target.fileName))
}

export async function moveAsset(
  relPath: string,
  folder: string
): Promise<string> {
  const root = await getLibraryRoot()
  const source = safeJoin(root, relPath)
  const info = await fs.stat(source)
  if (!info.isFile()) {
    throw new AppError('library.targetNotFile', { path: relPath })
  }

  const targetDir = safeJoin(root, folder)
  if (resolve(dirname(source)) === resolve(targetDir)) return relPath

  await fs.mkdir(targetDir, { recursive: true })

  const ext = extname(source)
  const name = basename(source, ext)
  const target = await uniqueTarget(targetDir, name, ext)
  await fs.rename(source, target.absolute)

  const nextPath = folder ? `${folder}/${target.fileName}` : target.fileName
  await moveAssetTags(relPath, nextPath)
  return nextPath
}

export async function deleteAsset(relPath: string): Promise<void> {
  const root = await getLibraryRoot()
  const target = safeJoin(root, relPath)
  const info = await fs.stat(target)
  if (!info.isFile()) {
    throw new AppError('library.targetNotFile', { path: relPath })
  }
  await fs.rm(target, { force: true })
  await deleteAssetTags(relPath)
}

export async function revealPath(relPath: string): Promise<void> {
  const { shell } = await import('electron')
  const root = await getLibraryRoot()
  const target = relPath ? safeJoin(root, relPath) : root
  shell.showItemInFolder(target)
}

async function collectImages(root: string, relPath: string): Promise<string[]> {
  const dir = safeJoin(root, relPath)
  let entries: Dirent[]
  try {
    entries = await fs.readdir(dir, { withFileTypes: true })
  } catch {
    return []
  }

  const result: string[] = []
  for (const entry of entries) {
    if (isIgnored(entry.name)) continue
    const childPath = toPosix(join(toNative(relPath), entry.name))

    if (entry.isDirectory()) {
      result.push(...(await collectImages(root, childPath)))
    } else if (IMAGE_EXT.has(extname(entry.name).toLowerCase())) {
      result.push(childPath)
    }
  }

  return result.sort((a, b) => a.localeCompare(b, 'zh-CN'))
}

/**
 * 「角色」文件夹的只读投影：
 * - 角色/<角色名>/ 下的图片 = 一个角色
 * - 角色/单图.png = 单图角色
 */
export async function listCharacters(): Promise<CharacterCard[]> {
  const root = await getLibraryRoot()
  const dir = safeJoin(root, CHARACTER_FOLDER)

  let entries: Dirent[]
  try {
    entries = await fs.readdir(dir, { withFileTypes: true })
  } catch {
    return []
  }

  const cards: CharacterCard[] = []
  for (const entry of entries) {
    if (isIgnored(entry.name)) continue

    const relPath = `${CHARACTER_FOLDER}/${entry.name}`
    const info = await fs.stat(safeJoin(root, relPath))

    if (entry.isDirectory()) {
      const images = await collectImages(root, relPath)
      if (images.length === 0) continue

      cards.push({
        id: relPath,
        name: entry.name,
        description: '',
        avatarPath: images[0],
        referencePaths: images,
        createdAt: info.birthtime.toISOString(),
        updatedAt: info.mtime.toISOString()
      })
    } else if (IMAGE_EXT.has(extname(entry.name).toLowerCase())) {
      cards.push({
        id: relPath,
        name: basename(entry.name, extname(entry.name)),
        description: '',
        avatarPath: relPath,
        referencePaths: [relPath],
        createdAt: info.birthtime.toISOString(),
        updatedAt: info.mtime.toISOString()
      })
    }
  }

  return cards.sort((a, b) => a.name.localeCompare(b.name, 'zh-CN'))
}
