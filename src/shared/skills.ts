export type SkillScope = 'builtin' | 'global' | 'project'

export const SKILL_PIPELINE_ROLES = [
  'screenwriting',
  'director',
  'storyboard-prompt'
] as const

export type SkillPipelineRole = (typeof SKILL_PIPELINE_ROLES)[number]

export interface SkillFrontmatter {
  name: string
  description: string
  version?: string
  disableModelInvocation?: boolean
}

export interface SkillSummary extends SkillFrontmatter {
  scope: SkillScope
}

export interface SkillAdminEntry extends SkillSummary {
  /** 流水线用途分类；普通技能不设置 */
  pipelineRole?: SkillPipelineRole
  /** 是否参与 Agent 技能列表 */
  enabled: boolean
  /** 内置技能只读 */
  editable: boolean
  /** 被更高优先级作用域的同名技能覆盖 */
  shadowedBy?: SkillScope
}

export interface SkillFileEntry {
  path: string
  size: number
  binary: boolean
}

export interface SkillFileContent extends SkillFileEntry {
  content?: string
}

export interface SkillWriteInput {
  scope: 'global' | 'project'
  name: string
  description: string
  version?: string
  body: string
}

export interface SkillOverrideInput {
  scope: SkillScope
  name: string
  enabled?: boolean
  disableModelInvocation?: boolean
  pipelineRole?: SkillPipelineRole
}

export type SkillUploadFolder = 'references' | 'assets'

export interface SkillUploadResult {
  uploaded: string[]
  overwritten: string[]
  files: SkillFileEntry[]
}

export interface SkillCloneInput {
  sourceScope: SkillScope
  sourceName: string
  targetScope: 'global' | 'project'
}

export type SkillImportKind = 'folder' | 'zip'
export type SkillImportScope = 'global' | 'project'

export interface SkillImportPreview {
  token: string
  kind: SkillImportKind
  sourceLabel: string
  name: string
  description: string
  version?: string
  disableModelInvocation?: boolean
  files: SkillFileEntry[]
  totalBytes: number
  existingScopes: SkillScope[]
}

export interface SkillImportInstallInput {
  token: string
  scope: SkillImportScope
  overwrite?: boolean
  pipelineRole?: SkillPipelineRole
}

export type SkillMarkdownInspection =
  | { ok: true; frontmatter: SkillFrontmatter; body: string }
  | { ok: false; error: string }

export interface SkillReadResult {
  name: string
  scope: SkillScope
  path: string
  content: string
  truncated: boolean
  nextOffset?: number
}

export const SKILL_NAME_PATTERN = /^[a-z][a-zA-Z0-9-]{0,63}$/
export const MAX_SKILL_DESCRIPTION_LENGTH = 500
export const MAX_SKILL_BODY_BYTES = 256 * 1024
export const MAX_SKILL_REFERENCE_BYTES = 2 * 1024 * 1024
export const MAX_SKILL_PATH_LENGTH = 200
export const MAX_SKILL_UPLOAD_FILES = 20
export const MAX_SKILL_UPLOAD_BYTES = 20 * 1024 * 1024
export const MAX_SKILL_IMPORT_FILES = 200
export const MAX_SKILL_IMPORT_FILE_BYTES = 20 * 1024 * 1024
export const MAX_SKILL_IMPORT_TOTAL_BYTES = 50 * 1024 * 1024

function stripQuotes(value: string): string {
  const trimmed = value.trim()
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1)
  }
  return trimmed
}

function splitSkillSource(
  source: string
): { rawFrontmatter: string; body: string } | null {
  const text = source.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n')
  if (!text.startsWith('---\n')) return null

  const end = text.indexOf('\n---', 3)
  if (end < 0) return null

  return {
    rawFrontmatter: text.slice(4, end),
    body: text.slice(end + 4).replace(/^\n/, '').trim()
  }
}

function readFrontmatterValues(rawFrontmatter: string): Record<string, string> {
  const values: Record<string, string> = {}
  const lines = rawFrontmatter.split('\n')

  for (let index = 0; index < lines.length; index += 1) {
    const trimmed = lines[index].trim()
    if (!trimmed || trimmed.startsWith('#')) continue
    const separator = trimmed.indexOf(':')
    if (separator <= 0) continue
    const key = trimmed.slice(0, separator).trim()
    const rawValue = trimmed.slice(separator + 1).trim()
    if (!key) continue

    const block = /^([|>])[+-]?$/.exec(rawValue)
    if (block) {
      const blockLines: string[] = []
      let cursor = index + 1
      while (cursor < lines.length) {
        const line = lines[cursor]
        if (!line.trim()) {
          blockLines.push('')
          cursor += 1
          continue
        }
        if (!/^\s+/.test(line)) break
        blockLines.push(line.trim())
        cursor += 1
      }
      index = cursor - 1
      const value =
        block[1] === '|'
          ? blockLines.join('\n').trim()
          : blockLines.join(' ').replace(/\s+/g, ' ').trim()
      if (value) values[key] = value
      continue
    }

    const value = stripQuotes(rawValue)
    if (value) values[key] = value
  }

  return values
}

function readDisableModelInvocation(
  values: Record<string, string>
): boolean | undefined {
  const disableValue = values.disableModelInvocation?.toLowerCase()
  return disableValue === 'true'
    ? true
    : disableValue === 'false'
      ? false
      : undefined
}

/**
 * 解析 SKILL.md 的 frontmatter。只支持简单 key: value，
 * 不引入 YAML 依赖；未知字段忽略。
 */
export function parseSkillMarkdown(
  source: string
): { frontmatter: SkillFrontmatter; body: string } | null {
  const split = splitSkillSource(source)
  if (!split) return null

  const values = readFrontmatterValues(split.rawFrontmatter)
  const name = values.name?.trim()
  const description = values.description?.trim()
  if (!name || !description || /^[|>][+-]?$/.test(description)) return null
  if (!SKILL_NAME_PATTERN.test(name)) return null
  if (description.length > MAX_SKILL_DESCRIPTION_LENGTH) return null

  const disableModelInvocation = readDisableModelInvocation(values)

  return {
    frontmatter: {
      name,
      description,
      ...(values.version ? { version: values.version } : {}),
      ...(disableModelInvocation !== undefined
        ? { disableModelInvocation }
        : {})
    },
    body: split.body
  }
}

/**
 * 导入时使用的 SKILL.md 校验：在 parseSkillMarkdown 基础上给出具体错误。
 */
export function inspectSkillMarkdown(source: string): SkillMarkdownInspection {
  const split = splitSkillSource(source)
  if (!split) {
    return {
      ok: false,
      error: 'SKILL.md 必须以 --- 开头的 frontmatter，并以 --- 结束'
    }
  }

  const values = readFrontmatterValues(split.rawFrontmatter)
  const name = values.name?.trim()
  if (!name) return { ok: false, error: 'SKILL.md frontmatter 缺少 name' }
  if (!SKILL_NAME_PATTERN.test(name)) {
    return {
      ok: false,
      error: 'name 必须以小写字母开头，只包含字母、数字和连字符'
    }
  }

  const description = values.description?.trim()
  if (!description) {
    return { ok: false, error: 'SKILL.md frontmatter 缺少 description' }
  }
  if (description.length > MAX_SKILL_DESCRIPTION_LENGTH) {
    return {
      ok: false,
      error: `description 最多 ${MAX_SKILL_DESCRIPTION_LENGTH} 字`
    }
  }

  if (!split.body) {
    return { ok: false, error: 'SKILL.md 正文不能为空' }
  }

  const disableModelInvocation = readDisableModelInvocation(values)
  return {
    ok: true,
    frontmatter: {
      name,
      description,
      ...(values.version ? { version: values.version } : {}),
      ...(disableModelInvocation !== undefined
        ? { disableModelInvocation }
        : {})
    },
    body: split.body
  }
}

/**
 * 规范化技能内相对路径。拒绝绝对路径、盘符、.. 和反斜杠逃逸。
 * 只允许 SKILL.md、references/ 和 assets/ 下的文件。
 */
export function normalizeSkillPath(input?: string): string | null {
  const raw = (input?.trim() || 'SKILL.md').replace(/\\/g, '/')
  if (!raw || raw.length > MAX_SKILL_PATH_LENGTH) return null
  if (raw.startsWith('/') || /^[a-zA-Z]:/.test(raw)) return null

  const segments = raw.split('/').filter((segment) => segment.length > 0)
  if (segments.length === 0) return null
  if (segments.some((segment) => segment === '.' || segment === '..')) {
    return null
  }
  if (segments.some((segment) => /[\u0000-\u001f]/.test(segment))) {
    return null
  }

  const path = segments.join('/')
  if (path === 'SKILL.md') return path
  if (path.startsWith('references/')) return path
  if (path.startsWith('assets/')) return path
  return null
}
