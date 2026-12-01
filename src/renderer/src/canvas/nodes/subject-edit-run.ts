import { NODE_META, type NodeKind } from '@shared/canvas-schema'
import i18n from '../../i18n'
import type { VideoSubjectMark } from '@shared/generation'
import type { VideoOperationId } from '@shared/operation-schema'
import {
  absolutePosition,
  isGroupNode,
  useCanvasStore
} from '../../stores/canvas'
import { useGenerationStore } from '../../stores/generation'
import { useUIStore } from '../../stores/ui'

export type SubjectEditMode = 'remove' | 'modify' | 'replace'

export interface SubjectEditMark {
  id: string
  /** 原视频像素坐标 */
  rect: { x: number; y: number; width: number; height: number }
  frameTime: number
  subjectImageDataUrl: string
  description?: string
  replaceImageDataUrl?: string
}

export interface SubjectModelOption {
  key: string
  name: string
  /** 模型支持的分辨率选项；为空表示该模型不暴露分辨率参数 */
  resolutions?: Array<{ value: string; label: string }>
}

const ox = i18n.getFixedT(null, 'canvas-overlays') as unknown as (
  key: string,
  options?: Record<string, unknown>
) => string

const MODE_LABEL_KEY: Record<SubjectEditMode, string> = {
  remove: 'subjectRun.modeRemove',
  modify: 'subjectRun.modeModify',
  replace: 'subjectRun.modeReplace'
}

const MODE_OPERATION: Record<SubjectEditMode, VideoOperationId> = {
  remove: 'subject-remove',
  modify: 'subject-modify',
  replace: 'subject-replace'
}

function buildPrompt(mode: SubjectEditMode, marks: SubjectEditMark[]): string {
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

export interface RunSubjectEditInput {
  nodeId: string
  source: { path: string; scope?: 'project' | 'global' }
  mode: SubjectEditMode
  modelKey: string
  marks: SubjectEditMark[]
  resolution?: string
}

/**
 * 创建主体编辑结果节点并提交生成；画布覆盖层与弹窗共用。
 * 返回是否成功创建目标节点。
 */
export function runSubjectEdit(input: RunSubjectEditInput): boolean {
  const state = useCanvasStore.getState()
  const found = state.nodes.find((entry) => entry.id === input.nodeId)
  const node = found && !isGroupNode(found) ? found : undefined
  if (!node) return false

  const width = node.measured?.width ?? NODE_META[node.data.kind].width
  const base = absolutePosition(node, state.nodes)
  const origin = { x: base.x + width + 48, y: base.y }
  const label = ox(MODE_LABEL_KEY[input.mode])
  const kind: NodeKind = 'video'
  const targetId =
    state.addPendingNodes(
      kind,
      origin,
      1,
      `${node.data.title} · ${label}`,
      input.nodeId
    )[0] ?? null
  if (!targetId) return false

  const operation = MODE_OPERATION[input.mode]
  useUIStore.getState().showToast(ox('subjectRun.submitted', { label }))
  void useGenerationStore.getState().run({
    nodeId: targetId,
    modelKey: input.modelKey,
    prompt: buildPrompt(input.mode, input.marks),
    params: {
      mode: 'pro',
      keep_original_sound: true,
      generate_audio: false,
      ...(input.resolution ? { resolution: input.resolution } : {})
    },
    video: {
      path: input.source.path,
      role: 'reference',
      ...(input.source.scope ? { scope: input.source.scope } : {})
    },
    videoOptions: {
      operation,
      subjectMarks: input.marks.map((mark): VideoSubjectMark => ({
        id: mark.id,
        frameTime: mark.frameTime,
        rect: mark.rect,
        imageDataUrl: mark.subjectImageDataUrl,
        ...(mark.description ? { description: mark.description } : {}),
        ...(mark.replaceImageDataUrl
          ? { replaceImageDataUrl: mark.replaceImageDataUrl }
          : {})
      }))
    },
    op: operation
  })
  return true
}
