import { promises as fs } from 'node:fs'
import { createHash, randomUUID } from 'node:crypto'
import { dirname, join, resolve, relative, isAbsolute } from 'node:path'
import { pathSize } from './storage'
import type {
  TeamAsset,
  TeamAssetCategory,
  TeamAssetKind,
  TeamAssetPatch,
  TeamAssetSection,
  TeamPaletteCard,
  TeamPaletteSaveInput,
  TeamPoseCategory,
  TeamPoseGroup,
  TeamPoseSaveInput,
  TeamPromptTemplate,
  TeamStyleCard,
  TeamStyleSaveInput,
  TeamTemplateSaveInput,
  TeamWorkflowEntry
} from '@shared/team-schema'
import { DEFAULT_LIBRARY_FOLDERS } from '@shared/library-schema'
import { NODE_KINDS } from '@shared/canvas-schema'
import {
  POSE_ANGLES,
  POSE_ANGLE_KEYS,
  POSE_CATEGORIES,
  poseNameKey,
  validatePoseCategoryName,
  validatePoseName,
  validatePoseNameEn,
  type PoseAngle
} from '@shared/pose-schema'
import {
  STYLE_CATEGORIES,
  styleNameKey,
  validateStyleName,
  validateStylePrompt
} from '@shared/style-schema'
import {
  isPaletteRule,
  normalizePaletteColors,
  paletteNameKey,
  validatePaletteName
} from '@shared/palette-schema'
import { workflowPackageSchema } from '@shared/workflow-schema'

interface LibraryIndexFile {
  version: 1
  assets: TeamAsset[]
  /** 团队文件夹路径列表（服务端独立实体，缺失时种入默认八夹） */
  folders?: string[]
}

const MAX_ASSET_BYTES = 20 * 1024 * 1024
const KINDS: TeamAssetKind[] = ['image', 'video', 'audio', 'model', 'text']
const CATEGORIES: TeamAssetCategory[] = [
  'workflow',
  'style',
  'template',
  'project',
  'model'
]

export class LibraryError extends Error {
  constructor(
    readonly code:
      | 'invalid_input'
      | 'not_found'
      | 'forbidden'
      | 'too_large'
      | 'folder_exists'
      | 'folder_not_empty'
      | 'default_folder'
      | 'name_taken'
      | 'category_in_use'
  ) {
    super(code)
  }
}

function isInside(root: string, target: string): boolean {
  const rel = relative(resolve(root), target)
  return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel))
}

/** 团队文件夹路径规范化：相对路径、'/' 分隔；非法返回 null（根目录为 ''）。 */
function normalizeFolder(folder: unknown): string | null {
  if (folder === undefined || folder === null) return ''
  if (typeof folder !== 'string') return null
  const segments = folder.trim().replace(/\\/g, '/').split('/').filter(Boolean)
  if (segments.length === 0) return ''
  if (segments.length > 8) return null
  for (const segment of segments) {
    if (
      segment === '.' ||
      segment === '..' ||
      segment.length > 64 ||
      /[\u0000-\u001f]/.test(segment)
    ) {
      return null
    }
  }
  const joined = segments.join('/')
  return joined.length > 256 ? null : joined
}

function normalizeTags(input: unknown): string[] {
  if (!Array.isArray(input)) return []
  return [
    ...new Set(
      input
        .filter((tag): tag is string => typeof tag === 'string')
        .map((tag) => tag.trim())
        .filter((tag) => tag.length > 0 && tag.length <= 40)
    )
  ].slice(0, 20)
}

interface PoseStoreFile {
  groups: TeamPoseGroup[]
  categories: TeamPoseCategory[]
}

export class AssetLibrary {
  private readonly root: string
  private readonly indexPath: string
  private readonly filesRoot: string
  private assets: TeamAsset[] = []
  private folders: string[] = []
  private loaded = false

  // 特殊库结构化集合（与本地同构：姿势/风格/提示词/配色/工作流各一集合文件）
  private specialLoaded = false
  private poseGroups: TeamPoseGroup[] = []
  private poseCategories: TeamPoseCategory[] = []
  private styleCards: TeamStyleCard[] = []
  private promptTemplates: TeamPromptTemplate[] = []
  private paletteCards: TeamPaletteCard[] = []
  private workflowEntries: TeamWorkflowEntry[] = []

  constructor(dataDir: string) {
    this.root = resolve(dataDir, 'library')
    this.indexPath = join(this.root, 'index.json')
    this.filesRoot = join(this.root, 'files')
  }

  private storePath(file: string): string {
    return join(this.root, file)
  }

  private async readStore<T>(file: string, fallback: T): Promise<T> {
    try {
      return JSON.parse(await fs.readFile(this.storePath(file), 'utf8')) as T
    } catch {
      return fallback
    }
  }

  private async writeStore(file: string, data: unknown): Promise<void> {
    const path = this.storePath(file)
    await fs.mkdir(dirname(path), { recursive: true })
    const temp = `${path}.tmp`
    await fs.writeFile(temp, `${JSON.stringify(data, null, 2)}\n`, 'utf8')
    await fs.rename(temp, path)
  }

  private async ensureSpecialLoaded(): Promise<void> {
    if (this.specialLoaded) return
    const poseFile = await this.readStore<Partial<PoseStoreFile>>('poses.json', {})
    this.poseGroups = Array.isArray(poseFile.groups) ? poseFile.groups : []
    this.poseCategories = Array.isArray(poseFile.categories)
      ? poseFile.categories
      : []
    this.styleCards =
      (await this.readStore<TeamStyleCard[] | null>('styles.json', null)) ?? []
    this.promptTemplates =
      (await this.readStore<TeamPromptTemplate[] | null>('templates.json', null)) ??
      []
    this.paletteCards =
      (await this.readStore<TeamPaletteCard[] | null>('palettes.json', null)) ?? []
    this.workflowEntries =
      (await this.readStore<TeamWorkflowEntry[] | null>('workflows.json', null)) ??
      []
    this.specialLoaded = true
  }

  private async persistPoses(): Promise<void> {
    await this.writeStore('poses.json', {
      groups: this.poseGroups,
      categories: this.poseCategories
    } satisfies PoseStoreFile)
  }

  private async persistStyles(): Promise<void> {
    await this.writeStore('styles.json', this.styleCards)
  }

  private async persistTemplates(): Promise<void> {
    await this.writeStore('templates.json', this.promptTemplates)
  }

  private async persistPalettes(): Promise<void> {
    await this.writeStore('palettes.json', this.paletteCards)
  }

  private async persistWorkflows(): Promise<void> {
    await this.writeStore('workflows.json', this.workflowEntries)
  }

  /** 本地/官方之外的编辑权限：管理员放行；官方区或非本人一律拒绝（与通用资产一致）。 */
  private assertCanEdit(
    ownerId: string,
    section: TeamAssetSection,
    userId: string,
    isAdmin: boolean
  ): void {
    if (isAdmin) return
    if (section === 'official' || ownerId !== userId) {
      throw new LibraryError('forbidden')
    }
  }

  /** 校验 `team:<assetId>` 引用指向未软删的对应类型资产。 */
  private assertTeamRef(ref: string, kind: TeamAssetKind): void {
    if (!ref.startsWith('team:')) throw new LibraryError('invalid_input')
    const asset = this.assets.find(
      (item) => item.id === ref.slice('team:'.length) && !item.deletedAt
    )
    if (!asset || asset.kind !== kind) throw new LibraryError('invalid_input')
  }

  /** 内容寻址写入任意大小字节（工作流包专用，不受通用资产 20MB 上限约束）。 */
  private async putBytes(bytes: Buffer): Promise<string> {
    const hash = createHash('sha256').update(bytes).digest('hex')
    const file = join(this.filesRoot, hash)
    if (!isInside(this.filesRoot, file)) throw new LibraryError('invalid_input')
    await fs.mkdir(this.filesRoot, { recursive: true })
    try {
      await fs.access(file)
    } catch {
      await fs.writeFile(file, bytes)
    }
    return hash
  }

  get libraryRoot(): string {
    return this.root
  }

  private async load(): Promise<void> {
    if (this.loaded) return
    try {
      const raw = JSON.parse(
        await fs.readFile(this.indexPath, 'utf8')
      ) as LibraryIndexFile
      this.assets = Array.isArray(raw.assets) ? raw.assets : []
      const folders = Array.isArray(raw.folders)
        ? raw.folders.filter(
            (folder): folder is string =>
              typeof folder === 'string' && normalizeFolder(folder) === folder
          )
        : []
      // 首次运行或旧索引无 folders：种入与本地一致的默认文件夹（内存态，下次 persist 落盘）
      this.folders =
        folders.length > 0 ? folders : [...DEFAULT_LIBRARY_FOLDERS]
    } catch {
      this.assets = []
      this.folders = [...DEFAULT_LIBRARY_FOLDERS]
    }
    this.loaded = true
  }

  private async persist(): Promise<void> {
    await fs.mkdir(dirname(this.indexPath), { recursive: true })
    const temp = `${this.indexPath}.tmp`
    await fs.writeFile(
      temp,
      `${JSON.stringify(
        {
          version: 1,
          assets: this.assets,
          folders: this.folders
        } satisfies LibraryIndexFile,
        null,
        2
      )}\n`,
      'utf8'
    )
    await fs.rename(temp, this.indexPath)
  }

  async scan(): Promise<TeamAsset[]> {
    this.loaded = false
    await this.load()
    return this.list()
  }

  async list(options?: {
    kind?: TeamAssetKind
    section?: TeamAssetSection
    category?: TeamAssetCategory
    /** 文件夹前缀过滤：命中该文件夹及其子夹；未传 = 不过滤（全部） */
    folder?: string
    query?: string
    includeDeleted?: boolean
  }): Promise<TeamAsset[]> {
    await this.load()
    const query = options?.query?.trim().toLowerCase()
    return this.assets
      .filter((asset) => options?.includeDeleted || !asset.deletedAt)
      .filter((asset) => !options?.kind || asset.kind === options.kind)
      .filter((asset) => !options?.section || asset.section === options.section)
      .filter(
        (asset) => !options?.category || asset.category === options.category
      )
      .filter((asset) => {
        if (!options?.folder) return true
        const folder = asset.folder ?? ''
        return folder === options.folder || folder.startsWith(`${options.folder}/`)
      })
      .filter(
        (asset) =>
          !query ||
          asset.name.toLowerCase().includes(query) ||
          asset.tags.some((tag) => tag.toLowerCase().includes(query))
      )
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  }

  async get(id: string): Promise<TeamAsset | null> {
    await this.load()
    return this.assets.find((asset) => asset.id === id && !asset.deletedAt) ?? null
  }

  async add(input: {
    name: string
    kind: TeamAssetKind
    bytes: Buffer
    ownerId: string
    section?: TeamAssetSection
    category?: TeamAssetCategory
    folder?: string
    tags?: unknown
  }): Promise<TeamAsset> {
    await this.load()
    const name = input.name.trim().slice(0, 200)
    if (
      !name ||
      !KINDS.includes(input.kind) ||
      (input.category !== undefined && !CATEGORIES.includes(input.category))
    ) {
      throw new LibraryError('invalid_input')
    }
    const folder = normalizeFolder(input.folder)
    if (folder === null) {
      throw new LibraryError('invalid_input')
    }
    if (input.bytes.length === 0 || input.bytes.length > MAX_ASSET_BYTES) {
      throw new LibraryError('too_large')
    }

    const hash = createHash('sha256').update(input.bytes).digest('hex')
    const existing = this.assets.find(
      (asset) =>
        asset.hash === hash &&
        !asset.deletedAt &&
        (asset.category ?? '') === (input.category ?? '')
    )
    if (existing) return existing

    const file = join(this.filesRoot, hash)
    if (!isInside(this.filesRoot, file)) throw new LibraryError('invalid_input')
    await fs.mkdir(this.filesRoot, { recursive: true })
    try {
      await fs.access(file)
    } catch {
      await fs.writeFile(file, input.bytes)
    }

    const now = new Date().toISOString()
    const asset: TeamAsset = {
      id: `asset_${randomUUID()}`,
      hash,
      kind: input.kind,
      name,
      size: input.bytes.length,
      tags: normalizeTags(input.tags),
      ownerId: input.ownerId,
      section: input.section === 'official' ? 'official' : 'team',
      ...(input.category ? { category: input.category } : {}),
      ...(folder ? { folder } : {}),
      createdAt: now,
      updatedAt: now
    }
    this.assets.push(asset)
    await this.persist()
    return asset
  }

  async remove(id: string, userId: string, isAdmin: boolean): Promise<void> {
    await this.load()
    const asset = this.assets.find((item) => item.id === id && !item.deletedAt)
    if (!asset) throw new LibraryError('not_found')
    if (!isAdmin && (asset.section === 'official' || asset.ownerId !== userId)) {
      throw new LibraryError('forbidden')
    }
    asset.deletedAt = new Date().toISOString()
    asset.updatedAt = asset.deletedAt
    await this.persist()
  }

  async restore(id: string, userId: string, isAdmin: boolean): Promise<TeamAsset> {
    await this.load()
    const asset = this.assets.find((item) => item.id === id)
    if (!asset) throw new LibraryError('not_found')
    if (!isAdmin && (asset.section === 'official' || asset.ownerId !== userId)) {
      throw new LibraryError('forbidden')
    }
    delete asset.deletedAt
    asset.updatedAt = new Date().toISOString()
    await this.persist()
    return asset
  }

  async fileFor(id: string): Promise<{ asset: TeamAsset; file: string } | null> {
    const asset = await this.get(id)
    if (!asset) return null
    const file = join(this.filesRoot, asset.hash)
    if (!isInside(this.filesRoot, file)) return null
    return { asset, file }
  }

  async listFolders(): Promise<string[]> {
    await this.load()
    return [...this.folders]
  }

  private assertEditableFolder(path: string): void {
    if ((DEFAULT_LIBRARY_FOLDERS as readonly string[]).includes(path)) {
      throw new LibraryError('default_folder')
    }
  }

  private normalizeFolderName(name: unknown): string | null {
    if (typeof name !== 'string') return null
    const trimmed = name.trim()
    if (
      !trimmed ||
      trimmed.length > 64 ||
      /[/\\\u0000-\u001f]/.test(trimmed) ||
      trimmed === '.' ||
      trimmed === '..'
    ) {
      return null
    }
    return trimmed
  }

  async createFolder(parentInput: unknown, nameInput: unknown): Promise<string> {
    await this.load()
    const parent = normalizeFolder(parentInput)
    const name = this.normalizeFolderName(nameInput)
    if (parent === null || !name) throw new LibraryError('invalid_input')
    if (parent && !this.folders.includes(parent)) {
      throw new LibraryError('not_found')
    }
    const path = parent ? `${parent}/${name}` : name
    if (normalizeFolder(path) === null) throw new LibraryError('invalid_input')
    if (this.folders.includes(path)) throw new LibraryError('folder_exists')
    this.folders.push(path)
    await this.persist()
    return path
  }

  async renameFolder(pathInput: unknown, nameInput: unknown): Promise<string> {
    await this.load()
    const path = normalizeFolder(pathInput)
    const name = this.normalizeFolderName(nameInput)
    if (!path || !name) throw new LibraryError('invalid_input')
    this.assertEditableFolder(path)
    if (!this.folders.includes(path)) throw new LibraryError('not_found')
    const parent = path.split('/').slice(0, -1).join('/')
    const target = parent ? `${parent}/${name}` : name
    if (target === path) return path
    if (this.folders.includes(target)) throw new LibraryError('folder_exists')
    this.folders = this.folders.map((folder) =>
      folder === path || folder.startsWith(`${path}/`)
        ? `${target}${folder.slice(path.length)}`
        : folder
    )
    for (const asset of this.assets) {
      if (asset.folder === path || asset.folder?.startsWith(`${path}/`)) {
        asset.folder = `${target}${(asset.folder ?? '').slice(path.length)}`
        asset.updatedAt = new Date().toISOString()
      }
    }
    await this.persist()
    return target
  }

  async deleteFolder(pathInput: unknown): Promise<void> {
    await this.load()
    const path = normalizeFolder(pathInput)
    if (!path) throw new LibraryError('invalid_input')
    this.assertEditableFolder(path)
    if (!this.folders.includes(path)) throw new LibraryError('not_found')
    const hasAssets = this.assets.some(
      (asset) =>
        !asset.deletedAt &&
        (asset.folder === path || asset.folder?.startsWith(`${path}/`))
    )
    const hasChildren = this.folders.some((folder) =>
      folder.startsWith(`${path}/`)
    )
    if (hasAssets || hasChildren) throw new LibraryError('folder_not_empty')
    this.folders = this.folders.filter((folder) => folder !== path)
    await this.persist()
  }

  async stats(): Promise<{ count: number; bytes: number }> {
    await this.load()
    const active = this.assets.filter((asset) => !asset.deletedAt)
    return {
      count: active.length,
      bytes: active.reduce((sum, asset) => sum + asset.size, 0)
    }
  }

  /** 文件按 sha256 去重后的实际占用，用于总配额判断。 */
  async usageBytes(): Promise<number> {
    return pathSize(this.filesRoot)
  }

  /** 普通资产原地编辑：改名 / 移动文件夹 / 改标签（团队网格对齐本地 AssetGrid）。 */
  async updateAsset(
    id: string,
    patch: TeamAssetPatch,
    userId: string,
    isAdmin: boolean
  ): Promise<TeamAsset> {
    await this.load()
    const asset = this.assets.find((item) => item.id === id && !item.deletedAt)
    if (!asset) throw new LibraryError('not_found')
    this.assertCanEdit(asset.ownerId, asset.section, userId, isAdmin)
    if (patch.name !== undefined) {
      const name = patch.name.trim()
      if (!name || name.length > 200) throw new LibraryError('invalid_input')
      asset.name = name
    }
    if (patch.folder !== undefined) {
      const folder = normalizeFolder(patch.folder)
      if (folder === null) throw new LibraryError('invalid_input')
      if (folder) asset.folder = folder
      else delete asset.folder
    }
    if (patch.tags !== undefined) {
      asset.tags = normalizeTags(patch.tags)
    }
    asset.updatedAt = new Date().toISOString()
    await this.persist()
    return asset
  }

  async listPoses(): Promise<TeamPoseGroup[]> {
    await this.ensureSpecialLoaded()
    return this.poseGroups
      .filter((group) => !group.deletedAt)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
  }

  async savePose(
    input: TeamPoseSaveInput,
    userId: string,
    isAdmin: boolean
  ): Promise<TeamPoseGroup> {
    await this.load()
    await this.ensureSpecialLoaded()
    const name = input.name.trim()
    const nameEn = (input.nameEn ?? '').trim()
    if (validatePoseName(name) || validatePoseNameEn(nameEn)) {
      throw new LibraryError('invalid_input')
    }
    const category = input.category.trim()
    const knownCategory =
      (POSE_CATEGORIES as readonly string[]).includes(category) ||
      this.poseCategories.some((item) => item.entry.name === category)
    if (!category || !knownCategory) throw new LibraryError('invalid_input')
    if (!Array.isArray(input.views) || input.views.length === 0) {
      throw new LibraryError('invalid_input')
    }
    const seenAngles = new Set<string>()
    for (const view of input.views) {
      if (
        !(POSE_ANGLES as readonly string[]).includes(view.angle) ||
        seenAngles.has(view.angle) ||
        typeof view.image !== 'string'
      ) {
        throw new LibraryError('invalid_input')
      }
      seenAngles.add(view.angle)
      this.assertTeamRef(view.image, 'image')
    }
    const existing = input.id
      ? this.poseGroups.find((group) => group.id === input.id && !group.deletedAt)
      : undefined
    if (input.id && !existing) throw new LibraryError('not_found')
    if (existing) {
      this.assertCanEdit(existing.ownerId, existing.section, userId, isAdmin)
    }
    const nameKey = poseNameKey(name)
    const duplicated = this.poseGroups.some(
      (group) =>
        !group.deletedAt &&
        group.id !== existing?.id &&
        poseNameKey(group.name) === nameKey
    )
    if (duplicated) throw new LibraryError('name_taken')

    const now = new Date().toISOString()
    const groupId = existing?.id ?? `pose_${randomUUID()}`
    const views = input.views.map((view) => ({
      id: `${groupId}/${POSE_ANGLE_KEYS[view.angle as PoseAngle]}`,
      angle: view.angle,
      image: view.image,
      cover: view.image
    }))
    const coverView =
      views.find(
        (view) => input.coverAngle && view.angle === input.coverAngle
      ) ??
      views.find((view) => view.angle === '正面') ??
      views[0]
    const group: TeamPoseGroup = {
      id: groupId,
      name,
      nameEn,
      series: 'custom',
      category,
      cover: coverView.image,
      views,
      source: 'user',
      version: (existing?.version ?? 0) + 1,
      ownerId: existing?.ownerId ?? userId,
      section: existing?.section ?? 'team',
      createdAt: existing?.createdAt ?? now,
      updatedAt: now
    }
    if (existing) {
      this.poseGroups = this.poseGroups.map((item) =>
        item.id === group.id ? group : item
      )
    } else {
      this.poseGroups.push(group)
    }
    await this.persistPoses()
    return group
  }

  async deletePose(id: string, userId: string, isAdmin: boolean): Promise<void> {
    await this.ensureSpecialLoaded()
    const group = this.poseGroups.find(
      (item) => item.id === id && !item.deletedAt
    )
    if (!group) throw new LibraryError('not_found')
    this.assertCanEdit(group.ownerId, group.section, userId, isAdmin)
    group.deletedAt = new Date().toISOString()
    group.updatedAt = group.deletedAt
    await this.persistPoses()
  }

  async listPoseCategories(): Promise<TeamPoseCategory[]> {
    await this.ensureSpecialLoaded()
    return [...this.poseCategories]
  }

  async savePoseCategory(
    nameInput: unknown,
    userId: string
  ): Promise<TeamPoseCategory> {
    await this.ensureSpecialLoaded()
    const name = typeof nameInput === 'string' ? nameInput.trim() : ''
    if (validatePoseCategoryName(name)) throw new LibraryError('invalid_input')
    const exists =
      (POSE_CATEGORIES as readonly string[]).includes(name) ||
      this.poseCategories.some((item) => item.entry.name === name)
    if (exists) throw new LibraryError('name_taken')
    const category: TeamPoseCategory = {
      entry: { name, source: 'user' },
      ownerId: userId,
      section: 'team',
      createdAt: new Date().toISOString()
    }
    this.poseCategories.push(category)
    await this.persistPoses()
    return category
  }

  async renamePoseCategory(
    nameInput: unknown,
    newNameInput: unknown
  ): Promise<TeamPoseCategory> {
    await this.ensureSpecialLoaded()
    const name = typeof nameInput === 'string' ? nameInput.trim() : ''
    const next = typeof newNameInput === 'string' ? newNameInput.trim() : ''
    if (validatePoseCategoryName(next)) throw new LibraryError('invalid_input')
    const target = this.poseCategories.find((item) => item.entry.name === name)
    if (!target) throw new LibraryError('not_found')
    const conflict =
      (POSE_CATEGORIES as readonly string[]).includes(next) ||
      this.poseCategories.some(
        (item) => item !== target && item.entry.name === next
      )
    if (conflict) throw new LibraryError('name_taken')
    target.entry = { name: next, source: 'user' }
    for (const group of this.poseGroups) {
      if (group.category === name) group.category = next
    }
    await this.persistPoses()
    return target
  }

  async deletePoseCategory(nameInput: unknown): Promise<void> {
    await this.ensureSpecialLoaded()
    const name = typeof nameInput === 'string' ? nameInput.trim() : ''
    const target = this.poseCategories.find((item) => item.entry.name === name)
    if (!target) throw new LibraryError('not_found')
    const inUse = this.poseGroups.some(
      (group) => !group.deletedAt && group.category === name
    )
    if (inUse) throw new LibraryError('category_in_use')
    this.poseCategories = this.poseCategories.filter((item) => item !== target)
    await this.persistPoses()
  }

  async listStyles(): Promise<TeamStyleCard[]> {
    await this.ensureSpecialLoaded()
    return this.styleCards
      .filter((item) => !item.deletedAt)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
  }

  async saveStyle(
    input: TeamStyleSaveInput,
    userId: string,
    isAdmin: boolean
  ): Promise<TeamStyleCard> {
    await this.load()
    await this.ensureSpecialLoaded()
    const name = input.name.trim()
    const prompt = input.prompt.trim()
    if (validateStyleName(name) || validateStylePrompt(prompt)) {
      throw new LibraryError('invalid_input')
    }
    if (!(STYLE_CATEGORIES as readonly string[]).includes(input.category)) {
      throw new LibraryError('invalid_input')
    }
    if (input.cover !== undefined && input.cover !== '') {
      this.assertTeamRef(input.cover, 'image')
    }
    const existing = input.id
      ? this.styleCards.find((item) => item.id === input.id && !item.deletedAt)
      : undefined
    if (input.id && !existing) throw new LibraryError('not_found')
    if (existing) {
      this.assertCanEdit(existing.ownerId, existing.section, userId, isAdmin)
    }
    const cover = input.cover || existing?.cover || ''
    if (!cover) throw new LibraryError('invalid_input')
    const nameKey = styleNameKey(name)
    const duplicated = this.styleCards.some(
      (item) =>
        !item.deletedAt &&
        item.id !== existing?.id &&
        styleNameKey(item.name) === nameKey
    )
    if (duplicated) throw new LibraryError('name_taken')

    const now = new Date().toISOString()
    const card: TeamStyleCard = {
      id: existing?.id ?? `style_${randomUUID()}`,
      name,
      category: input.category,
      cover,
      prompt,
      version: (existing?.version ?? 0) + 1,
      source: 'user',
      ownerId: existing?.ownerId ?? userId,
      section: existing?.section ?? 'team',
      createdAt: existing?.createdAt ?? now,
      updatedAt: now
    }
    if (existing) {
      this.styleCards = this.styleCards.map((item) =>
        item.id === card.id ? card : item
      )
    } else {
      this.styleCards.push(card)
    }
    await this.persistStyles()
    return card
  }

  async deleteStyle(id: string, userId: string, isAdmin: boolean): Promise<void> {
    await this.ensureSpecialLoaded()
    const card = this.styleCards.find(
      (item) => item.id === id && !item.deletedAt
    )
    if (!card) throw new LibraryError('not_found')
    this.assertCanEdit(card.ownerId, card.section, userId, isAdmin)
    card.deletedAt = new Date().toISOString()
    card.updatedAt = card.deletedAt
    await this.persistStyles()
  }

  async listTemplates(): Promise<TeamPromptTemplate[]> {
    await this.ensureSpecialLoaded()
    return this.promptTemplates
      .filter((item) => !item.deletedAt)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
  }

  async saveTemplate(
    input: TeamTemplateSaveInput,
    userId: string,
    isAdmin: boolean
  ): Promise<TeamPromptTemplate> {
    await this.ensureSpecialLoaded()
    const name = input.name.trim()
    if (
      !name ||
      name.length > 80 ||
      /[\\/:*?"<>|]/.test(name) ||
      !input.prompt.trim() ||
      !(NODE_KINDS as readonly string[]).includes(input.kind)
    ) {
      throw new LibraryError('invalid_input')
    }
    const existing = input.id
      ? this.promptTemplates.find(
          (item) => item.id === input.id && !item.deletedAt
        )
      : undefined
    if (input.id && !existing) throw new LibraryError('not_found')
    if (existing) {
      this.assertCanEdit(existing.ownerId, existing.section, userId, isAdmin)
    }
    const nameKey = poseNameKey(name)
    const duplicated = this.promptTemplates.some(
      (item) =>
        !item.deletedAt &&
        item.id !== existing?.id &&
        poseNameKey(item.name) === nameKey
    )
    if (duplicated) throw new LibraryError('name_taken')

    const now = new Date().toISOString()
    const template: TeamPromptTemplate = {
      id: existing?.id ?? `tpl_${randomUUID()}`,
      name,
      kind: input.kind,
      prompt: input.prompt.trim(),
      source: 'user',
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
      ownerId: existing?.ownerId ?? userId,
      section: existing?.section ?? 'team'
    }
    if (existing) {
      this.promptTemplates = this.promptTemplates.map((item) =>
        item.id === template.id ? template : item
      )
    } else {
      this.promptTemplates.push(template)
    }
    await this.persistTemplates()
    return template
  }

  async deleteTemplate(
    id: string,
    userId: string,
    isAdmin: boolean
  ): Promise<void> {
    await this.ensureSpecialLoaded()
    const template = this.promptTemplates.find(
      (item) => item.id === id && !item.deletedAt
    )
    if (!template) throw new LibraryError('not_found')
    this.assertCanEdit(template.ownerId, template.section, userId, isAdmin)
    template.deletedAt = new Date().toISOString()
    template.updatedAt = template.deletedAt
    await this.persistTemplates()
  }

  async listPalettes(): Promise<TeamPaletteCard[]> {
    await this.ensureSpecialLoaded()
    return this.paletteCards
      .filter((item) => !item.deletedAt)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
  }

  async savePalette(
    input: TeamPaletteSaveInput,
    userId: string,
    isAdmin: boolean
  ): Promise<TeamPaletteCard> {
    await this.ensureSpecialLoaded()
    const name = input.name.trim()
    if (validatePaletteName(name)) throw new LibraryError('invalid_input')
    const colors = normalizePaletteColors(
      Array.isArray(input.colors) ? input.colors : []
    )
    if (!colors || !isPaletteRule(input.rule)) {
      throw new LibraryError('invalid_input')
    }
    const existing = input.id
      ? this.paletteCards.find(
          (item) => item.id === input.id && !item.deletedAt
        )
      : undefined
    if (input.id && !existing) throw new LibraryError('not_found')
    if (existing) {
      this.assertCanEdit(existing.ownerId, existing.section, userId, isAdmin)
    }
    const nameKey = paletteNameKey(name)
    const duplicated = this.paletteCards.some(
      (item) =>
        !item.deletedAt &&
        item.id !== existing?.id &&
        paletteNameKey(item.name) === nameKey
    )
    if (duplicated) throw new LibraryError('name_taken')

    const now = new Date().toISOString()
    const card: TeamPaletteCard = {
      id: existing?.id ?? `pal_${randomUUID()}`,
      name,
      ...(input.nameEn?.trim() ? { nameEn: input.nameEn.trim() } : {}),
      colors,
      rule: input.rule,
      version: (existing?.version ?? 0) + 1,
      source: 'user',
      ownerId: existing?.ownerId ?? userId,
      section: existing?.section ?? 'team',
      createdAt: existing?.createdAt ?? now,
      updatedAt: now
    }
    if (existing) {
      this.paletteCards = this.paletteCards.map((item) =>
        item.id === card.id ? card : item
      )
    } else {
      this.paletteCards.push(card)
    }
    await this.persistPalettes()
    return card
  }

  async deletePalette(
    id: string,
    userId: string,
    isAdmin: boolean
  ): Promise<void> {
    await this.ensureSpecialLoaded()
    const card = this.paletteCards.find(
      (item) => item.id === id && !item.deletedAt
    )
    if (!card) throw new LibraryError('not_found')
    this.assertCanEdit(card.ownerId, card.section, userId, isAdmin)
    card.deletedAt = new Date().toISOString()
    card.updatedAt = card.deletedAt
    await this.persistPalettes()
  }

  async listWorkflows(): Promise<TeamWorkflowEntry[]> {
    await this.ensureSpecialLoaded()
    return this.workflowEntries
      .filter((item) => !item.deletedAt)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
  }

  /** 工作流专用创建：包体不限大小（决策 4），仅走内容寻址落盘 + zod 校验。 */
  async createWorkflow(
    input: {
      name: string
      description?: string
      packageBytes: Buffer
      thumbnailSvg?: string
    },
    userId: string
  ): Promise<TeamWorkflowEntry> {
    await this.ensureSpecialLoaded()
    const name = input.name.trim()
    if (!name || name.length > 60 || input.packageBytes.length === 0) {
      throw new LibraryError('invalid_input')
    }
    if (input.thumbnailSvg && input.thumbnailSvg.length > 8 * 1024 * 1024) {
      throw new LibraryError('too_large')
    }
    let parsed: { meta: TeamWorkflowEntry['meta'] }
    try {
      parsed = workflowPackageSchema.parse(
        JSON.parse(input.packageBytes.toString('utf8'))
      )
    } catch {
      throw new LibraryError('invalid_input')
    }
    const hash = await this.putBytes(input.packageBytes)
    const now = new Date().toISOString()
    const entry: TeamWorkflowEntry = {
      id: `wf_${randomUUID()}`,
      name,
      ...(input.description?.trim()
        ? { description: input.description.trim().slice(0, 500) }
        : {}),
      createdAt: now,
      updatedAt: now,
      ownerId: userId,
      section: 'team',
      meta: parsed.meta,
      ...(input.thumbnailSvg ? { thumbnailSvg: input.thumbnailSvg } : {}),
      packageHash: hash
    }
    this.workflowEntries.push(entry)
    await this.persistWorkflows()
    return entry
  }

  async updateWorkflowMeta(
    id: string,
    patch: { name?: string; description?: string },
    userId: string,
    isAdmin: boolean
  ): Promise<TeamWorkflowEntry> {
    await this.ensureSpecialLoaded()
    const entry = this.workflowEntries.find(
      (item) => item.id === id && !item.deletedAt
    )
    if (!entry) throw new LibraryError('not_found')
    this.assertCanEdit(entry.ownerId, entry.section, userId, isAdmin)
    if (patch.name !== undefined) {
      const name = patch.name.trim()
      if (!name || name.length > 60) throw new LibraryError('invalid_input')
      entry.name = name
    }
    if (patch.description !== undefined) {
      const description = patch.description.trim().slice(0, 500)
      if (description) entry.description = description
      else delete entry.description
    }
    entry.updatedAt = new Date().toISOString()
    await this.persistWorkflows()
    return entry
  }

  async deleteWorkflow(
    id: string,
    userId: string,
    isAdmin: boolean
  ): Promise<void> {
    await this.ensureSpecialLoaded()
    const entry = this.workflowEntries.find(
      (item) => item.id === id && !item.deletedAt
    )
    if (!entry) throw new LibraryError('not_found')
    this.assertCanEdit(entry.ownerId, entry.section, userId, isAdmin)
    entry.deletedAt = new Date().toISOString()
    entry.updatedAt = entry.deletedAt
    await this.persistWorkflows()
  }

  async workflowPackageBytes(id: string): Promise<Buffer | null> {
    await this.ensureSpecialLoaded()
    const entry = this.workflowEntries.find(
      (item) => item.id === id && !item.deletedAt
    )
    if (!entry) return null
    const file = join(this.filesRoot, entry.packageHash)
    if (!isInside(this.filesRoot, file)) return null
    try {
      return await fs.readFile(file)
    } catch {
      return null
    }
  }

  reload(): void {
    this.loaded = false
    this.assets = []
    this.specialLoaded = false
  }
}
