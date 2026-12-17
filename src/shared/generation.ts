import type { ReferenceScope } from './asset-schema'
import type { VideoOperationId } from './operation-schema'
import type { PaletteCard } from './palette-schema'

import type { ImageEditPlan } from './image-edit-prompt'
export type OutputKind = 'image' | 'video' | 'audio' | 'text' | 'model'

export type ReferenceMedia = 'image' | 'video' | 'audio'

/** 3D 多视图参考图的视角角色 */
export type Model3dViewRole =
  | 'front'
  | 'back'
  | 'left'
  | 'right'
  | 'top'
  | 'bottom'

export type ReferenceRole =
  | 'firstFrame'
  | 'lastFrame'
  | 'reference'
  | 'mask'
  | 'subject'
  | 'style'
  | 'source'

export interface VideoRange {
  start: number
  end: number
}

export interface VideoSubjectMarkRect {
  x: number
  y: number
  width: number
  height: number
}

/** 主体编辑标记；P0 只用单主体消除，结构为 P1 修改/替换预留 */
export interface VideoSubjectMark {
  id: string
  /** 标记所在帧的时间点（秒） */
  frameTime: number
  /** 原视频像素坐标 */
  rect: VideoSubjectMarkRect
  label?: string
  description?: string
  /** 从该帧裁出的主体参考图，data URL */
  imageDataUrl: string
  /** 替换目标图，data URL；仅 subject-replace 使用 */
  replaceImageDataUrl?: string
}

/** 图片主体编辑标记；与视频同构，去掉帧时间 */
export interface ImageSubjectMark {
  id: string
  /** 原图像素坐标 */
  rect: VideoSubjectMarkRect
  /** 裁出的主体图，data URL */
  imageDataUrl: string
  description?: string
  /** 替换目标图，data URL */
  replaceImageDataUrl?: string
}

export interface VideoOperationOptions {
  operation: VideoOperationId
  /** 片段重拍 / 元素替换的时间区间 */
  range?: VideoRange
  /** 续写新增时长（秒） */
  duration?: number
  /** 续写方向 */
  direction?: 'forward' | 'backward'
  /** 主体消除 / 修改 / 替换的标记 */
  subjectMarks?: VideoSubjectMark[]
}

export interface ReferenceInput {
  path: string
  role: ReferenceRole
  /** 多视图 3D 参考图视角角色（image-to-3d 多图） */
  viewRole?: Model3dViewRole
  /** 省略时按项目内相对路径解析 */
  scope?: ReferenceScope
  /** 参考媒体类型；省略时主进程按扩展名推断，兼容旧数据和 Agent 请求 */
  media?: ReferenceMedia
}

/** Seedream 图层拆分返回的边界框，[left, top, right, bottom] */
export type LayerBounds = [number, number, number, number]

export interface LayerBox {
  absolute?: LayerBounds
  normalized?: LayerBounds
}

export interface AssetLayer {
  /** 底图固定为 0，图层从 1 开始递增 */
  zIndex: number
  name?: string
  description?: string
  boundingBox?: LayerBox
}

export interface TextRecognitionStyle {
  similarFontFamily?: string
  foregroundColor?: string
  bold?: boolean
  italic?: boolean
  underline?: boolean
  strikethrough?: boolean
  shadow?: boolean
  translucent?: boolean
}

export interface TextRecognitionRun {
  text: string
  style?: TextRecognitionStyle
}

export interface TextRecognitionLine {
  boundingBox?: LayerBox
  runs: TextRecognitionRun[]
}

export interface TextRecognition {
  text: string
  lines?: TextRecognitionLine[]
}

export interface GeneratedAsset {
  id: string
  path: string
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
  text?: string
  /** 生成来源操作，例如 panorama */
  op?: string
  /** 图层拆分结果中的图层信息 */
  layer?: AssetLayer
  /** 规整文字图层的富文本 OCR 结果 */
  textRecognition?: TextRecognition
}

export interface GenerateRequest {
  nodeId: string
  modelKey: string
  prompt: string
  params: Record<string, unknown>
  negativePrompt?: string
  refs?: ReferenceInput[]
  /** 生成器中选择的配色快照；主进程统一拼接文字色彩约束 */
  palette?: PaletteCard
  /** @deprecated 配色只走文字约束；保留字段兼容旧请求 */
  paletteMode?: 'image' | 'text'
  /** @deprecated 色条参考图已停用；保留字段兼容旧节点 */
  paletteRef?: {
    path: string
    scope: 'project'
    orientation: 'h' | 'v'
    colorsHash: string
  }
  /** 专用视频接口输入；仅 http-template / 视频编辑适配器使用 */
  video?: ReferenceInput
  /** 视频专用操作的区间、时长和方向 */
  videoOptions?: VideoOperationOptions
  /** PNG data URL，透明区域表示需要编辑；仅图片模型使用 */
  mask?: string
  /** 结构化编辑计划，随操作写回结果节点 */
  editPlan?: ImageEditPlan
  /** 操作标识，随生成结果写回 OutputRef.op */
  op?: string
  /** 3D 重贴图：以已有模型产物为几何输入，仅重绘贴图 */
  retexture?: { path: string }
}

export type GenerationEvent =
  | { type: 'queued'; nodeId: string; runId: string }
  | {
      type: 'progress'
      nodeId: string
      runId: string
      percent: number
      message?: string
    }
  | { type: 'done'; nodeId: string; runId: string; assets: GeneratedAsset[] }
  | {
      type: 'error'
      nodeId: string
      runId: string
      message: string
      /** 上游原始错误文本，供详情展示与反馈使用 */
      detail?: string
      retryable?: boolean
    }
  | { type: 'cancelled'; nodeId: string; runId: string }

export interface GenerateHandle {
  runId: string
}

/** 免费/付费测试捕获的 HTTP 请求日志；正文已脱敏并截断 */
export interface GenerationRequestLog {
  /** 本地适配器捕获时用于关联开始/完成消息 */
  requestId?: string
  method: string
  url: string
  headers: Record<string, string>
  body?: unknown
  status?: number
  responseHeaders?: Record<string, string>
  responseBody?: string
  durationMs: number
  error?: string
}

/** 配置页付费测试：真实生成一个最小样本，不写入画布 */
export interface ModelTestResult {
  ok: boolean
  assets?: GeneratedAsset[]
  error?: string
  detail?: string
  elapsedMs: number
  requests?: GenerationRequestLog[]
}
