import type { ModelDef } from './provider-schema'
import { modelModeIds } from './provider-schema'
import type { ModelModeId } from './model-modes'

/** 媒体进入请求的方式；binary 表示 multipart 文件字段 */
export type ContractTransport = 'data-url' | 'base64' | 'url' | 'binary'

export interface ModelContractFields {
  firstFrame?: string
  lastFrame?: string
  referenceImage?: string
}

export interface ModelContractTransports {
  keyframe?: ContractTransport
  referenceImage?: ContractTransport
}

export interface ModelContractRoles {
  firstFrame?: string
  lastFrame?: string
  reference?: string
}

export interface ModelContractLimits {
  maxImageBytes?: number
  maxRequestBytes?: number
  minWidth?: number
  maxWidth?: number
  minHeight?: number
  maxHeight?: number
  minAspect?: number
  maxAspect?: number
}

export interface ModelContractSource {
  url: string
  retrievedAt: string
  confidence: 'high' | 'medium' | 'low'
  notes?: string
}

/**
 * 协议族契约：描述媒体字段、传输格式、角色名、限制和来源。
 *
 * 能力表（ADAPTER_CAPABILITIES）负责执行器支持的模式和媒体；
 * 契约负责同一模式下的字段与载荷细节。两者由审计测试锁死一致。
 */
export interface ModelContract {
  adapter: string
  provider: string
  apiVersion: string
  fields: ModelContractFields
  transports: ModelContractTransports
  roles: ModelContractRoles
  limits?: ModelContractLimits
  modes: ModelModeId[]
  source: ModelContractSource
}

export interface ContractGap {
  kind: 'contract'
  value: string
  message: string
}

const MB = 1024 * 1024

export const AGNES_VIDEO_CONTRACT: ModelContract = {
  adapter: 'agnes-video',
  provider: 'official',
  apiVersion: 'v1',
  fields: {
    firstFrame: 'first_frame',
    lastFrame: 'last_frame',
    referenceImage: 'images'
  },
  transports: {
    keyframe: 'base64',
    referenceImage: 'data-url'
  },
  roles: {
    firstFrame: 'first_frame',
    lastFrame: 'last_frame'
  },
  limits: {
    maxImageBytes: 15 * MB,
    maxRequestBytes: 50 * MB,
    minWidth: 256,
    maxWidth: 5760
  },
  modes: ['t2v', 'first-frame', 'first-last', 'reference'],
  source: {
    url: 'https://wiki.agnes-ai.cn/zh-Hans/docs/agnes-video-25-flash.md',
    retrievedAt: '2026-11-17',
    confidence: 'high',
    notes: 'keyframe 使用纯 base64；官方只保证公网 URL，纯 base64 为实测可用。'
  }
}

export const KLING_VIDEO_CONTRACT: ModelContract = {
  adapter: 'kling-video',
  provider: 'official',
  apiVersion: 'v1',
  fields: {
    firstFrame: 'image',
    lastFrame: 'image_tail'
  },
  transports: {
    keyframe: 'base64'
  },
  roles: {
    firstFrame: 'image',
    lastFrame: 'image_tail'
  },
  limits: {
    maxImageBytes: 30 * MB,
    maxRequestBytes: 64 * MB
  },
  modes: ['t2v', 'first-frame', 'first-last', 'video-edit'],
  source: {
    url: 'https://app.klingai.com/cn/dev/document-api',
    retrievedAt: '2026-11-21',
    confidence: 'medium',
    notes:
      '项目现有实现为纯 base64；视频编辑走 Omni，源视频需要公网 URL，图片支持 Base64。'
  }
}

export const FIREFLY_IMAGE_CONTRACT: ModelContract = {
  adapter: 'firefly-image',
  provider: 'official',
  apiVersion: 'v3',
  fields: {},
  transports: {},
  roles: {},
  limits: {
    maxImageBytes: 30 * MB,
    maxRequestBytes: 32 * MB,
    minWidth: 512,
    maxWidth: 2688,
    minHeight: 512,
    maxHeight: 2688
  },
  modes: ['t2i'],
  source: {
    url: 'https://developer.adobe.com/firefly-services/docs/firefly-api/guides/',
    retrievedAt: '2026-12-06',
    confidence: 'high',
    notes:
      '先向 ims-na1.adobelogin.com/ims/token/v3 换 access_token，再调用 firefly-api.adobe.io/v3/images/generate。'
  }
}

export const KLING_IMAGE_CONTRACT: ModelContract = {
  adapter: 'kling-image',
  provider: 'official',
  apiVersion: 'v1',
  fields: {
    referenceImage: 'contents.refer_image.url'
  },
  transports: {
    referenceImage: 'base64'
  },
  roles: {
    reference: 'refer_image'
  },
  limits: {
    maxImageBytes: 30 * MB,
    maxRequestBytes: 64 * MB,
    minWidth: 300,
    minHeight: 300,
    minAspect: 0.4,
    maxAspect: 2.5
  },
  modes: ['t2i', 'i2i'],
  source: {
    url: 'https://kling.ai/document-api/api/image/4-0/image-generation',
    retrievedAt: '2026-12-06',
    confidence: 'high',
    notes:
      'contents[] 用 prompt/refer_image，settings 控制 resolution/aspect_ratio/n；参考图支持 URL 或 Base64。'
  }
}

export const MINIMAX_VIDEO_CONTRACT: ModelContract = {
  adapter: 'minimax-video',
  provider: 'official',
  apiVersion: 'v2',
  fields: {
    firstFrame: 'content.image_url',
    lastFrame: 'content.image_url',
    referenceImage: 'content.image_url'
  },
  transports: {
    keyframe: 'data-url',
    referenceImage: 'data-url'
  },
  roles: {
    firstFrame: 'first_frame',
    lastFrame: 'last_frame',
    reference: 'reference_image'
  },
  limits: {
    maxImageBytes: 30 * MB,
    maxRequestBytes: 64 * MB,
    minWidth: 256,
    maxWidth: 5760,
    minAspect: 0.4,
    maxAspect: 2.5
  },
  modes: ['t2v', 'first-frame', 'first-last', 'reference'],
  source: {
    url: 'https://platform.minimax.io/docs/api-reference/video-generation-v2-create',
    retrievedAt: '2026-11-21',
    confidence: 'high',
    notes: 'content[] 中通过 role 区分 first_frame / last_frame / reference_image。'
  }
}

export const MINIMAX_LEGACY_CONTRACT: ModelContract = {
  adapter: 'minimax-legacy',
  provider: 'official',
  apiVersion: 'v1',
  fields: {
    firstFrame: 'first_frame_image',
    lastFrame: 'last_frame_image'
  },
  transports: {
    keyframe: 'data-url'
  },
  roles: {
    firstFrame: 'first_frame_image',
    lastFrame: 'last_frame_image'
  },
  limits: {
    maxImageBytes: 30 * MB,
    maxRequestBytes: 64 * MB
  },
  modes: ['t2v', 'first-frame', 'first-last'],
  source: {
    url: 'https://platform.minimax.io/docs/api-reference/video-generation',
    retrievedAt: '2026-11-21',
    confidence: 'medium',
    notes: '旧版接口，当前以项目实现为准。'
  }
}

export const VOLCENGINE_3D_CONTRACT: ModelContract = {
  adapter: 'volcengine-3d',
  provider: 'official',
  apiVersion: 'v3',
  fields: {
    referenceImage: 'content.image_url'
  },
  transports: {
    referenceImage: 'data-url'
  },
  roles: {
    reference: 'image_url'
  },
  modes: ['text-to-3d', 'image-to-3d'],
  source: {
    url: 'https://docs.volcengine.com/docs/ark/3d-generation?lang=zh',
    retrievedAt: '2026-12-17',
    confidence: 'medium',
    notes: '同端点托管 Seed3D-2.0、Hyper3D-Gen2、Hitem3D-2.0；参数以 --flag 文本串传入；Hitem3D 仅接受公网图片 URL。'
  }
}

export const TRIPO_3D_CONTRACT: ModelContract = {
  adapter: 'tripo-3d',
  provider: 'official',
  apiVersion: 'v3',
  fields: {
    referenceImage: 'input'
  },
  transports: {
    referenceImage: 'url'
  },
  roles: {},
  modes: ['text-to-3d', 'image-to-3d'],
  source: {
    url: 'https://developers.tripo3d.ai/en/docs/generation-image-to-model',
    retrievedAt: '2026-12-17',
    confidence: 'medium',
    notes: '图生入参 input 接受 url / file_token / task_id；接入时先把参考图上传云存储转公网 URL。'
  }
}

export const MESHY_3D_CONTRACT: ModelContract = {
  adapter: 'meshy-3d',
  provider: 'official',
  apiVersion: 'v2',
  fields: {
    referenceImage: 'image_url'
  },
  transports: {
    referenceImage: 'data-url'
  },
  roles: {},
  modes: ['text-to-3d', 'image-to-3d'],
  source: {
    url: 'https://docs.meshy.ai/en/api/v2/image-to-3d',
    retrievedAt: '2026-12-17',
    confidence: 'medium',
    notes: 'image_url 支持公网 URL 或 data URI；文生与图生各一个端点，轮询 /openapi/v2/tasks/{id}。'
  }
}

export const VOLCENGINE_VIDEO_CONTRACT: ModelContract = {
  adapter: 'volcengine-video',
  provider: 'official',
  apiVersion: 'v3',
  fields: {
    firstFrame: 'content.image_url',
    lastFrame: 'content.image_url',
    referenceImage: 'content.image_url'
  },
  transports: {
    keyframe: 'data-url',
    referenceImage: 'data-url'
  },
  roles: {
    firstFrame: 'first_frame',
    lastFrame: 'last_frame',
    reference: 'reference_image'
  },
  limits: {
    maxImageBytes: 30 * MB,
    maxRequestBytes: 64 * MB,
    minWidth: 300,
    maxWidth: 6000,
    minAspect: 0.4,
    maxAspect: 2.5
  },
  modes: [
    't2v',
    'first-frame',
    'first-last',
    'reference',
    'video-edit',
    'video-extend'
  ],
  source: {
    url: 'https://www.volcengine.com/docs/82379/1520757',
    retrievedAt: '2026-11-21',
    confidence: 'medium',
    notes: 'content[] 中通过 role 区分首帧、尾帧和参考图。'
  }
}

export const SORA_VIDEO_CONTRACT: ModelContract = {
  adapter: 'sora-video',
  provider: 'official',
  apiVersion: 'v1',
  fields: {
    firstFrame: 'input_reference'
  },
  transports: {
    keyframe: 'binary'
  },
  roles: {
    firstFrame: 'input_reference'
  },
  modes: ['t2v', 'first-frame'],
  source: {
    url: 'https://platform.openai.com/docs/guides/video-generation',
    retrievedAt: '2026-11-21',
    confidence: 'high',
    notes: '参考图通过 multipart 的 input_reference 上传。'
  }
}

export const OPENAI_COMPAT_CONTRACT: ModelContract = {
  adapter: 'openai-compat',
  provider: 'official',
  apiVersion: 'v1',
  fields: {
    referenceImage: 'image_url'
  },
  transports: {
    referenceImage: 'data-url'
  },
  roles: {
    reference: 'reference'
  },
  modes: ['t2i', 'i2i', 'layer'],
  source: {
    url: 'https://platform.openai.com/docs/api-reference/images',
    retrievedAt: '2026-11-21',
    confidence: 'high'
  }
}

export const GEMINI_IMAGE_CONTRACT: ModelContract = {
  adapter: 'gemini-image',
  provider: 'official',
  apiVersion: 'v1beta',
  fields: {
    referenceImage: 'inlineData'
  },
  transports: {
    referenceImage: 'base64'
  },
  roles: {
    reference: 'reference'
  },
  modes: ['t2i', 'i2i'],
  source: {
    url: 'https://ai.google.dev/gemini-api/docs/image-generation',
    retrievedAt: '2026-12-06',
    confidence: 'high',
    notes: 'Nano Banana 2.1 generateContent；参考图放 contents[].parts[].inlineData。'
  }
}

export const VEO_VIDEO_CONTRACT: ModelContract = {
  adapter: 'veo-video',
  provider: 'official',
  apiVersion: 'v1',
  fields: {
    firstFrame: 'image',
    lastFrame: 'lastFrame',
    referenceImage: 'referenceImages'
  },
  transports: {
    keyframe: 'base64',
    referenceImage: 'base64'
  },
  roles: {
    firstFrame: 'first_frame',
    lastFrame: 'last_frame',
    reference: 'reference'
  },
  modes: ['t2v', 'first-frame', 'first-last', 'reference'],
  source: {
    url: 'https://docs.cloud.google.com/gemini-enterprise-agent-platform/models/veo/3-1-generate',
    retrievedAt: '2026-12-06',
    confidence: 'high',
    notes:
      'Veo 3.1 GA 在 Vertex（Gemini Enterprise Agent Platform）；Gemini API preview 已于 2026-10-22 关停。'
  }
}

export const GROK_IMAGE_CONTRACT: ModelContract = {
  adapter: 'grok-image',
  provider: 'official',
  apiVersion: 'v1',
  fields: {},
  transports: {},
  roles: {},
  modes: ['t2i'],
  source: {
    url: 'https://docs.grok.com/developers/model-capabilities/images/generation',
    retrievedAt: '2026-12-06',
    confidence: 'high',
    notes: 'Grok Imagine Image 2.0 /images/generations；aspect_ratio + resolution 1k/2k。'
  }
}

export const GROK_VIDEO_CONTRACT: ModelContract = {
  adapter: 'grok-video',
  provider: 'official',
  apiVersion: 'v1',
  fields: {
    firstFrame: 'image',
    lastFrame: 'last_frame',
    referenceImage: 'reference_images'
  },
  transports: {
    keyframe: 'data-url',
    referenceImage: 'data-url'
  },
  roles: {
    firstFrame: 'first_frame',
    lastFrame: 'last_frame',
    reference: 'reference'
  },
  modes: ['t2v', 'first-frame', 'first-last', 'reference'],
  source: {
    url: 'https://docs.grok.com/developers/model-capabilities/video/generation',
    retrievedAt: '2026-12-06',
    confidence: 'high',
    notes:
      'Grok Imagine Video 1.5 /videos/generations；request_id 轮询 /videos/{id}；图生视频忽略 aspect_ratio。'
  }
}

export const RECRAFT_IMAGE_CONTRACT: ModelContract = {
  adapter: 'recraft-image',
  provider: 'official',
  apiVersion: 'v1',
  fields: {},
  transports: {},
  roles: {},
  modes: ['t2i'],
  source: {
    url: 'https://www.recraft.ai/docs/api-reference/models/recraft-v4-1',
    retrievedAt: '2026-12-06',
    confidence: 'high',
    notes: 'Recraft V4.1 /images/generations；size 支持 w:h 或精确 WxH；V4.1 不支持 curated style。'
  }
}

export const FLUX_IMAGE_CONTRACT: ModelContract = {
  adapter: 'flux-image',
  provider: 'official',
  apiVersion: 'v1',
  fields: {
    referenceImage: 'images'
  },
  transports: {
    referenceImage: 'data-url'
  },
  roles: {
    reference: 'reference'
  },
  modes: ['t2i', 'i2i'],
  source: {
    url: 'https://docs.bfl.ai/flux_3_1/flux31_image_overview',
    retrievedAt: '2026-12-06',
    confidence: 'high',
    notes:
      'FLUX 3.1 Image /v1/flux-3.1-image；aspect_ratio + resolution 或 width/height；异步 Ready 后取 result.sample。'
  }
}

export const FLUX_VIDEO_CONTRACT: ModelContract = {
  adapter: 'flux-video',
  provider: 'official',
  apiVersion: 'v1',
  fields: {
    firstFrame: 'keyframes',
    lastFrame: 'keyframes'
  },
  transports: {
    keyframe: 'base64'
  },
  roles: {
    firstFrame: 'first_frame',
    lastFrame: 'last_frame'
  },
  modes: ['t2v', 'first-frame', 'first-last'],
  source: {
    url: 'https://bfl.ai/blog/flux-3-1-video',
    retrievedAt: '2026-12-16',
    confidence: 'high',
    notes: 'FLUX 3.1 Video /v1/flux-3.1-video; i2v via keyframes first/last.'
  }
}

export const PIXVERSE_VIDEO_CONTRACT: ModelContract = {
  adapter: 'pixverse-video',
  provider: 'official',
  apiVersion: 'v2',
  fields: {
    firstFrame: 'img_id'
  },
  transports: {
    keyframe: 'binary'
  },
  roles: {
    firstFrame: 'first_frame'
  },
  limits: {
    maxImageBytes: 20 * 1024 * 1024
  },
  modes: ['t2v', 'first-frame'],
  source: {
    url: 'https://docs.platform.pixverse.ai/text-to-video-generation-13016634e0',
    retrievedAt: '2026-12-16',
    confidence: 'high',
    notes:
      'Upload via /openapi/v2/image/upload (multipart image) -> Resp.img_id; poll /openapi/v2/video/result/{id} Resp.status 1 done, 5 pending, 7/8 fail, Resp.url result.'
  }
}

export const GEMINI_OMNI_CONTRACT: ModelContract = {
  adapter: 'gemini-omni',
  provider: 'official',
  apiVersion: 'v1beta',
  fields: {
    firstFrame: 'image',
    referenceImage: 'image'
  },
  transports: {
    keyframe: 'base64',
    referenceImage: 'base64'
  },
  roles: {
    firstFrame: 'first_frame',
    reference: 'reference'
  },
  modes: ['t2v', 'first-frame', 'reference'],
  source: {
    url: 'https://aistudio.google.com/docs/omni',
    retrievedAt: '2026-12-06',
    confidence: 'high',
    notes:
      'Gemini Omni 1.2 Flash Interactions API；3–15s、360p–4K、16:9/9:16、原生音频。'
  }
}

export const ELEVENLABS_CONTRACT: ModelContract = {
  adapter: 'elevenlabs',
  provider: 'official',
  apiVersion: 'v1',
  fields: {},
  transports: {},
  roles: {},
  modes: [],
  source: {
    url: 'https://elevenlabs.io/docs/api-reference',
    retrievedAt: '2026-12-06',
    confidence: 'high',
    notes:
      'TTS / Music / SFX 返回二进制音频；Dubbing v2 使用 project → language → lossless_audio 流程。'
  }
}

export const GEMINI_TTS_CONTRACT: ModelContract = {
  adapter: 'gemini-tts',
  provider: 'official',
  apiVersion: 'v1beta',
  fields: {},
  transports: {},
  roles: {},
  modes: [],
  source: {
    url: 'https://docs.cloud.google.com/gemini-enterprise-agent-platform/models/text-to-speech/overview',
    retrievedAt: '2026-12-06',
    confidence: 'high',
    notes: 'Gemini 3.8 Flash TTS generateContent；unary 返回完整 WAV。'
  }
}

export const LYRIA_CONTRACT: ModelContract = {
  adapter: 'lyria',
  provider: 'official',
  apiVersion: 'v1beta1',
  fields: {},
  transports: {},
  roles: {},
  modes: [],
  source: {
    url: 'https://aistudio.google.com/docs/music-generation',
    retrievedAt: '2026-12-06',
    confidence: 'high',
    notes: 'Lyria 3 Interactions API；clip 30s / pro 最长 184s，MP3。'
  }
}

export const CARTESIA_CONTRACT: ModelContract = {
  adapter: 'cartesia',
  provider: 'official',
  apiVersion: '2026-08-14',
  fields: {},
  transports: {},
  roles: {},
  modes: [],
  source: {
    url: 'https://docs.cartesia.ai/api-reference/tts/bytes',
    retrievedAt: '2026-12-06',
    confidence: 'high',
    notes: 'Sonic 3.6 /tts/bytes；Cartesia-Version 2026-08-14；返回音频字节。'
  }
}

export const FISH_AUDIO_CONTRACT: ModelContract = {
  adapter: 'fish-audio',
  provider: 'official',
  apiVersion: 'v1',
  fields: {},
  transports: {},
  roles: {},
  modes: [],
  source: {
    url: 'https://docs.fish.audio/api-reference/endpoint/openapi-v1/text-to-speech',
    retrievedAt: '2026-12-06',
    confidence: 'high',
    notes: 'S3 Pro /v1/tts；model 放请求头；model ID 为 s3-pro / drama-3。'
  }
}

export const STABILITY_AUDIO_CONTRACT: ModelContract = {
  adapter: 'stability-audio',
  provider: 'official',
  apiVersion: 'v2beta',
  fields: {},
  transports: {},
  roles: {},
  modes: [],
  source: {
    url: 'https://docs.stability.ai/api-reference/stable-audio/text-to-audio',
    retrievedAt: '2026-12-06',
    confidence: 'high',
    notes: 'Stable Audio 3 异步：POST multipart 返回 id，GET results/{id} 取音频。'
  }
}

export const SUNO_EXPERIMENTAL_CONTRACT: ModelContract = {
  adapter: 'suno-experimental',
  provider: 'third-party',
  apiVersion: 'v1',
  fields: {},
  transports: {},
  roles: {},
  modes: [],
  source: {
    url: 'https://docs.ttapi.io/api/en/suno/suno_music',
    retrievedAt: '2026-12-06',
    confidence: 'low',
    notes:
      'TTAPI 第三方契约，不是 Suno 官方 API；官方只有 partner beta，无公开 schema。'
  }
}

export const ARK_AUDIO_CONTRACT: ModelContract = {
  adapter: 'ark-audio',
  provider: 'official',
  apiVersion: 'v3',
  fields: {},
  transports: {},
  roles: {},
  modes: [],
  source: {
    url: 'https://ark.volcengine.com/region:cn-beijing/docs/generate-audio-api',
    retrievedAt: '2026-12-06',
    confidence: 'high',
    notes: 'Seed Audio 1.5 同步 Content Generation API；任务靠 content[].role 区分。'
  }
}

export const VOLCENGINE_TTS_CONTRACT: ModelContract = {
  adapter: 'volcengine-tts',
  provider: 'official',
  apiVersion: 'v3',
  fields: {},
  transports: {},
  roles: {},
  modes: [],
  source: {
    url: 'https://docs.volcengine.com/docs/doubao-voice/seed-tts-3-0-http-streaming',
    retrievedAt: '2026-12-06',
    confidence: 'high',
    notes: 'Seed TTS 3.0 HTTP JSONL 流；独立域名与 X-Api-Key。'
  }
}

export const VOLCENGINE_MUSIC_CONTRACT: ModelContract = {
  adapter: 'volcengine-music',
  provider: 'official',
  apiVersion: '2024-08-12',
  fields: {},
  transports: {},
  roles: {},
  modes: [],
  source: {
    url: 'https://docs.volcengine.com/docs/audio-video-understanding-and-processing/generate-vocal-songs',
    retrievedAt: '2026-12-06',
    confidence: 'high',
    notes: 'GenSong/GenBGM 使用火山 OpenAPI AK/SK 签名，QuerySong 轮询。'
  }
}

export const HTTP_TEMPLATE_CONTRACT: ModelContract = {
  adapter: 'http-template',
  provider: 'official',
  apiVersion: 'custom',
  fields: {
    firstFrame: '{{refs.firstFrame}}',
    lastFrame: '{{refs.lastFrame}}',
    referenceImage: '{{refs.images}}'
  },
  transports: {
    keyframe: 'base64',
    referenceImage: 'data-url'
  },
  roles: {
    firstFrame: 'firstFrame',
    lastFrame: 'lastFrame',
    reference: 'reference'
  },
  modes: [
    't2i',
    'i2i',
    'layer',
    't2v',
    'first-frame',
    'first-last',
    'reference',
    'video-edit',
    'video-extend',
    'text-to-3d',
    'image-to-3d'
  ],
  source: {
    url: 'docs/models.md',
    retrievedAt: '2026-11-21',
    confidence: 'high',
    notes: '字段和载荷由用户模板决定；契约只描述内置变量语义。'
  }
}

export const OFFICIAL_CONTRACTS: Record<string, ModelContract> = {
  'openai-compat': OPENAI_COMPAT_CONTRACT,
  'agnes-video': AGNES_VIDEO_CONTRACT,
  'sora-video': SORA_VIDEO_CONTRACT,
  'minimax-video': MINIMAX_VIDEO_CONTRACT,
  'minimax-legacy': MINIMAX_LEGACY_CONTRACT,
  'kling-video': KLING_VIDEO_CONTRACT,
  'kling-image': KLING_IMAGE_CONTRACT,
  'firefly-image': FIREFLY_IMAGE_CONTRACT,
  'volcengine-video': VOLCENGINE_VIDEO_CONTRACT,
  'volcengine-3d': VOLCENGINE_3D_CONTRACT,
  'tripo-3d': TRIPO_3D_CONTRACT,
  'meshy-3d': MESHY_3D_CONTRACT,
  'ark-audio': ARK_AUDIO_CONTRACT,
  'volcengine-tts': VOLCENGINE_TTS_CONTRACT,
  'volcengine-music': VOLCENGINE_MUSIC_CONTRACT,
  'gemini-image': GEMINI_IMAGE_CONTRACT,
  'veo-video': VEO_VIDEO_CONTRACT,
  'grok-image': GROK_IMAGE_CONTRACT,
  'grok-video': GROK_VIDEO_CONTRACT,
  'recraft-image': RECRAFT_IMAGE_CONTRACT,
  'flux-image': FLUX_IMAGE_CONTRACT,
  'flux-video': FLUX_VIDEO_CONTRACT,
  'pixverse-video': PIXVERSE_VIDEO_CONTRACT,
  'gemini-omni': GEMINI_OMNI_CONTRACT,
  elevenlabs: ELEVENLABS_CONTRACT,
  'gemini-tts': GEMINI_TTS_CONTRACT,
  lyria: LYRIA_CONTRACT,
  cartesia: CARTESIA_CONTRACT,
  'fish-audio': FISH_AUDIO_CONTRACT,
  'stability-audio': STABILITY_AUDIO_CONTRACT,
  'suno-experimental': SUNO_EXPERIMENTAL_CONTRACT,
  'http-template': HTTP_TEMPLATE_CONTRACT
}

export function contractForAdapter(adapter: string): ModelContract | null {
  return OFFICIAL_CONTRACTS[adapter] ?? null
}

/** 官方模型：来自内置预设或官方协议模板；用户自定义模型不算 */
export function isOfficialModel(model: ModelDef): boolean {
  return (
    Boolean(model.preset) ||
    model.source?.kind === 'preset' ||
    model.source?.kind === 'template'
  )
}

/**
 * 校验模型声明与协议族契约是否一致。
 *
 * 只检查官方契约；用户自定义适配器没有契约，不产生缺口。
 * http-template 的字段由模板定义，不做字段级校验。
 */
export function contractGapsForAdapter(
  adapter: string,
  model: ModelDef
): ContractGap[] {
  const contract = OFFICIAL_CONTRACTS[adapter]
  if (!contract || adapter === 'http-template') return []

  const modes = modelModeIds(model)
  const gaps: ContractGap[] = []
  const needsFirst = modes.includes('first-frame') || modes.includes('first-last')
  const needsLast = modes.includes('first-last')
  const needsReference = modes.includes('reference')

  if (needsFirst && !contract.fields.firstFrame) {
    gaps.push({
      kind: 'contract',
      value: 'firstFrame',
      message: `${adapter} 契约没有首帧字段，但模型声明了首帧模式`
    })
  }
  if (needsLast && !contract.fields.lastFrame) {
    gaps.push({
      kind: 'contract',
      value: 'lastFrame',
      message: `${adapter} 契约没有尾帧字段，但模型声明了首尾帧模式`
    })
  }
  if (needsReference && !contract.fields.referenceImage) {
    gaps.push({
      kind: 'contract',
      value: 'referenceImage',
      message: `${adapter} 契约没有参考图字段，但模型声明了参考模式`
    })
  }
  if ((needsFirst || needsLast) && !contract.transports.keyframe) {
    gaps.push({
      kind: 'contract',
      value: 'keyframeTransport',
      message: `${adapter} 契约没有首尾帧传输格式`
    })
  }
  if (needsReference && !contract.transports.referenceImage) {
    gaps.push({
      kind: 'contract',
      value: 'referenceTransport',
      message: `${adapter} 契约没有参考图传输格式`
    })
  }

  return gaps
}
