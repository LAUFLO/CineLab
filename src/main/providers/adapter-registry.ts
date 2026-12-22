import { AppError } from '@shared/errors'
import type { Capability, ModelDef } from '@shared/provider-schema'
import type { VideoOperationOptions } from '@shared/generation'
import type { LoadedRef } from './media'
import type {
  AdapterContext,
  ProviderOutput,
  ProviderRuntime
} from './openai-compat'
import { generateImageBatch } from './image-batch'
import {
  generateMusic,
  generateSpeech,
  generateText
} from './openai-compat'
import { generateVideoAgnes } from './agnes'
import { generateVideoPixVerse } from './pixverse'
import {
  generateImageGemini,
  generateMusicLyria,
  generateSpeechGemini,
  generateVideoGeminiOmni,
  generateVideoVeo
} from './google'
import { generateVideoHttpTemplate } from './http-template'
import { generateImageKling, generateVideoKling } from './kling'
import { generateVideoMinimax } from './minimax'
import { generateVideoSora } from './sora'
import { generateVideoArk } from './volcengine'
import { generate3dArk } from './volcengine-3d'
import { generateTripo3d, retextureTripo3d } from './tripo'
import { generateMeshy3d, retextureMeshy3d } from './meshy'
import { generateImageGrok, generateVideoGrok } from './xai'
import { generateImageRecraft } from './recraft'
import { generateImageFlux, generateVideoFlux } from './flux'
import { generateImageFirefly } from './firefly'
import { generateAudioArk } from './volcengine-audio'
import { generateMusicVolcengine } from './volcengine-music'
import { generateSpeechSeedTts } from './volcengine-tts'
import { generateAudioElevenLabs } from './elevenlabs'
import { generateSpeechCartesia } from './cartesia'
import { generateSpeechFish } from './fish-audio'
import { generateMusicStability } from './stability-audio'
import { generateMusicSuno } from './suno'

export interface AdapterVideoRef {
  dataUrl: string
  mime: string
  absolutePath: string
  url?: string
}

export interface AdapterRunContext {
  model: ModelDef
  runtime: ProviderRuntime
  prompt: string
  params: Record<string, unknown>
  refs: LoadedRef[]
  video?: AdapterVideoRef
  videoOptions?: VideoOperationOptions
  mask?: string
  context: AdapterContext
  runId: string
  capability: Capability
  /** 3D 重贴图的源模型绝对路径 */
  retexturePath?: string
}

export type AdapterHandler = (
  ctx: AdapterRunContext
) => Promise<ProviderOutput[]>

function httpTemplateHandler(ctx: AdapterRunContext): Promise<ProviderOutput[]> {
  const { model, runtime, prompt, params, refs, context, video, capability } =
    ctx
  const isVideo = capability === 'video.t2v'
  const isAudio = capability.startsWith('audio.')
  const is3d = capability === 'model3d.generate'
  const defaultMime = is3d
    ? 'model/gltf-binary'
    : isAudio
      ? 'audio/mpeg'
      : capability.startsWith('image.')
        ? 'image/png'
        : undefined
  return generateVideoHttpTemplate(
    model,
    runtime,
    prompt,
    params,
    refs,
    isVideo || isAudio ? video : undefined,
    isVideo ? ctx.videoOptions : undefined,
    context,
    capability.startsWith('image.') || isVideo ? ctx.mask : undefined,
    {
      uuid: ctx.runId,
      ...(defaultMime ? { defaultMime } : {})
    }
  )
}

/**
 * 内置适配器运行时分发表（与共享 adapter-registry 的 ID 一一对应）。
 */
export const ADAPTER_HANDLERS: Record<string, AdapterHandler> = {
  'openai-compat': (ctx) => {
    switch (ctx.capability) {
      case 'text.chat':
        return generateText(
          ctx.model,
          ctx.runtime,
          ctx.prompt,
          ctx.params,
          ctx.refs,
          ctx.context
        )
      case 'audio.music':
        return generateMusic(
          ctx.model,
          ctx.runtime,
          ctx.prompt,
          ctx.params,
          ctx.context
        )
      case 'audio.tts':
      case 'audio.scene':
        return generateSpeech(
          ctx.model,
          ctx.runtime,
          ctx.prompt,
          ctx.params,
          ctx.context
        )
      default:
        return generateImageBatch(
          ctx.model,
          ctx.runtime,
          ctx.prompt,
          ctx.params,
          ctx.refs,
          ctx.context,
          ctx.mask
        )
    }
  },
  'agnes-video': (ctx) =>
    generateVideoAgnes(
      ctx.model,
      ctx.runtime,
      ctx.prompt,
      ctx.params,
      ctx.refs,
      ctx.context,
      ctx.video
    ),
  'pixverse-video': (ctx) =>
    generateVideoPixVerse(
      ctx.model,
      ctx.runtime,
      ctx.prompt,
      ctx.params,
      ctx.refs,
      ctx.context
    ),
  'sora-video': (ctx) =>
    generateVideoSora(
      ctx.model,
      ctx.runtime,
      ctx.prompt,
      ctx.params,
      ctx.refs,
      ctx.context
    ),
  'veo-video': (ctx) =>
    generateVideoVeo(
      ctx.model,
      ctx.runtime,
      ctx.prompt,
      ctx.params,
      ctx.refs,
      ctx.context
    ),
  'gemini-omni': (ctx) =>
    generateVideoGeminiOmni(
      ctx.model,
      ctx.runtime,
      ctx.prompt,
      ctx.params,
      ctx.refs,
      ctx.context
    ),
  'grok-video': (ctx) =>
    generateVideoGrok(
      ctx.model,
      ctx.runtime,
      ctx.prompt,
      ctx.params,
      ctx.refs,
      ctx.context
    ),
  'flux-video': (ctx) =>
    generateVideoFlux(
      ctx.model,
      ctx.runtime,
      ctx.prompt,
      ctx.params,
      ctx.refs,
      ctx.context
    ),
  'volcengine-video': (ctx) =>
    generateVideoArk(
      ctx.model,
      ctx.runtime,
      ctx.prompt,
      ctx.params,
      ctx.refs,
      ctx.context,
      ctx.video,
      ctx.videoOptions
    ),
  'http-template': httpTemplateHandler,
  'minimax-video': (ctx) =>
    generateVideoMinimax(
      ctx.model,
      ctx.runtime,
      ctx.prompt,
      ctx.params,
      ctx.refs,
      ctx.context,
      false
    ),
  'minimax-legacy': (ctx) =>
    generateVideoMinimax(
      ctx.model,
      ctx.runtime,
      ctx.prompt,
      ctx.params,
      ctx.refs,
      ctx.context,
      true
    ),
  'kling-video': (ctx) =>
    generateVideoKling(
      ctx.model,
      ctx.runtime,
      ctx.prompt,
      ctx.params,
      ctx.refs,
      ctx.context,
      ctx.video,
      ctx.videoOptions
    ),
  'kling-image': (ctx) =>
    generateImageKling(
      ctx.model,
      ctx.runtime,
      ctx.prompt,
      ctx.params,
      ctx.refs,
      ctx.context
    ),
  'gemini-image': (ctx) =>
    generateImageGemini(
      ctx.model,
      ctx.runtime,
      ctx.prompt,
      ctx.params,
      ctx.refs,
      ctx.context
    ),
  'grok-image': (ctx) =>
    generateImageGrok(
      ctx.model,
      ctx.runtime,
      ctx.prompt,
      ctx.params,
      ctx.refs,
      ctx.context
    ),
  'recraft-image': (ctx) =>
    generateImageRecraft(
      ctx.model,
      ctx.runtime,
      ctx.prompt,
      ctx.params,
      ctx.context
    ),
  'flux-image': (ctx) =>
    generateImageFlux(
      ctx.model,
      ctx.runtime,
      ctx.prompt,
      ctx.params,
      ctx.refs,
      ctx.context
    ),
  'firefly-image': (ctx) =>
    generateImageFirefly(
      ctx.model,
      ctx.runtime,
      ctx.prompt,
      ctx.params,
      ctx.context
    ),
  'ark-audio': (ctx) =>
    generateAudioArk(
      ctx.model,
      ctx.runtime,
      ctx.prompt,
      ctx.params,
      ctx.refs,
      ctx.context,
      ctx.video
    ),
  'volcengine-tts': (ctx) =>
    generateSpeechSeedTts(
      ctx.model,
      ctx.runtime,
      ctx.prompt,
      ctx.params,
      ctx.context
    ),
  'volcengine-music': (ctx) =>
    generateMusicVolcengine(
      ctx.model,
      ctx.runtime,
      ctx.prompt,
      ctx.params,
      ctx.context
    ),
  elevenlabs: (ctx) =>
    generateAudioElevenLabs(
      ctx.model,
      ctx.runtime,
      ctx.prompt,
      ctx.params,
      ctx.refs,
      ctx.context,
      ctx.video
    ),
  'gemini-tts': (ctx) =>
    generateSpeechGemini(
      ctx.model,
      ctx.runtime,
      ctx.prompt,
      ctx.params,
      ctx.context
    ),
  lyria: (ctx) =>
    generateMusicLyria(
      ctx.model,
      ctx.runtime,
      ctx.prompt,
      ctx.params,
      ctx.context
    ),
  cartesia: (ctx) =>
    generateSpeechCartesia(
      ctx.model,
      ctx.runtime,
      ctx.prompt,
      ctx.params,
      ctx.context
    ),
  'fish-audio': (ctx) =>
    generateSpeechFish(
      ctx.model,
      ctx.runtime,
      ctx.prompt,
      ctx.params,
      ctx.context
    ),
  'stability-audio': (ctx) =>
    generateMusicStability(
      ctx.model,
      ctx.runtime,
      ctx.prompt,
      ctx.params,
      ctx.context
    ),
  'suno-experimental': (ctx) =>
    generateMusicSuno(
      ctx.model,
      ctx.runtime,
      ctx.prompt,
      ctx.params,
      ctx.context
    ),
  'volcengine-3d': (ctx) => {
    if (ctx.retexturePath) {
      throw new AppError('generation.capabilityUnsupported')
    }
    return generate3dArk(
      ctx.model,
      ctx.runtime,
      ctx.prompt,
      ctx.params,
      ctx.refs,
      ctx.context
    )
  },
  'tripo-3d': (ctx) =>
    ctx.retexturePath
      ? retextureTripo3d(
          ctx.model,
          ctx.runtime,
          ctx.prompt,
          ctx.params,
          ctx.retexturePath,
          ctx.context
        )
      : generateTripo3d(
          ctx.model,
          ctx.runtime,
          ctx.prompt,
          ctx.params,
          ctx.refs,
          ctx.context
        ),
  'meshy-3d': (ctx) =>
    ctx.retexturePath
      ? retextureMeshy3d(
          ctx.model,
          ctx.runtime,
          ctx.prompt,
          ctx.params,
          ctx.retexturePath,
          ctx.context
        )
      : generateMeshy3d(
          ctx.model,
          ctx.runtime,
          ctx.prompt,
          ctx.params,
          ctx.refs,
          ctx.context
        )
}

export function resolveAdapterHandler(adapter: string): AdapterHandler | null {
  return Object.prototype.hasOwnProperty.call(ADAPTER_HANDLERS, adapter)
    ? ADAPTER_HANDLERS[adapter]
    : null
}
