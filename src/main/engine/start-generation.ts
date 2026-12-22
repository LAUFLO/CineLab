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
import type { ProviderOutput } from '../providers/openai-compat'
import { resolveAdapterHandler } from '../providers/adapter-registry'
import { withRetry } from '../providers/retry'
import { runWithRequestPolicy } from '../providers/request-policy'
import { adapterAcceptsSourceVideo } from '@shared/adapter-registry'
import { inferAdapterForModel } from '@shared/adapter-inference'
export { generateImageBatch, imageBatchCount } from '../providers/image-batch'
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
  const isText = model.capability === 'text.chat'
  const isModel3d = model.capability === 'model3d.generate'
  const adapter =
    model.adapter ??
    inferAdapterForModel({
      remoteModel: model.remoteModel,
      capability: model.capability
    })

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
        videoCount: video ? 1 : 0,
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

      const runtimePolicy = model.runtime ?? provider.runtime
      const runtime = {
        baseUrl: provider.baseUrl,
        apiKey: provider.apiKey,
        secretKey: provider.secretKey,
        headers: {
          ...(provider.headers ?? {}),
          ...(model.headers ?? {})
        },
        ...(provider.auth ? { auth: provider.auth } : {}),
        ...(provider.secrets ? { secrets: provider.secrets } : {}),
        ...(runtimePolicy ? { runtime: runtimePolicy } : {})
      }
      const context = {
        signal,
        onProgress,
        ...(runtimePolicy ? { runtime: runtimePolicy } : {})
      }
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
        if (isVideo && video && !adapterAcceptsSourceVideo(adapter)) {
          throw new AppError('generation.videoInputUnsupported')
        }
        if (
          isModel3d &&
          request.retexture &&
          adapter !== 'tripo-3d' &&
          adapter !== 'meshy-3d'
        ) {
          throw new AppError('generation.capabilityUnsupported')
        }
        const handler = resolveAdapterHandler(adapter)
        if (!handler) throw new AppError('generation.adapterUnsupported')
        return handler({
          model,
          runtime,
          prompt: resolvedPrompt,
          params: resolvedParams,
          refs,
          video,
          videoOptions: request.videoOptions,
          mask: request.mask,
          context,
          runId,
          capability: model.capability,
          ...(isModel3d && request.retexture
            ? { retexturePath: resolve(projectRoot, request.retexture.path) }
            : {})
        })
      }

      try {
        const baseDelays = runtimePolicy?.retryDelaysMs ?? [3000, 9000]
        const retryDelays =
          runtimePolicy?.maxRetries === undefined
            ? baseDelays
            : Array.from(
                { length: runtimePolicy.maxRetries },
                (_, index) => baseDelays[Math.min(index, baseDelays.length - 1)] ?? 3000
              )
        const outputs = await withRetry(
          () => runWithRequestPolicy(runtimePolicy, generate),
          signal,
          (attempt, delay, error) => {
            const reason =
              error instanceof Error ? error.message : String(error)
            onProgress(
              0,
              `第 ${attempt} 次重试（${Math.round(delay / 1000)}s 后）：${reason}`
            )
          },
          retryDelays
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
