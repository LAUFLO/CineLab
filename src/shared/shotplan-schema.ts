import type {
  GenerationMode,
  ShotPlan,
  ShotPlanRow,
  ShotScene
} from './shotplan-types'

export interface ShotPlanIssue {
  line: number
  code:
    | 'missingColumn'
    | 'badDuration'
    | 'badShotNo'
    | 'unknownFraming'
    | 'unknownAngle'
    | 'badMode'
    | 'missingScene'
    | 'emptyTable'
    | 'emptyScene'
  severity: 'error' | 'warning'
  message: string
  shotNo?: number
}

export interface ShotPlanParseResult {
  plan: ShotPlan
  issues: ShotPlanIssue[]
  ok: boolean
}

const FRAMINGS = new Set([
  '大全景',
  '远景',
  '全景',
  '中远景',
  '中景',
  '中近景',
  '近景',
  '特写',
  '大特写',
  '微距',
  '纯黑'
])

const ANGLES = new Set([
  '平视',
  '平拍',
  '俯拍',
  '微俯拍',
  '仰拍',
  '极高俯拍',
  '低机位'
])

const HEADER_ALIASES: Record<string, string> = {
  镜号: 'shotNo',
  镜头: 'shotNo',
  镜头号: 'shotNo',
  时长: 'duration',
  时间: 'duration',
  摄影角度: 'angle',
  角度: 'angle',
  机位角度: 'angle',
  景别: 'framing',
  画面内容: 'content',
  内容: 'content',
  场景: 'location',
  声音: 'sound',
  备注: 'note',
  叙事目的: 'purpose',
  目的: 'purpose',
  生成方式: 'mode',
  生成模式: 'mode',
  mode: 'mode',
  提示词: 'prompt',
  prompt: 'prompt'
}

const MODE_ALIASES: Record<string, GenerationMode> = {
  文生视频: 'text-to-video',
  t2v: 'text-to-video',
  'text-to-video': 'text-to-video',
  图生视频: 'keyframe-to-video',
  i2v: 'keyframe-to-video',
  'keyframe-to-video': 'keyframe-to-video',
  预演驱动: 'previs-to-video',
  previs: 'previs-to-video',
  'previs-to-video': 'previs-to-video',
  首尾帧: 'first-last',
  first_last: 'first-last',
  'first-last': 'first-last',
  多参考: 'multi-reference',
  multi_ref: 'multi-reference',
  'multi-reference': 'multi-reference'
}

const SCENE_PATTERN = /^\s*#{2,3}\s*(?:场景|场)\s*([^：:·]*?)\s*[：:·]\s*(.*?)\s*$/
const TABLE_SEPARATOR = /^\s*\|?\s*:?-{2,}/

function splitCells(line: string): string[] {
  const trimmed = line.trim()
  const inner = trimmed.startsWith('|') ? trimmed.slice(1) : trimmed
  const withoutTail = inner.endsWith('|') ? inner.slice(0, -1) : inner
  return withoutTail.split('|').map((cell) => cell.trim())
}

function parseTimestamp(value: string): number | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(value.trim())
  if (!match) return null
  return Number(match[1]) * 60_000 + Number(match[2]) * 1000
}

function parseDuration(value: string): number | null {
  const parts = value.split(/[-–—~～至]/).map((part) => part.trim())
  if (parts.length < 2) return null
  const start = parseTimestamp(parts[0])
  if (start === null) return null
  if (/结束|end/i.test(parts[1])) return null
  const end = parseTimestamp(parts[1])
  if (end === null || end < start) return null
  return end - start
}

function normalizeMode(value: string): GenerationMode | undefined {
  const key = value.trim().toLowerCase()
  if (!key) return undefined
  return MODE_ALIASES[key]
}

function splitSceneHeading(value: string): { location: string; timeOfDay: string } {
  const parts = value
    .split(/\s*[/｜|]\s*/)
    .map((part) => part.trim())
    .filter(Boolean)
  return {
    location: parts[0] ?? '',
    timeOfDay: parts[1] ?? ''
  }
}

/**
 * 解析导演 skill 的九列分镜表，外加 CineLab 的「生成方式」「提示词」两列。
 * 场景用 `### 场景 N：地点 / 时间` 分节，镜号全片连续。
 */
export function parseShotPlanMarkdown(
  markdown: string,
  now: string = new Date().toISOString()
): ShotPlanParseResult {
  const normalized = markdown.replace(/\r\n/g, '\n').replace(/\r/g, '\n')
  const lines = normalized.split('\n')
  const issues: ShotPlanIssue[] = []
  const scenes: ShotScene[] = []
  const rows: ShotPlanRow[] = []

  let title = ''
  let currentScene: ShotScene | null = null
  let sceneIndex = 0
  let header: string[] | null = null
  let tableStarted = false

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index]
    const lineNo = index + 1
    const trimmed = line.trim()
    if (!trimmed) continue

    const titleMatch = /^\s*#\s+(.+?)\s*$/.exec(line)
    if (titleMatch && !title && !trimmed.startsWith('##')) {
      const book = /《([^》]+)》/.exec(titleMatch[1])
      title = book ? book[1].trim() : titleMatch[1].trim()
      continue
    }

    const sceneMatch = SCENE_PATTERN.exec(line)
    if (sceneMatch) {
      sceneIndex += 1
      const parsed = splitSceneHeading(sceneMatch[2])
      currentScene = {
        id: `scene-${sceneIndex}`,
        heading: `场 ${sceneMatch[1].trim() || sceneIndex}`,
        location: parsed.location,
        timeOfDay: parsed.timeOfDay,
        shotIds: []
      }
      scenes.push(currentScene)
      header = null
      tableStarted = false
      continue
    }

    if (!trimmed.startsWith('|')) continue

    if (!header) {
      const cells = splitCells(line)
      const mapped = cells.map((cell) => HEADER_ALIASES[cell.trim()])
      if (!mapped.includes('shotNo') && !mapped.includes('duration')) continue
      header = mapped
      tableStarted = true
      const required = ['shotNo', 'duration', 'angle', 'framing', 'content']
      for (const key of required) {
        if (!mapped.includes(key)) {
          issues.push({
            line: lineNo,
            code: 'missingColumn',
            severity: 'error',
            message: `表头缺少必需列：${key}`
          })
        }
      }
      continue
    }

    if (TABLE_SEPARATOR.test(trimmed)) continue

    const cells = splitCells(line)
    if (cells.length === 0) continue

    const get = (key: string): string => {
      const column = header?.indexOf(key) ?? -1
      return column >= 0 ? (cells[column] ?? '').trim() : ''
    }

    const shotNoRaw = get('shotNo')
    if (!shotNoRaw) {
      // 多句对白的续行：保留在上一镜的声音里，不新建镜头
      if (rows.length > 0 && get('sound')) {
        const previous = rows[rows.length - 1]
        previous.sound = `${previous.sound} ${get('sound')}`.trim()
      }
      continue
    }

    const shotNo = Number(shotNoRaw)
    if (!Number.isInteger(shotNo) || shotNo <= 0) {
      issues.push({
        line: lineNo,
        code: 'badShotNo',
        severity: 'error',
        message: `镜号不是正整数：${shotNoRaw}`
      })
      continue
    }

    const durationRaw = get('duration')
    const durationMs = parseDuration(durationRaw)
    if (durationMs === null) {
      issues.push({
        line: lineNo,
        code: 'badDuration',
        severity: 'error',
        message: `时长格式无法解析：${durationRaw || '空'}`,
        shotNo
      })
    }

    const framing = get('framing')
    if (framing && !FRAMINGS.has(framing) && !framing.includes('转')) {
      issues.push({
        line: lineNo,
        code: 'unknownFraming',
        severity: 'warning',
        message: `景别不在标准词表：${framing}`,
        shotNo
      })
    }

    const angle = get('angle')
    if (angle && angle !== '-' && !ANGLES.has(angle)) {
      issues.push({
        line: lineNo,
        code: 'unknownAngle',
        severity: 'warning',
        message: `摄影角度不在标准词表：${angle}`,
        shotNo
      })
    }

    const modeRaw = get('mode')
    const mode = normalizeMode(modeRaw)
    if (modeRaw && !mode) {
      issues.push({
        line: lineNo,
        code: 'badMode',
        severity: 'warning',
        message: `生成方式无法识别：${modeRaw}`,
        shotNo
      })
    }

    const row: ShotPlanRow = {
      id: `shot-${shotNo}`,
      sceneId: currentScene?.id ?? '',
      shotNo,
      durationMs: durationMs ?? 0,
      angle,
      framing,
      content: get('content'),
      location: get('location'),
      sound: get('sound'),
      note: get('note'),
      purpose: get('purpose'),
      ...(get('prompt') ? { prompt: get('prompt') } : {}),
      ...(mode ? { generationMode: mode } : {}),
      characterIds: [],
      sourceLine: lineNo
    }

    if (!row.content) {
      issues.push({
        line: lineNo,
        code: 'missingColumn',
        severity: 'warning',
        message: '画面内容为空',
        shotNo
      })
    }

    rows.push(row)
    if (currentScene) currentScene.shotIds.push(row.id)
  }

  if (!tableStarted) {
    issues.push({
      line: 1,
      code: 'emptyTable',
      severity: 'error',
      message: '没有找到九列表格'
    })
  }

  if (!normalized.trim()) {
    issues.push({
      line: 1,
      code: 'emptyTable',
      severity: 'error',
      message: '分镜表为空'
    })
  }

  for (const scene of scenes) {
    if (scene.shotIds.length === 0) {
      issues.push({
        line: 1,
        code: 'emptyScene',
        severity: 'warning',
        message: `场景「${scene.heading}」没有镜头`
      })
    }
  }

  if (rows.length > 0 && scenes.length === 0) {
    issues.push({
      line: 1,
      code: 'missingScene',
      severity: 'warning',
      message: '分镜表没有场景标题，所有镜头将归入未分场'
    })
  }

  const ordered = [...rows].sort((a, b) => a.shotNo - b.shotNo)
  for (let index = 1; index < ordered.length; index += 1) {
    const previous = ordered[index - 1]
    const current = ordered[index]
    if (current.shotNo !== previous.shotNo + 1) {
      issues.push({
        line: current.sourceLine ?? 1,
        code: 'badShotNo',
        severity: 'warning',
        message: `镜号不连续：${previous.shotNo} → ${current.shotNo}`,
        shotNo: current.shotNo
      })
    }
  }

  const totalDurationMs = rows.reduce((sum, row) => sum + row.durationMs, 0)

  return {
    plan: {
      version: 1,
      title: title || '未命名分镜表',
      aspect: '16:9',
      scenes,
      rows,
      totalDurationMs,
      markdown: normalized,
      updatedAt: now
    },
    issues,
    ok: !issues.some((issue) => issue.severity === 'error')
  }
}
