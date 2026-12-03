import type { StoryCharacter, StoryDialogue, StoryDoc, StoryScene } from './story-types'

export interface StoryParseIssue {
  line: number
  code:
    | 'missingScene'
    | 'badSceneHeading'
    | 'emptyScene'
    | 'badDialogue'
    | 'emptyDocument'
  severity: 'error' | 'warning'
  message: string
}

export interface StoryParseResult {
  doc: StoryDoc
  issues: StoryParseIssue[]
  ok: boolean
}

const SCENE_PATTERN = /^\s*【\s*场景\s*([^】]*?)】\s*$/
const SCENE_ALIAS_PATTERN = /^\s*#{2,3}\s*场\s*([0-9]+|[一二三四五六七八九十]+)\s*[：:·]\s*(.*?)\s*$/
const TRANSITION_PATTERN = /^\s*【\s*转场\s*([^】]*?)】\s*(.*?)\s*$/
const TITLE_PATTERN = /^\s*#\s*(.+?)\s*$/
const DIALOGUE_PATTERN = /^\s*([^\s：:（(]{1,20})\s*(?:[（(]([^）)]*)[）)])?\s*[：:]\s*(.*)$/

function splitSceneContent(raw: string): {
  label: string
  location: string
  timeOfDay: string
  visual: string
} {
  const content = raw.trim()
  if (!content) {
    return { label: '', location: '', timeOfDay: '', visual: '' }
  }

  const colon = content.search(/[：:]/)
  const label = colon >= 0 ? content.slice(0, colon).trim() : content
  const rest = colon >= 0 ? content.slice(colon + 1).trim() : ''

  const parts = rest
    .split(/\s*[/｜|]\s*/)
    .map((part) => part.trim())
    .filter(Boolean)

  return {
    label,
    location: parts[0] ?? '',
    timeOfDay: parts[1] ?? '',
    visual: parts.slice(2).join(' / ')
  }
}

function isLikelyDialogueRole(name: string): boolean {
  const trimmed = name.trim()
  if (!trimmed) return false
  if (trimmed === '场景' || trimmed === '转场') return false
  if (/^[#>*\->]/.test(trimmed)) return false
  return true
}

/**
 * 解析编剧 skill 的标准剧本格式：
 *
 * 【场景1：地点 / 时间 / 视觉描述】
 * 动作描写
 * 角色A：台词。
 * 角色B（OS）：旁白。
 * 【转场 1→2】……
 *
 * 兼容 `## 场 1：地点 / 时间` 作为导入别名。
 */
export function parseStoryMarkdown(
  markdown: string,
  now: string = new Date().toISOString()
): StoryParseResult {
  const normalized = markdown.replace(/\r\n/g, '\n').replace(/\r/g, '\n')
  const lines = normalized.split('\n')
  const issues: StoryParseIssue[] = []
  const scenes: StoryScene[] = []
  const characters: StoryCharacter[] = []
  const characterIds = new Map<string, string>()

  let title = ''
  let current: StoryScene | null = null
  let sceneIndex = 0
  let dialogueIndex = 0
  let beatIndex = 0

  const ensureCharacter = (name: string): string => {
    const existing = characterIds.get(name)
    if (existing) return existing
    const id = `char-${characterIds.size + 1}`
    characterIds.set(name, id)
    characters.push({ id, name, description: '', arc: '' })
    return id
  }

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index]
    const lineNo = index + 1
    const trimmed = line.trim()
    if (!trimmed) continue

    const titleMatch = TITLE_PATTERN.exec(line)
    if (titleMatch && !title) {
      const book = /《([^》]+)》/.exec(titleMatch[1])
      title = book ? book[1].trim() : titleMatch[1].trim()
      continue
    }

    const sceneMatch = SCENE_PATTERN.exec(line)
    if (sceneMatch) {
      sceneIndex += 1
      const parsed = splitSceneContent(sceneMatch[1])
      if (!parsed.location) {
        issues.push({
          line: lineNo,
          code: 'badSceneHeading',
          severity: 'warning',
          message: '场景标题缺少地点'
        })
      }
      if (!parsed.timeOfDay) {
        issues.push({
          line: lineNo,
          code: 'badSceneHeading',
          severity: 'warning',
          message: '场景标题缺少时间'
        })
      }
      current = {
        id: `scene-${sceneIndex}`,
        heading: parsed.label || `场景${sceneIndex}`,
        location: parsed.location,
        timeOfDay: parsed.timeOfDay,
        summary: parsed.visual,
        beats: [],
        transitions: [],
        characterIds: [],
        dialogue: []
      }
      scenes.push(current)
      continue
    }

    const aliasMatch = SCENE_ALIAS_PATTERN.exec(line)
    if (aliasMatch) {
      sceneIndex += 1
      const parsed = splitSceneContent(`${aliasMatch[1]}：${aliasMatch[2]}`)
      if (!parsed.location) {
        issues.push({
          line: lineNo,
          code: 'badSceneHeading',
          severity: 'warning',
          message: '场景标题缺少地点'
        })
      }
      current = {
        id: `scene-${sceneIndex}`,
        heading: parsed.label || `场景${sceneIndex}`,
        location: parsed.location,
        timeOfDay: parsed.timeOfDay,
        summary: parsed.visual,
        beats: [],
        transitions: [],
        characterIds: [],
        dialogue: []
      }
      scenes.push(current)
      continue
    }

    const transitionMatch = TRANSITION_PATTERN.exec(line)
    if (transitionMatch) {
      if (current) {
        current.transitions.push(
          `${transitionMatch[1].trim()} ${transitionMatch[2].trim()}`.trim()
        )
      } else {
        issues.push({
          line: lineNo,
          code: 'missingScene',
          severity: 'warning',
          message: '转场出现在第一个场景之前'
        })
      }
      continue
    }

    const dialogueMatch = DIALOGUE_PATTERN.exec(line)
    if (dialogueMatch && isLikelyDialogueRole(dialogueMatch[1])) {
      if (!current) {
        issues.push({
          line: lineNo,
          code: 'missingScene',
          severity: 'error',
          message: '台词出现在场景标题之前'
        })
        continue
      }
      const name = dialogueMatch[1].trim()
      const parenthetical = dialogueMatch[2]?.trim()
      const text = dialogueMatch[3].trim()
      if (!text) {
        issues.push({
          line: lineNo,
          code: 'badDialogue',
          severity: 'warning',
          message: '台词内容为空'
        })
      }
      const characterId = ensureCharacter(name)
      if (!current.characterIds.includes(characterId)) {
        current.characterIds.push(characterId)
      }
      dialogueIndex += 1
      const dialogue: StoryDialogue = {
        id: `dialogue-${dialogueIndex}`,
        characterId,
        characterName: name,
        text,
        ...(parenthetical ? { parenthetical } : {})
      }
      current.dialogue.push(dialogue)
      continue
    }

    if (!current) {
      issues.push({
        line: lineNo,
        code: 'missingScene',
        severity: 'error',
        message: '内容出现在场景标题之前'
      })
      continue
    }

    beatIndex += 1
    current.beats.push(trimmed)
    void beatIndex
  }

  if (!normalized.trim()) {
    issues.push({
      line: 1,
      code: 'emptyDocument',
      severity: 'error',
      message: '剧本为空'
    })
  } else if (scenes.length === 0) {
    issues.push({
      line: 1,
      code: 'missingScene',
      severity: 'error',
      message: '没有找到【场景X：地点 / 时间】格式的场景标题'
    })
  }

  for (const scene of scenes) {
    if (scene.dialogue.length === 0 && scene.beats.length === 0) {
      issues.push({
        line: 1,
        code: 'emptyScene',
        severity: 'warning',
        message: `场景「${scene.heading}」没有内容`
      })
    }
  }

  return {
    doc: {
      version: 1,
      title: title || '未命名剧本',
      format: 'short',
      characters,
      scenes,
      markdown: normalized,
      updatedAt: now
    },
    issues,
    ok: !issues.some((issue) => issue.severity === 'error')
  }
}
