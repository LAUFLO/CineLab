import type { ModelFeature, ParamDef, ProviderType } from './provider-schema'
import { applyParamRoles } from './provider-schema'
import type { ModelModeConfig, ModelModeId } from './model-modes'
import type { HttpTemplate } from './http-template'

/**
 * 协议模板：按 API 协议聚类的能力默认值。
 *
 * 模板只写「这类接口通常怎么用」，具体模型的差异由 MODEL_RULES 覆盖。
 * 同家族新模型不需要新增模板，只要指纹规则能匹配上。
 */
export interface ProtocolTemplate {
  id: string
  label: string
  /** content namespace 的显示名 key；界面优先用它，label 作为中文回退 */
  labelKey?: string
  adapter?: string
  providerType?: ProviderType
  modes: ModelModeConfig[]
  params: ParamDef[]
  features?: ModelFeature[]
  template?: HttpTemplate
  extraBody?: Record<string, unknown>
  omitBody?: string[]
  /** ready：已有执行器；draft：已有模板但未真机验证；requires-adapter：需要新增代码适配 */
  status?: 'ready' | 'draft' | 'requires-adapter'
}

export interface ModelRule {
  /** 用 remoteModel 匹配，不要带 g 标志 */
  match: RegExp
  template: string
  overrides?: {
    modes?: ModelModeConfig[]
    removeModes?: ModelModeId[]
    params?: Record<string, Partial<ParamDef>>
    features?: ModelFeature[]
  }
}

const IMAGE_SIZE = (): ParamDef => ({
  key: 'size',
  label: '尺寸',
  labelKey: 'param.label.size',
  type: 'select',
  role: 'size',
  options: [
    { value: '1024x1024', label: '1:1' },
    { value: '1536x1024', label: '3:2' },
    { value: '1024x1536', label: '2:3' },
    { value: '2048x1152', label: '16:9' },
    { value: '1152x2048', label: '9:16' }
  ],
  defaultValue: '1024x1024',
  allowCustom: true,
  description: '生成图片的像素尺寸；支持 16 倍数的自定义宽高。',
  descriptionKey: 'param.description.imageSize'
})

const VIDEO_RATIO = (fallback = '16:9'): ParamDef => ({
  key: 'ratio',
  label: '比例',
  labelKey: 'param.label.ratio',
  type: 'select',
  role: 'ratio',
  options: [
    { value: '16:9', label: '16:9' },
    { value: '9:16', label: '9:16' },
    { value: '1:1', label: '1:1' },
    { value: '4:3', label: '4:3' },
    { value: '3:4', label: '3:4' },
    { value: '21:9', label: '21:9' }
  ],
  defaultValue: fallback,
  description: '画面宽高比；竖屏短剧选 9:16，横屏选 16:9。',
  descriptionKey: 'param.description.videoRatio'
})

const VIDEO_DURATION = (
  min: number,
  max: number,
  fallback: number
): ParamDef => ({
  key: 'duration',
  label: '时长',
  labelKey: 'param.label.duration',
  type: 'number',
  role: 'duration',
  defaultValue: fallback,
  min,
  max,
  description: `生成视频的秒数，范围 ${min}–${max} 秒。`,
  descriptionKey: 'param.description.videoDuration'
})

export const PROTOCOL_TEMPLATES: ProtocolTemplate[] = [
  {
    id: 'openai-image',
    label: 'OpenAI 图像',
    labelKey: 'protocol.openaiImage',
    adapter: 'openai-compat',
    modes: [{ id: 't2i' }, { id: 'i2i' }],
    features: ['mask'],
    params: [
      IMAGE_SIZE(),
      {
        key: 'quality',
        label: '画质',
        labelKey: 'param.label.quality',
        type: 'select',
        role: 'quality',
        options: [
          { value: 'auto', label: '自动', labelKey: 'param.option.auto' },
          { value: 'low', label: '低', labelKey: 'param.option.low' },
          { value: 'medium', label: '中', labelKey: 'param.option.medium' },
          { value: 'high', label: '高', labelKey: 'param.option.high' },
          { value: 'xhigh', label: '极高' },
          { value: 'max', label: '最高' }
        ],
        defaultValue: 'auto',
        description: '画质越高越慢越贵；不确定时选自动。',
        descriptionKey: 'param.description.quality'
      },
      {
        key: 'background',
        label: '背景',
        labelKey: 'param.label.background',
        type: 'select',
        options: [
          { value: 'opaque', label: '不透明', labelKey: 'param.option.opaque' },
          { value: 'transparent', label: '透明', labelKey: 'param.option.transparent' }
        ],
        defaultValue: 'opaque',
        description: '需要抠图或叠加时选透明。',
        descriptionKey: 'param.description.backgroundTransparent'
      },
      {
        key: 'output_format',
        label: '输出格式',
        labelKey: 'param.label.outputFormat',
        type: 'select',
        options: [
          { value: 'png', label: 'PNG' },
          { value: 'jpeg', label: 'JPEG' },
          { value: 'webp', label: 'WebP' }
        ],
        defaultValue: 'png',
        description: 'PNG 支持透明；JPEG 体积更小。',
        descriptionKey: 'param.description.outputFormat'
      },
      {
        key: 'n',
        label: '数量',
        labelKey: 'param.label.count',
        type: 'number',
        role: 'count',
        defaultValue: 1,
        min: 1,
        max: 10,
        description: '一次生成几张图。',
        descriptionKey: 'param.description.countImages'
      }
    ]
  },
  {
    id: 'fal-krea-image',
    label: 'Fal Krea 3',
    labelKey: 'protocol.falKreaImage',
    adapter: 'http-template',
    modes: [{ id: 't2i' }, { id: 'i2i' }],
    params: [
      {
        key: 'image_size',
        label: '尺寸',
        labelKey: 'param.label.size',
        type: 'select',
        role: 'size',
        options: [
          { value: 'square_hd', label: '方形 HD' },
          { value: 'landscape_16_9', label: '横向 16:9' },
          { value: 'portrait_16_9', label: '纵向 16:9' },
          { value: 'landscape_4_3', label: '横向 4:3' },
          { value: 'portrait_4_3', label: '纵向 4:3' }
        ],
        defaultValue: 'square_hd'
      },
      {
        key: 'seed',
        label: '随机种子',
        type: 'number',
        min: 0
      }
    ],
    template: {
      sync: true,
      syncResultPath: 'images',
      auth: { header: 'Authorization', prefix: 'Key ' },
      submit: {
        path: {
          text: '/krea/v3/text-to-image',
          image: '/krea/v3/edit'
        },
        bodyByMode: {
          text: {
            prompt: '{{prompt}}',
            seed: '{{params.seed}}',
            image_size: '{{params.image_size}}'
          },
          image: {
            prompt: '{{prompt}}',
            image_urls: { $map: 'refs.images', $as: '{{item.dataUrl}}' },
            seed: '{{params.seed}}',
            image_size: '{{params.image_size}}'
          }
        },
        omitEmpty: true
      },
      poll: {
        path: '',
        taskIdPath: 'request_id',
        resultPath: 'images',
        download: true
      }
    }
  },
  {
    id: 'azure-image',
    label: 'Azure 图像',
    labelKey: 'protocol.azureImage',
    adapter: 'http-template',
    modes: [{ id: 't2i' }],
    params: [
      {
        key: 'size',
        label: '尺寸',
        labelKey: 'param.label.size',
        type: 'select',
        role: 'size',
        options: [
          { value: '1024x1024', label: '1024x1024' },
          { value: '1536x1024', label: '1536x1024' },
          { value: '1024x1536', label: '1024x1536' }
        ],
        defaultValue: '1024x1024'
      },
      {
        key: 'quality',
        label: '质量',
        labelKey: 'param.label.quality',
        type: 'select',
        role: 'quality',
        options: [
          { value: 'auto', label: '自动', labelKey: 'param.option.auto' },
          { value: 'low', label: '低', labelKey: 'param.option.low' },
          { value: 'medium', label: '中', labelKey: 'param.option.medium' },
          { value: 'high', label: '高', labelKey: 'param.option.high' }
        ],
        defaultValue: 'auto'
      },
      {
        key: 'n',
        label: '数量',
        labelKey: 'param.label.count',
        type: 'number',
        role: 'count',
        defaultValue: 1,
        min: 1,
        max: 10
      }
    ],
    template: {
      sync: true,
      syncResultPath: 'data',
      auth: { header: 'api-key', prefix: '' },
      submit: {
        path: '/images/generations?api-version=2025-04-01',
        body: {
          prompt: '{{prompt}}',
          size: '{{params.size}}',
          quality: '{{params.quality}}',
          n: '{{params.n}}'
        },
        omitEmpty: true
      },
      poll: {
        path: '',
        taskIdPath: 'id',
        resultPath: 'data',
        download: true
      }
    }
  },
  {
    id: 'ark-image',
    label: '火山方舟图像',
    labelKey: 'protocol.arkImage',
    adapter: 'openai-compat',
    modes: [
      { id: 't2i' },
      { id: 'i2i' },
      { id: 'layer' }
    ],
    features: ['layer', 'ocr', 'rgba'],
    params: [
      {
        key: 'size',
        label: '尺寸',
        labelKey: 'param.label.size',
        type: 'select',
        options: [
          { value: '1K', label: '1K' },
          { value: '1.5K', label: '1.5K' },
          { value: '2K', label: '2K' }
        ],
        defaultValue: '2K',
        description: '输出清晰度档位；2K 适合成片，1K 适合快速预览。',
        descriptionKey: 'param.description.sizeTier'
      },
      {
        key: 'background',
        label: '背景',
        labelKey: 'param.label.background',
        type: 'select',
        options: [
          { value: 'auto', label: '自动', labelKey: 'param.option.auto' },
          { value: 'opaque', label: '不透明', labelKey: 'param.option.opaque' },
          { value: 'transparent', label: '透明', labelKey: 'param.option.transparent' }
        ],
        defaultValue: 'auto',
        appliesTo: ['t2i', 'i2i'],
        description: '透明背景会自动要求 PNG 输出。',
        descriptionKey: 'param.description.backgroundAuto'
      },
      {
        key: 'output_format',
        label: '输出格式',
        labelKey: 'param.label.outputFormat',
        type: 'select',
        options: [
          { value: 'png', label: 'PNG' },
          { value: 'jpeg', label: 'JPEG' }
        ],
        defaultValue: 'png',
        description: '需要透明通道时只能用 PNG。',
        descriptionKey: 'param.description.outputFormatPng'
      },
      {
        key: 'watermark',
        label: '水印',
        labelKey: 'param.label.watermark',
        type: 'boolean',
        defaultValue: false,
        description: '开启后生成图片带模型水印。',
        descriptionKey: 'param.description.watermarkImage'
      },
      {
        key: 'layer_decomposition',
        label: '图层拆分',
        labelKey: 'param.label.layerSplit',
        type: 'boolean',
        defaultValue: false,
        appliesTo: ['layer'],
        description: '把单张图拆成底图和多个独立图层。',
        descriptionKey: 'param.description.layerSplit'
      },
      {
        key: 'layer_max_images',
        label: '最多图层数',
        labelKey: 'param.label.layerMaxImages',
        type: 'number',
        defaultValue: 30,
        min: 2,
        max: 100,
        appliesTo: ['layer'],
        description: '包含底图在内的最大图片数；数值越大拆得越细。',
        descriptionKey: 'param.description.layerMaxImages'
      },
      {
        key: 'text_recognition',
        label: '识别文字',
        labelKey: 'param.label.textRecognition',
        type: 'boolean',
        defaultValue: true,
        appliesTo: ['layer'],
        description: '为规整文字图层返回 OCR 文本和样式。',
        descriptionKey: 'param.description.textRecognition'
      }
    ],
    extraBody: {
      background: '{{params.background}}',
      output_format: '{{params.output_format}}',
      watermark: '{{params.watermark}}',
      layer_decomposition: '{{params.layer_decomposition}}',
      layer_decomposition_options: {
        max_images: '{{params.layer_max_images}}',
        text_recognition: '{{params.text_recognition}}'
      }
    },
    omitBody: ['n']
  },
  {
    id: 'ark-video',
    label: '火山方舟视频',
    labelKey: 'protocol.arkVideo',
    adapter: 'volcengine-video',
    modes: [
      { id: 't2v' },
      { id: 'first-frame' },
      { id: 'first-last' },
      { id: 'reference' },
      { id: 'video-edit' },
      { id: 'video-extend' }
    ],
    features: ['audio', 'last-frame'],
    params: [
      {
        key: 'resolution',
        label: '分辨率',
        labelKey: 'param.label.resolution',
        type: 'select',
        options: [
          { value: '480p', label: '480P' },
          { value: '720p', label: '720P' },
          { value: '1080p', label: '1080P' }
        ],
        defaultValue: '720p',
        description: '输出清晰度；预览阶段优先用 480P 或 720P。',
        descriptionKey: 'param.description.resolutionVideo'
      },
      {
        key: 'ratio',
        label: '比例',
        labelKey: 'param.label.ratio',
        type: 'select',
        options: [
          { value: 'adaptive', label: '自适应', labelKey: 'param.option.adaptive' },
          { value: '16:9', label: '16:9' },
          { value: '9:16', label: '9:16' },
          { value: '1:1', label: '1:1' },
          { value: '4:3', label: '4:3' },
          { value: '3:4', label: '3:4' },
          { value: '21:9', label: '21:9' }
        ],
        defaultValue: 'adaptive',
        description:
          '首帧、首尾帧和视频编辑只能跟着输入画面走，会自动锁定为自适应。',
        descriptionKey: 'param.description.ratioLock',
        force: [
          { when: { mode: 'first-last' }, value: 'adaptive' },
          { when: { mode: 'video-edit' }, value: 'adaptive' },
          { when: { mode: 'video-extend' }, value: 'adaptive' }
        ]
      },
      {
        key: 'duration',
        label: '时长',
        labelKey: 'param.label.duration',
        type: 'number',
        defaultValue: 5,
        min: 4,
        max: 30,
        description: '生成视频的秒数；视频编辑会锁定为 -1，由模型决定。',
        descriptionKey: 'param.description.durationEdit',
        force: { when: { mode: 'video-edit' }, value: -1 }
      },
      {
        key: 'generate_audio',
        label: '生成音频',
        labelKey: 'param.label.generateAudio',
        type: 'boolean',
        defaultValue: true,
        description: '让模型同时生成对白、音效或背景音乐。',
        descriptionKey: 'param.description.generateAudio'
      },
      {
        key: 'watermark',
        label: '水印',
        labelKey: 'param.label.watermark',
        type: 'boolean',
        defaultValue: false,
        description: '开启后视频右下角带模型水印。',
        descriptionKey: 'param.description.watermarkVideo'
      }
    ]
  },
  {
    id: 'kling-video',
    label: '可灵视频',
    labelKey: 'protocol.klingVideo',
    adapter: 'kling-video',
    providerType: 'kling',
    modes: [
      { id: 't2v' },
      { id: 'first-frame' },
      { id: 'first-last' }
    ],
    features: ['audio'],
    params: [
      VIDEO_DURATION(5, 30, 5),
      VIDEO_RATIO('16:9'),
      {
        key: 'mode',
        label: '模式',
        labelKey: 'param.label.mode',
        type: 'select',
        options: [
          { value: 'std', label: '标准', labelKey: 'param.option.standard' },
          { value: 'pro', label: '高品质', labelKey: 'param.option.highQuality' }
        ],
        defaultValue: 'pro',
        description: '高品质更慢更贵；草稿阶段用标准。',
        descriptionKey: 'param.description.modeQuality'
      },
      {
        key: 'cfg_scale',
        label: '提示词强度',
        labelKey: 'param.label.promptStrength',
        type: 'number',
        defaultValue: 0.5,
        min: 0,
        max: 1,
        description: '越高越贴近提示词，越低越自由。',
        descriptionKey: 'param.description.promptStrength'
      }
    ]
  },
  {
    id: 'minimax-video',
    label: 'MiniMax 视频',
    labelKey: 'protocol.minimaxVideo',
    adapter: 'minimax-video',
    modes: [
      { id: 't2v' },
      { id: 'first-frame' },
      { id: 'first-last' },
      { id: 'reference' }
    ],
    features: ['audio'],
    params: [
      {
        key: 'resolution',
        label: '分辨率',
        labelKey: 'param.label.resolution',
        type: 'select',
        options: [
          { value: '768P', label: '768P' },
          { value: '2K', label: '2K' }
        ],
        defaultValue: '768P',
        description: 'H3 主模型支持 2K；Lite / Highspeed / Max 只到 768P。',
        descriptionKey: 'param.description.resolutionMinimax'
      },
      VIDEO_DURATION(4, 15, 5),
      {
        key: 'ratio',
        label: '比例',
        labelKey: 'param.label.ratio',
        type: 'select',
        options: [
          { value: 'adaptive', label: '自适应', labelKey: 'param.option.adaptive' },
          { value: '21:9', label: '21:9' },
          { value: '16:9', label: '16:9' },
          { value: '4:3', label: '4:3' },
          { value: '1:1', label: '1:1' },
          { value: '3:4', label: '3:4' },
          { value: '9:16', label: '9:16' }
        ],
        defaultValue: 'adaptive',
        description:
          '文生视频必须指定具体比例；图生视频和参考生视频默认自适应。',
        descriptionKey: 'param.description.ratioT2v',
        deny: { when: { mode: 't2v' }, values: ['adaptive'] }
      }
    ]
  },
  {
    id: 'vidu-video',
    label: 'Vidu 视频',
    labelKey: 'protocol.viduVideo',
    adapter: 'http-template',
    modes: [
      { id: 't2v' },
      { id: 'first-frame' },
      { id: 'first-last' },
      { id: 'reference' }
    ],
    params: [
      VIDEO_DURATION(4, 16, 5),
      {
        key: 'resolution',
        label: '分辨率',
        labelKey: 'param.label.resolution',
        type: 'select',
        role: 'resolution',
        options: [
          { value: '540p', label: '540P' },
          { value: '720p', label: '720P' },
          { value: '1080p', label: '1080P' },
          { value: '2K', label: '2K' }
        ],
        defaultValue: '720p',
        description: 'Q4 支持 2K/4K；旧版 Q2 最高 1080P。',
        descriptionKey: 'param.description.resolutionVidu'
      },
      VIDEO_RATIO('16:9')
    ],
    template: {
      auth: { header: 'Authorization', prefix: 'Token ' },
      submit: {
        path: {
          text: '/ent/v2/text2video',
          image: '/ent/v2/img2video',
          keyframe: '/ent/v2/start-end2video',
          reference: '/ent/v2/reference2video'
        },
        bodyByMode: {
          text: {
            model: '{{model}}',
            prompt: '{{prompt}}',
            duration: '{{params.duration}}',
            resolution: '{{params.resolution}}',
            aspect_ratio: '{{params.ratio}}'
          },
          image: {
            model: '{{model}}',
            prompt: '{{prompt}}',
            images: { $map: 'refs.images', $as: '{{item.dataUrl}}' },
            duration: '{{params.duration}}',
            resolution: '{{params.resolution}}'
          },
          keyframe: {
            model: '{{model}}',
            prompt: '{{prompt}}',
            images: { $map: 'refs.frames', $as: '{{item.dataUrl}}' },
            duration: '{{params.duration}}',
            resolution: '{{params.resolution}}'
          },
          reference: {
            model: '{{model}}',
            prompt: '{{prompt}}',
            images: { $map: 'refs.images', $as: '{{item.dataUrl}}' },
            duration: '{{params.duration}}',
            resolution: '{{params.resolution}}'
          }
        },
        omitEmpty: true
      },
      poll: {
        path: '/ent/v2/tasks/{{taskId}}/creations',
        taskIdPath: 'task_id',
        statusPath: 'state',
        successValues: ['success'],
        failValues: ['failed'],
        resultPath: 'creations[0].url'
      }
    }
  },
  {
    id: 'agnes-video',
    label: 'Agnes 视频',
    labelKey: 'protocol.agnesVideo',
    adapter: 'agnes-video',
    modes: [
      { id: 't2v' },
      { id: 'first-frame' },
      { id: 'first-last' },
      { id: 'reference' }
    ],
    features: ['audio'],
    params: [
      VIDEO_DURATION(4, 12, 5),
      VIDEO_RATIO('16:9'),
      {
        key: 'size',
        label: '分辨率',
        labelKey: 'param.label.resolution',
        type: 'select',
        role: 'resolution',
        options: [
          { value: '720P', label: '720P' },
          { value: '1080P', label: '1080P' },
          { value: '1K', label: '1K' },
          { value: '2K', label: '2K' }
        ],
        defaultValue: '720P'
      }
    ]
  },
  {
    id: 'veo-video',
    label: 'Veo 3.1',
    labelKey: 'protocol.veoVideo',
    status: 'requires-adapter',
    modes: [
      { id: 't2v' },
      { id: 'first-frame' },
      { id: 'first-last' },
      { id: 'reference' }
    ],
    features: ['audio'],
    params: [
      VIDEO_DURATION(4, 8, 8),
      {
        key: 'resolution',
        label: '分辨率',
        labelKey: 'param.label.resolution',
        type: 'select',
        options: [
          { value: '720p', label: '720P' },
          { value: '1080p', label: '1080P' },
          { value: '4k', label: '4K' }
        ],
        defaultValue: '1080p'
      },
      VIDEO_RATIO('16:9'),
      {
        key: 'generate_audio',
        label: '生成音频',
        labelKey: 'param.label.generateAudio',
        type: 'boolean',
        defaultValue: true
      }
    ]
  },
  {
    id: 'gemini-image',
    label: 'Gemini 图像',
    labelKey: 'protocol.geminiImage',
    status: 'requires-adapter',
    modes: [
      { id: 't2i' },
      { id: 'i2i' }
    ],
    params: [
      {
        key: 'aspect_ratio',
        label: '比例',
        labelKey: 'param.label.ratio',
        type: 'select',
        options: [
          { value: '1:1', label: '1:1' },
          { value: '2:3', label: '2:3' },
          { value: '3:2', label: '3:2' },
          { value: '3:4', label: '3:4' },
          { value: '4:3', label: '4:3' },
          { value: '4:5', label: '4:5' },
          { value: '5:4', label: '5:4' },
          { value: '9:16', label: '9:16' },
          { value: '16:9', label: '16:9' },
          { value: '21:9', label: '21:9' }
        ],
        defaultValue: '1:1'
      },
      {
        key: 'image_size',
        label: '分辨率',
        labelKey: 'param.label.resolution',
        type: 'select',
        options: [
          { value: '1K', label: '1K' },
          { value: '2K', label: '2K' },
          { value: '4K', label: '4K' }
        ],
        defaultValue: '1K'
      }
    ]
  },
  {
    id: 'wan-video',
    label: '万相 3.0',
    labelKey: 'protocol.wanVideo',
    adapter: 'http-template',
    status: 'draft',
    modes: [
      { id: 't2v' },
      { id: 'first-frame' },
      { id: 'first-last' },
      { id: 'reference' },
      { id: 'video-extend' }
    ],
    features: ['audio'],
    params: [
      {
        key: 'resolution',
        label: '分辨率',
        labelKey: 'param.label.resolution',
        type: 'select',
        role: 'resolution',
        options: [
          { value: '480P', label: '480P' },
          { value: '720P', label: '720P' },
          { value: '1080P', label: '1080P' }
        ],
        defaultValue: '1080P'
      },
      VIDEO_DURATION(2, 30, 5),
      VIDEO_RATIO('adaptive'),
      {
        key: 'generate_audio',
        label: '生成音频',
        labelKey: 'param.label.generateAudio',
        type: 'boolean',
        defaultValue: true
      }
    ],
    template: {
      auth: {
        header: 'Authorization',
        prefix: 'Bearer ',
        headers: { 'X-DashScope-Async': 'enable' }
      },
      submit: {
        path: '/api/v1/services/aigc/video-generation/video-synthesis',
        bodyByMode: {
          text: {
            model: '{{model}}',
            input: { prompt: '{{prompt}}' },
            parameters: {
              resolution: '{{params.resolution}}',
              ratio: '{{params.ratio}}',
              duration: '{{params.duration}}',
              audio: '{{params.generate_audio}}',
              prompt_extend: true,
              watermark: false
            }
          },
          image: {
            model: '{{model}}',
            input: {
              prompt: '{{prompt}}',
              media: {
                $map: ['refs.images', 'refs.audios'],
                $as: { type: '{{item.mediaType}}', url: '{{item.dataUrl}}' }
              }
            },
            parameters: {
              resolution: '{{params.resolution}}',
              ratio: '{{params.ratio}}',
              duration: '{{params.duration}}',
              audio: '{{params.generate_audio}}',
              prompt_extend: true,
              watermark: false
            }
          },
          keyframe: {
            model: '{{model}}',
            input: {
              prompt: '{{prompt}}',
              media: {
                $map: 'refs.frames',
                $as: { type: '{{item.snakeRole}}', url: '{{item.dataUrl}}' }
              }
            },
            parameters: {
              resolution: '{{params.resolution}}',
              ratio: 'adaptive',
              duration: '{{params.duration}}',
              audio: '{{params.generate_audio}}',
              prompt_extend: true,
              watermark: false
            }
          },
          reference: {
            model: '{{model}}',
            input: {
              prompt: '{{prompt}}',
              media: {
                $map: ['refs.images', 'refs.audios'],
                $as: { type: '{{item.mediaType}}', url: '{{item.dataUrl}}' }
              }
            },
            parameters: {
              resolution: '{{params.resolution}}',
              ratio: '{{params.ratio}}',
              duration: '{{params.duration}}',
              audio: '{{params.generate_audio}}',
              prompt_extend: true,
              watermark: false
            }
          }
        },
        omitEmpty: true
      },
      poll: {
        path: '/api/v1/tasks/{{taskId}}',
        taskIdPath: 'output.task_id',
        statusPath: 'output.task_status',
        successValues: ['SUCCEEDED'],
        failValues: ['FAILED', 'CANCELED', 'UNKNOWN'],
        resultPath: 'output.video_url'
      }
    }
  },
  {
    id: 'happywan-video',
    label: 'HappyWan 视频',
    labelKey: 'protocol.happywanVideo',
    adapter: 'http-template',
    modes: [
      { id: 't2v' },
      { id: 'first-frame' },
      { id: 'first-last' },
      { id: 'reference' }
    ],
    features: ['audio'],
    params: [
      {
        key: 'resolution',
        label: '分辨率',
        labelKey: 'param.label.resolution',
        type: 'select',
        role: 'resolution',
        options: [
          { value: '480P', label: '480P' },
          { value: '720P', label: '720P' },
          { value: '1080P', label: '1080P' }
        ],
        defaultValue: '1080P'
      },
      VIDEO_DURATION(2, 45, 5),
      VIDEO_RATIO('adaptive'),
      {
        key: 'generate_audio',
        label: '生成音频',
        labelKey: 'param.label.generateAudio',
        type: 'boolean',
        defaultValue: true
      }
    ],
    template: {
      auth: {
        header: 'Authorization',
        prefix: 'Bearer ',
        headers: { 'X-DashScope-Async': 'enable' }
      },
      submit: {
        path: '/api/v1/services/aigc/video-generation/video-synthesis',
        bodyByMode: {
          text: {
            model: '{{model}}',
            input: { prompt: '{{prompt}}' },
            parameters: {
              reference_task_type: 'auto',
              resolution: '{{params.resolution}}',
              ratio: '{{params.ratio}}',
              duration: '{{params.duration}}',
              audio: '{{params.generate_audio}}',
              prompt_extend: true,
              watermark: false
            }
          },
          image: {
            model: '{{model}}',
            input: {
              prompt: '{{prompt}}',
              media: {
                $map: 'refs.images',
                $as: { type: 'first_frame', url: '{{item.dataUrl}}' }
              }
            },
            parameters: {
              reference_task_type: 'auto',
              resolution: '{{params.resolution}}',
              ratio: 'adaptive',
              duration: '{{params.duration}}',
              audio: '{{params.generate_audio}}',
              prompt_extend: true,
              watermark: false
            }
          },
          keyframe: {
            model: '{{model}}',
            input: {
              prompt: '{{prompt}}',
              media: {
                $map: 'refs.frames',
                $as: { type: '{{item.snakeRole}}', url: '{{item.dataUrl}}' }
              }
            },
            parameters: {
              reference_task_type: 'auto',
              resolution: '{{params.resolution}}',
              ratio: 'adaptive',
              duration: '{{params.duration}}',
              audio: '{{params.generate_audio}}',
              prompt_extend: true,
              watermark: false
            }
          },
          reference: {
            model: '{{model}}',
            input: {
              prompt: '{{prompt}}',
              media: {
                $map: ['refs.images', 'refs.audios'],
                $as: { type: '{{item.mediaType}}', url: '{{item.dataUrl}}' }
              }
            },
            parameters: {
              reference_task_type: 'reference',
              resolution: '{{params.resolution}}',
              ratio: '{{params.ratio}}',
              duration: '{{params.duration}}',
              audio: '{{params.generate_audio}}',
              prompt_extend: true,
              watermark: false
            }
          }
        },
        omitEmpty: true
      },
      poll: {
        path: '/api/v1/tasks/{{taskId}}',
        taskIdPath: 'output.task_id',
        statusPath: 'output.task_status',
        successValues: ['SUCCEEDED'],
        failValues: ['FAILED', 'CANCELED', 'UNKNOWN'],
        resultPath: 'output.video_url'
      }
    }
  },
  {
    id: 'pika-media-video',
    label: 'Pika 新版视频',
    labelKey: 'protocol.pikaMediaVideo',
    adapter: 'http-template',
    modes: [{ id: 't2v' }, { id: 'first-frame' }],
    params: [
      {
        key: 'duration',
        label: '时长',
        type: 'number',
        role: 'duration',
        defaultValue: 5,
        min: 3,
        max: 15
      },
      {
        key: 'resolution',
        label: '分辨率',
        labelKey: 'param.label.resolution',
        type: 'select',
        role: 'resolution',
        options: [
          { value: '480p', label: '480P' },
          { value: '768p', label: '768P' },
          { value: '1080p', label: '1080P' },
          { value: '2k', label: '2K' },
          { value: '4k', label: '4K' }
        ],
        defaultValue: '768p'
      },
      {
        key: 'aspect_ratio',
        label: '画面比例',
        type: 'select',
        role: 'ratio',
        options: [
          { value: 'auto', label: '自动' },
          { value: '21:9', label: '21:9' },
          { value: '16:9', label: '16:9' },
          { value: '3:2', label: '3:2' },
          { value: '4:3', label: '4:3' },
          { value: '5:4', label: '5:4' },
          { value: '1:1', label: '1:1' },
          { value: '4:5', label: '4:5' },
          { value: '3:4', label: '3:4' },
          { value: '2:3', label: '2:3' },
          { value: '9:16', label: '9:16' },
          { value: '9:21', label: '9:21' }
        ],
        defaultValue: '16:9'
      }
    ],
    template: {
      auth: { header: 'X-API-Key', prefix: '' },
      submit: {
        path: {
          text: '/v1/media/pika/pika-h3-flex/text-to-video',
          image: '/v1/media/pika/pika-h3-flex/image-to-video'
        },
        bodyByMode: {
          text: {
            prompt: '{{prompt}}',
            duration: '{{params.duration}}',
            resolution: '{{params.resolution}}',
            aspect_ratio: '{{params.aspect_ratio}}'
          },
          image: {
            prompt: '{{prompt}}',
            image_url: '{{refs.image}}',
            duration: '{{params.duration}}',
            resolution: '{{params.resolution}}',
            aspect_ratio: '{{params.aspect_ratio}}'
          }
        },
        omitEmpty: true
      },
      poll: {
        path: '/v1/media/jobs/{{taskId}}',
        taskIdPath: 'id',
        statusPath: 'status',
        successValues: ['completed'],
        failValues: ['failed', 'cancelled'],
        errorPath: 'error',
        errorMessagePath: 'error.message',
        resultPath: 'result.url',
        resultPaths: ['result.url', 'outputs[0].url', 'output.url', 'url']
      }
    }
  },
  {
    id: 'kling45-video',
    label: 'Kling 4.5 视频',
    labelKey: 'protocol.kling45Video',
    adapter: 'http-template',
    modes: [{ id: 't2v' }, { id: 'first-frame' }],
    params: [
      {
        key: 'duration',
        label: '时长',
        type: 'number',
        role: 'duration',
        defaultValue: 5,
        min: 5,
        max: 45
      },
      {
        key: 'resolution',
        label: '分辨率',
        labelKey: 'param.label.resolution',
        type: 'select',
        role: 'resolution',
        options: [
          { value: '480p', label: '480P' },
          { value: '1080p', label: '1080P' }
        ],
        defaultValue: '1080p'
      },
      {
        key: 'aspect_ratio',
        label: '画面比例',
        type: 'select',
        role: 'ratio',
        options: [
          { value: 'adaptive', label: '自适应' },
          { value: '16:9', label: '16:9' },
          { value: '9:16', label: '9:16' },
          { value: '1:1', label: '1:1' }
        ],
        defaultValue: '16:9'
      }
    ],
    template: {
      auth: { header: 'Authorization', prefix: 'Bearer ' },
      submit: {
        path: {
          text: '/text-to-video/kling-4.5-preview',
          image: '/image-to-video/kling-4.5-preview'
        },
        bodyByMode: {
          text: {
            prompt: '{{prompt}}',
            settings: {
              duration: '{{params.duration}}',
              resolution: '{{params.resolution}}',
              aspect_ratio: '{{params.aspect_ratio}}'
            },
            options: { watermark_info: { enabled: false } }
          },
          image: {
            prompt: '{{prompt}}',
            image: '{{refs.image}}',
            settings: {
              duration: '{{params.duration}}',
              resolution: '{{params.resolution}}',
              aspect_ratio: '{{params.aspect_ratio}}'
            },
            options: { watermark_info: { enabled: false } }
          }
        },
        omitEmpty: true
      },
      poll: {
        path: '/tasks/{{taskId}}',
        taskIdPath: 'data.id',
        statusPath: 'data.status',
        statusMap: {
          submitted: 'pending',
          processing: 'pending',
          succeeded: 'success',
          failed: 'fail'
        },
        errorMessagePath: 'data.message',
        resultPath: 'data.outputs[0].url',
        resultPaths: ['data.outputs[0].url', 'data.output.url', 'data.url']
      }
    }
  },
  {
    id: 'bailian-vidu-image',
    label: '百炼 Vidu 图像',
    labelKey: 'protocol.bailianViduImage',
    adapter: 'http-template',
    modes: [{ id: 't2i' }, { id: 'i2i' }],
    params: [
      {
        key: 'size',
        label: '尺寸',
        labelKey: 'param.label.size',
        type: 'select',
        role: 'size',
        options: [
          { value: '1024*1024', label: '1024x1024' },
          { value: '1536*1024', label: '1536x1024' },
          { value: '1024*1536', label: '1024x1536' },
          { value: '2048*2048', label: '2048x2048' }
        ],
        allowCustom: true,
        defaultValue: '1024*1024'
      },
      {
        key: 'n',
        label: '数量',
        labelKey: 'param.label.count',
        type: 'number',
        role: 'count',
        defaultValue: 1,
        min: 1,
        max: 10
      },
      {
        key: 'quality',
        label: '质量',
        type: 'text',
        defaultValue: 'Std'
      },
      {
        key: 'output_format',
        label: '输出格式',
        type: 'select',
        options: [
          { value: 'png', label: 'PNG' },
          { value: 'jpeg', label: 'JPEG' },
          { value: 'webp', label: 'WebP' }
        ],
        defaultValue: 'png'
      }
    ],
    template: {
      auth: {
        header: 'Authorization',
        prefix: 'Bearer ',
        headers: { 'X-DashScope-Async': 'enable' }
      },
      submit: {
        path: '/api/v1/services/aigc/image-generation/generation',
        bodyByMode: {
          text: {
            model: '{{model}}',
            input: {
              messages: [
                { role: 'user', content: [{ text: '{{prompt}}' }] }
              ]
            },
            parameters: {
              size: '{{params.size}}',
              n: '{{params.n}}',
              quality: '{{params.quality}}',
              output_format: '{{params.output_format}}',
              watermark: false
            }
          },
          image: {
            model: '{{model}}',
            input: {
              messages: [
                {
                  role: 'user',
                  content: [
                    { text: '{{prompt}}' },
                    {
                      $map: 'refs.images',
                      $as: { image: '{{item.dataUrl}}' }
                    }
                  ]
                }
              ]
            },
            parameters: {
              size: '{{params.size}}',
              n: '{{params.n}}',
              quality: '{{params.quality}}',
              output_format: '{{params.output_format}}',
              watermark: false
            }
          }
        },
        omitEmpty: true
      },
      poll: {
        path: '/api/v1/tasks/{{taskId}}',
        taskIdPath: 'output.task_id',
        statusPath: 'output.task_status',
        successValues: ['SUCCEEDED'],
        failValues: ['FAILED', 'CANCELED', 'UNKNOWN'],
        resultPath: 'output.choices[0].message.content[0].image',
        resultPaths: [
          'output.choices[0].message.content[0].image',
          'output.results[0].url',
          'output.url'
        ]
      }
    }
  },
  {
    id: 'bailian-kling-long',
    label: '百炼可灵长图',
    labelKey: 'protocol.bailianKlingLong',
    adapter: 'http-template',
    modes: [{ id: 't2i' }, { id: 'i2i' }],
    params: [
      {
        key: 'size',
        label: '尺寸',
        labelKey: 'param.label.size',
        type: 'select',
        role: 'size',
        options: [
          { value: '1k', label: '1K' },
          { value: '2k', label: '2K' }
        ],
        defaultValue: '1k'
      },
      {
        key: 'skill',
        label: '场景',
        type: 'select',
        options: [
          { value: 'ecommerce', label: '电商详情页' },
          { value: 'webpage', label: '网页设计' }
        ],
        defaultValue: 'ecommerce'
      },
      {
        key: 'length',
        label: '长度',
        type: 'select',
        options: [
          { value: 'short', label: '短' },
          { value: 'medium', label: '中' },
          { value: 'long', label: '长' }
        ],
        defaultValue: 'medium'
      },
      {
        key: 'resolution',
        label: '分辨率',
        labelKey: 'param.label.resolution',
        type: 'select',
        role: 'resolution',
        options: [
          { value: '1k', label: '1K' },
          { value: '2k', label: '2K' }
        ],
        defaultValue: '1k'
      }
    ],
    template: {
      auth: {
        header: 'Authorization',
        prefix: 'Bearer ',
        headers: { 'X-DashScope-Async': 'enable' }
      },
      submit: {
        path: '/api/v1/services/aigc/image-generation/generation',
        bodyByMode: {
          text: {
            model: '{{model}}',
            input: {
              messages: [
                { role: 'user', content: [{ text: '{{prompt}}' }] }
              ]
            },
            parameters: {
              skill: '{{params.skill}}',
              length: '{{params.length}}',
              resolution: '{{params.resolution}}',
              watermark: false
            }
          },
          image: {
            model: '{{model}}',
            input: {
              messages: [
                {
                  role: 'user',
                  content: [
                    { text: '{{prompt}}' },
                    {
                      $map: 'refs.images',
                      $as: { image: '{{item.dataUrl}}', type: 'image' }
                    }
                  ]
                }
              ]
            },
            parameters: {
              skill: '{{params.skill}}',
              length: '{{params.length}}',
              resolution: '{{params.resolution}}',
              watermark: false
            }
          }
        },
        omitEmpty: true
      },
      poll: {
        path: '/api/v1/tasks/{{taskId}}',
        taskIdPath: 'output.task_id',
        statusPath: 'output.task_status',
        successValues: ['SUCCEEDED'],
        failValues: ['FAILED', 'CANCELED', 'UNKNOWN'],
        resultPath: 'output.choices[0].message.content[0].image',
        resultPaths: [
          'output.choices[0].message.content[0].image',
          'output.results[0].url',
          'output.url'
        ]
      }
    }
  },
  {
    id: 'wan25-video',
    label: '万相 2.5',
    labelKey: 'protocol.wan25Video',
    adapter: 'http-template',
    status: 'draft',
    modes: [{ id: 't2v' }, { id: 'first-frame' }],
    params: [
      {
        key: 'size',
        label: '尺寸',
        labelKey: 'param.label.size',
        type: 'select',
        role: 'size',
        appliesTo: ['t2v'],
        options: [
          { value: '832*480', label: '480P 16:9' },
          { value: '480*832', label: '480P 9:16' },
          { value: '624*624', label: '480P 1:1' },
          { value: '1280*720', label: '720P 16:9' },
          { value: '720*1280', label: '720P 9:16' },
          { value: '960*960', label: '720P 1:1' },
          { value: '1088*832', label: '720P 4:3' },
          { value: '832*1088', label: '720P 3:4' },
          { value: '1920*1080', label: '1080P 16:9' },
          { value: '1080*1920', label: '1080P 9:16' },
          { value: '1440*1440', label: '1080P 1:1' },
          { value: '1632*1248', label: '1080P 4:3' },
          { value: '1248*1632', label: '1080P 3:4' }
        ],
        defaultValue: '1280*720'
      },
      {
        key: 'resolution',
        label: '分辨率',
        labelKey: 'param.label.resolution',
        type: 'select',
        role: 'resolution',
        appliesTo: ['first-frame'],
        options: [
          { value: '480P', label: '480P' },
          { value: '720P', label: '720P' },
          { value: '1080P', label: '1080P' }
        ],
        defaultValue: '1080P'
      },
      {
        key: 'duration',
        label: '时长',
        labelKey: 'param.label.duration',
        type: 'select',
        role: 'duration',
        options: [
          { value: '5', label: '5s' },
          { value: '10', label: '10s' }
        ],
        defaultValue: '5'
      },
      {
        key: 'prompt_extend',
        label: '提示词扩写',
        labelKey: 'param.label.promptExtend',
        type: 'boolean',
        defaultValue: true
      },
      {
        key: 'generate_audio',
        label: '生成音频',
        labelKey: 'param.label.generateAudio',
        type: 'boolean',
        defaultValue: true
      }
    ],
    template: {
      auth: {
        header: 'Authorization',
        prefix: 'Bearer ',
        headers: { 'X-DashScope-Async': 'enable' }
      },
      submit: {
        path: '/api/v1/services/aigc/video-generation/video-synthesis',
        bodyByMode: {
          text: {
            model: '{{model}}',
            input: { prompt: '{{prompt}}' },
            parameters: {
              size: '{{params.size}}',
              duration: '{{params.duration}}',
              prompt_extend: '{{params.prompt_extend}}',
              audio: '{{params.generate_audio}}'
            }
          },
          image: {
            model: '{{model}}',
            input: {
              prompt: '{{prompt}}',
              img_url: '{{refs.firstFrameDataUrl}}'
            },
            parameters: {
              resolution: '{{params.resolution}}',
              duration: '{{params.duration}}',
              prompt_extend: '{{params.prompt_extend}}',
              audio: '{{params.generate_audio}}'
            }
          },
          keyframe: {
            model: '{{model}}',
            input: {
              prompt: '{{prompt}}',
              img_url: '{{refs.firstFrameDataUrl}}'
            },
            parameters: {
              resolution: '{{params.resolution}}',
              duration: '{{params.duration}}',
              prompt_extend: '{{params.prompt_extend}}',
              audio: '{{params.generate_audio}}'
            }
          }
        },
        omitEmpty: true
      },
      poll: {
        path: '/api/v1/tasks/{{taskId}}',
        taskIdPath: 'output.task_id',
        statusPath: 'output.task_status',
        successValues: ['SUCCEEDED'],
        failValues: ['FAILED', 'CANCELED', 'UNKNOWN'],
        resultPath: 'output.video_url'
      }
    }
  },
  {
    id: 'dashscope-image',
    label: '通义图像',
    labelKey: 'protocol.dashscopeImage',
    adapter: 'http-template',
    status: 'ready',
    modes: [{ id: 't2i' }],
    params: [
      {
        key: 'size',
        label: '尺寸',
        labelKey: 'param.label.size',
        role: 'size',
        type: 'select',
        options: [
          { value: '1328*1328', label: '1:1' },
          { value: '1664*928', label: '16:9' },
          { value: '928*1664', label: '9:16' }
        ],
        defaultValue: '1328*1328',
        allowCustom: true,
        description: '宽*高，宽高 512–2048，比例 1:8–8:1。',
        descriptionKey: 'param.description.qwenImageSize'
      },
      {
        key: 'n',
        label: '数量',
        labelKey: 'param.label.count',
        role: 'count',
        type: 'number',
        defaultValue: 1,
        min: 1,
        max: 4
      },
      {
        key: 'prompt_extend',
        label: '提示词扩写',
        labelKey: 'param.label.promptExtend',
        type: 'boolean',
        defaultValue: true
      },
      {
        key: 'watermark',
        label: '水印',
        labelKey: 'param.label.watermark',
        type: 'boolean',
        defaultValue: false
      }
    ],
    template: {
      submit: {
        method: 'POST',
        path: '/api/v1/services/aigc/text2image/image-synthesis',
        headers: { 'X-DashScope-Async': 'enable' },
        body: {
          model: '{{model}}',
          input: { prompt: '{{prompt}}' },
          parameters: {
            size: '{{params.size}}',
            n: '{{params.n}}',
            prompt_extend: '{{params.prompt_extend}}',
            watermark: '{{params.watermark}}'
          }
        },
        omitEmpty: true
      },
      poll: {
        path: '/api/v1/tasks/{{taskId}}',
        taskIdPath: 'output.task_id',
        statusPath: 'output.task_status',
        successValues: ['SUCCEEDED'],
        failValues: ['FAILED', 'CANCELED', 'UNKNOWN'],
        resultPath: 'output.results',
        errorMessagePath: 'output.message'
      }
    }
  },
  {
    id: 'runway-video',
    label: 'Runway Gen-4.5',
    labelKey: 'protocol.runwayVideo',
    adapter: 'http-template',
    status: 'draft',
    modes: [{ id: 't2v' }, { id: 'first-frame' }],
    params: [
      VIDEO_DURATION(2, 10, 5),
      {
        key: 'ratio',
        label: '比例',
        labelKey: 'param.label.ratio',
        type: 'select',
        role: 'ratio',
        options: [
          { value: '1280:720', label: '16:9' },
          { value: '720:1280', label: '9:16' },
          { value: '960:960', label: '1:1' },
          { value: '1104:832', label: '4:3' },
          { value: '832:1104', label: '3:4' },
          { value: '1584:672', label: '21:9' }
        ],
        defaultValue: '1280:720'
      }
    ],
    template: {
      auth: {
        header: 'Authorization',
        prefix: 'Bearer ',
        headers: { 'X-Runway-Version': '2024-11-06' }
      },
      submit: {
        path: {
          text: '/v1/text_to_video',
          image: '/v1/image_to_video'
        },
        body: {
          model: '{{model}}',
          promptText: '{{prompt}}',
          promptImage: '{{refs.firstFrameDataUrl}}',
          ratio: '{{params.ratio}}',
          duration: '{{params.duration}}'
        },
        omitEmpty: true
      },
      poll: {
        path: '/v1/tasks/{{taskId}}',
        taskIdPath: 'id',
        statusPath: 'status',
        successValues: ['SUCCEEDED'],
        failValues: ['FAILED', 'CANCELLED'],
        resultPath: 'output[0]'
      }
    }
  },
  {
    id: 'pika-video',
    label: 'Pika 2.5',
    labelKey: 'protocol.pikaVideo',
    adapter: 'http-template',
    status: 'draft',
    modes: [{ id: 't2v' }],
    params: [
      {
        key: 'resolution',
        label: '分辨率',
        labelKey: 'param.label.resolution',
        type: 'select',
        role: 'resolution',
        options: [
          { value: '480p', label: '480P' },
          { value: '720p', label: '720P' },
          { value: '1080p', label: '1080P' }
        ],
        defaultValue: '720p'
      },
      {
        key: 'duration',
        label: '时长',
        labelKey: 'param.label.duration',
        type: 'select',
        role: 'duration',
        options: [
          { value: '5', label: '5s' },
          { value: '10', label: '10s' }
        ],
        defaultValue: '5'
      },
      {
        key: 'ratio',
        label: '比例',
        labelKey: 'param.label.ratio',
        type: 'select',
        role: 'ratio',
        options: [
          { value: '5:2', label: '5:2' },
          { value: '16:9', label: '16:9' },
          { value: '4:3', label: '4:3' },
          { value: '1:1', label: '1:1' },
          { value: '4:5', label: '4:5' },
          { value: '9:16', label: '9:16' }
        ],
        defaultValue: '16:9'
      }
    ],
    template: {
      auth: { header: 'X-API-Key', prefix: '' },
      submit: {
        path: '/v1/media/pika/pika-2.5/text-to-video',
        body: {
          prompt: '{{prompt}}',
          resolution: '{{params.resolution}}',
          duration_s: '{{params.duration}}',
          aspect_ratio: '{{params.ratio}}'
        },
        omitEmpty: true
      },
      poll: {
        path: '/v1/media/jobs/{{taskId}}',
        taskIdPath: 'id',
        statusPath: 'status',
        successValues: ['completed'],
        failValues: ['failed', 'cancelled'],
        resultPath: 'output.video.url',
        download: true
      }
    }
  },
  {
    id: 'luma-video',
    label: 'Luma Ray 3.2',
    labelKey: 'protocol.lumaVideo',
    adapter: 'http-template',
    status: 'draft',
    modes: [{ id: 't2v' }, { id: 'first-frame' }],
    features: ['audio'],
    params: [
      VIDEO_DURATION(5, 10, 5),
      VIDEO_RATIO('16:9'),
      {
        key: 'resolution',
        label: '分辨率',
        labelKey: 'param.label.resolution',
        type: 'select',
        role: 'resolution',
        options: [
          { value: '540p', label: '540P' },
          { value: '720p', label: '720P' },
          { value: '1080p', label: '1080P' },
          { value: '4k', label: '4K' }
        ],
        defaultValue: '1080p'
      }
    ],
    template: {
      auth: { header: 'Authorization', prefix: 'Bearer ' },
      submit: {
        path: '/v1/generations',
        body: {
          model: '{{model}}',
          type: 'video',
          prompt: '{{prompt}}',
          video: {
            aspect_ratio: '{{params.ratio}}',
            resolution: '{{params.resolution}}',
            duration: '{{params.duration}}s'
          },
          keyframes: {
            frame0: { type: 'image', url: '{{refs.firstFrameDataUrl}}' }
          }
        },
        omitEmpty: true
      },
      poll: {
        path: '/v1/generations/{{taskId}}',
        taskIdPath: 'id',
        statusPath: 'state',
        successValues: ['completed'],
        failValues: ['failed'],
        resultPath: 'assets.video'
      }
    }
  },
  {
    id: 'luma-legacy-video',
    label: 'Luma Ray 2（旧版 API）',
    labelKey: 'protocol.lumaLegacyVideo',
    adapter: 'http-template',
    status: 'draft',
    modes: [{ id: 't2v' }, { id: 'first-frame' }],
    params: [
      {
        key: 'duration',
        label: '时长',
        labelKey: 'param.label.duration',
        type: 'select',
        role: 'duration',
        options: [
          { value: '5', label: '5s' },
          { value: '9', label: '9s' }
        ],
        defaultValue: '5'
      },
      {
        key: 'ratio',
        label: '比例',
        labelKey: 'param.label.ratio',
        type: 'select',
        role: 'ratio',
        options: [
          { value: '16:9', label: '16:9' },
          { value: '9:16', label: '9:16' },
          { value: '1:1', label: '1:1' },
          { value: '4:3', label: '4:3' },
          { value: '3:4', label: '3:4' },
          { value: '21:9', label: '21:9' },
          { value: '9:21', label: '9:21' }
        ],
        defaultValue: '16:9'
      },
      {
        key: 'resolution',
        label: '分辨率',
        labelKey: 'param.label.resolution',
        type: 'select',
        role: 'resolution',
        options: [
          { value: '540p', label: '540P' },
          { value: '720p', label: '720P' },
          { value: '1080p', label: '1080P' },
          { value: '4k', label: '4K' }
        ],
        defaultValue: '720p'
      }
    ],
    template: {
      auth: { header: 'Authorization', prefix: 'Bearer ' },
      submit: {
        path: '/dream-machine/v1/generations',
        body: {
          model: '{{model}}',
          prompt: '{{prompt}}',
          aspect_ratio: '{{params.ratio}}',
          resolution: '{{params.resolution}}',
          duration: '{{params.duration}}s',
          keyframes: {
            frame0: { type: 'image', url: '{{refs.firstFrameDataUrl}}' }
          }
        },
        omitEmpty: true
      },
      poll: {
        path: '/dream-machine/v1/generations/{{taskId}}',
        taskIdPath: 'id',
        statusPath: 'state',
        successValues: ['completed'],
        failValues: ['failed'],
        resultPath: 'assets.video',
        download: true
      }
    }
  },
  {
    id: 'bfl-image',
    label: 'FLUX.2',
    labelKey: 'protocol.bflImage',
    adapter: 'http-template',
    status: 'draft',
    modes: [
      { id: 't2i' },
      { id: 'i2i' }
    ],
    params: [
      {
        key: 'width',
        label: '宽度',
        labelKey: 'param.label.width',
        type: 'number',
        defaultValue: 1024,
        min: 64,
        max: 2048
      },
      {
        key: 'height',
        label: '高度',
        labelKey: 'param.label.height',
        type: 'number',
        defaultValue: 1024,
        min: 64,
        max: 2048
      },
      {
        key: 'seed',
        label: '随机种子',
        labelKey: 'param.label.seed',
        type: 'number',
        defaultValue: 0,
        min: 0,
        max: 2147483647
      }
    ],
    template: {
      auth: { header: 'x-key', prefix: '' },
      submit: {
        path: '/v1/flux-2-pro',
        body: {
          prompt: '{{prompt}}',
          input_image: '{{refs.image}}',
          width: '{{params.width}}',
          height: '{{params.height}}',
          seed: '{{params.seed}}'
        },
        omitEmpty: true
      },
      poll: {
        path: '/v1/get_result?id={{taskId}}',
        taskIdPath: 'id',
        statusPath: 'status',
        successValues: ['Ready'],
        failValues: [
          'Error',
          'Failed',
          'Request Moderated',
          'Content Moderated'
        ],
        resultPath: 'result.sample',
        download: true
      }
    }
  },
  {
    id: 'ideogram-image',
    label: 'Ideogram 4.6',
    labelKey: 'protocol.ideogramImage',
    adapter: 'http-template',
    status: 'draft',
    modes: [{ id: 't2i' }],
    params: [
      {
        key: 'size',
        label: '尺寸',
        labelKey: 'param.label.size',
        type: 'select',
        role: 'size',
        options: [
          { value: 'auto_2k', label: '自动 2K' },
          { value: 'auto_4k', label: '自动 4K' },
          { value: '1024x1024', label: '1:1' },
          { value: '1536x1024', label: '3:2' },
          { value: '1024x1536', label: '2:3' },
          { value: '2048x1152', label: '16:9' },
          { value: '1152x2048', label: '9:16' }
        ],
        defaultValue: 'auto_2k',
        allowCustom: true
      },
      {
        key: 'quality',
        label: '画质',
        labelKey: 'param.label.quality',
        type: 'select',
        role: 'quality',
        options: [
          { value: 'very_low', label: '极速' },
          { value: 'low', label: '低', labelKey: 'param.option.low' },
          { value: 'medium', label: '中', labelKey: 'param.option.medium' },
          { value: 'high', label: '高', labelKey: 'param.option.high' }
        ],
        defaultValue: 'medium'
      },
      {
        key: 'background',
        label: '背景',
        labelKey: 'param.label.background',
        type: 'select',
        options: [
          { value: 'auto', label: '自动', labelKey: 'param.option.auto' },
          { value: 'opaque', label: '不透明', labelKey: 'param.option.opaque' },
          {
            value: 'transparent',
            label: '透明',
            labelKey: 'param.option.transparent'
          }
        ],
        defaultValue: 'auto'
      },
      {
        key: 'num_images',
        label: '数量',
        labelKey: 'param.label.count',
        type: 'number',
        role: 'count',
        defaultValue: 1,
        min: 1,
        max: 8
      }
    ],
    template: {
      sync: true,
      auth: { header: 'Api-Key', prefix: '' },
      submit: {
        path: '/v2/image/generate/ideogram-4-6',
        contentType: 'multipart',
        body: {
          prompt: '{{prompt}}',
          size: '{{params.size}}',
          quality: '{{params.quality}}',
          background: '{{params.background}}',
          num_images: '{{params.num_images}}'
        },
        omitEmpty: true
      },
      poll: {
        path: '',
        taskIdPath: 'generation_id',
        resultPath: 'data[0].url',
        download: true
      }
    }
  },
  {
    id: 'ideogram-image-4-5',
    label: 'Ideogram 4.5',
    labelKey: 'protocol.ideogram45',
    adapter: 'http-template',
    status: 'draft',
    modes: [{ id: 't2i' }],
    params: [
      {
        key: 'size',
        label: '尺寸',
        labelKey: 'param.label.size',
        type: 'select',
        role: 'size',
        options: [
          { value: 'auto', label: '自动' },
          { value: '1024x1024', label: '1:1 1K' },
          { value: '2048x2048', label: '1:1 2K' },
          { value: '1440x2880', label: '1:2 2K' },
          { value: '2880x1440', label: '2:1 2K' },
          { value: '1248x832', label: '3:2 1K' },
          { value: '832x1248', label: '2:3 1K' },
          { value: '1664x1248', label: '4:3 2K' },
          { value: '1248x1664', label: '3:4 2K' }
        ],
        defaultValue: 'auto',
        allowCustom: true
      },
      {
        key: 'quality',
        label: '画质',
        labelKey: 'param.label.quality',
        type: 'select',
        role: 'quality',
        options: [
          { value: 'low', label: '低' },
          { value: 'medium', label: '中' },
          { value: 'high', label: '高' }
        ],
        defaultValue: 'medium'
      },
      {
        key: 'background',
        label: '背景',
        labelKey: 'param.label.background',
        type: 'select',
        options: [
          { value: 'auto', label: '自动' },
          { value: 'opaque', label: '不透明' },
          { value: 'transparent', label: '透明' }
        ],
        defaultValue: 'auto'
      },
      {
        key: 'num_images',
        label: '数量',
        labelKey: 'param.label.count',
        type: 'number',
        role: 'count',
        defaultValue: 1,
        min: 1,
        max: 8
      }
    ],
    template: {
      sync: true,
      auth: { header: 'Api-Key', prefix: '' },
      submit: {
        path: '/v2/image/generate/ideogram-4-5',
        body: {
          prompt: '{{prompt}}',
          size: '{{params.size}}',
          quality: '{{params.quality}}',
          background: '{{params.background}}',
          num_images: '{{params.num_images}}'
        },
        omitEmpty: true
      },
      poll: {
        path: '',
        taskIdPath: 'generation_id',
        resultPath: 'data[0].url',
        download: true
      }
    }
  },
  {
    id: 'ideogram-image-4-0',
    label: 'Ideogram 4.0',
    labelKey: 'protocol.ideogram40',
    adapter: 'http-template',
    status: 'draft',
    modes: [{ id: 't2i' }],
    params: [
      {
        key: 'size',
        label: '分辨率',
        labelKey: 'param.label.resolution',
        type: 'select',
        role: 'size',
        options: [
          { value: '1024x1024', label: '1:1' },
          { value: '1440x2880', label: '1:2' },
          { value: '2880x1440', label: '2:1' },
          { value: '1664x2496', label: '2:3' },
          { value: '2496x1664', label: '3:2' },
          { value: '1440x2560', label: '9:16' },
          { value: '2560x1440', label: '16:9' },
          { value: '1280x720', label: '720p 16:9' },
          { value: '720x1280', label: '720p 9:16' }
        ],
        defaultValue: '1024x1024'
      },
      {
        key: 'rendering_speed',
        label: '渲染速度',
        type: 'select',
        role: 'quality',
        options: [
          { value: 'turbo', label: '极速' },
          { value: 'default', label: '标准' },
          { value: 'quality', label: '高质量' }
        ],
        defaultValue: 'default'
      },
      {
        key: 'num_images',
        label: '数量',
        labelKey: 'param.label.count',
        type: 'number',
        role: 'count',
        defaultValue: 1,
        min: 1,
        max: 8
      }
    ],
    template: {
      sync: true,
      auth: { header: 'Api-Key', prefix: '' },
      submit: {
        path: '/v2/image/generate/ideogram-4',
        body: {
          prompt: '{{prompt}}',
          resolution: '{{params.size}}',
          rendering_speed: '{{params.rendering_speed}}',
          num_images: '{{params.num_images}}'
        },
        omitEmpty: true
      },
      poll: {
        path: '',
        taskIdPath: 'generation_id',
        resultPath: 'data[0].url',
        download: true
      }
    }
  },
  {
    id: 'firefly-image',
    label: 'Firefly Image 5',
    labelKey: 'protocol.fireflyImage',
    adapter: 'firefly-image',
    status: 'ready',
    modes: [{ id: 't2i' }],
    params: [
      {
        key: 'width',
        label: '宽度',
        labelKey: 'param.label.width',
        type: 'number',
        role: 'width',
        defaultValue: 1024,
        min: 512,
        max: 2688
      },
      {
        key: 'height',
        label: '高度',
        labelKey: 'param.label.height',
        type: 'number',
        role: 'height',
        defaultValue: 1024,
        min: 512,
        max: 2688
      },
      {
        key: 'n',
        label: '数量',
        labelKey: 'param.label.count',
        type: 'number',
        role: 'count',
        defaultValue: 1,
        min: 1,
        max: 4
      }
    ]
  },
  {
    id: 'leonardo-image',
    label: 'Leonardo Phoenix',
    labelKey: 'protocol.leonardoImage',
    adapter: 'http-template',
    status: 'draft',
    modes: [{ id: 't2i' }],
    params: [
      {
        key: 'width',
        label: '宽度',
        labelKey: 'param.label.width',
        type: 'number',
        role: 'width',
        defaultValue: 1024,
        min: 32,
        max: 2048
      },
      {
        key: 'height',
        label: '高度',
        labelKey: 'param.label.height',
        type: 'number',
        role: 'height',
        defaultValue: 1024,
        min: 32,
        max: 2048
      },
      {
        key: 'quantity',
        label: '数量',
        labelKey: 'param.label.count',
        type: 'number',
        role: 'count',
        defaultValue: 1,
        min: 1,
        max: 4
      },
      {
        key: 'mode',
        label: '模式',
        labelKey: 'param.label.mode',
        type: 'select',
        options: [
          { value: 'FAST', label: '快速' },
          { value: 'QUALITY', label: '高质量' },
          { value: 'ULTRA', label: '超高质量' }
        ],
        defaultValue: 'FAST'
      },
      {
        key: 'contrast',
        label: '对比度',
        labelKey: 'param.label.contrast',
        type: 'select',
        options: [
          { value: 'LOW', label: '低' },
          { value: 'MEDIUM', label: '中' },
          { value: 'HIGH', label: '高' }
        ],
        defaultValue: 'MEDIUM'
      }
    ],
    template: {
      auth: { header: 'Authorization', prefix: 'Bearer ' },
      submit: {
        path: '/api/rest/v2/generations',
        body: {
          model: '{{model}}',
          parameters: {
            prompt: '{{prompt}}',
            width: '{{params.width}}',
            height: '{{params.height}}',
            quantity: '{{params.quantity}}',
            mode: '{{params.mode}}',
            contrast: '{{params.contrast}}'
          },
          public: false
        },
        omitEmpty: true
      },
      poll: {
        path: '/api/rest/v1/generations/{{taskId}}',
        taskIdPath: 'generate.generationId',
        statusPath: 'generations_by_pk.status',
        successValues: ['COMPLETE'],
        failValues: ['FAILED'],
        resultPath: 'generations_by_pk.generated_images[0].url',
        resultPaths: [
          'generations_by_pk.generated_images[0].url',
          'generations_by_pk.generated_images[1].url',
          'generations_by_pk.generated_images[2].url',
          'generations_by_pk.generated_images[3].url'
        ],
        download: true
      }
    }
  },
  {
    id: 'recraft-image',
    label: 'Recraft V4.1',
    labelKey: 'protocol.recraftImage',
    adapter: 'http-template',
    status: 'draft',
    modes: [{ id: 't2i' }, { id: 'i2i' }],
    params: [
      {
        key: 'size',
        label: '尺寸',
        labelKey: 'param.label.size',
        type: 'select',
        options: [
          { value: '1024x1024', label: '1:1' },
          { value: '1365x1024', label: '4:3' },
          { value: '1024x1365', label: '3:4' }
        ],
        defaultValue: '1024x1024'
      },
      {
        key: 'style',
        label: '风格',
        labelKey: 'param.label.style',
        type: 'select',
        options: [
          { value: 'any', label: '自动', labelKey: 'param.option.auto' },
          { value: 'realistic_image', label: '写实', labelKey: 'param.option.realistic' },
          { value: 'digital_illustration', label: '插画', labelKey: 'param.option.illustration' }
        ],
        defaultValue: 'any'
      },
      {
        key: 'n',
        label: '数量',
        labelKey: 'param.label.count',
        type: 'number',
        defaultValue: 1,
        min: 1,
        max: 4
      }
    ],
    template: {
      sync: true,
      auth: { header: 'Authorization', prefix: 'Bearer ' },
      submit: {
        path: '/v1/images/generations',
        body: {
          prompt: '{{prompt}}',
          size: '{{params.size}}',
          style: '{{params.style}}',
          n: '{{params.n}}'
        },
        omitEmpty: true
      },
      poll: {
        path: '',
        taskIdPath: 'id',
        resultPath: 'data[0].url',
        download: true
      }
    }
  },
  {
    id: 'zhipu-video',
    label: '智谱 CogVideoX',
    labelKey: 'protocol.zhipuVideo',
    adapter: 'http-template',
    status: 'draft',
    modes: [{ id: 't2v' }, { id: 'first-frame' }, { id: 'first-last' }],
    params: [
      VIDEO_DURATION(5, 10, 5),
      {
        key: 'size',
        label: '尺寸',
        labelKey: 'param.label.size',
        type: 'select',
        role: 'size',
        options: [
          { value: '1920x1080', label: '16:9' },
          { value: '1080x1920', label: '9:16' },
          { value: '1024x1024', label: '1:1' },
          { value: '1344x768', label: '7:4' },
          { value: '768x1344', label: '4:7' },
          { value: '1440x720', label: '2:1' },
          { value: '720x1440', label: '1:2' }
        ],
        defaultValue: '1920x1080'
      },
      {
        key: 'fps',
        label: '帧率',
        labelKey: 'param.label.fps',
        type: 'select',
        options: [
          { value: '30', label: '30 fps' },
          { value: '60', label: '60 fps' }
        ],
        defaultValue: '30'
      },
      {
        key: 'with_audio',
        label: '生成音频',
        labelKey: 'param.label.generateAudio',
        type: 'boolean',
        defaultValue: false
      }
    ],
    template: {
      auth: { header: 'Authorization', prefix: 'Bearer ' },
      submit: {
        path: '/api/paas/v4/videos/generations',
        bodyByMode: {
          text: {
            model: '{{model}}',
            prompt: '{{prompt}}',
            duration: '{{params.duration}}',
            size: '{{params.size}}',
            fps: '{{params.fps}}',
            with_audio: '{{params.with_audio}}'
          },
          image: {
            model: '{{model}}',
            prompt: '{{prompt}}',
            image_url: { $map: 'refs.frames', $as: '{{item.dataUrl}}' },
            duration: '{{params.duration}}',
            size: '{{params.size}}',
            fps: '{{params.fps}}',
            with_audio: '{{params.with_audio}}'
          },
          keyframe: {
            model: '{{model}}',
            prompt: '{{prompt}}',
            image_url: { $map: 'refs.frames', $as: '{{item.dataUrl}}' },
            duration: '{{params.duration}}',
            size: '{{params.size}}',
            fps: '{{params.fps}}',
            with_audio: '{{params.with_audio}}'
          }
        },
        omitEmpty: true
      },
      poll: {
        path: '/api/paas/v4/async-result/{{taskId}}',
        taskIdPath: 'id',
        statusPath: 'task_status',
        successValues: ['SUCCESS'],
        failValues: ['FAIL'],
        resultPath: 'video_result[0].url'
      }
    }
  },
  {
    id: 'zhipu-image',
    label: '智谱图像',
    labelKey: 'protocol.zhipuImage',
    adapter: 'http-template',
    status: 'draft',
    modes: [{ id: 't2i' }],
    params: [
      {
        key: 'size',
        label: '尺寸',
        labelKey: 'param.label.size',
        type: 'select',
        options: [
          { value: '1024x1024', label: '1:1' },
          { value: '1344x768', label: '16:9' },
          { value: '768x1344', label: '9:16' }
        ],
        defaultValue: '1024x1024'
      },
      {
        key: 'quality',
        label: '质量',
        labelKey: 'param.label.quality',
        type: 'select',
        options: [
          { value: 'standard', label: '标准', labelKey: 'param.option.standard' },
          { value: 'hd', label: '高清', labelKey: 'param.option.hd' }
        ],
        defaultValue: 'standard'
      }
    ],
    template: {
      sync: true,
      auth: { header: 'Authorization', prefix: 'Bearer ' },
      submit: {
        path: '/api/paas/v4/images/generations',
        body: {
          model: '{{model}}',
          prompt: '{{prompt}}',
          size: '{{params.size}}'
        },
        omitEmpty: true
      },
      poll: {
        path: '',
        taskIdPath: 'id',
        resultPath: 'data[0].url',
        download: true
      }
    }
  },
  {
    id: 'zhipu-image-async',
    label: '智谱 GLM-Image（异步）',
    labelKey: 'protocol.zhipuImage',
    adapter: 'http-template',
    status: 'draft',
    modes: [{ id: 't2i' }],
    params: [
      {
        key: 'size',
        label: '尺寸',
        labelKey: 'param.label.size',
        type: 'select',
        role: 'size',
        options: [
          { value: '1280x1280', label: '1:1' },
          { value: '1568x1056', label: '3:2' },
          { value: '1056x1568', label: '2:3' },
          { value: '1472x1088', label: '4:3' },
          { value: '1088x1472', label: '3:4' },
          { value: '1728x960', label: '16:9' },
          { value: '960x1728', label: '9:16' }
        ],
        defaultValue: '1280x1280',
        allowCustom: true
      },
      {
        key: 'quality',
        label: '画质',
        labelKey: 'param.label.quality',
        type: 'select',
        role: 'quality',
        options: [{ value: 'hd', label: '高清', labelKey: 'param.option.hd' }],
        defaultValue: 'hd'
      },
      {
        key: 'watermark_enabled',
        label: '水印',
        labelKey: 'param.label.watermark',
        type: 'boolean',
        defaultValue: false
      }
    ],
    template: {
      auth: { header: 'Authorization', prefix: 'Bearer ' },
      submit: {
        path: '/api/paas/v4/async/images/generations',
        body: {
          model: '{{model}}',
          prompt: '{{prompt}}',
          size: '{{params.size}}',
          quality: '{{params.quality}}',
          watermark_enabled: '{{params.watermark_enabled}}'
        },
        omitEmpty: true
      },
      poll: {
        path: '/api/paas/v4/async-result/{{taskId}}',
        taskIdPath: 'id',
        statusPath: 'task_status',
        successValues: ['SUCCESS'],
        failValues: ['FAIL'],
        resultPath: 'image_result[0].url'
      }
    }
  },
  {
    id: 'hunyuan-video',
    label: '混元生视频',
    labelKey: 'protocol.hunyuanVideo',
    adapter: 'http-template',
    status: 'draft',
    modes: [{ id: 't2v' }, { id: 'first-frame' }],
    params: [
      {
        key: 'ratio',
        label: '比例',
        labelKey: 'param.label.ratio',
        type: 'select',
        role: 'ratio',
        appliesTo: ['t2v'],
        options: [
          { value: '16:9', label: '16:9' },
          { value: '9:16', label: '9:16' },
          { value: '1:1', label: '1:1' },
          { value: '4:3', label: '4:3' },
          { value: '3:4', label: '3:4' }
        ],
        defaultValue: '16:9'
      },
      {
        key: 'duration',
        label: '时长',
        labelKey: 'param.label.duration',
        type: 'select',
        role: 'duration',
        options: [{ value: '5', label: '5s' }],
        defaultValue: '5'
      },
      {
        key: 'resolution',
        label: '分辨率',
        labelKey: 'param.label.resolution',
        type: 'select',
        role: 'resolution',
        options: [{ value: '720p', label: '720P' }],
        defaultValue: '720p'
      },
      {
        key: 'revise',
        label: '提示词改写',
        labelKey: 'param.label.promptExtend',
        type: 'boolean',
        defaultValue: true
      }
    ],
    template: {
      auth: { header: 'Authorization', prefix: 'Bearer ' },
      submit: {
        path: '/v1/wand/hunyuan-video/generation',
        bodyByMode: {
          text: {
            model: '{{model}}',
            prompt: '{{prompt}}',
            aspect_ratio: '{{params.ratio}}',
            duration: '{{params.duration}}',
            resolution: '{{params.resolution}}',
            revise: '{{params.revise}}'
          },
          image: {
            model: '{{model}}',
            prompt: '{{prompt}}',
            image: '{{refs.firstFrameDataUrl}}',
            duration: '{{params.duration}}',
            resolution: '{{params.resolution}}',
            revise: '{{params.revise}}'
          },
          keyframe: {
            model: '{{model}}',
            prompt: '{{prompt}}',
            image: '{{refs.firstFrameDataUrl}}',
            duration: '{{params.duration}}',
            resolution: '{{params.resolution}}',
            revise: '{{params.revise}}'
          }
        },
        omitEmpty: true
      },
      poll: {
        path: '/v1/wand/hunyuan-video/tasks/{{taskId}}',
        taskIdPath: 'task_id',
        statusPath: 'status',
        successValues: ['succeeded'],
        failValues: ['failed'],
        resultPath: 'videos[0].url',
        download: true
      }
    }
  },
  {
    id: 'hunyuan-image',
    label: '混元图像 3.5',
    labelKey: 'protocol.hunyuanImage',
    adapter: 'http-template',
    status: 'draft',
    modes: [{ id: 't2i' }, { id: 'i2i' }],
    params: [
      {
        key: 'size',
        label: '尺寸',
        labelKey: 'param.label.size',
        type: 'select',
        role: 'size',
        options: [
          { value: '1024x1024', label: '1K 1:1' },
          { value: '1536x1024', label: '1K 3:2' },
          { value: '1024x1536', label: '1K 2:3' },
          { value: '1820x1024', label: '1K 16:9' },
          { value: '1024x1820', label: '1K 9:16' },
          { value: '2048x2048', label: '2K 1:1' },
          { value: '4096x4096', label: '4K 1:1' }
        ],
        defaultValue: '1024x1024',
        allowCustom: true
      }
    ],
    template: {
      sync: true,
      auth: { header: 'Authorization', prefix: 'Bearer ' },
      submit: {
        path: '/v1/wand/hunyuan-image/v35-generation',
        body: {
          model: '{{model}}',
          size: '{{params.size}}',
          messages: [
            {
              role: 'user',
              content: [
                { type: 'text', text: '{{prompt}}' },
                {
                  $map: 'refs.images',
                  $as: {
                    type: 'image_url',
                    image_url: { url: '{{item.dataUrl}}' }
                  }
                }
              ]
            }
          ]
        },
        omitEmpty: true
      },
      poll: {
        path: '',
        taskIdPath: 'id',
        resultPath: 'choices[0].delta.image.url',
        download: true
      }
    }
  },
  {
    id: 'baidu-video',
    label: '百度蒸汽机',
    labelKey: 'protocol.baiduVideo',
    adapter: 'http-template',
    status: 'draft',
    modes: [{ id: 't2v' }, { id: 'first-frame' }],
    params: [
      VIDEO_DURATION(5, 10, 5),
      VIDEO_RATIO('16:9'),
      {
        key: 'resolution',
        label: '分辨率',
        labelKey: 'param.label.resolution',
        type: 'select',
        role: 'resolution',
        options: [
          { value: '720p', label: '720P' },
          { value: '1080p', label: '1080P' }
        ],
        defaultValue: '1080p'
      }
    ],
    template: {
      auth: { header: 'Authorization', prefix: 'Bearer ' },
      submit: {
        path: '/video/generations',
        bodyByMode: {
          text: {
            model: '{{model}}',
            content: [{ type: 'text', text: '{{prompt}}' }],
            duration: '{{params.duration}}',
            resolution: '{{params.resolution}}',
            ratio: '{{params.ratio}}'
          },
          image: {
            model: '{{model}}',
            content: [
              { type: 'text', text: '{{prompt}}' },
              {
                type: 'image_url',
                image_url: { url: '{{refs.firstFrameDataUrl}}' }
              }
            ],
            duration: '{{params.duration}}',
            resolution: '{{params.resolution}}',
            ratio: '{{params.ratio}}'
          },
          keyframe: {
            model: '{{model}}',
            content: [
              { type: 'text', text: '{{prompt}}' },
              {
                type: 'image_url',
                image_url: { url: '{{refs.firstFrameDataUrl}}' }
              }
            ],
            duration: '{{params.duration}}',
            resolution: '{{params.resolution}}',
            ratio: '{{params.ratio}}'
          }
        },
        omitEmpty: true
      },
      poll: {
        path: '/video/generations?task_id={{taskId}}',
        taskIdPath: 'task_id',
        statusPath: 'status',
        successValues: ['SUCCEEDED', 'succeeded', 'success'],
        failValues: ['FAILED', 'failed'],
        resultPath: 'content.video_url'
      }
    }
  },
  {
    id: 'kling-image',
    label: '可灵图像 4.0',
    labelKey: 'protocol.klingImage',
    adapter: 'kling-image',
    providerType: 'kling',
    status: 'ready',
    modes: [{ id: 't2i' }, { id: 'i2i' }],
    params: [
      {
        key: 'resolution',
        label: '分辨率',
        labelKey: 'param.label.resolution',
        type: 'select',
        role: 'resolution',
        options: [
          { value: '2k', label: '2K' },
          { value: '4k', label: '4K' },
          { value: '8k', label: '8K' }
        ],
        defaultValue: '2k'
      },
      {
        key: 'aspect_ratio',
        label: '比例',
        labelKey: 'param.label.ratio',
        type: 'select',
        role: 'ratio',
        options: [
          { value: 'auto', label: '自适应', labelKey: 'param.option.adaptive' },
          { value: '1:1', label: '1:1' },
          { value: '16:9', label: '16:9' },
          { value: '9:16', label: '9:16' },
          { value: '4:3', label: '4:3' },
          { value: '3:4', label: '3:4' },
          { value: '3:2', label: '3:2' },
          { value: '2:3', label: '2:3' },
          { value: '21:9', label: '21:9' }
        ],
        defaultValue: '1:1'
      },
      {
        key: 'n',
        label: '数量',
        labelKey: 'param.label.count',
        type: 'number',
        role: 'count',
        defaultValue: 1,
        min: 1,
        max: 9
      }
    ]
  },
  {
    id: 'minimax-image',
    label: 'MiniMax H3-Image',
    labelKey: 'protocol.minimaxImage',
    adapter: 'http-template',
    status: 'draft',
    modes: [{ id: 't2i' }],
    params: [
      {
        key: 'size',
        label: '尺寸',
        labelKey: 'param.label.size',
        type: 'select',
        role: 'size',
        options: [
          { value: '2048x2048', label: '2K 1:1' },
          { value: '2720x1536', label: '2K 16:9' },
          { value: '1536x2720', label: '2K 9:16' },
          { value: '4096x4096', label: '4K 1:1' },
          { value: '5472x3072', label: '4K 16:9' },
          { value: '3072x5472', label: '4K 9:16' }
        ],
        defaultValue: '2048x2048',
        allowCustom: true
      },
      {
        key: 'n',
        label: '数量',
        labelKey: 'param.label.count',
        type: 'number',
        role: 'count',
        defaultValue: 1,
        min: 1,
        max: 10
      }
    ],
    template: {
      sync: true,
      auth: { header: 'Authorization', prefix: 'Bearer ' },
      submit: {
        path: '/v1/images/generations',
        body: {
          model: '{{model}}',
          prompt: '{{prompt}}',
          size: '{{params.size}}',
          n: '{{params.n}}',
          response_format: 'url'
        },
        omitEmpty: true
      },
      poll: {
        path: '',
        taskIdPath: 'id',
        resultPath: 'data[0].url',
        download: true
      }
    }
  },
  {
    id: 'baidu-image',
    label: '百度 Air-Image',
    labelKey: 'protocol.baiduImage',
    adapter: 'http-template',
    status: 'draft',
    modes: [{ id: 't2i' }],
    params: [
      {
        key: 'size',
        label: '尺寸',
        labelKey: 'param.label.size',
        type: 'select',
        role: 'size',
        options: [
          { value: '1024x1024', label: '1:1' },
          { value: '1280x720', label: '16:9' },
          { value: '720x1280', label: '9:16' },
          { value: '1152x864', label: '4:3' },
          { value: '864x1152', label: '3:4' },
          { value: '1328x1328', label: '1:1 大' },
          { value: '1664x928', label: '16:9 大' },
          { value: '928x1664', label: '9:16 大' },
          { value: '1472x1104', label: '4:3 大' },
          { value: '1104x1472', label: '3:4 大' }
        ],
        defaultValue: '1024x1024'
      },
      {
        key: 'prompt_extend',
        label: '提示词扩写',
        labelKey: 'param.label.promptExtend',
        type: 'boolean',
        defaultValue: true
      }
    ],
    template: {
      sync: true,
      auth: { header: 'Authorization', prefix: 'Bearer ' },
      submit: {
        path: '/v2/musesteamer/images/generations',
        body: {
          model: '{{model}}',
          prompt: '{{prompt}}',
          size: '{{params.size}}',
          prompt_extend: '{{params.prompt_extend}}',
          response_format: 'url'
        },
        omitEmpty: true
      },
      poll: {
        path: '',
        taskIdPath: 'id',
        resultPath: 'data[0].url',
        download: true
      }
    }
  },
  {
    id: 'stability-image',
    label: 'Stability SD3.5',
    labelKey: 'protocol.stabilityImage',
    adapter: 'http-template',
    status: 'draft',
    modes: [{ id: 't2i' }, { id: 'i2i' }],
    params: [
      {
        key: 'aspect_ratio',
        label: '比例',
        labelKey: 'param.label.ratio',
        type: 'select',
        role: 'ratio',
        options: [
          { value: '1:1', label: '1:1' },
          { value: '16:9', label: '16:9' },
          { value: '9:16', label: '9:16' },
          { value: '3:2', label: '3:2' },
          { value: '2:3', label: '2:3' },
          { value: '5:4', label: '5:4' },
          { value: '4:5', label: '4:5' },
          { value: '21:9', label: '21:9' },
          { value: '9:21', label: '9:21' }
        ],
        defaultValue: '1:1'
      },
      {
        key: 'output_format',
        label: '输出格式',
        labelKey: 'param.label.outputFormat',
        type: 'select',
        role: 'format',
        options: [
          { value: 'jpeg', label: 'JPEG' },
          { value: 'png', label: 'PNG' },
          { value: 'webp', label: 'WebP' }
        ],
        defaultValue: 'jpeg'
      },
      {
        key: 'strength',
        label: '参考强度',
        labelKey: 'param.label.strength',
        type: 'number',
        defaultValue: 0.65,
        min: 0,
        max: 1,
        appliesTo: ['i2i']
      }
    ],
    template: {
      sync: true,
      outputMime: 'image/jpeg',
      auth: { header: 'Authorization', prefix: 'Bearer ' },
      submit: {
        path: '/v2beta/stable-image/generate/sd3',
        contentType: 'multipart',
        headers: { Accept: 'application/json' },
        bodyByMode: {
          text: {
            model: '{{model}}',
            prompt: '{{prompt}}',
            aspect_ratio: '{{params.aspect_ratio}}',
            output_format: '{{params.output_format}}'
          },
          image: {
            model: '{{model}}',
            prompt: '{{prompt}}',
            mode: 'image-to-image',
            image: '{{refs.image}}',
            strength: '{{params.strength}}',
            output_format: '{{params.output_format}}'
          },
          reference: {
            model: '{{model}}',
            prompt: '{{prompt}}',
            mode: 'image-to-image',
            image: '{{refs.image}}',
            strength: '{{params.strength}}',
            output_format: '{{params.output_format}}'
          }
        },
        omitEmpty: true
      },
      poll: {
        path: '',
        taskIdPath: 'id',
        resultPath: 'image',
        download: true
      }
    }
  },
  {
    id: 'moss-image',
    label: 'MOSS 图像',
    adapter: 'http-template',
    status: 'draft',
    modes: [{ id: 't2i' }],
    params: [
      {
        key: 'size',
        label: '尺寸',
        labelKey: 'param.label.size',
        type: 'select',
        role: 'size',
        options: [
          { value: '1024x1024', label: '1:1' },
          { value: '1536x1024', label: '3:2' },
          { value: '1024x1536', label: '2:3' },
          { value: '2048x1152', label: '16:9' },
          { value: '1152x2048', label: '9:16' }
        ],
        defaultValue: '1024x1024',
        allowCustom: true
      }
    ],
    template: {
      sync: true,
      auth: { header: 'Authorization', prefix: 'Bearer ' },
      submit: {
        path: '/images/generations',
        body: {
          model: '{{model}}',
          prompt: '{{prompt}}',
          size: '{{params.size}}',
          n: 1
        },
        omitEmpty: true
      },
      poll: {
        path: '',
        taskIdPath: 'id',
        resultPath: 'data[0].url',
        download: true
      }
    }
  }
]

export const MODEL_RULES: ModelRule[] = [
  {
    match: /^minimax-h3-image/i,
    template: 'minimax-image'
  },
  {
    match: /^kling-image/i,
    template: 'kling-image'
  },
  {
    match: /^musesteamer-air-image/i,
    template: 'baidu-image'
  },
  {
    match: /^kling-v2-6/i,
    template: 'kling-video'
  },
  {
    match: /^ray-2/i,
    template: 'luma-legacy-video'
  },
  {
    match: /^gen4_turbo/i,
    template: 'runway-video'
  },
  {
    match: /^flux-3-image/i,
    template: 'bfl-image'
  },
  {
    match: /^hy-video/i,
    template: 'hunyuan-video'
  },
  {
    match: /^hy-image/i,
    template: 'hunyuan-image'
  },
  {
    match: /^sd3\.5/i,
    template: 'stability-image'
  },
  {
    match: /^wan-?2\.5/i,
    template: 'wan25-video'
  },
  {
    match: /^gemini-3(?:\.1)?-.*image/i,
    template: 'gemini-image'
  },
  {
    match: /^gpt-image-2\.5/i,
    template: 'openai-image'
  },
  {
    match: /^qwen-image-2/i,
    template: 'dashscope-image'
  },
  {
    match: /^cogview-/i,
    template: 'zhipu-image'
  },
  {
    match: /^doubao-seedance-2-5/i,
    template: 'ark-video',
    overrides: {
      modes: [{ id: 'reference' }],
      params: {
        duration: { min: 4, max: 30, defaultValue: 5 }
      }
    }
  },
  {
    match: /^doubao-seedance-2-0/i,
    template: 'ark-video',
    overrides: {
      modes: [{ id: 'reference' }],
      params: {
        duration: { min: 4, max: 15, defaultValue: 5 }
      }
    }
  },
  {
    match: /^doubao-seedream-5-5/i,
    template: 'ark-image',
    overrides: {
      features: ['layer', 'ocr', 'rgba'],
      modes: [{ id: 'layer' }],
      params: {
        layer_max_images: { max: 100, defaultValue: 30 },
        text_recognition: { defaultValue: true }
      }
    }
  },
  {
    match: /^doubao-seedream-5-0/i,
    template: 'ark-image',
    overrides: {
      features: ['layer', 'rgba'],
      params: {
        layer_max_images: { max: 16, defaultValue: 16 },
        text_recognition: { defaultValue: false }
      }
    }
  },
  {
    match: /^minimax-h3/i,
    template: 'minimax-video'
  },
  {
    match: /^viduq4/i,
    template: 'vidu-video',
    overrides: {
      params: {
        duration: { max: 16 },
        resolution: {
          options: [
            { value: '540p', label: '540P' },
            { value: '720p', label: '720P' },
            { value: '1080p', label: '1080P' },
            { value: '2K', label: '2K' },
            { value: '4K', label: '4K' }
          ]
        }
      }
    }
  },
  {
    match: /^kling-4/i,
    template: 'kling-video',
    overrides: {
      params: {
        duration: { min: 3, max: 30, defaultValue: 5 }
      }
    }
  },
  {
    match: /veo-3\.1-fast/i,
    template: 'veo-video',
    overrides: {
      removeModes: ['reference']
    }
  },
  {
    match: /veo-3\.1/i,
    template: 'veo-video'
  },
  {
    match: /nano-banana-2/i,
    template: 'gemini-image'
  },
  {
    match: /wan-?3/i,
    template: 'wan-video'
  },
  {
    match: /qwen-image-3/i,
    template: 'dashscope-image'
  },
  {
    match: /gen-?4\.5/i,
    template: 'runway-video'
  },
  {
    match: /runway-gen-4/i,
    template: 'runway-video'
  },
  {
    match: /^pika-2\.5/i,
    template: 'pika-video'
  },
  {
    match: /ray-?3/i,
    template: 'luma-video'
  },
  {
    match: /flux-?2/i,
    template: 'bfl-image'
  },
  {
    match: /^ideogram-4-5/i,
    template: 'ideogram-image-4-5'
  },
  {
    match: /^ideogram-4$/i,
    template: 'ideogram-image-4-0'
  },
  {
    match: /^firefly_image/i,
    template: 'firefly-image'
  },
  {
    match: /^leonardo|^phoenix-/i,
    template: 'leonardo-image'
  },
  {
    match: /^recraftv4/i,
    template: 'recraft-image'
  },
  {
    match: /ideogram-4/i,
    template: 'ideogram-image'
  },
  {
    match: /recraft-v4/i,
    template: 'recraft-image'
  },
  {
    match: /cogvideox-3/i,
    template: 'zhipu-video'
  },
  {
    match: /glm-image/i,
    template: 'zhipu-image-async'
  },
  {
    match: /hunyuan-video/i,
    template: 'hunyuan-video'
  },
  {
    match: /hunyuan-image/i,
    template: 'hunyuan-image'
  },
  {
    match: /^moss-image/i,
    template: 'moss-image'
  },
  {
    match: /musesteamer|steam-engine|baidu/i,
    template: 'baidu-video'
  }
]

export function findProtocolTemplate(
  id: string | undefined
): ProtocolTemplate | undefined {
  if (!id) return undefined
  return PROTOCOL_TEMPLATES.find((template) => template.id === id)
}

export function matchModelRule(remoteModel: string): ModelRule | undefined {
  return MODEL_RULES.find((rule) => rule.match.test(remoteModel))
}

export function mergeModeConfigs(
  base: ModelModeConfig[],
  override: ModelModeConfig[]
): ModelModeConfig[] {
  const merged = new Map<ModelModeId, ModelModeConfig>()

  for (const mode of base) {
    merged.set(mode.id, { ...mode })
  }

  for (const mode of override) {
    const existing = merged.get(mode.id)
    merged.set(mode.id, {
      ...existing,
      ...mode,
      ...(existing?.operations || mode.operations
        ? {
            operations: {
              ...(existing?.operations ?? {}),
              ...(mode.operations ?? {})
            }
          }
        : {})
    })
  }

  return [...merged.values()]
}

export function mergeParamDefs(
  base: ParamDef[],
  override: Record<string, Partial<ParamDef>> | undefined
): ParamDef[] {
  if (!override) return base
  return base.map((param) => {
    const patch = override[param.key]
    return patch ? { ...param, ...patch } : param
  })
}

export function applyProtocolTemplate(
  template: ProtocolTemplate,
  rule?: ModelRule
): {
  modes: ModelModeConfig[]
  params: ParamDef[]
  features: ModelFeature[]
  template?: HttpTemplate
  extraBody?: Record<string, unknown>
  omitBody?: string[]
} {
  const overrides = rule?.template === template.id ? rule.overrides : undefined

  return {
    modes: mergeModeConfigs(
      template.modes.filter(
        (mode) => !overrides?.removeModes?.includes(mode.id)
      ),
      overrides?.modes ?? []
    ),
    params: applyParamRoles(mergeParamDefs(template.params, overrides?.params)),
    features: [
      ...new Set([
        ...(template.features ?? []),
        ...(overrides?.features ?? [])
      ])
    ],
    ...(template.template ? { template: template.template } : {}),
    ...(template.extraBody ? { extraBody: template.extraBody } : {}),
    ...(template.omitBody ? { omitBody: template.omitBody } : {})
  }
}
