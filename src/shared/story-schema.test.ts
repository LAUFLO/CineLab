import { describe, expect, it } from 'vitest'
import { parseStoryMarkdown } from './story-schema'

const NOW = '2026-12-03T00:00:00.000Z'

const STANDARD = `# 《报》剧本

【场景1：城市街道 / 黄昏 / 雨后，路面反光】

雨后的街道，行人稀少。阿遥站在斑马线前，手里攥着一张报纸。

阿遥：你听见了吗？

老周没有回答。他转身走向窗口，手指无意识地敲着窗框。

老周（OS）：三年前，这里还没有这条线。

【转场 1→2】（约 4 秒）：雨声渐弱，便利店的灯管嗡鸣先入画。

【场景2：便利店 / 夜】

货架间的灯管闪了两下。阿遥推门进来。

阿遥：有人在吗？
`

describe('parseStoryMarkdown', () => {
  it('解析标准剧本格式', () => {
    const result = parseStoryMarkdown(STANDARD, NOW)

    expect(result.ok).toBe(true)
    expect(result.doc.title).toBe('报')
    expect(result.doc.scenes).toHaveLength(2)
    expect(result.doc.scenes[0].location).toBe('城市街道')
    expect(result.doc.scenes[0].timeOfDay).toBe('黄昏')
    expect(result.doc.scenes[0].summary).toContain('雨后')
    expect(result.doc.scenes[0].dialogue).toHaveLength(2)
    expect(result.doc.scenes[0].dialogue[0].characterName).toBe('阿遥')
    expect(result.doc.scenes[0].dialogue[1].parenthetical).toBe('OS')
    expect(result.doc.scenes[0].beats).toHaveLength(2)
    expect(result.doc.scenes[0].transitions).toHaveLength(1)
    expect(result.doc.scenes[1].dialogue).toHaveLength(1)
    expect(result.doc.characters.map((character) => character.name)).toEqual([
      '阿遥',
      '老周'
    ])
  })

  it('兼容 ## 场 作为导入别名', () => {
    const result = parseStoryMarkdown(
      `# 测试\n\n## 场 1：街道 / 黄昏\n\n阿遥：走。\n`,
      NOW
    )

    expect(result.ok).toBe(true)
    expect(result.doc.scenes).toHaveLength(1)
    expect(result.doc.scenes[0].location).toBe('街道')
    expect(result.doc.scenes[0].timeOfDay).toBe('黄昏')
    expect(result.doc.scenes[0].dialogue[0].text).toBe('走。')
  })

  it('空文档报错', () => {
    const result = parseStoryMarkdown('', NOW)
    expect(result.ok).toBe(false)
    expect(result.issues.some((issue) => issue.code === 'emptyDocument')).toBe(
      true
    )
  })

  it('没有场景标题时报错', () => {
    const result = parseStoryMarkdown('阿遥：你听见了吗？\n', NOW)
    expect(result.ok).toBe(false)
    expect(result.issues.some((issue) => issue.code === 'missingScene')).toBe(
      true
    )
  })

  it('场景标题缺地点和时间时给警告', () => {
    const result = parseStoryMarkdown('【场景1】\n\n阿遥：走。\n', NOW)
    expect(result.ok).toBe(true)
    expect(
      result.issues.filter((issue) => issue.code === 'badSceneHeading')
    ).toHaveLength(2)
  })

  it('保留原始 Markdown', () => {
    const result = parseStoryMarkdown(STANDARD, NOW)
    expect(result.doc.markdown).toContain('【场景1：城市街道')
  })
})
