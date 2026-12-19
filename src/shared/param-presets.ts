import type { Capability, ParamDef } from './provider-schema'

export interface ParamTemplate {
  id: string
  def: ParamDef
  /** 给首次配置用户看的说明 */
  description?: string
  /** 说明的 content key */
  descriptionKey?: string
}

const IMAGE_SIZE: ParamDef = {
  key: 'size',
  label: '尺寸 / 分辨率',
  labelKey: 'param.label.sizeResolution',
  group: '尺寸',
  groupKey: 'param.group.size',
  type: 'select',
  options: [
    { value: '1K', label: '1K' },
    { value: '1.5K', label: '1.5K' },
    { value: '2K', label: '2K' },
    { value: '3K', label: '3K' },
    { value: '4K', label: '4K' }
  ],
  defaultValue: '1K',
  allowCustom: true
}

const IMAGE_RATIO: ParamDef = {
  key: 'ratio',
  label: '画幅比例',
  labelKey: 'param.label.ratio',
  group: '比例',
  groupKey: 'param.group.ratio',
  type: 'select',
  options: [
    { value: '1:1', label: '1:1' },
    { value: '16:9', label: '16:9' },
    { value: '9:16', label: '9:16' },
    { value: '4:3', label: '4:3' },
    { value: '3:4', label: '3:4' },
    { value: '21:9', label: '21:9' }
  ],
  defaultValue: '1:1',
  allowCustom: true
}

const IMAGE_COUNT: ParamDef = {
  key: 'n',
  label: '数量',
  labelKey: 'param.label.count',
  group: '生成数量',
  groupKey: 'param.group.count',
  type: 'select',
  options: [
    { value: '1', label: '1 张', labelKey: 'param.option.count1' },
    { value: '2', label: '2 张', labelKey: 'param.option.count2' },
    { value: '3', label: '3 张', labelKey: 'param.option.count3' },
    { value: '4', label: '4 张', labelKey: 'param.option.count4' }
  ],
  defaultValue: '1'
}

const IMAGE_QUALITY: ParamDef = {
  key: 'quality',
  label: '质量',
  labelKey: 'param.label.quality',
  group: '画质',
  groupKey: 'param.group.quality',
  type: 'select',
  options: [
    { value: 'auto', label: '自动', labelKey: 'param.option.auto' },
    { value: 'high', label: '高', labelKey: 'param.option.high' },
    { value: 'medium', label: '中', labelKey: 'param.option.medium' },
    { value: 'low', label: '低', labelKey: 'param.option.low' }
  ],
  defaultValue: 'auto'
}

const IMAGE_SEED: ParamDef = {
  key: 'seed',
  label: '随机种子',
  labelKey: 'param.label.seed',
  group: '随机种子',
  groupKey: 'param.group.seed',
  type: 'number',
  defaultValue: 0,
  min: 0,
  max: 2147483647
}

const VIDEO_RATIO: ParamDef = {
  key: 'ratio',
  label: '画幅比例',
  labelKey: 'param.label.ratio',
  group: '比例',
  groupKey: 'param.group.ratio',
  type: 'select',
  options: [
    { value: '16:9', label: '16:9' },
    { value: '9:16', label: '9:16' },
    { value: '1:1', label: '1:1' },
    { value: '4:3', label: '4:3' },
    { value: '3:4', label: '3:4' },
    { value: '21:9', label: '21:9' }
  ],
  defaultValue: '16:9',
  allowCustom: true
}

const VIDEO_DURATION: ParamDef = {
  key: 'duration',
  label: '时长',
  labelKey: 'param.label.duration',
  group: '视频时长',
  groupKey: 'param.group.duration',
  type: 'number',
  defaultValue: 5,
  min: 1,
  max: 30
}

const VIDEO_RESOLUTION: ParamDef = {
  key: 'resolution',
  label: '分辨率',
  labelKey: 'param.label.resolution',
  group: '清晰度',
  groupKey: 'param.group.resolution',
  type: 'select',
  options: [
    { value: '480p', label: '480p' },
    { value: '720p', label: '720p' },
    { value: '1080p', label: '1080p' }
  ],
  defaultValue: '720p',
  allowCustom: true
}

const VIDEO_AUDIO: ParamDef = {
  key: 'generate_audio',
  label: '生成音频',
  labelKey: 'param.label.generateAudio',
  group: '生成音频',
  groupKey: 'param.group.generateAudio',
  type: 'boolean',
  defaultValue: false
}

const VIDEO_FPS: ParamDef = {
  key: 'fps',
  label: '帧率',
  labelKey: 'param.label.fps',
  group: '帧率',
  groupKey: 'param.group.fps',
  type: 'select',
  options: [
    { value: '24', label: '24 fps' },
    { value: '30', label: '30 fps' },
    { value: '60', label: '60 fps' }
  ],
  defaultValue: '24'
}

const AUDIO_VOICE: ParamDef = {
  key: 'voice',
  label: '声音',
  labelKey: 'param.label.voice',
  group: '声音',
  groupKey: 'param.group.voice',
  type: 'select',
  options: [
    { value: 'alloy', label: 'Alloy' },
    { value: 'echo', label: 'Echo' },
    { value: 'fable', label: 'Fable' },
    { value: 'onyx', label: 'Onyx' },
    { value: 'nova', label: 'Nova' },
    { value: 'shimmer', label: 'Shimmer' }
  ],
  defaultValue: 'alloy'
}

const AUDIO_SPEED: ParamDef = {
  key: 'speed',
  label: '语速',
  labelKey: 'param.label.speed',
  group: '语速',
  groupKey: 'param.group.speed',
  type: 'select',
  options: [
    { value: '0.5', label: '0.5×' },
    { value: '0.75', label: '0.75×' },
    { value: '1', label: '1×' },
    { value: '1.25', label: '1.25×' },
    { value: '1.5', label: '1.5×' }
  ],
  defaultValue: '1'
}

const AUDIO_FORMAT: ParamDef = {
  key: 'format',
  label: '格式',
  labelKey: 'param.label.format',
  group: '格式',
  groupKey: 'param.group.format',
  type: 'select',
  options: [
    { value: 'mp3', label: 'MP3' },
    { value: 'wav', label: 'WAV' },
    { value: 'opus', label: 'OPUS' }
  ],
  defaultValue: 'mp3'
}

const TEXT_TEMPERATURE: ParamDef = {
  key: 'temperature',
  label: '温度',
  labelKey: 'param.label.temperature',
  group: '生成',
  groupKey: 'param.group.generation',
  type: 'number',
  defaultValue: 0.7,
  min: 0,
  max: 2
}

const TEXT_MAX_TOKENS: ParamDef = {
  key: 'max_tokens',
  label: '最大输出 token',
  labelKey: 'param.label.maxTokens',
  group: '生成',
  groupKey: 'param.group.generation',
  type: 'number',
  defaultValue: 2048,
  min: 1,
  max: 65536
}

const IMAGE_TEMPLATES: ParamTemplate[] = [
  {
    id: 'size',
    def: IMAGE_SIZE,
    description: '按供应商支持的尺寸档位选择；像素尺寸的模型可自定义为 1024×1024 等',
    descriptionKey: 'param.description.size'
  },
  {
    id: 'ratio',
    def: IMAGE_RATIO,
    description: '画面宽高比，Prompt Bar 会显示为比例网格',
    descriptionKey: 'param.description.ratio'
  },
  {
    id: 'n',
    def: IMAGE_COUNT,
    description: '一次生成几张图，通常 1–4 张',
    descriptionKey: 'param.description.count'
  },
  {
    id: 'quality',
    def: IMAGE_QUALITY,
    description: '模型支持的画质档位，不确定时选「自动」',
    descriptionKey: 'param.description.qualityTiers'
  },
  {
    id: 'seed',
    def: IMAGE_SEED,
    description: '固定种子可复现同一张图；0 表示随机',
    descriptionKey: 'param.description.seed'
  }
]

const VIDEO_TEMPLATES: ParamTemplate[] = [
  {
    id: 'ratio',
    def: VIDEO_RATIO,
    description: '视频画幅，竖屏短剧选 9:16，横屏选 16:9',
    descriptionKey: 'param.description.videoRatio'
  },
  {
    id: 'duration',
    def: VIDEO_DURATION,
    description: '如果模型支持任意秒数，用数字范围（Prompt Bar 显示滑条）；只支持固定档位则用下拉',
    descriptionKey: 'param.description.duration'
  },
  {
    id: 'resolution',
    def: VIDEO_RESOLUTION,
    description: '输出清晰度，CPU/额度有限时先用 720p',
    descriptionKey: 'param.description.resolution'
  },
  {
    id: 'generate_audio',
    def: VIDEO_AUDIO,
    description: '是否让模型同时生成声音，不需要就关闭',
    descriptionKey: 'param.description.generateAudioToggle'
  },
  {
    id: 'fps',
    def: VIDEO_FPS,
    description: '视频帧率，常用 24 或 30 fps',
    descriptionKey: 'param.description.fps'
  }
]

const AUDIO_TEMPLATES: ParamTemplate[] = [
  {
    id: 'voice',
    def: AUDIO_VOICE,
    description: 'TTS 音色，按模型支持的音色名选择',
    descriptionKey: 'param.description.voice'
  },
  {
    id: 'speed',
    def: AUDIO_SPEED,
    description: '语速倍率，1× 为正常速度',
    descriptionKey: 'param.description.speed'
  },
  {
    id: 'format',
    def: AUDIO_FORMAT,
    description: '输出音频格式，MP3 兼容性最好',
    descriptionKey: 'param.description.format'
  }
]

export const PARAM_TEMPLATES: Record<Capability, ParamTemplate[]> = {
  'image.t2i': IMAGE_TEMPLATES,
  'image.i2i': IMAGE_TEMPLATES,
  'video.t2v': VIDEO_TEMPLATES,
  'audio.tts': AUDIO_TEMPLATES,
  'audio.music': AUDIO_TEMPLATES,
  'audio.scene': AUDIO_TEMPLATES,
  'model3d.generate': [],
  'text.chat': [
    {
      id: 'temperature',
      def: TEXT_TEMPERATURE,
      description: '越低越稳定，越高越发散；常用 0.7',
      descriptionKey: 'param.description.temperature'
    },
    {
      id: 'max_tokens',
      def: TEXT_MAX_TOKENS,
      description:
        '单次回复的最大输出 token 数；上限取决于模型，Agnes 3.0 Flash 为 65536',
      descriptionKey: 'param.description.maxTokens'
    }
  ]
}

export function paramTemplatesFor(capability: Capability): ParamTemplate[] {
  return PARAM_TEMPLATES[capability] ?? []
}
