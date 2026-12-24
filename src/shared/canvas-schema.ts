import type { AssetScope } from './asset-schema'
import type { AssetLayer, Model3dViewRole, OutputKind, TextRecognition } from './generation'
import type { ModelModeId } from './model-modes'
import type { VideoOperationId } from './operation-schema'
import type { StyleCard } from './style-schema'
import type { PoseRef } from './pose-schema'
import type { PaletteCard } from './palette-schema'

export type NodeKind = 'text' | 'image' | 'video' | 'audio' | 'study' | 'model3d'

export type CanvasNodeKind = NodeKind | 'studio' | 'film' | 'video-op' | 'stage'

export type FilmStatus =
  'pending' | 'rendering' | 'ready' | 'stale' | 'empty' | 'missing'

export type NodeStatus = 'idle' | 'queued' | 'running' | 'done' | 'error'

export interface LayerTransform {
  x: number
  y: number
  width: number
  height: number
  /** 顺时针旋转角度，仅支持 0 / 90 / 180 / 270。 */
  rotation?: number
  flipX?: boolean
  flipY?: boolean
}

export interface DetachedLayerRef {
  nodeId: string
  outputId: string
  groupId: string
}

export interface OutputRef {
  id: string
  path: string
  scope?: AssetScope
  kind: OutputKind
  createdAt: string
  model: string
  width?: number
  height?: number
  duration?: number
  fps?: number
  hasAudio?: boolean
  /** 项目内缩略图相对路径（assets/thumb/<hash>.png） */
  thumbPath?: string
  op?: string
  parentOutputId?: string
  layer?: AssetLayer
  layerGroupId?: string
  layerTransform?: LayerTransform
  layerAttached?: boolean
  layerVisible?: boolean
  layerLocked?: boolean
  detachedFrom?: DetachedLayerRef
  textRecognition?: TextRecognition
  /** 团队资产库中的资产 id；用于服务器引用计数与删除保护 */
  teamAssetId?: string
}

/** 本地长任务占位信息：任务不随项目持久化，应用退出后需要重新执行 */
export interface LocalTaskRef {
  kind: 'vision' | 'stem' | 'depth'
  /** 重新执行时传给 executeNodeOperation 的操作 id */
  op: string
  /** 带菜单的操作（如去字幕）需要记录子项 */
  itemId?: string
  /** 发起任务的源节点 id */
  sourceNodeId: string
}

export type CanvasDocKind = 'script' | 'shotplan' | 'anchor' | 'note'

export interface CanvasDocIssue {
  line: number
  code: string
  severity: 'error' | 'warning'
  message: string
}

export interface CanvasDocMeta {
  kind: CanvasDocKind
  /** Markdown 解析缓存，真相源仍是节点 text */
  structured?: unknown
  parseIssues?: CanvasDocIssue[]
  parseError?: { code: string; line: number }
  version: number
  confirmedAt?: string
  stale?: boolean
  /** 分镜行生成方式覆盖：shotId -> generationMode */
  generationModeOverrides?: Record<string, string>
  /** 转标准格式前的原文备份 */
  originalMarkdown?: string
  /** 最后一次转标准格式时间 */
  convertedAt?: string
}

export interface CineNodeData extends Record<string, unknown> {
  kind: NodeKind
  title: string
  status: NodeStatus
  text?: string
  /** text 节点的结构化文档元数据（剧本/分镜/锚定串） */
  doc?: CanvasDocMeta
  /** 上游预演或尾帧已更新，等待重新生成 */
  pipelineStale?: boolean
  /** 等待上游视频完成，暂不可生成 */
  pipelineWaiting?: boolean
  /** 由流水线创建的连线 changeId，重试时跳过 */
  pipelineEdgeChanges?: string[]
  outputUrl?: string
  outputs?: OutputRef[]
  selectedOutputId?: string
  progress?: number
  error?: string
  /** 生成失败时保留的上游原始响应 */
  errorDetail?: string
  /** 媒体节点尺寸档位：standard=400，compact=240 */
  mediaFrame?: MediaFramePreset
  /** Prompt Bar 中最近一次输入的提示词，按节点保留 */
  prompt?: string
  /** Prompt Bar 中用户选择的生成模式，按节点保留 */
  inputMode?: ModelModeId
  /** Prompt Bar 中用户选择的风格，按节点保留；只影响生成提示词 */
  style?: StyleCard
  /** Prompt Bar 中用户选择的配色快照，按节点保留 */
  palette?: PaletteCard
  /** @deprecated 色条参考图已停用；保留字段兼容旧项目 */
  paletteRef?: {
    path: string
    scope: 'project'
    orientation: 'h' | 'v'
    colorsHash: string
  }
  /** Prompt Bar 中引用的动作姿势图，按节点保留；生成时作为参考图 */
  poseRefs?: PoseRef[]
  /** 预设提示词引用索引：模板名 → 模板 id（本地 id 或团队 tpl_ id），生成展开时优先按 id 解析 */
  presetRefs?: Record<string, string>
  /** Prompt Bar 中最近一次选择的模型，格式 providerId/modelId */
  modelKey?: string
  /** Prompt Bar 中最近一次使用的生成参数 */
  params?: Record<string, unknown>
  /** 工作流实例化后的占位标记；upload=待上传素材，generate=待生成 */
  workflowSlot?: 'upload' | 'generate'
  /** Prompt Bar 槽位顺序，key 为 `scope:path` */
  refOrder?: string[]
  /** 拉片节点：关联的 study.json */
  studyId?: string
  /** 拉片节点：来源视频节点 */
  sourceNodeId?: string
  sourcePath?: string
  sourceScope?: AssetScope
  sourceName?: string
  studyInterval?: number
  /** 拉片节点：自动分镜使用的分析模型 */
  studyModelKey?: string
  /** 拉片节点：输出选项 */
  studyOutputs?: {
    storyboard?: boolean
    sheet?: boolean
    motion?: boolean
    music?: boolean
    vocal?: boolean
    background?: boolean
    scene?: boolean
    style?: boolean
    insight?: boolean
  }
  /** 拉片节点：AI 描述是否成功 */
  studyAnalyzed?: boolean
  /** 拉片节点：AI 描述失败原因（基础分镜仍会生成） */
  studyAnalysisError?: string
  /** 拉片节点：自动生成的输出节点 id，重新拉片时用于替换 */
  studyOutputNodeIds?: string[]
  /** v2：指向 study 的镜头/角色/场景等，节点只存引用 */
  studyRef?: {
    studyId: string
    kind: 'shot' | 'shot-text' | 'scene' | 'style' | 'audio' | 'sheet' | 'structure' | 'emotion' | 'macro'
    index?: number
    key?: string
  }
  studySummary?: {
    studyId: string
    frameCount: number
    segmentCount: number
    interval: number
    duration: number
    fps: number
    /** v2：镜头数；旧数据没有时回退到 segmentCount */
    shotCount?: number
    sceneCount?: number
    castCount?: number
    dialogueCount?: number
    kind?: 'live' | 'ai' | '2d' | '3d' | 'motion-comic' | 'commentary'
    production?: {
      live?: number
      ai?: number
      cg?: number
      code?: number
      screen?: number
      still?: number
    }
    /** 联系表封面，相对项目根，最多 3 张 */
    coverPaths?: string[]
    completeness?: {
      shotCount: number
      missingImagePrompt: number[]
      missingVideoPrompt: number[]
      missingWordDialogue: number[]
      lowConfidence: number[]
    }
  }
  templates: string[]
  /** 纯素材节点：由上传创建，不显示提示词输入框 */
  assetOnly?: boolean
  /** 若本视频节点是某剪辑室的关联成片节点：所属剪辑室节点 id */
  studioNodeId?: string
  /** 3D 模型节点生成来源：text=提示词、image=参考图、file=本地上传 */
  model3dSource?: 'text' | 'image' | 'file'
  /** 图生3D 来源快照：项目内相对路径，断开连线后仍可重生成 */
  model3dSourcePath?: string
  model3dSourceNodeId?: string
  /** 3D 模型节点查看器记忆的相机姿态；path 记录对应产物，换模型时失效回自动取景 */
  model3dView?: {
    path?: string
    position: [number, number, number]
    target: [number, number, number]
  }
  /** 截图背景：transparent=透明 PNG、white=纯白底、dark=深色底；surface 为旧项目遗留值，读取时按 dark 处理 */
  model3dCaptureBg?: 'transparent' | 'white' | 'dark' | 'surface'
  /** 多视图参考图视角分配：图片路径 → 视角角色 */
  model3dRefViews?: Record<string, Model3dViewRole>
  /** 本地长任务占位：应用重启后任务已中断，可回到源节点重新执行 */
  localTask?: LocalTaskRef
}

export interface StudioNodeData extends Record<string, unknown> {
  kind: 'studio'
  title: string
  status: NodeStatus
  timelineId: string
  /** 关联的成片视频节点 id（1:1，首次导出创建，不参与素材连线语义） */
  filmNodeId?: string
  clipCount?: number
  durationMs?: number
  /** 时间线里引用的画布节点 → outputId（新数据为数组，兼容旧字符串） */
  references?: Record<string, string | string[]>
  filmStatus?: FilmStatus
  /** @deprecated 旧项目成片版本字段，仅加载迁移读取；新导出写入关联成片视频节点 */
  outputs?: OutputRef[]
  /** @deprecated 旧项目选中成片版本字段 */
  selectedOutputId?: string
  /** 上次导出时的上游输出签名，避免同一版本反复标 stale */
  upstreamAck?: string
  /** 工作流实例化后的占位标记 */
  workflowSlot?: 'upload' | 'generate'
  templates: string[]
}

export interface FilmNodeData extends Record<string, unknown> {
  kind: 'film'
  title: string
  status: NodeStatus
  studioNodeId?: string
  filmStatus?: FilmStatus
  outputs?: OutputRef[]
  selectedOutputId?: string
  /** 上次导出时的上游输出签名，避免同一版本反复标 stale */
  upstreamAck?: string
  templates: string[]
}

export interface StageNodeData extends Record<string, unknown> {
  kind: 'stage'
  title: string
  status: NodeStatus
  /** 关联的 stages/<stageId>.json */
  stageId: string
  activeCameraId?: string
  objectCount?: number
  cameraCount?: number
  shotCount?: number
  templates: string[]
}

export interface VideoOpNodeData extends Record<string, unknown> {
  kind: 'video-op'
  title: string
  status: NodeStatus
  operation: VideoOperationId
  sourceNodeId: string
  /** 最近一次生成创建的结果节点 */
  resultNodeId?: string
  range?: { start: number; end: number }
  duration?: number
  direction?: 'forward' | 'backward'
  modelKey?: string
  prompt?: string
  expanded?: boolean
  templates: string[]
}

export type GroupColor =
  | 'blue'
  | 'cyan'
  | 'teal'
  | 'green'
  | 'lime'
  | 'amber'
  | 'orange'
  | 'rose'
  | 'violet'
  | 'slate'
  | 'pink'
  | 'brown'

export const GROUP_COLORS: GroupColor[] = [
  'blue',
  'cyan',
  'teal',
  'pink',
  'brown',
  'amber',
  'orange',
  'rose',
  'violet',
  'slate'
]

export const GROUP_LABELS: Record<GroupColor, string> = {
  blue: '蓝',
  cyan: '青',
  teal: '蓝绿',
  green: '绿',
  lime: '黄绿',
  amber: '黄',
  orange: '橙',
  rose: '红',
  violet: '紫',
  slate: '灰',
  pink: '粉',
  brown: '棕'
}

export type GroupMode = 'normal' | 'storyboard'

export type GroupRatio = '16:9' | '9:16' | '1:1' | '4:3'

export const GROUP_RATIOS: GroupRatio[] = ['16:9', '9:16', '1:1', '4:3']

export const GROUP_RATIO_LABEL: Record<GroupRatio, string> = {
  '16:9': '16:9',
  '9:16': '9:16',
  '1:1': '1:1',
  '4:3': '4:3'
}

export const GROUP_RATIO_VALUE: Record<GroupRatio, number> = {
  '16:9': 16 / 9,
  '9:16': 9 / 16,
  '1:1': 1,
  '4:3': 4 / 3
}

export const STORYBOARD_MAX_NODES = 25
export const STORYBOARD_CELL_WIDTH = 480
export const STORYBOARD_GAP = 24
/** 宫格切分生成的单格宽度，比分镜组更紧凑 */
export const GRID_SPLIT_CELL_WIDTH = 240

export interface GroupNodeData extends Record<string, unknown> {
  title: string
  color: GroupColor
  mode?: GroupMode
  ratio?: GroupRatio
  gridCols?: number
  gridRows?: number
  showIndex?: boolean
}

export const GROUP_HEADER_HEIGHT = 36
export const GROUP_PADDING = 24
export const GROUP_GAP = 24

export type NodeLabelKey =
  | 'addNode.kindText'
  | 'addNode.kindImage'
  | 'addNode.kindVideo'
  | 'addNode.kindAudio'
  | 'addNode.kindStudio'
  | 'addNode.kindFilm'
  | 'addNode.kindVideoOp'
  | 'addNode.kindStage'
  | 'addNode.kindStudy'
  | 'addNode.kindModel3d'

export interface NodeMeta {
  label: string
  /** 界面显示名的 i18n key；label 保留为默认标题等数据回退 */
  labelKey: NodeLabelKey
  width: number
  height: number
  templates: string[]
}

export const NODE_META: Record<CanvasNodeKind, NodeMeta> = {
  text: {
    label: '文本',
    labelKey: 'addNode.kindText',
    width: 348,
    height: 348,
    templates: ['自己编写内容', '文生视频', '图片反推提示词', '文学生成音乐']
  },
  image: {
    label: '图片',
    labelKey: 'addNode.kindImage',
    width: 400,
    height: 225,
    templates: ['图生图', '图片高清', '局部重绘']
  },
  video: {
    label: '视频',
    labelKey: 'addNode.kindVideo',
    width: 400,
    height: 225,
    templates: ['首尾帧生成视频', '音效生成视频', '5 秒视频']
  },
  audio: {
    label: '音频',
    labelKey: 'addNode.kindAudio',
    width: 200,
    height: 127,
    templates: ['文字转语音', '音乐生成']
  },
  studio: {
    label: '剪辑室',
    labelKey: 'addNode.kindStudio',
    width: 480,
    height: 340,
    templates: []
  },
  film: {
    label: '成片',
    labelKey: 'addNode.kindFilm',
    width: 480,
    height: 320,
    templates: []
  },
  'video-op': {
    label: '视频操作',
    labelKey: 'addNode.kindVideoOp',
    width: 360,
    height: 200,
    templates: []
  },
  stage: {
    label: '导演台',
    labelKey: 'addNode.kindStage',
    width: 420,
    height: 280,
    templates: []
  },
  study: {
    label: '拉片',
    labelKey: 'addNode.kindStudy',
    width: 400,
    height: 250,
    templates: []
  },
  model3d: {
    label: '3D 模型',
    labelKey: 'addNode.kindModel3d',
    width: 400,
    height: 360,
    templates: []
  }
}

export const NODE_KINDS: NodeKind[] = ['text', 'image', 'video', 'audio', 'model3d']

export const TITLE_HEIGHT = 28
/** 媒体节点边框宽度；节点尺寸按媒体显示尺寸 + 两侧边框计算 */
export const MEDIA_BORDER = 1

export const MEDIA_FRAME_STANDARD = 400
export const MEDIA_FRAME_COMPACT = 240

export type MediaFramePreset = 'standard' | 'compact'

export function mediaFramePixels(frame: MediaFramePreset | undefined): number {
  return frame === 'compact' ? MEDIA_FRAME_COMPACT : MEDIA_FRAME_STANDARD
}

/**
 * 把媒体放进 16:9 内容框，保持原始画幅。
 * 以高度为基准，宽度随画幅变化；超宽画幅受框宽限制。
 */
export function mediaFrameContentSize(
  sourceWidth: number | undefined,
  sourceHeight: number | undefined,
  frame: number
): { width: number; height: number } {
  let width = sourceWidth ?? 0
  let height = sourceHeight ?? 0
  if (!(width > 0) || !(height > 0)) {
    width = 16
    height = 9
  }

  const frameHeight = (frame * 9) / 16
  const scale = Math.min(frame / width, frameHeight / height)
  return {
    width: Math.max(1, Math.round(width * scale * 100) / 100),
    height: Math.max(1, Math.round(height * scale * 100) / 100)
  }
}

/** 媒体节点卡片尺寸（内容框 + 标题栏）。 */
export function mediaFrameNodeSize(
  sourceWidth: number | undefined,
  sourceHeight: number | undefined,
  frame: number
): { width: number; height: number } {
  const content = mediaFrameContentSize(sourceWidth, sourceHeight, frame)
  return {
    width: content.width + MEDIA_BORDER * 2,
    height: content.height + MEDIA_BORDER * 2 + TITLE_HEIGHT
  }
}
