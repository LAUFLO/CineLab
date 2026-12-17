import type { VideoOperationId } from './operation-schema'
import { sharedT } from './i18n'

/**
 * CineLab 的归一化生成模式。
 *
 * 各家 API 的字段名和任务类型差异很大，但输入契约可以归到这 9 种模式里。
 * 模式只描述「收什么、出什么」，不描述具体字段；字段映射由适配器或
 * http-template 负责。
 */
export type ModelModeId =
  | 't2i'
  | 'i2i'
  | 't2v'
  | 'first-frame'
  | 'first-last'
  | 'reference'
  | 'video-edit'
  | 'video-extend'
  | 'layer'
  | 'text-to-3d'
  | 'image-to-3d'

export type MediaKind = 'text' | 'image' | 'video' | 'audio'

export type SlotRole =
  | 'prompt'
  | 'reference'
  | 'firstFrame'
  | 'lastFrame'
  | 'mask'
  | 'source'
  | 'subject'

export interface InputSlot {
  id: string
  media: MediaKind
  role: SlotRole
  label: string
  /** content namespace 的显示名 key；界面优先用它，label 作为中文回退 */
  labelKey?: string
  required: boolean
  /** 同组槽位互斥，例如首帧模式与参考模式 */
  exclusiveGroup?: string
  /** 可选参考槽位：不参与模型输入能力推导，需要显式 inputs 或适配器支持 */
  optional?: boolean
}

export type OperationSupport = 'native' | 'prompted' | 'none'

/**
 * 模型对某个模式的配置。字符串简写（`"t2i"`）会在归一化时转成
 * `{ id: 't2i' }`，需要覆盖操作支持级别时再写对象形式。
 *
 * 素材数量不做本地建模：能收几张由供应商 API 决定，超量直接展示接口错误。
 */
export interface ModelModeConfig {
  id: ModelModeId
  /** 覆盖操作支持级别；缺省按模式定义 */
  operations?: Partial<Record<VideoOperationId, OperationSupport>>
}

export interface ModelModeDefinition {
  id: ModelModeId
  label: string
  labelKey: string
  description: string
  descriptionKey: string
  output: 'image' | 'video' | 'model'
  slots: InputSlot[]
  /** 该模式默认支持的操作 */
  operations?: VideoOperationId[]
}

function slot(
  id: string,
  media: MediaKind,
  role: SlotRole,
  label: string,
  labelKey: string,
  required = false
): InputSlot {
  return { id, media, role, label, labelKey, required }
}

const PROMPT = slot('prompt', 'text', 'prompt', '提示词', 'slot.prompt', true)

export const MODEL_MODE_DEFINITIONS: ModelModeDefinition[] = [
  {
    id: 't2i',
    label: '文生图',
    labelKey: 'mode.t2i.label',
    description: '只给提示词，生成图片。',
    descriptionKey: 'mode.t2i.description',
    output: 'image',
    slots: [PROMPT]
  },
  {
    id: 'i2i',
    label: '图生图',
    labelKey: 'mode.i2i.label',
    description: '给参考图和提示词，生成新图或编辑现有图片。',
    descriptionKey: 'mode.i2i.description',
    output: 'image',
    slots: [
      PROMPT,
      slot('reference', 'image', 'reference', '参考图', 'slot.reference', true),
      slot('mask', 'image', 'mask', '蒙版', 'slot.mask')
    ]
  },
  {
    id: 't2v',
    label: '文生视频',
    labelKey: 'mode.t2v.label',
    description: '只给提示词，生成视频。',
    descriptionKey: 'mode.t2v.description',
    output: 'video',
    slots: [PROMPT]
  },
  {
    id: 'first-frame',
    label: '首帧生视频',
    labelKey: 'mode.firstFrame.label',
    description: '给一张首帧图和提示词，生成后续画面。',
    descriptionKey: 'mode.firstFrame.description',
    output: 'video',
    slots: [PROMPT, slot('firstFrame', 'image', 'firstFrame', '首帧', 'slot.firstFrame', true)]
  },
  {
    id: 'first-last',
    label: '首尾帧生视频',
    labelKey: 'mode.firstLast.label',
    description: '给首帧和尾帧，生成中间的过渡画面。',
    descriptionKey: 'mode.firstLast.description',
    output: 'video',
    slots: [
      PROMPT,
      slot('firstFrame', 'image', 'firstFrame', '首帧', 'slot.firstFrame', true),
      slot('lastFrame', 'image', 'lastFrame', '尾帧', 'slot.lastFrame', true)
    ]
  },
  {
    id: 'reference',
    label: '全能参考',
    labelKey: 'mode.reference.label',
    description: '用参考图、参考视频或参考音频引导生成新视频。',
    descriptionKey: 'mode.reference.description',
    output: 'video',
    slots: [
      PROMPT,
      slot('reference-image', 'image', 'reference', '参考图', 'slot.reference'),
      {
        ...slot('reference-video', 'video', 'reference', '参考视频', 'slot.referenceVideo'),
        optional: true
      },
      {
        ...slot('reference-audio', 'audio', 'reference', '参考音频', 'slot.referenceAudio'),
        optional: true
      }
    ]
  },
  {
    id: 'video-edit',
    label: '视频编辑',
    labelKey: 'mode.videoEdit.label',
    description: '以源视频为基础，重拍片段或编辑主体。',
    descriptionKey: 'mode.videoEdit.description',
    output: 'video',
    slots: [
      PROMPT,
      slot('source', 'video', 'source', '源视频', 'slot.source', true),
      slot('reference-image', 'image', 'reference', '替换素材', 'slot.replaceAsset')
    ],
    // 主体操作需要模型显式声明，避免所有 video-edit 模型默认显示支持
    operations: ['shot-retake']
  },
  {
    id: 'video-extend',
    label: '视频延长',
    labelKey: 'mode.videoExtend.label',
    description: '以源视频为基础，向前或向后延长一段。',
    descriptionKey: 'mode.videoExtend.description',
    output: 'video',
    slots: [PROMPT, slot('source', 'video', 'source', '源视频', 'slot.source', true)],
    operations: ['extend']
  },
  {
    id: 'layer',
    label: '图层拆分',
    labelKey: 'mode.layer.label',
    description: '把单张图片拆成一张底图和多个独立图层。',
    descriptionKey: 'mode.layer.description',
    output: 'image',
    slots: [slot('source', 'image', 'source', '源图', 'slot.sourceImage', true)]
  },
  {
    id: 'text-to-3d',
    label: '文生3D',
    labelKey: 'mode.textTo3d.label',
    description: '只给提示词，生成 3D 模型。',
    descriptionKey: 'mode.textTo3d.description',
    output: 'model',
    slots: [PROMPT]
  },
  {
    id: 'image-to-3d',
    label: '图生3D',
    labelKey: 'mode.imageTo3d.label',
    description: '给参考图，生成 3D 模型；可附提示词。',
    descriptionKey: 'mode.imageTo3d.description',
    output: 'model',
    slots: [slot('reference', 'image', 'reference', '参考图', 'slot.reference', true)]
  }
]

export const MODEL_MODE_LABEL: Record<ModelModeId, string> = Object.fromEntries(
  MODEL_MODE_DEFINITIONS.map((mode) => [mode.id, mode.label])
) as Record<ModelModeId, string>


/** 模式显示名；界面优先用翻译，未注册 i18n 时回退中文 label */
export function modelModeLabel(id: ModelModeId): string {
  const definition = getModelModeDefinition(id)
  if (!definition) return id
  return sharedT('content', definition.labelKey) || definition.label
}


/** 槽位显示名；界面优先用翻译，未注册 i18n 时回退中文 label */
export function slotLabelText(slot: InputSlot): string {
  if (!slot.labelKey) return slot.label
  return sharedT('content', slot.labelKey, undefined, slot.label)
}

export function isModelModeId(value: unknown): value is ModelModeId {
  return (
    typeof value === 'string' &&
    Object.prototype.hasOwnProperty.call(MODEL_MODE_LABEL, value)
  )
}

export function getModelModeDefinition(
  id: ModelModeId
): ModelModeDefinition | undefined {
  return MODEL_MODE_DEFINITIONS.find((mode) => mode.id === id)
}

export function normalizeModeConfig(value: unknown): ModelModeConfig | null {
  if (typeof value === 'string') {
    return isModelModeId(value) ? { id: value } : null
  }
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return null
  }

  const record = value as Record<string, unknown>
  if (!isModelModeId(record.id)) return null

  const mode: ModelModeConfig = { id: record.id }
  if (
    typeof record.operations === 'object' &&
    record.operations !== null &&
    !Array.isArray(record.operations)
  ) {
    mode.operations = record.operations as ModelModeConfig['operations']
  }
  return mode
}

export function normalizeModelModes(value: unknown): ModelModeConfig[] {
  if (!Array.isArray(value)) return []

  const result: ModelModeConfig[] = []
  const seen = new Set<ModelModeId>()

  for (const item of value) {
    const mode = normalizeModeConfig(item)
    if (!mode || seen.has(mode.id)) continue
    seen.add(mode.id)
    result.push(mode)
  }

  return result
}

export function modeMediaKinds(mode: ModelModeConfig): MediaKind[] {
  const kinds = new Set<MediaKind>()
  for (const item of getModelModeDefinition(mode.id)?.slots ?? []) {
    if (item.optional) continue
    kinds.add(item.media)
  }
  return [...kinds]
}

export function modeSupportsOperation(
  mode: ModelModeConfig,
  operation: VideoOperationId
): OperationSupport {
  const explicit = mode.operations?.[operation]
  if (explicit) return explicit

  const definition = getModelModeDefinition(mode.id)
  return definition?.operations?.includes(operation) ? 'native' : 'none'
}

export function modeOperationIds(mode: ModelModeConfig): VideoOperationId[] {
  const definition = getModelModeDefinition(mode.id)
  const ids = new Set<VideoOperationId>(definition?.operations ?? [])

  for (const [operation, support] of Object.entries(mode.operations ?? {})) {
    if (support === 'none') {
      ids.delete(operation as VideoOperationId)
    } else if (support) {
      ids.add(operation as VideoOperationId)
    }
  }

  return [...ids]
}

export function highestOperationSupport(
  values: OperationSupport[]
): OperationSupport {
  if (values.includes('native')) return 'native'
  if (values.includes('prompted')) return 'prompted'
  return 'none'
}
