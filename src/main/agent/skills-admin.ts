import { promises as fs } from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'
import {
  MAX_SKILL_DESCRIPTION_LENGTH,
  MAX_SKILL_UPLOAD_BYTES,
  MAX_SKILL_UPLOAD_FILES,
  SKILL_NAME_PATTERN,
  SKILL_PIPELINE_ROLES,
  normalizeSkillPath,
  parseSkillMarkdown,
  type SkillAdminEntry,
  type SkillCloneInput,
  type SkillFileContent,
  type SkillFileEntry,
  type SkillOverrideInput,
  type SkillPipelineRole,
  type SkillScope,
  type SkillUploadFolder,
  type SkillUploadResult,
  type SkillWriteInput
} from '@shared/skills'
import { AppError } from '@shared/errors'
import {
  builtinSkillsDirectory,
  isWithin,
  projectSkillsDirectory,
  readSkillManifest,
  skillLocations
} from './skills'
import {
  loadSkillOverrides,
  removeSkillOverride,
  saveSkillOverride,
  skillOverrideKey
} from './skills-config'

const BINARY_EXTENSIONS = new Set([
  'png',
  'jpg',
  'jpeg',
  'webp',
  'gif',
  'bmp',
  'ico',
  'mp4',
  'webm',
  'mov',
  'mp3',
  'wav',
  'm4a',
  'zip',
  'gz',
  'pdf',
  'woff',
  'woff2',
  'ttf'
])

export function isBinaryPath(path: string): boolean {
  const ext = path.split('.').pop()?.toLowerCase() ?? ''
  return BINARY_EXTENSIONS.has(ext)
}

function assertName(name: string): string {
  if (!SKILL_NAME_PATTERN.test(name)) {
    throw new AppError('skills.nameInvalid')
  }
  return name
}

function assertEditableScope(scope: SkillScope): asserts scope is 'global' | 'project' {
  if (scope === 'builtin') throw new AppError('skills.builtinReadonly')
}

function assertDescription(description: string): void {
  if (
    !description.trim() ||
    description.length > MAX_SKILL_DESCRIPTION_LENGTH ||
    description.includes('\n')
  ) {
    throw new AppError('skills.descriptionInvalid', {
      max: MAX_SKILL_DESCRIPTION_LENGTH
    })
  }
}

function assertVersion(version?: string): string | undefined {
  if (version === undefined || version.trim() === '') return undefined
  const value = version.trim()
  if (value.length > 100 || value.includes('\n')) {
    throw new AppError('skills.versionInvalid')
  }
  return value
}

function locationFor(root: string, scope: SkillScope) {
  const location = skillLocations(root).find((item) => item.scope === scope)
  if (!location) throw new AppError('skills.scopeInvalid')
  return location
}

function skillDirectory(root: string, scope: SkillScope, name: string): string {
  return join(locationFor(root, scope).directory, assertName(name))
}

export function skillScopeDirectory(
  root: string,
  scope: SkillScope
): string {
  return locationFor(root, scope).directory
}

function serializeSkill(input: {
  name: string
  description: string
  version?: string
  body: string
  disableModelInvocation?: boolean
}): string {
  const lines = [
    '---',
    `name: ${input.name}`,
    `description: ${input.description.trim()}`,
    ...(input.version ? [`version: ${input.version}`] : []),
    ...(input.disableModelInvocation
      ? ['disableModelInvocation: true']
      : []),
    '---',
    '',
    input.body.trim(),
    ''
  ]
  return lines.join('\n')
}

async function writeSkillFile(file: string, content: string): Promise<void> {
  await fs.mkdir(dirname(file), { recursive: true })
  const tmp = `${file}.${process.pid}.tmp`
  await fs.writeFile(tmp, content, 'utf8')
  await fs.rename(tmp, file)
}

async function readBuiltinPipelineRoles(): Promise<
  Record<string, SkillPipelineRole>
> {
  try {
    const raw = await fs.readFile(
      join(builtinSkillsDirectory(), 'pipeline-roles.json'),
      'utf8'
    )
    const parsed = JSON.parse(raw) as Record<string, string>
    const roles: Record<string, SkillPipelineRole> = {}
    for (const [name, role] of Object.entries(parsed)) {
      if (
        (SKILL_PIPELINE_ROLES as readonly string[]).includes(role)
      ) {
        roles[name] = role as SkillPipelineRole
      }
    }
    return roles
  } catch {
    return {}
  }
}

export async function listSkillAdmin(root: string): Promise<SkillAdminEntry[]> {
  const overrides = await loadSkillOverrides(root)
  const entries: SkillAdminEntry[] = []
  const builtinRoles = await readBuiltinPipelineRoles()

  for (const location of skillLocations(root)) {
    let directories
    try {
      directories = await fs.readdir(location.directory, {
        withFileTypes: true
      })
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') continue
      throw error
    }

    for (const entry of directories) {
      if (!entry.isDirectory() || entry.name.startsWith('.')) continue
      const summary = await readSkillManifest(
        join(location.directory, entry.name),
        location.scope
      )
      if (!summary) continue

      const override = overrides[skillOverrideKey(location.scope, summary.name)]
      const pipelineRole =
        override?.pipelineRole ??
        (location.scope === 'builtin' ? builtinRoles[summary.name] : undefined)
      entries.push({
        ...summary,
        ...(pipelineRole ? { pipelineRole } : {}),
        ...(override?.pipelineRole
          ? { pipelineRole: override.pipelineRole }
          : {}),
        disableModelInvocation:
          override?.disableModelInvocation ??
          summary.disableModelInvocation ??
          false,
        enabled: override?.enabled !== false,
        editable: location.scope !== 'builtin'
      })
    }
  }

  const priority: Record<SkillScope, number> = {
    builtin: 0,
    global: 1,
    project: 2
  }
  for (const entry of entries) {
    const shadow = entries.find(
      (other) =>
        other.name === entry.name &&
        priority[other.scope] > priority[entry.scope]
    )
    if (shadow) entry.shadowedBy = shadow.scope
  }

  return entries.sort((left, right) => {
    const scopeDiff = priority[left.scope] - priority[right.scope]
    return scopeDiff !== 0
      ? scopeDiff
      : left.name.localeCompare(right.name)
  })
}

async function findAdminEntry(
  root: string,
  scope: SkillScope,
  name: string
): Promise<SkillAdminEntry | null> {
  const entries = await listSkillAdmin(root)
  return (
    entries.find(
      (entry) => entry.scope === scope && entry.name === name
    ) ?? null
  )
}

export async function createSkill(
  root: string,
  input: SkillWriteInput
): Promise<SkillAdminEntry> {
  assertEditableScope(input.scope)
  assertName(input.name)
  assertDescription(input.description)
  const version = assertVersion(input.version)
  if (input.body.length > 256 * 1024) throw new AppError('skills.bodyTooLarge')

  const directory = skillDirectory(root, input.scope, input.name)
  try {
    await fs.access(directory)
    throw new AppError('skills.alreadyExists')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
  }

  await fs.mkdir(join(directory, 'references'), { recursive: true })
  await fs.mkdir(join(directory, 'assets'), { recursive: true })
  await writeSkillFile(
    join(directory, 'SKILL.md'),
    serializeSkill({
      name: input.name,
      description: input.description,
      ...(version ? { version } : {}),
      body: input.body
    })
  )

  const created = await findAdminEntry(root, input.scope, input.name)
  if (!created) throw new AppError('skills.createFailed')
  return created
}

export async function saveSkill(
  root: string,
  input: SkillWriteInput
): Promise<SkillAdminEntry> {
  assertEditableScope(input.scope)
  assertName(input.name)
  assertDescription(input.description)
  const version = assertVersion(input.version)
  if (input.body.length > 256 * 1024) throw new AppError('skills.bodyTooLarge')

  const directory = skillDirectory(root, input.scope, input.name)
  const existing = await readSkillManifest(directory, input.scope)
  if (!existing) throw new AppError('skills.saveTargetMissing')

  await writeSkillFile(
    join(directory, 'SKILL.md'),
    serializeSkill({
      name: input.name,
      description: input.description,
      ...(version ? { version } : {}),
      body: input.body,
      ...(existing.disableModelInvocation
        ? { disableModelInvocation: true }
        : {})
    })
  )

  const saved = await findAdminEntry(root, input.scope, input.name)
  if (!saved) throw new AppError('skills.saveFailed')
  return saved
}

export async function deleteSkill(
  root: string,
  scope: SkillScope,
  name: string
): Promise<void> {
  assertEditableScope(scope)
  const directory = skillDirectory(root, scope, name)
  const parent = locationFor(root, scope).directory
  let realParent: string
  let realDirectory: string
  try {
    realParent = await fs.realpath(parent)
    realDirectory = await fs.realpath(directory)
  } catch {
    throw new AppError('skills.deleteTargetMissing')
  }
  if (!isWithin(realParent, realDirectory)) {
    throw new AppError('skills.directoryOutsideRoot')
  }
  await fs.rm(realDirectory, { recursive: true, force: true })
  await removeSkillOverride(root, scope, name)
}

export async function readSkillFile(
  root: string,
  input: { scope: SkillScope; name: string; path?: string }
): Promise<SkillFileContent> {
  const directory = skillDirectory(root, input.scope, input.name)
  const relativePath = normalizeSkillPath(input.path)
  if (!relativePath) throw new AppError('skills.pathInvalid')
  const target = resolve(directory, relativePath)
  if (!isWithin(directory, target)) {
    throw new AppError('skills.pathOutsideDirectory')
  }

  let realDirectory: string
  let realTarget: string
  try {
    realDirectory = await fs.realpath(directory)
    realTarget = await fs.realpath(target)
  } catch {
    throw new AppError('skills.fileNotFound')
  }
  if (!isWithin(realDirectory, realTarget)) {
    throw new AppError('skills.pathOutsideDirectory')
  }

  const info = await fs.lstat(realTarget)
  if (!info.isFile()) throw new AppError('skills.pathNotFile')

  const maxBytes = relativePath === 'SKILL.md' ? 256 * 1024 : 2 * 1024 * 1024
  if (info.size <= 0 || info.size > maxBytes) {
    throw new AppError('skills.fileEmptyOrTooLarge')
  }

  const buffer = await fs.readFile(realTarget)
  const binary =
    isBinaryPath(relativePath) || buffer.subarray(0, 8192).includes(0)
  if (binary) {
    return { path: relativePath, size: info.size, binary: true }
  }

  let content = buffer.toString('utf8')
  if (relativePath === 'SKILL.md') {
    const parsed = parseSkillMarkdown(content)
    if (!parsed) throw new AppError('skills.manifestInvalid')
    content = parsed.body
  }
  return { path: relativePath, size: info.size, binary: false, content }
}

export async function listSkillFiles(
  root: string,
  input: { scope: SkillScope; name: string }
): Promise<SkillFileEntry[]> {
  const directory = skillDirectory(root, input.scope, input.name)
  const files: SkillFileEntry[] = []

  const walk = async (relativeDir: string, depth: number): Promise<void> => {
    if (depth > 4 || files.length >= 200) return
    let entries
    try {
      entries = await fs.readdir(join(directory, relativeDir), {
        withFileTypes: true
      })
    } catch {
      return
    }

    for (const entry of entries) {
      if (files.length >= 200) return
      const relativePath = relativeDir
        ? `${relativeDir}/${entry.name}`
        : entry.name
      const absolute = join(directory, relativePath)
      if (entry.isDirectory()) {
        if (relativeDir === '' && !['references', 'assets'].includes(entry.name)) {
          continue
        }
        await walk(relativePath, depth + 1)
        continue
      }
      if (!entry.isFile() || entry.isSymbolicLink()) continue
      const info = await fs.lstat(absolute)
      files.push({
        path: relativePath,
        size: info.size,
        binary: isBinaryPath(relativePath)
      })
    }
  }

  await walk('', 0)
  return files.sort((left, right) => left.path.localeCompare(right.path))
}

function assertUploadFolder(folder: string): asserts folder is SkillUploadFolder {
  if (folder !== 'references' && folder !== 'assets') {
    throw new AppError('skills.uploadFolderInvalid')
  }
}

function safeFileName(filePath: string): string {
  const fileName = basename(filePath)
  if (
    !fileName ||
    fileName === '.' ||
    fileName === '..' ||
    fileName.length > 200 ||
    /[\\/:*?"<>|\u0000-\u001f]/.test(fileName)
  ) {
    throw new AppError('skills.fileNameInvalid', { name: fileName })
  }
  return fileName
}

export async function importSkillFiles(
  root: string,
  input: {
    scope: SkillScope
    name: string
    folder: SkillUploadFolder
    files: string[]
  }
): Promise<SkillUploadResult> {
  assertEditableScope(input.scope)
  assertUploadFolder(input.folder)
  const directory = await skillDirectoryFor(root, input.scope, input.name)
  if (
    input.files.length === 0 ||
    input.files.length > MAX_SKILL_UPLOAD_FILES
  ) {
    throw new AppError('skills.uploadTooManyFiles', {
      max: MAX_SKILL_UPLOAD_FILES
    })
  }

  const targetDirectory = join(directory, input.folder)
  await fs.mkdir(targetDirectory, { recursive: true })
  const uploaded: string[] = []
  const overwritten: string[] = []
  let totalBytes = 0

  for (const source of input.files) {
    const fileName = safeFileName(source)
    const info = await fs.stat(source).catch(() => null)
    if (!info?.isFile()) {
      throw new AppError('skills.uploadNotFile', { name: fileName })
    }
    if (info.size <= 0) {
      throw new AppError('skills.uploadFileEmpty', { name: fileName })
    }
    if (info.size > MAX_SKILL_UPLOAD_BYTES) {
      throw new AppError('skills.uploadFileTooLarge', { name: fileName })
    }
    totalBytes += info.size
    if (totalBytes > MAX_SKILL_UPLOAD_BYTES * 5) {
      throw new AppError('skills.uploadTotalTooLarge')
    }

    const target = join(targetDirectory, fileName)
    const relativePath = `${input.folder}/${fileName}`
    try {
      await fs.access(target)
      overwritten.push(relativePath)
    } catch {
      uploaded.push(relativePath)
    }
    await fs.copyFile(source, target)
  }

  return {
    uploaded,
    overwritten,
    files: await listSkillFiles(root, {
      scope: input.scope,
      name: input.name
    })
  }
}

export async function removeSkillFile(
  root: string,
  input: { scope: SkillScope; name: string; path: string }
): Promise<SkillFileEntry[]> {
  assertEditableScope(input.scope)
  const directory = await skillDirectoryFor(root, input.scope, input.name)
  const relativePath = normalizeSkillPath(input.path)
  if (
    !relativePath ||
    (!relativePath.startsWith('references/') &&
      !relativePath.startsWith('assets/'))
  ) {
    throw new AppError('skills.removeFolderInvalid')
  }
  const target = resolve(directory, relativePath)
  if (!isWithin(directory, target)) {
    throw new AppError('skills.pathOutsideDirectory')
  }
  const info = await fs.lstat(target).catch(() => null)
  if (!info?.isFile()) throw new AppError('skills.fileNotFound')
  await fs.rm(target, { force: true })
  return listSkillFiles(root, {
    scope: input.scope,
    name: input.name
  })
}

export async function cloneSkill(
  root: string,
  input: SkillCloneInput
): Promise<SkillAdminEntry> {
  assertEditableScope(input.targetScope)
  assertName(input.sourceName)
  const sourceDirectory = await skillDirectoryFor(
    root,
    input.sourceScope,
    input.sourceName
  )
  const targetDirectory = skillDirectory(
    root,
    input.targetScope,
    input.sourceName
  )
  try {
    await fs.access(targetDirectory)
    throw new AppError('skills.targetExists')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
  }

  await fs.mkdir(dirname(targetDirectory), { recursive: true })
  await fs.cp(sourceDirectory, targetDirectory, {
    recursive: true,
    errorOnExist: true,
    force: false
  })
  await removeSkillOverride(root, input.targetScope, input.sourceName)

  const created = await findAdminEntry(
    root,
    input.targetScope,
    input.sourceName
  )
  if (!created) throw new AppError('skills.cloneFailed')
  return created
}

export async function setSkillOverride(
  root: string,
  input: SkillOverrideInput
): Promise<SkillAdminEntry> {
  if (input.scope !== 'builtin') {
    const location = locationFor(root, input.scope)
    const manifest = await readSkillManifest(
      join(location.directory, input.name),
      input.scope
    )
    if (!manifest) throw new AppError('skills.skillNotFound')
  }

  await saveSkillOverride(root, input.scope, input.name, {
    ...(input.enabled !== undefined ? { enabled: input.enabled } : {}),
    ...(input.disableModelInvocation !== undefined
      ? { disableModelInvocation: input.disableModelInvocation }
      : {}),
    ...(input.pipelineRole !== undefined
      ? { pipelineRole: input.pipelineRole }
      : {})
  })

  const entry = await findAdminEntry(root, input.scope, input.name)
  if (!entry) throw new AppError('skills.overrideReadFailed')
  return entry
}

export async function skillDirectoryFor(
  root: string,
  scope: SkillScope,
  name: string
): Promise<string> {
  const directory = skillDirectory(root, scope, name)
  const manifest = await readSkillManifest(directory, scope)
  if (!manifest) throw new AppError('skills.skillNotFound')
  return directory
}

export async function skillFileFor(
  root: string,
  input: { scope: SkillScope; name: string; path: string }
): Promise<string> {
  const directory = await skillDirectoryFor(root, input.scope, input.name)
  const relativePath = normalizeSkillPath(input.path)
  if (!relativePath) throw new AppError('skills.pathInvalid')
  const target = resolve(directory, relativePath)
  if (!isWithin(directory, target)) {
    throw new AppError('skills.pathOutsideDirectory')
  }
  await fs.access(target)
  return target
}

export async function ensureScopeDirectory(
  root: string,
  scope: SkillScope
): Promise<string> {
  const directory = skillScopeDirectory(root, scope)
  if (scope !== 'builtin') await fs.mkdir(directory, { recursive: true })
  return directory
}

