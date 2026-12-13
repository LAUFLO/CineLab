import type { PromptTemplate } from './library-schema'

export interface PresetToken {
  start: number
  end: number
  name: string
  template: PromptTemplate
  /** 按 presetRefs 命中的模板 id（按名回退命中时为空） */
  templateId?: string
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function tokenPattern(
  templates: PromptTemplate[],
  extraNames?: readonly string[]
): RegExp | null {
  const names = [
    ...new Set([
      ...templates.map((template) => template.name.trim()).filter(Boolean),
      // 节点 presetRefs 保存的历史插入名：模板改名后仍需能切出 token 按 id 解析
      ...(extraNames ?? []).map((name) => name.trim()).filter(Boolean)
    ])
  ].sort((a, b) => b.length - a.length)

  if (names.length === 0) return null
  return new RegExp(`#(?:${names.map(escapeRegExp).join('|')})`, 'g')
}

/**
 * 查找文本中的预设提示词 token，按名称最长匹配。
 * presetRefs（节点保存的「名称 → 模板 id」索引）存在时优先按 id 解析，
 * 模板改名不失效；id 查不到再回退按名匹配（兼容旧文本）。
 */
export function findPresetTokens(
  text: string,
  templates: PromptTemplate[],
  presetRefs?: Record<string, string>
): PresetToken[] {
  const pattern = tokenPattern(
    templates,
    presetRefs ? Object.keys(presetRefs) : undefined
  )
  if (!pattern) return []

  const byName = new Map(
    templates.map((template) => [template.name.trim(), template])
  )
  const byId = new Map(templates.map((template) => [template.id, template]))
  const tokens: PresetToken[] = []

  for (const match of text.matchAll(pattern)) {
    const name = match[0].slice(1)
    if (match.index === undefined) continue
    const refId = presetRefs?.[name]
    const byRef = refId ? byId.get(refId) : undefined
    const template = byRef ?? byName.get(name)
    if (!template) continue

    tokens.push({
      start: match.index,
      end: match.index + match[0].length,
      name,
      template,
      ...(byRef ? { templateId: byRef.id } : {})
    })
  }

  return tokens
}

/** 把 token 在原位置展开成预设内容；未匹配的 token 保留原文。 */
export function expandPresetTokens(
  text: string,
  templates: PromptTemplate[],
  presetRefs?: Record<string, string>
): string {
  const tokens = findPresetTokens(text, templates, presetRefs)
  if (tokens.length === 0) return text

  let result = ''
  let last = 0

  for (const token of tokens) {
    result += text.slice(last, token.start)
    result += token.template.prompt.trim()
    last = token.end
  }

  result += text.slice(last)
  return result
}
