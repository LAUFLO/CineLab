export type VideoOperationId =
  | 'shot-retake'
  | 'extend'
  | 'subject-remove'
  | 'subject-modify'
  | 'subject-replace'

export interface VideoOperationDef {
  id: VideoOperationId
  label: string
  description: string
  /** 接口模板建议使用的变量 */
  variables: string[]
  /** 接口返回类型说明 */
  resultHint: string
}

export const VIDEO_OPERATIONS: VideoOperationDef[] = [
  {
    id: 'shot-retake',
    label: '片段重拍',
    description:
      '只重新生成指定时间区间的画面，其余部分保持不变。接口返回完整视频，或返回片段由 CineLab 自动拼回原视频。',
    variables: [
      '{{video.dataUrl}}',
      '{{prompt}}',
      '{{video.start}}',
      '{{video.end}}',
      '{{video.operation}}'
    ],
    resultHint:
      '建议在模板中声明 videoResult：完整视频填 full，新增片段填 segment。'
  },
  {
    id: 'extend',
    label: '智能续写',
    description:
      '以视频首帧或尾帧为锚点延长一段。向后延长拼接在原视频之后，向前延长拼接在原视频之前。',
    variables: [
      '{{video.dataUrl}}',
      '{{prompt}}',
      '{{video.duration}}',
      '{{video.direction}}',
      '{{video.operation}}'
    ],
    resultHint:
      '建议在模板中声明 videoResult：完整视频填 full，新增片段填 segment。'
  },
  {
    id: 'subject-remove',
    label: '元素消除',
    description:
      '移除视频中的指定元素并自然融合背景。源视频和元素参考图一起提交给视频编辑模型。',
    variables: [
      '{{video.dataUrl}}',
      '{{prompt}}',
      '{{refs.images}}',
      '{{video.operation}}'
    ],
    resultHint: '完整视频填 full；输出通常跟随源视频时长。'
  },
  {
    id: 'subject-modify',
    label: '元素修改',
    description: '按描述修改视频中的指定元素，其余画面尽量保持不变。',
    variables: [
      '{{video.dataUrl}}',
      '{{prompt}}',
      '{{refs.images}}',
      '{{video.operation}}'
    ],
    resultHint: '完整视频填 full；输出通常跟随源视频时长。'
  },
  {
    id: 'subject-replace',
    label: '元素替换',
    description: '用参考图替换视频中的指定元素，其余画面尽量保持不变。',
    variables: [
      '{{video.dataUrl}}',
      '{{prompt}}',
      '{{refs.images}}',
      '{{video.operation}}'
    ],
    resultHint: '完整视频填 full；输出通常跟随源视频时长。'
  }
]

export type OperationBindings = Record<string, string>

export function isVideoOperation(id: string): boolean {
  return VIDEO_OPERATIONS.some((operation) => operation.id === id)
}
