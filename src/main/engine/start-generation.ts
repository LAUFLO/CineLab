import { randomUUID } from 'node:crypto'
import { AppError } from '@shared/errors'
import { promises as fs } from 'node:fs'
import { extname, resolve } from 'node:path'
import type {
  GenerateRequest,
  GeneratedAsset,
  ReferenceInput
} from '@shared/generation'
import { ingestAsset } from '../assets/ingest'
import { generationQueue, type QueueJob } from '../engine/queue'
import { getLibraryRoot } from '../library/config'
import { referenceInputError } from '@shared/reference-inputs'
import { resolveMediaPath } from '../media/paths'
import { landTeamAsset, parseTeamRef } from '../team/asset-landing'
import { probeMedia } from '../media/ffmpeg'
import { applyVideoSegmentResult } from '../media/video-ops'
import { buildGenerationPlan } from '../generation/plan'
import { buildPalettePrompt } from '@shared/palette-prompt'
import { normalizeParamKeys } from '@shared/param-path'
import {
  generateImage,
  generateMusic,
  generateSpeech,
  generateText,
  type AdapterContext,
  type ProviderOutput,
  type ProviderRuntime
} from '../providers/openai-compat'
import { generateVideoAgnes } from '../providers/agnes'
import { generateVideoPixVerse } from '../providers/pixverse'
import { generateImageGemini, generateMusicLyria, generateSpeechGemini, generateVideoGeminiOmni, generateVideoVeo } from '../providers/google'
import { generateVideoHttpTemplate } from '../providers/http-template'
import { generateVideoKling, generateImageKling } from '../providers/kling'
import { generateVideoMinimax } from '../providers/minimax'
import { withRetry } from '../providers/retry'
import { generateVideoSora } from '../providers/sora'
import { generateVideoArk } from '../providers/volcengine'
import { generate3dArk } from '../providers/volcengine-3d'
import { generateTripo3d, retextureTripo3d } from '../providers/tripo'
import { generateMeshy3d, retextureMeshy3d } from '../providers/meshy'
import { generateImageGrok, generateVideoGrok } from '../providers/xai'
import { generateImageRecraft } from '../providers/recraft'
import { generateImageFlux, generateVideoFlux } from '../providers/flux'
import { generateImageFirefly } from '../providers/firefly'
import { generateAudioArk } from '../providers/volcengine-audio'
import { generateMusicVolcengine } from '../providers/volcengine-music'
import { generateSpeechSeedTts } from '../providers/volcengine-tts'
import { generateAudioElevenLabs } from '../providers/elevenlabs'
import { generateSpeechCartesia } from '../providers/cartesia'
import { generateSpeechFish } from '../providers/fish-audio'
import { generateMusicStability } from '../providers/stability-audio'
import { generateMusicSuno } from '../providers/suno'
import { toLoadedRef, type LoadedRef } from '../providers/media'
import { generateWithLocalAdapter } from '../local-adapters/runtime'
import type { RequestCaptureSink } from '../providers/request-capture'
import { resolveProvider } from '../settings/store'
import { officialPosesRoot } from '../library/poses'
import {
  releaseCloudUpload,
  retainCloudUpload,
  uploadToCloudStorage
} from '../storage/s3'

export { resolveRequestMode } from '../generation/plan'

/** 把用户选择的数量归一化为 1–4；非法值按 1 张处理。 */
export function imageBatchCount(value: unknown): number {
  const count = Number(value)
  if (!Number.isFinite(count)) return 1
  return Math.max(1, Math.min(4, Math.floor(count)))
}

/**
 * 某些图片供应商忽略 OpenAI 兼容的 n 参数（例如 agnes-image-2.5-flash），
 * 一次请求只返回一张。这里先按 n 请求一次；若返回不足，顺序补发单张请求，
 * 让「一次生成 N 张」对所有图片模型都生效。子请求共用同一个 signal。
 */
export async function generateImageBatch(
  model: Parameters<typeof generateImage>[0],
  runtime: ProviderRuntime,
  prompt: string,
  params: Record<string, unknown>,
  refs: LoadedRef[],
  context: AdapterContext,
  mask?: string
): Promise<ProviderOutput[]> {
  const total = imageBatchCount(params.n)
  if (total <= 1) {
    return generateImage(model, runtime, prompt, params, refs, context, mask)
  }

  const { signal, onProgress } = context
  const outputs: ProviderOutput[] = []

  const requestOnce = async (count: number): Promise<void> => {
    if (signal.aborted) throw new AppError('common.cancelled')
    const childContext: AdapterContext = {
      signal,
      onProgress: (percent, message) => {
        const done = outputs.length
        const scaled = ((done + percent / 100) / total) * 100
        onProgress(
          Math.min(100, Math.max(0, Math.round(scaled))),
          `第 ${Math.min(done + 1, total)}/${total} 张${message ? ` · ${message}` : ''}`
        )
      }
    }
    const once = await generateImage(
      model,
      runtime,
      prompt,
      { ...params, n: count },
      refs,
      childContext,
      mask
    )
    outputs.push(...once)
  }

  try {
    await requestOnce(total)
  } catch (error) {
    if (signal.aborted || total <= 1) throw error
    // 模型可能不接受 n 字段，降级为单张请求重来
    outputs.length = 0
    await requestOnce(1)
  }

  while (outputs.length < total && !signal.aborted) {
    await requestOnce(1)
  }
  if (signal.aborted) throw new AppError('common.cancelled')
  return outputs.slice(0, total)
}

const IMAGE_MIME: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp'
}

const AUDIO_MIME: Record<string, string> = {
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.m4a': 'audio/mp4',
  '.aac': 'audio/aac',
  '.flac': 'audio/flac',
  '.ogg': 'audio/ogg'
}

const VIDEO_MIME: Record<string, string> = {
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
  '.mkv': 'video/x-matroska'
}

const VIDEO_SIZE: Record<string, [number, number]> = {
  '16:9': [1280, 720],
  '9:16': [720, 1280],
  '1:1': [720, 720],
  '4:3': [960, 720],
  '3:4': [720, 960],
  '21:9': [1680, 720]
}

/** @internal 供团队姿势引用集成测试直调 */
export async function loadRefs(
  projectRoot: string,
  refs: ReferenceInput[] | undefined
): Promise<LoadedRef[]> {
  if (!refs || refs.length === 0) return []

  const projectBase = resolve(projectRoot)
  const libraryBase = refs.some((ref) => ref.scope === 'global')
    ? resolve(await getLibraryRoot())
    : null
  const officialBase = refs.some((ref) => ref.scope === 'official')
    ? resolve(officialPosesRoot())
    : null
  const loaded: LoadedRef[] = []

  // 参考图数量不设上限，超出模型能力时由供应商 API 报错并透传原始响应
  for (const ref of refs) {
    // 团队引用：先下载落地到本地缓存再按普通图片读（与本地 global 同通道）
    if (ref.scope === 'team' || ref.path.startsWith('team:')) {
      const parsed = parseTeamRef(ref.path)
      if (!parsed?.serverId) continue
      try {
        const rel = await landTeamAsset(parsed.serverId, parsed.assetId)
        const absolute = resolve(await getLibraryRoot(), rel)
        const ext = extname(absolute).toLowerCase()
        const imageMime = IMAGE_MIME[ext]
        const mime = imageMime ?? AUDIO_MIME[ext]
        if (!mime) continue
        const data = await fs.readFile(absolute)
        loaded.push(
          toLoadedRef({
            dataUrl: `data:${mime};base64,${data.toString('base64')}`,
            role: ref.role,
            media: imageMime ? 'image' : 'audio',
            mime,
            ...(ref.viewRole ? { viewRole: ref.viewRole } : {})
          })
        )
      } catch {
        // 下载失败跳过（与本地素材缺失一致）
      }
      continue
    }
    // 前端原位编辑（如擦除合成图）直接以 Data URI 传入，不走文件路径解析
    if (ref.path.startsWith('data:image/')) {
      const semi = ref.path.indexOf(';')
      const mime = semi > 5 ? ref.path.slice(5, semi) : 'image/png'
      loaded.push(
        toLoadedRef({
          dataUrl: ref.path,
          mime,
          role: ref.role,
          media: 'image',
          ...(ref.viewRole ? { viewRole: ref.viewRole } : {})
        })
      )
      continue
    }
    const root =
      ref.scope === 'official' && officialBase
        ? officialBase
        : ref.scope === 'global' && libraryBase
          ? libraryBase
          : projectBase
    const absolute = resolve(root, ref.path)

    if (!absolute.startsWith(`${root}\\`) && !absolute.startsWith(`${root}/`)) {
      continue
    }

    const ext = extname(absolute).toLowerCase()
    const imageMime = IMAGE_MIME[ext]
    const mime = imageMime ?? AUDIO_MIME[ext]
    if (!mime) continue

    try {
      const data = await fs.readFile(absolute)

      loaded.push(
        toLoadedRef({
          dataUrl: `data:${mime};base64,${data.toString('base64')}`,
          role: ref.role,
          media: imageMime ? 'image' : 'audio',
          mime,
          ...(ref.viewRole ? { viewRole: ref.viewRole } : {})
        })
      )
    } catch {
      // 素材缺失时跳过
    }
  }

  return loaded
}

async function loadVideo(
  projectRoot: string,
  video: ReferenceInput | undefined
): Promise<
  | { dataUrl: string; mime: string; absolutePath: string; url?: string }
  | undefined
> {
  if (!video) return undefined

  const absolute = await resolveMediaPath(projectRoot, video.path, video.scope)
  const data = await fs.readFile(absolute)
  const mime = VIDEO_MIME[extname(absolute).toLowerCase()] ?? 'video/mp4'
  return {
    dataUrl: `data:${mime};base64,${data.toString('base64')}`,
    mime,
    absolutePath: absolute
  }
}

async function validateSubjectVideo(path: string): Promise<void> {
  const extension = extname(path).toLowerCase()
  if (extension !== '.mp4' && extension !== '.mov') {
    throw new AppError('generation.subjectVideoFormat')
  }
  const info = await probeMedia(path)
  if (!info.duration) throw new AppError('generation.videoDurationReadFailed')
  if (info.duration < 3) {
    throw new AppError('generation.subjectVideoTooShort')
  }
  if (info.duration > 15.5) {
    throw new AppError('generation.subjectVideoTooLong')
  }
  if (!info.width || !info.height) {
    throw new AppError('generation.videoSizeReadFailed')
  }
  if (info.width < 300 || info.height < 300) {
    throw new AppError('generation.subjectVideoTooSmall')
  }
  if (info.width > 6000 || info.height > 6000) {
    throw new AppError('generation.subjectVideoTooLarge')
  }
  if (info.width * info.height > 3840 * 2160) {
    throw new AppError('generation.subjectVideoAreaTooLarge')
  }
  if (info.fps && (info.fps < 24 || info.fps > 60)) {
    throw new AppError('generation.subjectVideoFpsUnsupported')
  }
}

/**
 * 校验请求并把生成任务加入队列。
 * 普通生成与 Agent 提案提交共用这一入口。
 */
export async function startGeneration(
  projectRoot: string,
  request: GenerateRequest,
  options?: { capture?: RequestCaptureSink }
): Promise<{ runId: string }> {
  const slash = request.modelKey.indexOf('/')
  if (slash <= 0) throw new AppError('generation.modelKeyInvalid')
  const providerId = request.modelKey.slice(0, slash)
  const modelId = request.modelKey.slice(slash + 1)

  const provider = await resolveProvider(providerId)
  if (!provider) throw new AppError('generation.providerNotFound')

  const model = provider.models.find((item) => item.id === modelId)
  if (!model) throw new AppError('generation.modelMissing')

  const isImage =
    model.capability === 'image.t2i' || model.capability === 'image.i2i'
  const isVideo = model.capability === 'video.t2v'
  const isAudio =
    model.capability === 'audio.tts' ||
    model.capability === 'audio.music' ||
    model.capability === 'audio.scene'
  const isMusic = model.capability === 'audio.music'
  const isText = model.capability === 'text.chat'
  const isModel3d = model.capability === 'model3d.generate'
  const adapter =
    model.adapter ??
    (/^agnes-video/i.test(model.remoteModel)
      ? 'agnes-video'
      : isModel3d
        ? 'volcengine-3d'
        : isVideo
          ? 'volcengine-video'
          : 'openai-compat')

  if (provider.authRequired !== false && !provider.apiKey) {
    throw new AppError('generation.providerApiKeyMissing')
  }

  if (!isImage && !isVideo && !isAudio && !isText && !isModel3d) {
    throw new AppError('generation.capabilityUnsupported')
  }
  if (
    !request.prompt.trim() &&
    (request.refs?.length ?? 0) === 0 &&
    !request.video &&
    !request.retexture
  ) {
    throw new AppError('generation.promptEmpty')
  }

  const runId = randomUUID()
  const kind = isModel3d
    ? 'model'
    : isAudio
      ? 'audio'
      : isVideo
        ? 'video'
        : isText
          ? 'text'
          : 'image'

  const job: QueueJob = {
    id: runId,
    nodeId: request.nodeId,
    ...(options?.capture ? { capture: options.capture } : {}),
    run: async (signal, onProgress) => {
      const requestRefs = request.refs ?? []
      let refs = await loadRefs(projectRoot, requestRefs)
      if (requestRefs.length > 0 && refs.length === 0) {
        throw new AppError('generation.referencesInvalid')
      }
      let video = await loadVideo(projectRoot, request.video)

      const imageRefs = refs.filter((ref) => ref.media === 'image')
      const audioRefs = refs.filter((ref) => ref.media === 'audio')
      const hasKeyframe = refs.some(
        (ref) => ref.role === 'firstFrame' || ref.role === 'lastFrame'
      )
      const firstFrameCount = imageRefs.filter(
        (ref) => ref.role === 'firstFrame'
      ).length
      const lastFrameCount = imageRefs.filter(
        (ref) => ref.role === 'lastFrame'
      ).length

      const refError = referenceInputError({
        isVideo,
        model,
        imageCount: imageRefs.length,
        audioCount: audioRefs.length,
        hasSourceVideo: Boolean(video),
        hasVideoOperation: Boolean(request.videoOptions?.operation),
        hasMask: Boolean(request.mask),
        hasKeyframe,
        firstFrameCount,
        lastFrameCount
      })
      if (refError) throw new Error(refError)
      const hasSubject = refs.some((ref) => ref.role === 'subject')
      const hasStyle = refs.some((ref) => ref.role === 'style')
      const palettePrompt = request.palette
        ? buildPalettePrompt(request.prompt, request.palette)
        : request.prompt
      const effectivePrompt = [
        palettePrompt,
        hasSubject ? '保持参考图中的主体一致。' : '',
        !request.palette && hasStyle ? '参考参考图的风格、色调和材质。' : ''
      ]
        .filter(Boolean)
        .join('\n')

      const built = buildGenerationPlan({
        model,
        prompt: effectivePrompt,
        params: normalizeParamKeys(model, request.params),
        refs: {
          imageCount: imageRefs.length,
          hasFirstFrame: firstFrameCount > 0,
          hasLastFrame: lastFrameCount > 0,
          hasSourceVideo: Boolean(video),
          videoOperation: request.videoOptions?.operation
        }
      })
      for (const warning of built.warnings) {
        console.warn(`[generation/output] ${warning.code}: ${warning.message}`)
      }
      const plan = built.plan
      const resolvedPrompt = built.prompt
      const resolvedParams = built.params

      const runtime = {
        baseUrl: provider.baseUrl,
        apiKey: provider.apiKey,
        secretKey: provider.secretKey,
        headers: provider.headers
      }
      const context = { signal, onProgress }
      /** 本次任务持有引用的云端输入；重试时只登记一次 */
      let retainedKey: string | undefined

      const generate = async (): Promise<ProviderOutput[]> => {
        const subjectMarks = request.videoOptions?.subjectMarks ?? []
        const subjectRefs = subjectMarks.flatMap((mark) => {
          const loaded: LoadedRef[] = []
          if (mark.imageDataUrl.startsWith('data:')) {
            loaded.push(
              toLoadedRef({
                dataUrl: mark.imageDataUrl,
                mime: 'image/jpeg',
                role: 'subject',
                media: 'image'
              })
            )
          }
          if (mark.replaceImageDataUrl?.startsWith('data:')) {
            loaded.push(
              toLoadedRef({
                dataUrl: mark.replaceImageDataUrl,
                mime: 'image/jpeg',
                role: 'reference',
                media: 'image'
              })
            )
          }
          return loaded
        })
        if (subjectRefs.length > 0) {
          refs = [...refs, ...subjectRefs]
        }
        if (video && request.videoOptions?.operation?.startsWith('subject-')) {
          context.onProgress(1, '检查视频规格')
          await validateSubjectVideo(video.absolutePath)
          context.onProgress(2, '上传源视频到云端存储')
          const uploaded = await uploadToCloudStorage(
            video.absolutePath,
            video.mime,
            (percent) =>
              context.onProgress(
                2 + percent * 8,
                `上传源视频 ${Math.round(percent * 100)}%`
              )
          )
          if (!retainedKey) {
            retainedKey = uploaded.key
            retainCloudUpload(uploaded.key)
          }
          video = { ...video, url: uploaded.url }
        }
        // Seed Audio 1.5 的视频参考/翻配只接受公网 URL
        if (
          adapter === 'ark-audio' &&
          video &&
          video.absolutePath &&
          !video.url
        ) {
          context.onProgress(2, '上传源视频到云端存储')
          const uploaded = await uploadToCloudStorage(
            video.absolutePath,
            video.mime,
            (percent) =>
              context.onProgress(
                2 + percent * 8,
                `上传源视频 ${Math.round(percent * 100)}%`
              )
          )
          if (!retainedKey) {
            retainedKey = uploaded.key
            retainCloudUpload(uploaded.key)
          }
          video = { ...video, url: uploaded.url }
        }
        if (adapter.startsWith('local:')) {
          return generateWithLocalAdapter(
            model,
            runtime,
            resolvedPrompt,
            resolvedParams,
            refs,
            context,
            video,
            request.videoOptions,
            request.mask
          )
        }
        if (isVideo) {
          if (
            video &&
            adapter !== 'http-template' &&
            adapter !== 'volcengine-video' &&
            adapter !== 'agnes-video' &&
            adapter !== 'kling-video'
          ) {
            throw new AppError('generation.videoInputUnsupported')
          }
          if (adapter === 'agnes-video') {
            return generateVideoAgnes(
              model,
              runtime,
              resolvedPrompt,
              resolvedParams,
              refs,
              context,
              video
            )
          }
          if (adapter === 'pixverse-video') {
            return generateVideoPixVerse(
              model,
              runtime,
              resolvedPrompt,
              resolvedParams,
              refs,
              context
            )
          }
          if (adapter === 'sora-video') {
            return generateVideoSora(
              model,
              runtime,
              resolvedPrompt,
              resolvedParams,
              refs,
              context
            )
          }
          if (adapter === 'veo-video') {
            return generateVideoVeo(
              model,
              runtime,
              resolvedPrompt,
              resolvedParams,
              refs,
              context
            )
          }
          if (adapter === 'gemini-omni') {
            return generateVideoGeminiOmni(
              model,
              runtime,
              resolvedPrompt,
              resolvedParams,
              refs,
              context
            )
          }
          if (adapter === 'grok-video') {
            return generateVideoGrok(
              model,
              runtime,
              resolvedPrompt,
              resolvedParams,
              refs,
              context
            )
          }
          if (adapter === 'flux-video') {
            return generateVideoFlux(
              model,
              runtime,
              resolvedPrompt,
              resolvedParams,
              refs,
              context
            )
          }
          if (adapter === 'http-template') {
            return generateVideoHttpTemplate(
              model,
              runtime,
              resolvedPrompt,
              resolvedParams,
              refs,
              video,
              request.videoOptions,
              context,
              request.mask,
              { uuid: runId }
            )
          }
          if (adapter === 'minimax-video' || adapter === 'minimax-legacy') {
            return generateVideoMinimax(
              model,
              runtime,
              resolvedPrompt,
              resolvedParams,
              refs,
              context,
              adapter === 'minimax-legacy'
            )
          }
          if (adapter === 'kling-video') {
            return generateVideoKling(
              model,
              runtime,
              resolvedPrompt,
              resolvedParams,
              refs,
              context,
              video,
              request.videoOptions
            )
          }
          return generateVideoArk(
            model,
            runtime,
            resolvedPrompt,
            resolvedParams,
            refs,
            context,
            video,
            request.videoOptions
          )
        }

        if (isModel3d) {
          if (request.retexture) {
            const modelPath = resolve(projectRoot, request.retexture.path)
            if (adapter === 'tripo-3d') {
              return retextureTripo3d(
                model,
                runtime,
                resolvedPrompt,
                resolvedParams,
                modelPath,
                context
              )
            }
            if (adapter === 'meshy-3d') {
              return retextureMeshy3d(
                model,
                runtime,
                resolvedPrompt,
                resolvedParams,
                modelPath,
                context
              )
            }
            throw new AppError('generation.capabilityUnsupported')
          }
          if (adapter === 'tripo-3d') {
            return generateTripo3d(
              model,
              runtime,
              resolvedPrompt,
              resolvedParams,
              refs,
              context
            )
          }
          if (adapter === 'meshy-3d') {
            return generateMeshy3d(
              model,
              runtime,
              resolvedPrompt,
              resolvedParams,
              refs,
              context
            )
          }
          if (adapter === 'http-template') {
            return generateVideoHttpTemplate(
              model,
              runtime,
              resolvedPrompt,
              resolvedParams,
              refs,
              undefined,
              undefined,
              context,
              undefined,
              { uuid: runId, defaultMime: 'model/gltf-binary' }
            )
          }
          return generate3dArk(
            model,
            runtime,
            resolvedPrompt,
            resolvedParams,
            refs,
            context
          )
        }

        if (isAudio) {
          if (adapter === 'http-template') {
            return generateVideoHttpTemplate(
              model,
              runtime,
              resolvedPrompt,
              resolvedParams,
              refs,
              video,
              undefined,
              context,
              undefined,
              { uuid: runId, defaultMime: 'audio/mpeg' }
            )
          }
          if (adapter === 'ark-audio') {
            return generateAudioArk(
              model,
              runtime,
              resolvedPrompt,
              resolvedParams,
              refs,
              context,
              video
            )
          }
          if (adapter === 'volcengine-tts') {
            return generateSpeechSeedTts(
              model,
              runtime,
              resolvedPrompt,
              resolvedParams,
              context
            )
          }
          if (adapter === 'volcengine-music') {
            return generateMusicVolcengine(
              model,
              runtime,
              resolvedPrompt,
              resolvedParams,
              context
            )
          }
          if (adapter === 'elevenlabs') {
            return generateAudioElevenLabs(
              model,
              runtime,
              resolvedPrompt,
              resolvedParams,
              refs,
              context,
              video
            )
          }
          if (adapter === 'gemini-tts') {
            return generateSpeechGemini(
              model,
              runtime,
              resolvedPrompt,
              resolvedParams,
              context
            )
          }
          if (adapter === 'lyria') {
            return generateMusicLyria(
              model,
              runtime,
              resolvedPrompt,
              resolvedParams,
              context
            )
          }
          if (adapter === 'cartesia') {
            return generateSpeechCartesia(
              model,
              runtime,
              resolvedPrompt,
              resolvedParams,
              context
            )
          }
          if (adapter === 'fish-audio') {
            return generateSpeechFish(
              model,
              runtime,
              resolvedPrompt,
              resolvedParams,
              context
            )
          }
          if (adapter === 'stability-audio') {
            return generateMusicStability(
              model,
              runtime,
              resolvedPrompt,
              resolvedParams,
              context
            )
          }
          if (adapter === 'suno-experimental') {
            return generateMusicSuno(
              model,
              runtime,
              resolvedPrompt,
              resolvedParams,
              context
            )
          }
          return isMusic
            ? generateMusic(
                model,
                runtime,
                resolvedPrompt,
                resolvedParams,
                context
              )
            : generateSpeech(
                model,
                runtime,
                resolvedPrompt,
                resolvedParams,
                context
              )
        }

        if (isText) {
          return generateText(
            model,
            runtime,
            resolvedPrompt,
            resolvedParams,
            refs,
            context
          )
        }

        if (adapter === 'http-template') {
          return generateVideoHttpTemplate(
            model,
            runtime,
            resolvedPrompt,
            resolvedParams,
            refs,
            undefined,
            undefined,
            context,
            request.mask,
            { uuid: runId, defaultMime: 'image/png' }
          )
        }

        if (adapter === 'kling-image') {
          return generateImageKling(
            model,
            runtime,
            resolvedPrompt,
            resolvedParams,
            refs,
            context
          )
        }

        if (adapter === 'gemini-image') {
          return generateImageGemini(
            model,
            runtime,
            resolvedPrompt,
            resolvedParams,
            refs,
            context
          )
        }

        if (adapter === 'grok-image') {
          return generateImageGrok(
            model,
            runtime,
            resolvedPrompt,
            resolvedParams,
            refs,
            context
          )
        }

        if (adapter === 'recraft-image') {
          return generateImageRecraft(
            model,
            runtime,
            resolvedPrompt,
            resolvedParams,
            context
          )
        }

        if (adapter === 'flux-image') {
          return generateImageFlux(
            model,
            runtime,
            resolvedPrompt,
            resolvedParams,
            refs,
            context
          )
        }

        if (adapter === 'firefly-image') {
          return generateImageFirefly(
            model,
            runtime,
            resolvedPrompt,
            resolvedParams,
            context
          )
        }

        return generateImageBatch(
          model,
          runtime,
          resolvedPrompt,
          resolvedParams,
          refs,
          context,
          request.mask
        )
      }

      try {
        const outputs = await withRetry(
          generate,
          signal,
          (attempt, delay, error) => {
            const reason =
              error instanceof Error ? error.message : String(error)
            onProgress(
              0,
              `第 ${attempt} 次重试（${Math.round(delay / 1000)}s 后）：${reason}`
            )
          }
        )

        const assets: GeneratedAsset[] = []
        const videoSize = isVideo
          ? VIDEO_SIZE[String(plan.effective.ratio ?? '16:9')]
          : undefined

        for (const output of outputs) {
          let data = output.data

          if (
            isVideo &&
            request.videoOptions &&
            video?.absolutePath &&
            model.template?.videoResult === 'segment' &&
            output.data.length > 0 &&
            output.mime.startsWith('video/')
          ) {
            onProgress(96, '拼接视频片段')
            data = await applyVideoSegmentResult(
              video.absolutePath,
              output.data,
              request.videoOptions,
              signal
            )
          }

          const asset = await ingestAsset({
            projectPath: projectRoot,
            data,
            kind,
            mime: output.mime,
            model: model.name,
            text: output.text,
            width: videoSize?.[0],
            height: videoSize?.[1],
            layer: output.layer,
            textRecognition: output.textRecognition,
            filename: output.filename
          })
          assets.push(request.op ? { ...asset, op: request.op } : asset)
        }

        return assets
      } finally {
        if (retainedKey) await releaseCloudUpload(retainedKey)
      }
    }
  }

  generationQueue.enqueue(job)
  return { runId }
}
