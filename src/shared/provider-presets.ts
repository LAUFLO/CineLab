import {
  findModelPreset,
  type ModelDef,
  type ProviderType
} from './provider-schema'
import { normalizeModelModes } from './model-modes'
import type { ProviderAuth } from './auth-strategy'
import type { ProviderDiscovery, ProviderProbe } from './discovery'
import type { RuntimePolicy } from './runtime-policy'
import {
  findProtocolTemplate,
  mergeModeConfigs
} from './protocol-templates'

export interface ProviderPreset {
  id: string
  name: string
  description: string
  type: ProviderType
  baseUrl: string
  /** 默认协议模板 ID；模型可以覆盖 */
  protocol?: string
  /** 申请 Key 的官方页面 */
  keyHelpUrl?: string
  /** 推荐模型 ID，只在用户点击时添加，不自动填入 */
  recommendedModelIds: string[]
  /** 新建供应商时预填的鉴权策略 */
  auth?: ProviderAuth
  /** 新建供应商时预填的模型发现配置 */
  discovery?: ProviderDiscovery
  /** 新建供应商时预填的连接探针 */
  probe?: ProviderProbe
  /** 新建供应商时预填的运行策略 */
  runtime?: RuntimePolicy
}

const RECOMMENDED_MODELS: Record<string, string[]> = {
  'openai-compat': [
    'gpt-image-2-6',
    'gpt-image-2-5-sunburst',
    'gpt-4o-mini',
    'tts-1'
  ],
  volcengine: [
    'doubao-seedance-2-6',
    'doubao-seedance-2-6-flash',
    'doubao-seedream-5-5',
    'doubao-seedream-5',
    'doubao-seedream-5-flash',
    'doubao-seedream-5-lite',
    'doubao-seedance-2-5',
    'doubao-seedance-2-5-flash',
    'doubao-seedance-2-0',
    'seedance-2-5-edit',
    'seed-audio-1-5-scene',
    'seed-audio-1-5-dubbing'
  ],
  'doubao-voice': ['seed-tts-3-0'],
  'doubao-music': ['gen-song-v5', 'gen-bgm-v5'],
  dashscope: ['qwen-image-3-0', 'qwen-image-3-0-pro', 'qwen-image-2-5', 'vidu-i2-5-fos', 'vidu-i2-5-solis', 'kling-long-image'],
  wan: ['wan-3', 'wan-2-5-t2v', 'wan-2-5-i2v', 'happywan', 'happywan-prime'],
  kling: [
    'kling-4-5-preview',
    'kling-4-0',
    'kling-4-0-flash',
    'kling-image-4-0',
    'kling-v2-6',
    'kling-omni'
  ],
  minimax: [
    'minimax-h3',
    'minimax-h3-highspeed',
    'minimax-h3-lite',
    'minimax-h3-image'
  ],
  vidu: ['vidu-q4'],
  openai: [
    'gpt-image-2-6',
    'gpt-image-2-5-sunburst',
    'gpt-image-2-5-flare',
    'gpt-4o-mini',
    'tts-1'
  ],
  gemini: [
    'gemini-nano-banana-3',
    'gemini-nano-banana-2-1',
    'gemini-3-pro-image',
    'gemini-3-1-flash-image',
    'gemini-3-1-flash-lite-image',
    'gemini-omni-1-2-flash',
    'gemini-3-8-flash-tts',
    'gemini-3-8-flash-lite-tts',
    'lyria-3-clip',
    'lyria-3-pro'
  ],
  'vertex-veo': ['veo-3-1', 'veo-3-1-fast'],
  'vertex-omni': [
    'gemini-omni-1-2-flash',
    'lyria-3-clip',
    'lyria-3-pro'
  ],
  elevenlabs: [
    'elevenlabs-tts',
    'elevenlabs-music',
    'elevenlabs-sfx',
    'elevenlabs-dubbing'
  ],
  cartesia: ['cartesia-sonic-3-6'],
  'fish-audio': ['fish-s3-pro'],
  stability: [
    'stable-image-3-5',
    'stable-image-3-5-medium',
    'stable-audio-3',
    'stable-audio-3-sfx'
  ],
  'suno-experimental': ['suno-experimental'],
  xai: [
    'grok-imagine-image-2-0',
    'grok-imagine-video-1-5',
    'grok-imagine-video-1-5-lite'
  ],
  moss: ['moss-image', 'moss-image-sft'],
  agnes: [
    'agnes-image-2.5',
    'agnes-image-2.5-flash',
    'agnes-video-2.5-flash'
  ],
  runway: ['runway-gen4-5', 'runway-gen4-turbo'],
  pika: ['pika-2-5', 'pika-h3-flex'],
  luma: ['luma-ray3-2', 'luma-ray2'],
  zhipu: ['glm-image', 'cogview-4', 'cogview-3-flash', 'cogvideox-3'],
  qianfan: ['baidu-air-image'],
  bfl: ['flux-3-1-image', 'flux-3-image-klein', 'flux-3-image', 'flux-2-pro', 'flux-3-1-video', 'flux-3-video'],
  ideogram: ['ideogram-4-6', 'ideogram-4-5', 'ideogram-4-0'],
  recraft: [
    'recraft-v4-1',
    'recraft-v4-1-pro',
    'recraft-v4-1-vector',
    'recraft-v4-1-pro-vector',
    'recraft-v4'
  ],
  leonardo: ['leonardo-phoenix'],
  firefly: ['firefly-image-5'],
  fal: ['krea-3'],
  replicate: [],
  hunyuan: ['hy-image-3-5-preview', 'hy-video-v1-5'],
  'azure-mai': ['mai-image-2-6'],
  pixverse: ['pixverse-v7']
}

/** 首屏热门供应商；其余收进「更多」 */
export const HOT_PROVIDER_IDS = new Set([
  'openai-compat',
  'volcengine',
  'dashscope',
  'wan',
  'xai',
  'kling',
  'minimax',
  'vidu',
  'openai',
  'gemini'
])

export const PROVIDER_PRESETS: ProviderPreset[] = [
  {
    id: 'openai-compat',
    name: 'OpenAI 兼容',
    description: 'OpenAI 官方或任意兼容 /v1 的中转站',
    type: 'openai-compat',
    baseUrl: 'https://api.openai.com/v1',
    keyHelpUrl: 'https://platform.openai.com/api-keys',
    recommendedModelIds: RECOMMENDED_MODELS['openai-compat']
  },
  {
    id: 'volcengine',
    name: '火山方舟',
    description: 'Seedance 视频 · Seedream 图片（即梦同源）',
    type: 'openai-compat',
    baseUrl: 'https://ark.cn-beijing.volces.com/api/v3',
    protocol: 'ark-video',
    keyHelpUrl: 'https://console.volcengine.com/ark',
    recommendedModelIds: RECOMMENDED_MODELS.volcengine
  },
  {
    id: 'doubao-voice',
    name: '豆包语音',
    description: 'Seed TTS 3.0；独立域名与独立 API Key（X-Api-Key）',
    type: 'openai-compat',
    baseUrl: 'https://voice.cn-beijing.volces.com',
    keyHelpUrl: 'https://console.volcengine.com/speech/app',
    recommendedModelIds: RECOMMENDED_MODELS['doubao-voice']
  },
  {
    id: 'doubao-music',
    name: '豆包音乐',
    description: 'GenSong / GenBGM v5；需要 AK/SK 签名',
    type: 'openai-compat',
    baseUrl: 'https://open.volcengineapi.com',
    keyHelpUrl: 'https://console.volcengine.com/iam/keymanage/',
    recommendedModelIds: RECOMMENDED_MODELS['doubao-music']
  },
  {
    id: 'dashscope',
    name: '阿里百炼',
    description: '万相 Wan 3.0 视频 · Qwen-Image 图像（通义万相）',
    type: 'openai-compat',
    baseUrl: 'https://dashscope.aliyuncs.com',
    protocol: 'wan-video',
    keyHelpUrl: 'https://bailian.console.aliyun.com/',
    recommendedModelIds: RECOMMENDED_MODELS.dashscope
  },
  {
    id: 'wan',
    name: '阿里万相',
    description:
      'Wan 3.0 视频；Base URL 需把 {WorkspaceId} 换成百炼业务空间 ID',
    type: 'openai-compat',
    baseUrl: 'https://{WorkspaceId}.cn-beijing.maas.aliyuncs.com',
    protocol: 'wan-video',
    keyHelpUrl: 'https://bailian.console.aliyun.com/',
    recommendedModelIds: RECOMMENDED_MODELS.wan
  },
  {
    id: 'kling',
    name: '可灵',
    description: '可灵 4.0 视频（API Key 或 AK/SK）',
    type: 'kling',
    baseUrl: 'https://api-beijing.klingai.com',
    protocol: 'kling-video',
    keyHelpUrl: 'https://klingai.com/dev',
    recommendedModelIds: RECOMMENDED_MODELS.kling
  },
  {
    id: 'minimax',
    name: 'MiniMax',
    description: 'H3 视频 / H3-Image 图像（海螺）',
    type: 'openai-compat',
    baseUrl: 'https://api.minimax.io',
    protocol: 'minimax-video',
    keyHelpUrl: 'https://platform.minimax.io/user-center/basic-information/interface-key',
    recommendedModelIds: RECOMMENDED_MODELS.minimax
  },
  {
    id: 'vidu',
    name: 'Vidu',
    description: 'Vidu Q4 视频',
    type: 'openai-compat',
    baseUrl: 'https://api.vidu.cn',
    protocol: 'vidu-video',
    keyHelpUrl: 'https://platform.vidu.cn/',
    recommendedModelIds: RECOMMENDED_MODELS.vidu
  },
  {
    id: 'openai',
    name: 'OpenAI',
    description: 'GPT Image 2.6 / GPT-4o / TTS',
    type: 'openai-compat',
    baseUrl: 'https://api.openai.com/v1',
    protocol: 'openai-image',
    keyHelpUrl: 'https://platform.openai.com/api-keys',
    recommendedModelIds: RECOMMENDED_MODELS.openai
  },
  {
    id: 'gemini',
    name: 'Google Gemini',
    description: 'Nano Banana 2.1 图像 · Veo 3.1 视频（需要自定义协议）',
    type: 'openai-compat',
    baseUrl: 'https://generativelanguage.googleapis.com',
    auth: { type: 'header', header: 'x-goog-api-key' },
    keyHelpUrl: 'https://aistudio.google.com/apikey',
    recommendedModelIds: RECOMMENDED_MODELS.gemini
  },
  {
    id: 'vertex-veo',
    name: 'Vertex Veo',
    description:
      'Veo 3.1 GA；Base URL 需把 {PROJECT_ID} 换成 GCP 项目，Key 填 OAuth access token',
    type: 'openai-compat',
    baseUrl:
      'https://us-central1-aiplatform.googleapis.com/v1/projects/{PROJECT_ID}/locations/us-central1',
    keyHelpUrl: 'https://console.cloud.google.com/vertex-ai',
    recommendedModelIds: RECOMMENDED_MODELS['vertex-veo']
  },
  {
    id: 'vertex-omni',
    name: 'Vertex Omni',
    description:
      'Gemini Omni 1.2 Flash；Base URL 需把 {PROJECT_ID} 换成 GCP 项目，Key 填 OAuth access token',
    type: 'openai-compat',
    baseUrl:
      'https://aiplatform.googleapis.com/v1beta1/projects/{PROJECT_ID}/locations/global',
    keyHelpUrl: 'https://console.cloud.google.com/vertex-ai',
    recommendedModelIds: RECOMMENDED_MODELS['vertex-omni']
  },
  {
    id: 'elevenlabs',
    name: 'ElevenLabs',
    description: 'TTS · Music · SFX · Dubbing',
    type: 'openai-compat',
    baseUrl: 'https://api.elevenlabs.io/v1',
    keyHelpUrl: 'https://elevenlabs.io/app/settings/api-keys',
    recommendedModelIds: RECOMMENDED_MODELS.elevenlabs
  },
  {
    id: 'cartesia',
    name: 'Cartesia',
    description: 'Sonic 3.6 低延迟语音合成',
    type: 'openai-compat',
    baseUrl: 'https://api.cartesia.ai',
    keyHelpUrl: 'https://play.cartesia.ai/keys',
    recommendedModelIds: RECOMMENDED_MODELS.cartesia
  },
  {
    id: 'fish-audio',
    name: 'Fish Audio',
    description: 'S3 Pro / Drama 3 语音合成',
    type: 'openai-compat',
    baseUrl: 'https://api.fish.audio',
    keyHelpUrl: 'https://fish.audio/go-api/',
    recommendedModelIds: RECOMMENDED_MODELS['fish-audio']
  },
  {
    id: 'suno-experimental',
    name: 'Suno（第三方实验）',
    description: 'TTAPI 非官方契约，低置信度；不要当作 Suno 官方 API',
    type: 'openai-compat',
    baseUrl: 'https://api.ttapi.io',
    keyHelpUrl: 'https://dashboard.ttapi.io',
    recommendedModelIds: RECOMMENDED_MODELS['suno-experimental']
  },
  {
    id: 'xai',
    name: 'xAI Grok',
    description: 'Grok Imagine Image 2.0 · Video 1.5 / 1.5 Lite',
    type: 'openai-compat',
    baseUrl: 'https://api.x.ai/v1',
    keyHelpUrl: 'https://console.x.ai/',
    recommendedModelIds: RECOMMENDED_MODELS.xai
  },
  {
    id: 'moss',
    name: 'MOSS',
    description: 'MOSS 文生图',
    type: 'openai-compat',
    baseUrl: 'https://api.mosi.cn/v1',
    recommendedModelIds: RECOMMENDED_MODELS.moss
  },
  {
    id: 'agnes',
    name: 'Agnes AI',
    description: '图片与视频',
    type: 'openai-compat',
    baseUrl: 'https://api.agnes-ai.cn/v1',
    recommendedModelIds: RECOMMENDED_MODELS.agnes
  },
  {
    id: 'runway',
    name: 'Runway',
    description: 'Gen-4.5 视频',
    type: 'openai-compat',
    baseUrl: 'https://api.dev.runwayml.com',
    protocol: 'runway-video',
    keyHelpUrl: 'https://dev.runwayml.com/',
    recommendedModelIds: RECOMMENDED_MODELS.runway
  },
  {
    id: 'luma',
    name: 'Luma',
    description: 'Ray 3.2 视频',
    type: 'openai-compat',
    baseUrl: 'https://api.agents.lumalabs.ai',
    protocol: 'luma-video',
    keyHelpUrl: 'https://lumalabs.ai/api',
    recommendedModelIds: RECOMMENDED_MODELS.luma
  },
  {
    id: 'luma-legacy',
    name: 'Luma Ray 2（旧版）',
    description: 'Ray 2 旧版 Dream Machine API',
    type: 'openai-compat',
    baseUrl: 'https://api.lumalabs.ai',
    protocol: 'luma-legacy-video',
    keyHelpUrl: 'https://lumalabs.ai/api',
    recommendedModelIds: ['luma-ray2']
  },
  {
    id: 'pika',
    name: 'Pika',
    description: 'Pika 2.5 文生视频',
    type: 'openai-compat',
    baseUrl: 'https://api.dev.pika.art',
    protocol: 'pika-video',
    keyHelpUrl: 'https://dev.pika.art/keys',
    recommendedModelIds: RECOMMENDED_MODELS.pika
  },
  {
    id: 'zhipu',
    name: '智谱',
    description: 'CogVideoX 视频 · GLM-Image 图像',
    type: 'openai-compat',
    baseUrl: 'https://open.bigmodel.cn',
    protocol: 'zhipu-video',
    keyHelpUrl: 'https://open.bigmodel.cn/',
    recommendedModelIds: RECOMMENDED_MODELS.zhipu
  },
  {
    id: 'qianfan',
    name: '百度千帆',
    description: '蒸汽机视频 · 文心图像',
    type: 'openai-compat',
    baseUrl: 'https://qianfan.baidubce.com',
    protocol: 'baidu-video',
    keyHelpUrl: 'https://console.bce.baidu.com/qianfan/',
    recommendedModelIds: RECOMMENDED_MODELS.qianfan
  },
  {
    id: 'bfl',
    name: 'Black Forest Labs',
    description: 'FLUX 3.1 Image · FLUX 3 Video（BFL 没有 3.1 Video）',
    type: 'openai-compat',
    baseUrl: 'https://api.bfl.ai',
    protocol: 'bfl-image',
    keyHelpUrl: 'https://bfl.ai/',
    recommendedModelIds: RECOMMENDED_MODELS.bfl
  },
  {
    id: 'ideogram',
    name: 'Ideogram',
    description: 'Ideogram 4.6 图像',
    type: 'openai-compat',
    baseUrl: 'https://api.ideogram.ai',
    protocol: 'ideogram-image',
    keyHelpUrl: 'https://developer.ideogram.ai/',
    recommendedModelIds: RECOMMENDED_MODELS.ideogram
  },
  {
    id: 'recraft',
    name: 'Recraft',
    description: 'Recraft V4.1 图像',
    type: 'openai-compat',
    baseUrl: 'https://external.api.recraft.ai',
    protocol: 'recraft-image',
    keyHelpUrl: 'https://www.recraft.ai/',
    recommendedModelIds: RECOMMENDED_MODELS.recraft
  },
  {
    id: 'leonardo',
    name: 'Leonardo.Ai',
    description: 'Phoenix 1.0 图像',
    type: 'openai-compat',
    baseUrl: 'https://cloud.leonardo.ai',
    protocol: 'leonardo-image',
    keyHelpUrl: 'https://app.leonardo.ai/api-access',
    recommendedModelIds: RECOMMENDED_MODELS.leonardo
  },
  {
    id: 'firefly',
    name: 'Adobe Firefly',
    description: 'Firefly Image 5（Client ID + Secret）',
    type: 'openai-compat',
    baseUrl: 'https://firefly-api.adobe.io',
    protocol: 'firefly-image',
    keyHelpUrl: 'https://developer.adobe.com/firefly-services/docs/firefly-api/',
    recommendedModelIds: RECOMMENDED_MODELS.firefly
  },
  {
    id: 'stability',
    name: 'Stability AI',
    description: 'Stable Audio 3（音乐 / 音效）',
    type: 'openai-compat',
    baseUrl: 'https://api.stability.ai',
    keyHelpUrl: 'https://platform.stability.ai/',
    recommendedModelIds: RECOMMENDED_MODELS.stability
  },
  {
    id: 'fal',
    name: 'Fal.ai',
    description: '聚合图像/视频模型',
    type: 'openai-compat',
    baseUrl: 'https://fal.run',
    keyHelpUrl: 'https://fal.ai/dashboard/keys',
    recommendedModelIds: RECOMMENDED_MODELS.fal
  },
  {
    id: 'replicate',
    name: 'Replicate',
    description: '聚合图像/视频模型',
    type: 'openai-compat',
    baseUrl: 'https://api.replicate.com/v1',
    keyHelpUrl: 'https://replicate.com/account/api-tokens',
    recommendedModelIds: RECOMMENDED_MODELS.replicate
  },
  {
    id: 'hunyuan',
    name: '腾讯混元',
    description: 'Hy-Image 3.5（TokenHub Bearer）· 混元生视频（需适配器）',
    type: 'openai-compat',
    baseUrl: 'https://tokenhub.tencentmaas.com',
    protocol: 'hunyuan-image',
    keyHelpUrl: 'https://console.cloud.tencent.com/tokenhub',
    recommendedModelIds: RECOMMENDED_MODELS.hunyuan
  },
  {
    id: 'pixverse',
    name: 'PixVerse',
    description: 'PixVerse V7 视频',
    type: 'openai-compat',
    baseUrl: 'https://app-api.pixverse.ai',
    keyHelpUrl: 'https://platform.pixverse.ai/',
    recommendedModelIds: RECOMMENDED_MODELS.pixverse
  },
  {
    id: 'azure-mai',
    name: 'Azure MAI',
    description: 'Microsoft MAI Image 2.6（Azure 部署，填资源与部署名）',
    type: 'openai-compat',
    baseUrl: 'https://{your-resource}.openai.azure.com/openai/deployments/{your-deployment}',
    protocol: 'azure-image',
    keyHelpUrl: 'https://ai.azure.com/',
    recommendedModelIds: RECOMMENDED_MODELS['azure-mai']
  }
]

/** @internal 预留给供应商预设 UI；当前无调用方 */
export function findProviderPresetById(
  id: string | undefined
): ProviderPreset | undefined {
  if (!id) return undefined
  return PROVIDER_PRESETS.find((preset) => preset.id === id)
}

/** @internal 预留给供应商预设 UI；当前无调用方 */
export function findProviderPresetByBaseUrl(
  baseUrl: string
): ProviderPreset | undefined {
  const normalized = baseUrl.trim().replace(/\/+$/, '')
  return PROVIDER_PRESETS.find(
    (preset) => preset.baseUrl.replace(/\/+$/, '') === normalized
  )
}

/**
 * @internal 预留给供应商预设 UI；当前无调用方。
 * 推荐模型只在用户点击时生成，不自动填入供应商草稿。
 * 能力仍由协议模板和模型配置决定，不是「模型预设」。
 */
export function recommendedModelsForPreset(presetId: string): ModelDef[] {
  const ids = RECOMMENDED_MODELS[presetId] ?? []
  return ids.flatMap((id) => {
    const model = findModelPreset(id)
    if (!model) return []
    const clone = structuredClone(model)
    // 预设的旧 inputs 不可靠；推荐模型的能力由协议模板和 modes 决定。
    delete clone.inputs
    const template = findProtocolTemplate(clone.protocol)
    const modes =
      template && clone.modes
        ? mergeModeConfigs(template.modes, normalizeModelModes(clone.modes))
        : clone.modes
    return [
      {
        ...clone,
        ...(modes ? { modes } : {}),
        ...(template?.features ? { features: template.features } : {}),
        preset: id
      }
    ]
  })
}
