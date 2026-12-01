import { describe, expect, it } from 'vitest'
import {
  buildErasePrompt,
  buildElementEditPrompt,
  buildRepaintPrompt,
  compileImageEditPrompt,
  ERASE_INSTRUCTION,
  PANORAMA_PROMPT,
  TIME_PROMPTS,
  type SelectionDescriptor
} from './image-edit-prompt'

describe('compileImageEditPrompt', () => {
  it('把笔画选区编译成结构化字段（百分比坐标）', () => {
    const prompt = compileImageEditPrompt({
      edits: [
        {
          kind: 'brush',
          bbox: [0.1, 0.2, 0.6, 0.7],
          action: 'modify',
          subjectName: '杯子',
          brushWidthPercent: 4.2,
          closedPathsPercent: [[[0.1, 0.2], [0.6, 0.7]]],
          instruction: '换成蓝色'
        }
      ]
    })
    expect(prompt).toContain('EDIT 1 修改')
    expect(prompt).toContain('selection_type=brush')
    expect(prompt).toContain('subject="杯子"')
    expect(prompt).toContain('bbox_percent=[10, 20, 60, 70]')
    expect(prompt).toContain('brush_width_percent=4.2')
    expect(prompt).toContain('closed_paths_percent=[[[10, 20], [60, 70]]]')
    expect(prompt).toContain('instruction="换成蓝色"')
  })

  it('支持多个编辑项并按顺序编号', () => {
    const prompt = compileImageEditPrompt({
      edits: [
        { kind: 'box', bbox: [0, 0, 1, 1], action: 'modify', instruction: '改背景' },
        {
          kind: 'point',
          bbox: [0.2, 0.2, 0.4, 0.4],
          action: 'move',
          targetCenter: [0.8, 0.5]
        }
      ],
      references: [{ index: 2, name: '参考杯型' }]
    })
    expect(prompt).toContain('EDIT 1 修改')
    expect(prompt).toContain('EDIT 2 移动')
    expect(prompt).toContain('reference_image=Image 2')
    expect(prompt).toContain('reference_name="参考杯型"')
    expect(prompt).toContain('source_bbox_percent=[20, 20, 40, 40]')
    expect(prompt).toContain('target_center_percent=[80, 50]')
  })

  it('擦除分支忽略自由文本，强制固定指令', () => {
    const prompt = compileImageEditPrompt({
      edits: [
        {
          kind: 'mask',
          bbox: [0, 0, 1, 1],
          action: 'erase',
          instruction: '用户乱写的文本'
        }
      ]
    })
    expect(prompt).not.toContain('用户乱写的文本')
    expect(prompt).toContain('instruction="' + ERASE_INSTRUCTION + '"')
    expect(prompt).toContain('EDIT 1 擦除')
  })

  it('超长时去掉 closed_paths_percent 降级', () => {
    const edit: SelectionDescriptor = {
      kind: 'brush' as const,
      bbox: [0, 0, 1, 1] as [number, number, number, number],
      action: 'modify' as const,
      closedPathsPercent: [[[0.1, 0.2], [0.3, 0.4], [0.5, 0.6]]],
      instruction: '描述'
    }
    const full = compileImageEditPrompt({ edits: [edit] })
    const degraded = compileImageEditPrompt({ edits: [edit], maxLength: full.length - 10 })
    expect(degraded).toContain('selection_approximation=bbox')
    expect(degraded).not.toContain('closed_paths_percent')
    expect(() =>
      compileImageEditPrompt({ edits: [edit], maxLength: 20 })
    ).toThrow('图片编辑提示词超出模型长度限制')
  })

  it('空计划报错', () => {
    expect(() => compileImageEditPrompt({ edits: [] })).toThrow('至少需要一项编辑')
  })

  it('节点操作便捷入口与预设常量', () => {
    expect(buildRepaintPrompt()).toContain('EDIT 1 重绘')
    expect(buildErasePrompt()).toBe(ERASE_INSTRUCTION)
    expect(buildErasePrompt()).not.toContain('EDIT 1')
    expect(buildElementEditPrompt()).toContain('EDIT 1 修改')
    expect(PANORAMA_PROMPT).toContain('21:9')
    expect(TIME_PROMPTS.after).toContain('3 秒后')
    expect(TIME_PROMPTS.before).toContain('5 秒前')
  })
})
