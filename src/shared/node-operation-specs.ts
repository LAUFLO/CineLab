import type { NodeKind } from './canvas-schema'
import type { ModelModeId } from './model-modes'
import { parseAspectRatio } from './media'
import { OUTPAINT_RATIOS } from './outpaint'

/**
 * 节点操作对 Agent 的暴露方式。
 * UI 仍然可以通过 dialog/回调执行全部操作；这里只描述 Agent 能否在无人值守下执行。
 */
export interface NodeOperationAgentSpec {
  /** Agent 是否能直接执行；false 表示只能通过 UI 交互或改用生成提案 */
  executable: boolean
  /** 执行前是否需要用户确认 */
  requiresConfirm?: boolean
  /** 不能直接执行时给模型的原因 */
  reason?: string
  /** 是否可以通过 generation_propose 携带 operationId 登记生成提案 */
  generationProposable?: boolean
  /** generation_propose 选中模型必须支持的归一化模式 */
  requiredMode?: ModelModeId
  /** 必须从菜单里选择一个 item */
  itemRequired?: boolean
  /** 允许的 itemId；省略时不限制 */
  itemOptions?: string[]
  /** 额外参数 */
  params?: NodeOperationParamSpec[]
}

export type NodeOperationParamType = 'number' | 'string' | 'boolean' | 'rect'

export interface NodeOperationParamSpec {
  key: string
  label: string
  /** 界面语言 key；label 保留为回退，P5 后删除 */
  labelKey?: string
  type: NodeOperationParamType
  required?: boolean
  description?: string
  descriptionKey?: string
  min?: number
  max?: number
  options?: string[]
}

const RECT_PARAM: NodeOperationParamSpec = {
  key: 'rect',
  label: '矩形区域',
  labelKey: 'param.rect.label',
  type: 'rect',
  description: '原图像素坐标：{ x, y, width, height }',
  descriptionKey: 'param.rect.description'
}

export type NodeOperationOutputTarget = 'version' | 'new-node'

/**
 * 派生新素材、需要新建节点并连线的操作。
 * UI 工具栏和 CineBot 生成提案共用这份清单。
 */
const NEW_NODE_OPERATION_IDS = new Set([
  'crop',
  'grid-generate',
  'character-sheet',
  'time-shift',
  'multi-angle',
  'panorama',
  'outpaint',
  'cutout',
  'layer-split',
  'clip-trim',
  'video-crop',
  'subtitle',
  'shot-retake',
  'extend',
  'relight',
  'color-grade',
  'portrait',
  'inpaint',
  'erase',
  'element-edit',
  'image-element-edit',
  'image-to-3d'
])

/**
 * 会产生“结果节点”的输出 op。结果节点只保留上方工具栏，不显示 PromptBar。
 * 注意：color-grade / relight / portrait / inpaint / erase / element-edit
 * 现在都新建结果节点；旧项目已写回原节点的历史结果仍保留 PromptBar。
 */
const RESULT_OUTPUT_OPS = new Set([
  'grid-split',
  'crop',
  'crop-free',
  'video-crop',
  'trim',
  'stitch',
  'storyboard-stitch',
  'motion-capture',
  '深度动作捕捉',
  'layer-split',
  'matting',
  'object-remove',
  'outpaint',
  'cutout',
  'reverse-prompt',
  'grid-generate',
  'character-sheet',
  'time-shift',
  'multi-angle',
  'panorama',
  'shot-retake',
  'extend'
])

const RESULT_OUTPUT_PREFIXES = [
  'split-av-',
  'frame-',
  'subtitle-',
  'audio-trim',
  'audio-speed'
]

const RESULT_MODEL_PREFIXES = [
  '本地分离',
  '本地截取',
  '本地画面裁切',
  '本地框选去字幕',
  '本地抽帧',
  '本地宫格切分',
  '分镜拼接',
  '逐帧拉片',
  'InSPyReNet',
  'LaMa',
  '深度动作捕捉',
  '导演台',
  '整片预演',
  '剪辑室素材'
]

export function isResultOutputOp(op: string | undefined): boolean {
  if (!op) return false
  if (RESULT_OUTPUT_OPS.has(op)) return true
  return RESULT_OUTPUT_PREFIXES.some((prefix) => op.startsWith(prefix))
}

/** 旧项目没有 assetOnly 时，用输出 op / model 兜底判断结果节点。 */
export function isResultOutput(
  output: { op?: string; model?: string } | undefined
): boolean {
  if (!output) return false
  if (isResultOutputOp(output.op)) return true
  const model = output.model?.trim()
  return Boolean(
    model && RESULT_MODEL_PREFIXES.some((prefix) => model.startsWith(prefix))
  )
}

export function nodeOperationOutputTarget(
  operationId: string | undefined
): NodeOperationOutputTarget {
  return operationId && NEW_NODE_OPERATION_IDS.has(operationId)
    ? 'new-node'
    : 'version'
}

export const NODE_OPERATION_AGENT_SPECS: Record<
  string,
  NodeOperationAgentSpec
> = {
  'grid-split': {
    executable: true,
    itemRequired: true,
    itemOptions: ['2x2', '3x3', '4x4', '5x5'],
    params: []
  },
  crop: {
    executable: true,
    itemRequired: true,
    itemOptions: ['1:1', '16:9', '9:16', '4:3', '3:4', 'free'],
    params: [RECT_PARAM]
  },
  'motion-capture': {
    executable: true,
    requiresConfirm: true,
    params: [
      {
        key: 'quality',
        label: '档位',
        labelKey: 'param.quality.label',
        type: 'string',
        options: ['fast', 'standard', 'long'],
        description: '默认 fast',
        descriptionKey: 'param.quality.description'
      },
      {
        key: 'fps',
        label: '帧率',
        labelKey: 'param.fps.label',
        type: 'number',
        min: 0,
        max: 60,
        description: '0 表示跟随源视频，或固定 24',
        descriptionKey: 'param.fps.description'
      }
    ]
  },
  'clip-trim': {
    executable: true,
    params: [
      {
        key: 'start',
        label: '开始秒数',
        labelKey: 'param.start.label',
        type: 'number',
        required: true,
        min: 0
      },
      {
        key: 'end',
        label: '结束秒数',
        labelKey: 'param.end.label',
        type: 'number',
        required: true,
        min: 0
      }
    ]
  },
  'split-av': {
    executable: true,
    itemRequired: true,
    itemOptions: ['av', 'vocal', 'background']
  },
  'frame-study': {
    executable: true,
    itemRequired: true,
    itemOptions: ['first', 'last', 'current'],
    params: [
      {
        key: 'time',
        label: '当前帧秒数',
        labelKey: 'param.time.label',
        type: 'number',
        min: 0,
        description: '仅 current 模式使用',
        descriptionKey: 'param.time.description'
      }
    ]
  },
  'film-study': {
    executable: true,
    requiresConfirm: true,
    params: [
      {
        key: 'interval',
        label: '分镜间隔秒数',
        labelKey: 'param.interval.label',
        type: 'number',
        min: 0,
        max: 300,
        description: '0 表示自动镜头检测',
        descriptionKey: 'param.interval.description'
      }
    ]
  },
  'video-crop': {
    executable: true,
    itemRequired: true,
    itemOptions: [...OUTPAINT_RATIOS, 'custom'],
    params: [
      {
        key: 'ratio',
        label: '自定义比例',
        labelKey: 'param.ratio.label',
        type: 'string',
        description: '仅 itemId=custom 使用，例如 4:5 或 2.35:1',
        descriptionKey: 'param.ratio.description'
      }
    ]
  },
  subtitle: {
    executable: true,
    requiresConfirm: true,
    itemRequired: true,
    itemOptions: ['smart', 'box'],
    params: [
      RECT_PARAM,
      {
        key: 'title',
        label: '操作名称',
        labelKey: 'param.title.label',
        type: 'string',
        description: '可选，用于节点标题',
        descriptionKey: 'param.title.description'
      }
    ]
  },
  'layer-split': {
    executable: false,
    generationProposable: true,
    requiredMode: 'layer',
    reason:
      '图层分离需要支持 layer 模式的模型，请用 generation_propose 并传入 modelKey、prompt 或 rect',
    params: [RECT_PARAM]
  },
  'shot-retake': { executable: true },
  'object-remove': {
    executable: false,
    reason:
      '元素编辑需要打开界面选帧、框选元素并选择视频编辑模型，无法无人值守执行',
    params: [RECT_PARAM]
  },
  matting: { executable: true, requiresConfirm: true },
  extend: { executable: true },
  outpaint: {
    executable: false,
    generationProposable: true,
    itemRequired: true,
    itemOptions: [...OUTPAINT_RATIOS],
    reason:
      '扩图需要选择图片模型，请用 generation_propose 并传入 operationId 和 itemId；没有精确比例时会自动近似'
  },
  cutout: {
    executable: true,
    requiresConfirm: true,
    itemOptions: ['auto', 'box'],
    params: [RECT_PARAM]
  },

  // 需要模型或蒙版交互，面向 Agent 统一走 generation_propose
  'grid-generate': {
    executable: false,
    generationProposable: true,
    itemRequired: true,
    itemOptions: ['multi', 'story'],
    reason: '需要选择生成模型，请用 generation_propose 并传入 operationId'
  },
  'character-sheet': {
    executable: false,
    generationProposable: true,
    reason: '需要选择生成模型，请用 generation_propose 并传入 operationId'
  },
  'time-shift': {
    executable: false,
    generationProposable: true,
    itemRequired: true,
    itemOptions: ['after', 'before'],
    reason: '需要选择生成模型，请用 generation_propose 并传入 operationId'
  },
  'multi-angle': {
    executable: false,
    generationProposable: true,
    itemRequired: true,
    itemOptions: ['front', 'left', 'right', 'high', 'low', 'back', 'custom'],
    reason: '需要选择生成模型，请用 generation_propose 并传入 operationId'
  },
  panorama: {
    executable: false,
    generationProposable: true,
    reason: '需要选择生成模型，请用 generation_propose 并传入 operationId'
  },
  'color-grade': {
    executable: false,
    generationProposable: true,
    reason: '需要选择生成模型，请用 generation_propose 并传入 operationId'
  },
  relight: {
    executable: false,
    generationProposable: true,
    itemRequired: true,
    itemOptions: ['top', 'left', 'right', 'back', 'golden', 'blue', 'custom'],
    reason: '需要选择生成模型，请用 generation_propose 并传入 operationId'
  },
  portrait: {
    executable: false,
    generationProposable: true,
    reason:
      '需要选择生成模型和五组质感参数，请用 generation_propose 并传入 operationId'
  },
  inpaint: {
    executable: false,
    generationProposable: true,
    requiredMode: 'i2i',
    reason: '需要蒙版交互和生成模型，请用 generation_propose 并传入 prompt 或 rect'
  },
  erase: {
    executable: false,
    generationProposable: true,
    requiredMode: 'i2i',
    reason: '需要蒙版交互和生成模型，请用 generation_propose 并传入 prompt 或 rect'
  },
  'image-element-edit': {
    executable: false,
    generationProposable: true,
    requiredMode: 'i2i',
    itemRequired: true,
    itemOptions: ['replace', 'remove', 'modify'],
    reason: '需要框选主体，请用 generation_propose 并传入 itemId 与 prompt/rect'
  },
  'element-edit': {
    executable: false,
    generationProposable: true,
    requiredMode: 'i2i',
    reason: '需要蒙版交互和生成模型，请用 generation_propose 并传入 prompt 或 rect'
  },
  'image-to-3d': {
    executable: false,
    generationProposable: true,
    requiredMode: 'image-to-3d',
    reason: '转3D 需新建 3D 模型节点，请用 generation_propose 并传入 modelKey'
  },
  'model3d-capture': {
    executable: false,
    generationProposable: false,
    reason: '需要在画布界面 3D 节点上操作查看器'
  },
  'model3d-orbit': {
    executable: false,
    generationProposable: false,
    reason: '需要在画布界面 3D 节点上操作查看器'
  },
  'model3d-stage-camera': {
    executable: false,
    generationProposable: false,
    reason: '需要基于 3D 查看器当前视角操作'
  },
  'model3d-reset-view': {
    executable: false,
    generationProposable: false,
    reason: '需要在画布界面操作 3D 查看器'
  },
  'model3d-retexture': {
    executable: false,
    generationProposable: false,
    reason: '重贴图需要在界面选择模型与填写纹理提示词'
  }
}

export function nodeOperationAgentSpec(
  operationId: string
): NodeOperationAgentSpec | undefined {
  return NODE_OPERATION_AGENT_SPECS[operationId]
}

/** 参数校验：主进程和渲染执行器共用 */
export function validateNodeOperationParams(
  operationId: string,
  itemId: string | undefined,
  params: Record<string, unknown>
): string | null {
  const spec = NODE_OPERATION_AGENT_SPECS[operationId]
  if (!spec) return `未知节点操作：${operationId}`

  if (spec.itemRequired && !itemId) {
    return `操作 ${operationId} 需要 itemId`
  }
  if (itemId && spec.itemOptions && !spec.itemOptions.includes(itemId)) {
    return `操作 ${operationId} 不支持 itemId=${itemId}`
  }

  for (const param of spec.params ?? []) {
    const value = params[param.key]
    if (value === undefined) {
      if (param.required) return `缺少参数 ${param.key}`
      continue
    }
    if (param.type === 'number') {
      if (typeof value !== 'number' || !Number.isFinite(value)) {
        return `参数 ${param.key} 必须是数字`
      }
      if (param.min !== undefined && value < param.min) {
        return `参数 ${param.key} 不能小于 ${param.min}`
      }
      if (param.max !== undefined && value > param.max) {
        return `参数 ${param.key} 不能大于 ${param.max}`
      }
    } else if (param.type === 'string') {
      if (typeof value !== 'string' || !value.trim()) {
        return `参数 ${param.key} 必须是非空字符串`
      }
      if (param.options && !param.options.includes(value)) {
        return `参数 ${param.key} 只能是 ${param.options.join(' / ')}`
      }
    } else if (param.type === 'boolean') {
      if (typeof value !== 'boolean') {
        return `参数 ${param.key} 必须是布尔值`
      }
    } else if (param.type === 'rect') {
      if (!value || typeof value !== 'object' || Array.isArray(value)) {
        return `参数 ${param.key} 必须是矩形对象`
      }
      const rect = value as Record<string, unknown>
      for (const key of ['x', 'y', 'width', 'height'] as const) {
        if (
          typeof rect[key] !== 'number' ||
          !Number.isFinite(rect[key] as number)
        ) {
          return `参数 ${param.key}.${key} 必须是数字`
        }
      }
      if ((rect.width as number) <= 0 || (rect.height as number) <= 0) {
        return `参数 ${param.key} 的宽高必须大于 0`
      }
    }
  }

  if (operationId === 'crop' && itemId === 'free' && !params.rect) {
    return '自由裁剪需要 params.rect'
  }
  if (operationId === 'subtitle' && itemId === 'box' && !params.rect) {
    return '框选去字幕需要 params.rect'
  }
  if (
    (operationId === 'cutout' || operationId === 'layer-split') &&
    itemId === 'box' &&
    !params.rect
  ) {
    return '框选主体需要 params.rect'
  }
  if (operationId === 'clip-trim') {
    const start = params.start
    const end = params.end
    if (typeof start === 'number' && typeof end === 'number' && end <= start) {
      return 'params.end 必须大于 params.start'
    }
  }
  if (operationId === 'video-crop' && itemId === 'custom') {
    const ratio = typeof params.ratio === 'string' ? params.ratio.trim() : ''
    if (!ratio) return '自定义画面裁切需要 params.ratio'
    if (!parseAspectRatio(ratio)) {
      return 'params.ratio 格式无效，请用 4:5 这样的格式'
    }
  }

  return null
}
