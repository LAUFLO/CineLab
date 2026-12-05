import { app } from 'electron'
import { AppError } from '@shared/errors'
import { promises as fs } from 'node:fs'
import { extname, join, resolve, sep } from 'node:path'
import { POSES_FOLDER } from '@shared/library-schema'
import {
  POSE_ANGLES,
  POSE_CATEGORIES,
  POSE_ANGLE_KEYS,
  isPoseAngle,
  isPoseCategory,
  poseFolderName,
  poseNameKey,
  poseViewId,
  validatePoseName,
  validatePoseNameEn,
  type PoseAngle,
  type PoseGroup,
  type PoseRef,
  type PoseSaveInput,
  type PoseView
} from '@shared/pose-schema'
import { getLibraryRoot } from './config'
import { getCurrentProjectRoot } from '../project/manager'

const POSE_META = 'pose.json'
const IMAGE_EXT = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.bmp'])

/** 官方姿势随应用分发：开发期读 docs/pose-library，打包后读 resources/poses。 */
export function officialPosesRoot(): string {
  return app.isPackaged
    ? join(process.resourcesPath, 'poses')
    : join(app.getAppPath(), 'docs/pose-library')
}

async function existingOfficialRoot(): Promise<string | null> {
  const candidates = [officialPosesRoot(), join(process.cwd(), 'docs/pose-library')]
  for (const dir of candidates) {
    try {
      await fs.access(join(dir, 'poses.json'))
      return dir
    } catch {
      // 继续尝试下一个候选目录
    }
  }
  return null
}

function isImagePath(path: string): boolean {
  return IMAGE_EXT.has(extname(path).toLowerCase())
}

async function readOfficialPoses(): Promise<PoseGroup[]> {
  const root = await existingOfficialRoot()
  if (!root) return []
  try {
    const raw = JSON.parse(
      await fs.readFile(join(root, 'poses.json'), 'utf8')
    ) as unknown
    if (!Array.isArray(raw)) return []
    return raw.filter(
      (item): item is PoseGroup =>
        Boolean(item) &&
        typeof item === 'object' &&
        typeof (item as PoseGroup).id === 'string' &&
        Array.isArray((item as PoseGroup).views)
    )
  } catch {
    return []
  }
}

async function listUserPoses(): Promise<PoseGroup[]> {
  const libraryRoot = await getLibraryRoot()
  const dir = join(libraryRoot, POSES_FOLDER)
  let entries
  try {
    entries = await fs.readdir(dir, { withFileTypes: true })
  } catch {
    return []
  }

  const groups: PoseGroup[] = []
  for (const entry of entries) {
    if (!entry.isDirectory()) continue
    const poseDir = join(dir, entry.name)
    let meta: Partial<PoseGroup>
    try {
      meta = JSON.parse(
        await fs.readFile(join(poseDir, POSE_META), 'utf8')
      ) as Partial<PoseGroup>
    } catch {
      continue
    }
    const name = String(meta.name ?? '').trim()
    const category = String(meta.category ?? '').trim()
    const views = Array.isArray(meta.views) ? meta.views : []
    if (!name || !isPoseCategory(category) || views.length === 0) continue

    const groupId = `${POSES_FOLDER}/${entry.name}`
    groups.push({
      id: groupId,
      name,
      nameEn: String(meta.nameEn ?? '').trim(),
      series: 'custom',
      category,
      cover: String(meta.cover ?? views[0]?.image ?? ''),
      views: views.map((view) => ({
        id: String(view.id ?? poseViewId(groupId, view.angle)),
        angle: view.angle,
        image: String(view.image ?? ''),
        cover: String(view.cover ?? view.image ?? '')
      })),
      source: 'user',
      version: Number(meta.version ?? 1)
    })
  }

  return groups.sort((a, b) => a.name.localeCompare(b.name, 'zh-CN'))
}

export async function listPoses(): Promise<PoseGroup[]> {
  const [official, user] = await Promise.all([
    readOfficialPoses(),
    listUserPoses()
  ])
  return [...official, ...user]
}

async function findUserPose(id: string): Promise<PoseGroup | null> {
  const groups = await listUserPoses()
  return groups.find((group) => group.id === id) ?? null
}

async function uniquePoseFolder(root: string, base: string): Promise<string> {
  const safe = poseFolderName(base) || 'pose'
  let candidate = safe
  let index = 2
  for (;;) {
    try {
      await fs.access(join(root, POSES_FOLDER, candidate))
      candidate = `${safe}-${index}`
      index += 1
    } catch {
      return candidate
    }
  }
}

function assertInside(root: string, target: string): void {
  const rootResolved = resolve(root)
  const targetResolved = resolve(target)
  const prefix = rootResolved.endsWith(sep) ? rootResolved : `${rootResolved}${sep}`
  if (targetResolved !== rootResolved && !targetResolved.startsWith(prefix)) {
    throw new AppError('library.posePathInvalid')
  }
}

export async function savePose(input: PoseSaveInput): Promise<PoseGroup> {
  const name = input.name.trim()
  const nameEn = String(input.nameEn ?? '').trim()
  const category = input.category.trim()

  const nameError = validatePoseName(name)
  if (nameError) throw new Error(nameError)
  const nameEnError = validatePoseNameEn(nameEn)
  if (nameEnError) throw new Error(nameEnError)
  if (!isPoseCategory(category)) {
    throw new AppError('library.poseCategoryInvalid')
  }
  if (!Array.isArray(input.views) || input.views.length === 0) {
    throw new AppError('library.poseViewRequired')
  }

  const existing = input.id ? await findUserPose(input.id) : null
  if (input.id && !existing) {
    throw new AppError('library.poseEditCustomOnly')
  }

  const all = await listPoses()
  const key = poseNameKey(name)
  const duplicate = all.find(
    (group) => poseNameKey(group.name) === key && group.id !== input.id
  )
  if (duplicate) {
    throw new AppError('library.poseNameDuplicate', { name: duplicate.name })
  }

  const libraryRoot = await getLibraryRoot()
  const posesRoot = join(libraryRoot, POSES_FOLDER)
  await fs.mkdir(posesRoot, { recursive: true })

  const folder = existing
    ? existing.id.slice(POSES_FOLDER.length + 1)
    : await uniquePoseFolder(libraryRoot, name)
  const groupId = `${POSES_FOLDER}/${folder}`
  const poseDir = join(posesRoot, folder)
  await fs.mkdir(join(poseDir, 'views'), { recursive: true })

  const existingById = new Map(
    (existing?.views ?? []).map((view) => [view.id, view])
  )
  const views: PoseView[] = []
  const seenAngles = new Set<PoseAngle>()

  for (const viewInput of input.views) {
    if (!isPoseAngle(viewInput.angle)) {
      throw new AppError('library.poseAngleInvalid')
    }
    if (seenAngles.has(viewInput.angle)) {
      throw new AppError('library.poseAngleDuplicate', { angle: viewInput.angle })
    }
    seenAngles.add(viewInput.angle)

    const angleKey = POSE_ANGLE_KEYS[viewInput.angle]
    const viewId = poseViewId(groupId, viewInput.angle)
    let relative: string

    if (viewInput.imageSourcePath) {
      const source = viewInput.imageSourcePath
      if (!isImagePath(source)) {
        throw new AppError('library.poseImageFormatInvalid')
      }
      const extension = extname(source).toLowerCase()
      const targetName = `${angleKey}${extension}`
      const target = join(poseDir, 'views', targetName)
      const stat = await fs.stat(source)
      if (stat.size > 20 * 1024 * 1024) {
        throw new AppError('library.poseImageTooLarge')
      }
      await fs.copyFile(source, target)
      relative = `${POSES_FOLDER}/${folder}/views/${targetName}`
    } else if (viewInput.existingPath) {
      assertInside(poseDir, join(libraryRoot, viewInput.existingPath))
      relative = viewInput.existingPath
    } else {
      const previous = existingById.get(viewId)
      if (!previous) throw new AppError('library.poseViewRequired')
      relative = previous.image
    }

    views.push({
      id: viewId,
      angle: viewInput.angle,
      image: relative,
      cover: relative
    })
  }

  const coverView =
    views.find((view) => view.angle === input.coverAngle) ??
    views.find((view) => view.angle === '正面') ??
    views[0]
  const version = Number(existing?.version ?? 0) + 1
  const meta: PoseGroup = {
    id: groupId,
    name,
    nameEn,
    series: 'custom',
    category,
    cover: coverView.cover,
    views,
    source: 'user',
    version
  }

  await fs.writeFile(
    join(poseDir, POSE_META),
    JSON.stringify({ ...meta, updatedAt: new Date().toISOString() }, null, 2),
    'utf8'
  )

  return meta
}

export async function deletePose(id: string): Promise<void> {
  if (!id.startsWith(`${POSES_FOLDER}/`)) {
    throw new AppError('library.poseDeleteCustomOnly')
  }
  const libraryRoot = await getLibraryRoot()
  const posesRoot = resolve(libraryRoot, POSES_FOLDER)
  const target = resolve(libraryRoot, id)
  assertInside(posesRoot, target)
  await fs.rm(target, { recursive: true, force: true })
}

/** 返回姿势视角的绝对路径；scope 只支持 official/global。 */
export async function resolvePoseImage(
  poseId: string,
  scope: 'official' | 'global'
): Promise<string | null> {
  const groups = await listPoses()
  for (const group of groups) {
    const view = group.views.find((item) => item.id === poseId)
    if (!view) continue
    const root =
      scope === 'official'
        ? await existingOfficialRoot()
        : await getLibraryRoot()
    if (!root) return null
    return resolve(root, view.image)
  }
  return null
}

/** 项目打开后检查姿势参考图是否仍然存在。 */
export async function checkPoseRefs(refs: PoseRef[]): Promise<string[]> {
  if (refs.length === 0) return []
  const libraryRoot = await getLibraryRoot()
  const officialRoot = await existingOfficialRoot()
  const projectRoot = getCurrentProjectRoot()
  const missing: string[] = []

  for (const ref of refs) {
    const root =
      ref.scope === 'official'
        ? officialRoot
        : ref.scope === 'global'
          ? libraryRoot
          : projectRoot
    if (!root) {
      missing.push(ref.poseId)
      continue
    }
    try {
      await fs.access(resolve(root, ref.path))
    } catch {
      missing.push(ref.poseId)
    }
  }

  return missing
}

export { POSE_ANGLES, POSE_CATEGORIES }
