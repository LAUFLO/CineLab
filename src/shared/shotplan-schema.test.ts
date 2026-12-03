import { describe, expect, it } from 'vitest'
import { parseShotPlanMarkdown } from './shotplan-schema'

const NOW = '2026-12-03T00:00:00.000Z'

const STANDARD = `# 《报》分镜表

### 场景 1：城市街道 / 黄昏

| 镜号 | 时长 | 摄影角度 | 景别 | 画面内容 | 场景 | 声音 | 备注 | 叙事目的 | 生成方式 | 提示词 |
|---|---|---|---|---|---|---|---|---|---|---|
| 1 | 00:00-00:03 | 平视 | 全景 | 雨后的街道，阿遥站在斑马线前 | 城市街道 | 旁白："二月的雨" | 缓慢推近 | 交代空间 | T2V | 雨后街道，广角，冷色调 |
| 2 | 00:03-00:06 | 俯拍 | 特写 | 阿遥手里的报纸被雨水打湿 | 城市街道 | 雨声 | - | 建立悬念 | 图生视频 | 报纸特写，雨滴 |

### 场景 2：便利店 / 夜

| 镜号 | 时长 | 摄影角度 | 景别 | 画面内容 | 场景 | 声音 | 备注 | 叙事目的 | 生成方式 | 提示词 |
|---|---|---|---|---|---|---|---|---|---|---|
| 3 | 00:06-00:10 | 仰拍 | 中景 | 阿遥推门进来，灯管闪烁 | 便利店 | 门铃 | 手持 | 进入新空间 | 预演驱动 | 便利店门口，灯管闪烁 |
`

describe('parseShotPlanMarkdown', () => {
  it('解析九列 + 生成方式 + 提示词', () => {
    const result = parseShotPlanMarkdown(STANDARD, NOW)

    expect(result.ok).toBe(true)
    expect(result.plan.title).toBe('报')
    expect(result.plan.scenes).toHaveLength(2)
    expect(result.plan.rows).toHaveLength(3)
    expect(result.plan.totalDurationMs).toBe(10_000)
    expect(result.plan.rows[0].shotNo).toBe(1)
    expect(result.plan.rows[0].durationMs).toBe(3_000)
    expect(result.plan.rows[0].framing).toBe('全景')
    expect(result.plan.rows[0].generationMode).toBe('text-to-video')
    expect(result.plan.rows[0].prompt).toContain('雨后街道')
    expect(result.plan.rows[1].generationMode).toBe('keyframe-to-video')
    expect(result.plan.rows[2].generationMode).toBe('previs-to-video')
    expect(result.plan.scenes[0].shotIds).toEqual(['shot-1', 'shot-2'])
    expect(result.plan.scenes[1].shotIds).toEqual(['shot-3'])
  })

  it('按表头名映射，不依赖列顺序', () => {
    const result = parseShotPlanMarkdown(
      `### 场景 1：街道 / 黄昏

| 景别 | 镜号 | 画面内容 | 时长 | 摄影角度 |
|---|---|---|---|---|
| 全景 | 1 | 街道 | 00:00-00:04 | 平视 |
`,
      NOW
    )

    expect(result.ok).toBe(true)
    expect(result.plan.rows[0].framing).toBe('全景')
    expect(result.plan.rows[0].content).toBe('街道')
  })

  it('缺必需列时报错', () => {
    const result = parseShotPlanMarkdown(
      `### 场景 1：街道 / 黄昏

| 镜号 | 时长 | 画面内容 |
|---|---|---|
| 1 | 00:00-00:03 | 街道 |
`,
      NOW
    )

    expect(result.ok).toBe(false)
    expect(
      result.issues.filter((issue) => issue.code === 'missingColumn')
    ).toHaveLength(2)
  })

  it('时长格式错误时报错', () => {
    const result = parseShotPlanMarkdown(
      `### 场景 1：街道 / 黄昏

| 镜号 | 时长 | 摄影角度 | 景别 | 画面内容 |
|---|---|---|---|---|
| 1 | 三秒 | 平视 | 全景 | 街道 |
`,
      NOW
    )

    expect(result.ok).toBe(false)
    expect(result.issues.some((issue) => issue.code === 'badDuration')).toBe(true)
  })

  it('镜号不连续时给警告', () => {
    const result = parseShotPlanMarkdown(
      `### 场景 1：街道 / 黄昏

| 镜号 | 时长 | 摄影角度 | 景别 | 画面内容 |
|---|---|---|---|---|
| 1 | 00:00-00:03 | 平视 | 全景 | 街道 |
| 3 | 00:03-00:06 | 平视 | 全景 | 街道 |
`,
      NOW
    )

    expect(result.ok).toBe(true)
    expect(
      result.issues.some(
        (issue) => issue.code === 'badShotNo' && issue.severity === 'warning'
      )
    ).toBe(true)
  })

  it('续行并入上一镜的声音', () => {
    const result = parseShotPlanMarkdown(
      `### 场景 1：街道 / 黄昏

| 镜号 | 时长 | 摄影角度 | 景别 | 画面内容 | 声音 |
|---|---|---|---|---|---|
| 1 | 00:00-00:03 | 平视 | 全景 | 街道 | 阿遥：走。 |
|  |  |  |  |  | 老周：等等。 |
`,
      NOW
    )

    expect(result.plan.rows).toHaveLength(1)
    expect(result.plan.rows[0].sound).toContain('老周')
  })

  it('空分镜表报错', () => {
    const result = parseShotPlanMarkdown('', NOW)
    expect(result.ok).toBe(false)
    expect(result.issues.some((issue) => issue.code === 'emptyTable')).toBe(true)
  })
})
