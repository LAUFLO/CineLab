/** 元素编辑的提示词构造：图片与视频共用同一套主体编号与动作语义。 */
export interface SubjectMarkLike {
  description?: string
}

/** 图片元素编辑标记：主体裁图与替换图参与参考图编号。 */
export interface ImageSubjectPromptMark {
  description?: string
  /** 框选裁出的主体图，Data URI */
  imageDataUrl: string
  /** 替换目标图，Data URI；仅替换模式使用 */
  replaceImageDataUrl?: string
}

export type SubjectEditMode = 'remove' | 'modify' | 'replace'

export function buildVideoSubjectPrompt(
  mode: SubjectEditMode,
  marks: ReadonlyArray<SubjectMarkLike>
): string {
  const parts: string[] = []
  let imageIndex = 0
  for (let index = 0; index < marks.length; index += 1) {
    const mark = marks[index]
    imageIndex += 1
    const subject = `<<<image_${imageIndex}>>>（主体 ${index + 1}）`
    if (mode === 'remove') {
      parts.push(`移除${subject}`)
    } else if (mode === 'modify') {
      parts.push(`将${subject}修改为：${mark.description?.trim() ?? ''}`)
    } else {
      imageIndex += 1
      parts.push(`将${subject}替换为<<<image_${imageIndex}>>>`)
    }
  }
  const suffix =
    mode === 'remove'
      ? '。移除后背景自然融合。保持镜头运动、光线、人物、背景结构和未选中区域不变。'
      : '。保持镜头运动、光线、其他人物和背景结构不变。'
  return `<<<video_1>>>中，${parts.join('；')}${suffix}`
}

interface ImageSubjectSlot {
  /** 参考图编号；图 1 固定为原图，主体裁图从 2 开始 */
  subjectIndex: number
  /** 替换图编号；仅替换模式且该主体带替换图时存在 */
  replaceIndex?: number
  description?: string
}

/**
 * 计算图片元素编辑的参考图编号。
 * 顺序与 `imageSubjectRefs` 保持一致：原图在前，每个主体的裁图紧随其后，
 * 替换模式下该主体的替换图再紧跟裁图。
 */
function imageSubjectSlots(
  mode: SubjectEditMode,
  marks: ReadonlyArray<ImageSubjectPromptMark>
): ImageSubjectSlot[] {
  let cursor = 1
  return marks.map((mark) => {
    cursor += 1
    const subjectIndex = cursor
    if (mode !== 'replace' || !mark.replaceImageDataUrl) {
      return { subjectIndex, ...(mark.description ? { description: mark.description } : {}) }
    }
    cursor += 1
    return {
      subjectIndex,
      replaceIndex: cursor,
      ...(mark.description ? { description: mark.description } : {})
    }
  })
}

/** 图片元素编辑的参考图顺序；图 1 为原图，由调用方放在最前。 */
export function imageSubjectRefs(
  mode: SubjectEditMode,
  marks: ReadonlyArray<ImageSubjectPromptMark>
): string[] {
  const refs: string[] = []
  for (const mark of marks) {
    refs.push(mark.imageDataUrl)
    if (mode === 'replace' && mark.replaceImageDataUrl) {
      refs.push(mark.replaceImageDataUrl)
    }
  }
  return refs
}

export function buildImageSubjectPrompt(
  mode: SubjectEditMode,
  marks: ReadonlyArray<ImageSubjectPromptMark>
): string {
  const slots = imageSubjectSlots(mode, marks)
  if (mode === 'remove') {
    // Agnes 实测：「消除」会被理解成抠出主体/去掉背景，必须用「移除」
    const parts = slots.map(
      (slot) => `将图 1 中与图 ${slot.subjectIndex} 相同的主体移除`
    )
    return `${parts.join('；')}，自然填充背景，其余画面保持不变。`
  }
  if (mode === 'modify') {
    const parts = slots.map(
      (slot) =>
        `将图 1 中与图 ${slot.subjectIndex} 相同的主体修改为：${slot.description?.trim() ?? ''}`
    )
    return `${parts.join('；')}。保持其他画面不变。`
  }
  if (slots.some((slot) => !slot.replaceIndex)) {
    throw new Error('请先选择替换图')
  }
  // Agnes 实测：「参考图 N」会被当成风格/构图参考，必须用「图 N」；
  // 且要明确以图 1 为底图，否则模型会直接输出替换图。
  const parts = slots.map(
    (slot) =>
      `将图 1 中与图 ${slot.subjectIndex} 相同的主体替换为图 ${slot.replaceIndex} 中的主体`
  )
  const replacements = slots
    .map((slot) => `图 ${slot.replaceIndex}`)
    .join('、')
  return `以图 1 为底图，保持图 1 的背景、构图、光线和视角完全不变。${parts.join('；')}。不要把${replacements} 当作底图，也不要直接输出${replacements}。保持其他画面不变。`
}
