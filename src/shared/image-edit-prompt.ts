/**
 * 结构化图片编辑提示词编译器。
 *
 * 把画布上的选区（点 / 框 / 笔画 / 蒙版）编译成机器可读字段，字段名对齐
 * LibTV 的英文骨架（EDIT n ACTION / selection_type / bbox_percent ...），
 * 说明性文字用中文。不做点选识别：subject 由用户可选手填。
 */

export type ImageEditAction =
  | 'modify'
  | 'move'
  | 'remove'
  | 'redraw'
  | 'erase'

export type SelectionKind = 'point' | 'box' | 'brush' | 'mask'

export interface SelectionDescriptor {
  kind: SelectionKind
  /** 归一化 [left, top, right, bottom]，0..1 */
  bbox: [number, number, number, number]
  action: ImageEditAction
  /** 用户可选手填的元素名；为空时不输出 subject 行 */
  subjectName?: string
  /** 笔画宽度百分比数值（不含 %） */
  brushWidthPercent?: number
  /** 闭合路径点，归一化 [x, y] 数组 */
  closedPathsPercent?: Array<Array<[number, number]>>
  /** 用户指令；erase 分支忽略此字段 */
  instruction?: string
  /** move 专用：目标中心与可选目标框 */
  targetCenter?: [number, number]
  targetBBox?: [number, number, number, number]
}

export interface EditReference {
  /** 从 2 开始；1 固定为当前编辑图 */
  index: number
  name?: string
}

export interface ImageEditPlan {
  edits: SelectionDescriptor[]
  references?: EditReference[]
  /** 最大提示词长度；超出时先去掉 closed_paths_percent，仍超出抛错 */
  maxLength?: number
}

const ACTION_LABEL: Record<ImageEditAction, string> = {
  modify: '修改',
  move: '移动',
  remove: '移除',
  redraw: '重绘',
  erase: '擦除'
}

const HEADER = [
  '只编辑图 1，按顺序执行以下编辑。',
  '保留未提及的内容、身份、构图、光线与画风。',
  ''
]

/** 擦除为固定指令，不接收用户自由文本（Agnes 实测：中性提示会乱填） */
export const ERASE_INSTRUCTION =
  '移除蒙版透明区域内的对象，并用周围背景自然补全。保持选区外的画面、人物、光影和构图完全不变，不要留下模糊块、重复纹理、文字或水印。'

export const MOVE_INSTRUCTION =
  '移动选中的内容，不要复制它，也不要留下残影；保持其外观与透视不变，并按目标位置调整。'

export const PANORAMA_PROMPT =
  '基于参考图生成一张 21:9 等距柱状投影（equirectangular）的 360° 全景图。' +
  '保持原图的场景、主体、光线和画风，把视角向左右和上下自然延展成完整环境，' +
  '画面首尾能够无缝衔接；不要分屏、不要边框、不要文字、不要水印。'

export const TIME_PROMPTS = {
  after:
    '基于物理逻辑，推演当前画面 3 秒后的动作结果。必须改变人物的姿态和动作：' +
    '让她的身体转身、手臂抬起、飘带或衣摆继续飘动；若画面中没有人物，' +
    '则让主体的位置或运动方向发生明显变化。不能保持原图姿势不变；' +
    '保持同一角色、同一场景、同一镜头角度、同一光线和同一画风。' +
    '输出单张画面，不要分屏、不要文字、不要水印。',
  before:
    '基于物理逻辑，反推当前画面 5 秒前的动作起因。必须改变人物的姿态和动作：' +
    '让她的身体转回、手臂放下、飘带或衣摆回到更早的方向；若画面中没有人物，' +
    '则让主体的位置或运动方向回到更早的状态。不能保持原图姿势不变；' +
    '保持同一角色、同一场景、同一镜头角度、同一光线和同一画风。' +
    '输出单张画面，不要分屏、不要文字、不要水印。'
} as const

function fmt(value: number): string {
  return String(Number(value.toFixed(1)))
}

/** 归一化 0..1 → 百分比数值（LibTV 的 bbox_percent 约定） */
function fmtPercent(value: number): string {
  return String(Number((value * 100).toFixed(1)))
}

function fmtBox(box: readonly number[]): string {
  return '[' + box.map(fmtPercent).join(', ') + ']'
}

function quote(value: string): string {
  return '"' + value.replace(/"/g, '\\"') + '"'
}

function compileOne(
  edit: SelectionDescriptor,
  index: number,
  references: EditReference[],
  includePaths: boolean
): string[] {
  const lines: string[] = [
    'EDIT ' + (index + 1) + ' ' + ACTION_LABEL[edit.action],
    'selection_type=' + edit.kind
  ]
  if (edit.subjectName?.trim()) lines.push('subject=' + quote(edit.subjectName.trim()))
  lines.push('bbox_percent=' + fmtBox(edit.bbox))

  if (edit.kind === 'brush') {
    if (edit.brushWidthPercent !== undefined) {
      lines.push('brush_width_percent=' + fmt(edit.brushWidthPercent))
    }
    if (includePaths && edit.closedPathsPercent?.length) {
      const paths = edit.closedPathsPercent
        .map((path) => '[' + path.map((point) => '[' + fmtPercent(point[0]) + ', ' + fmtPercent(point[1]) + ']').join(', ') + ']')
        .join(', ')
      lines.push('closed_paths_percent=[' + paths + ']')
    } else if (!includePaths) {
      lines.push('selection_approximation=bbox')
    }
  }

  for (const ref of references) {
    lines.push('reference_image=Image ' + ref.index)
    if (ref.name?.trim()) lines.push('reference_name=' + quote(ref.name.trim()))
  }

  if (edit.action === 'move') {
    lines.push('source_bbox_percent=' + fmtBox(edit.bbox))
    if (edit.targetCenter) lines.push('target_center_percent=' + fmtBox(edit.targetCenter))
    if (edit.targetBBox) lines.push('target_bbox_percent=' + fmtBox(edit.targetBBox))
    lines.push('instruction=' + quote(edit.instruction?.trim() || MOVE_INSTRUCTION))
  } else if (edit.action === 'erase') {
    lines.push('instruction=' + quote(ERASE_INSTRUCTION))
  } else {
    const text = edit.instruction?.trim()
    lines.push('instruction=' + quote(text || '根据选区进行编辑。'))
  }
  return lines
}

/** 编译结构化图片编辑提示词；超长时自动降级并报错 */
export function compileImageEditPrompt(plan: ImageEditPlan): string {
  if (!plan.edits.length) throw new Error('图片编辑计划至少需要一项编辑')
  const refs = [...(plan.references ?? [])].sort((a, b) => a.index - b.index)
  const build = (includePaths: boolean): string =>
    [...HEADER, ...plan.edits.flatMap((edit, index) => {
      const lines = compileOne(edit, index, refs, includePaths)
      return index === plan.edits.length - 1 ? lines : [...lines, '']
    })].join('\n')

  let prompt = build(true)
  const max = plan.maxLength
  if (max && max > 0 && prompt.length > max) {
    prompt = build(false)
  }
  if (max && max > 0 && prompt.length > max) {
    throw new Error('图片编辑提示词超出模型长度限制')
  }
  return prompt
}

/** 便捷入口：供节点操作定义使用（无选区，仅基础指令，用户输入在后面追加） */
export function buildRepaintPrompt(): string {
  return compileImageEditPrompt({
    edits: [{ kind: 'mask', bbox: [0, 0, 1, 1], action: 'redraw' }]
  })
}

/**
 * 独立「擦除」操作的提示词：刻意不使用 EDIT n / bbox_percent 结构化模板。
 * 输入图已经把透明区挖空，模型只需理解「补全透明区、其余不变」。
 * 实测结构化全图 bbox 会让模型误以为要擦整张图，导致整幅洗白。
 */
export function buildErasePrompt(): string {
  return ERASE_INSTRUCTION
}

export function buildElementEditPrompt(): string {
  return compileImageEditPrompt({
    edits: [{ kind: 'mask', bbox: [0, 0, 1, 1], action: 'modify' }]
  })
}
