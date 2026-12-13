import { handle } from './handle'
import { AppError } from '@shared/errors'

import { promises as fs } from 'node:fs'
import { extname } from 'node:path'
import type {
  AudioPeaksRequest,
  AudioSpeedRequest,
  AudioTrimRequest,
  CropImageRectRequest,
  CropImageRequest,
  CropVideoRequest,
  DepthCaptureRequest,
  ExtractFrameRequest,
  GridSplitRequest,
  RemoveSubtitlesRequest,
  SaveCompositeRequest,
  SplitAvRequest,
  StemTaskRequest,
  StitchRequest,
  SubjectCandidatesRequest,
  SubjectCropRequest,
  TrimVideoRequest,
  VisionTaskRequest
} from '@shared/media'
import { ingestAsset } from '../assets/ingest'
import { probeMedia } from '../media/ffmpeg'
import { computeAudioPeaks } from '../media/audio-peaks'
import { changeAudioSpeed, trimAudio } from '../media/audio'
import { importSound, listSounds } from '../media/sound-library'
import { captureDepth } from '../media/depth'
import { cancelDepthTask, startDepthTask } from '../media/depth-tasks'
import { extractFrame } from '../media/frames'
import { splitGrid } from '../media/grid'
import { stitchGrid } from '../media/stitch'
import { cropImage, cropImageRect } from '../media/image'
import { resolveInside, resolveMediaPath } from '../media/paths'
import { cropVideo, removeSubtitles, splitAv, trimVideo } from '../media/video'
import { cancelStemTask, startStemTask } from '../media/stem-tasks'
import { detectSubtitleRect } from '../media/subtitle-detect'
import { mediaThumbnail } from '../media/thumbnail'
import { remoteAssetInput } from '../team/asset-sync'
import { ensureProxy } from '../media/proxy'
import { cancelVisionTask, startVisionTask } from '../media/vision-tasks'
import { subjectCandidates } from '../media/vision'
import { subjectCrop } from '../media/subject-crop'
import { getCurrentProjectRoot } from '../project/manager'
import { getLibraryRoot } from '../library/config'

function requireProjectRoot(): string {
  const root = getCurrentProjectRoot()
  if (!root) throw new AppError('project.notOpen')
  return root
}

async function mediaExists(
  path: string,
  scope?: 'project' | 'global'
): Promise<boolean> {
  try {
    if (scope === 'global') {
      const root = await getLibraryRoot()
      await fs.access(resolveInside(root, path))
      return true
    }

    const projectRoot = getCurrentProjectRoot()
    if (scope === 'project' || projectRoot) {
      if (!projectRoot) return false
      try {
        await fs.access(resolveInside(projectRoot, path))
        return true
      } catch {
        if (scope === 'project') return false
      }
    }

    const libraryRoot = await getLibraryRoot()
    await fs.access(resolveInside(libraryRoot, path))
    return true
  } catch {
    return false
  }
}

export function registerMediaIpc(): void {
  handle(
    'media:subject-candidates',
    (_event, request: SubjectCandidatesRequest) =>
      subjectCandidates(requireProjectRoot(), request)
  )
  handle('media:subject-crop', (_event, request: SubjectCropRequest) =>
    subjectCrop(requireProjectRoot(), request)
  )

  handle(
    'media:save-composite',
    async (_event, input: SaveCompositeRequest) =>
      ingestAsset({
        projectPath: requireProjectRoot(),
        data: Buffer.from(input.data),
        kind: 'image',
        mime: 'image/png',
        model: input.model ?? '图层合成'
      })
  )

  handle(
    'media:capture-depth',
    async (_event, input: DepthCaptureRequest) => {
      return captureDepth(requireProjectRoot(), input)
    }
  )

  handle(
    'media:depth-capture-start',
    async (_event, input: DepthCaptureRequest) => {
      return startDepthTask(requireProjectRoot(), input)
    }
  )

  handle(
    'media:depth-capture-cancel',
    async (_event, taskId: string) => {
      cancelDepthTask(taskId)
    }
  )

  handle(
    'media:split-grid',
    async (_event, input: GridSplitRequest) => {
      return { assets: await splitGrid(requireProjectRoot(), input) }
    }
  )

  handle('media:stitch', async (_event, input: StitchRequest) => {
    return { asset: await stitchGrid(requireProjectRoot(), input) }
  })

  handle(
    'media:extract-frame',
    async (_event, input: ExtractFrameRequest) => {
      return extractFrame(requireProjectRoot(), input)
    }
  )

  handle('media:split-av', async (_event, input: SplitAvRequest) => {
    return splitAv(requireProjectRoot(), input)
  })

  handle('media:stem-start', async (_event, input: StemTaskRequest) =>
    startStemTask(requireProjectRoot(), input)
  )

  handle('media:stem-cancel', (_event, taskId: string) => {
    cancelStemTask(taskId)
  })

  handle(
    'media:crop-video',
    async (_event, input: CropVideoRequest) => {
      return { asset: await cropVideo(requireProjectRoot(), input) }
    }
  )

  handle('media:probe', async (_event, path: string) => {
    return probeMedia(await resolveMediaPath(requireProjectRoot(), path))
  })

  handle(
    'media:exists',
    async (_event, path: string, scope?: 'project' | 'global') => {
      return mediaExists(path, scope)
    }
  )

  handle(
    'media:exists-many',
    async (
      _event,
      entries: { path: string; scope: 'project' | 'global' }[]
    ) => {
      return Promise.all(
        entries.map((entry) => mediaExists(entry.path, entry.scope))
      )
    }
  )

  handle(
    'media:thumbnail',
    async (
      _event,
      path: string,
      atSeconds?: number,
      kind?: 'video' | 'audio'
    ) => {
      const root = requireProjectRoot()
      const first = await mediaThumbnail(root, path, atSeconds, kind)
      if (first || kind !== 'video') return first
      // 本地无文件（远程视频不预取到本地）时直读服务器地址抽帧
      const remote = await remoteAssetInput(path).catch(() => null)
      if (!remote) return null
      return mediaThumbnail(root, path, atSeconds, kind, remote)
    }
  )

  handle(
    'media:read-image-data-url',
    async (_event, path: string, scope?: 'project' | 'global') => {
      const absolute = await resolveMediaPath(requireProjectRoot(), path, scope)
      const mime =
        {
          '.png': 'image/png',
          '.jpg': 'image/jpeg',
          '.jpeg': 'image/jpeg',
          '.webp': 'image/webp',
          '.gif': 'image/gif',
          '.bmp': 'image/bmp'
        }[extname(absolute).toLowerCase()] ?? ''
      if (!mime) throw new AppError('common.unsupportedImageFormat')
      const stats = await fs.stat(absolute)
      if (stats.size > 20 * 1024 * 1024) {
        throw new AppError('common.imageTooLarge', { max: 20 })
      }
      const data = await fs.readFile(absolute)
      return { dataUrl: `data:${mime};base64,${data.toString('base64')}` }
    }
  )

  handle('media:proxy', async (_event, path: string) => {
    return ensureProxy(requireProjectRoot(), path)
  })

  handle(
    'media:audio-peaks',
    async (_event, input: AudioPeaksRequest) => {
      return computeAudioPeaks(requireProjectRoot(), input)
    }
  )

  handle('media:list-sounds', async () => {
    return listSounds()
  })

  handle('media:import-sound', async (_event, id: string) => {
    return importSound(requireProjectRoot(), id)
  })

  handle(
    'media:crop-image',
    async (_event, input: CropImageRequest) => {
      return { asset: await cropImage(requireProjectRoot(), input) }
    }
  )

  handle(
    'media:crop-image-rect',
    async (_event, input: CropImageRectRequest) => {
      return { asset: await cropImageRect(requireProjectRoot(), input) }
    }
  )

  handle(
    'media:trim-video',
    async (_event, input: TrimVideoRequest) => {
      return { asset: await trimVideo(requireProjectRoot(), input) }
    }
  )

  handle(
    'media:trim-audio',
    async (_event, input: AudioTrimRequest) => {
      return { asset: await trimAudio(requireProjectRoot(), input) }
    }
  )

  handle(
    'media:audio-speed',
    async (_event, input: AudioSpeedRequest) => {
      return { asset: await changeAudioSpeed(requireProjectRoot(), input) }
    }
  )

  handle(
    'media:remove-subtitles',
    async (_event, input: RemoveSubtitlesRequest) => {
      return { asset: await removeSubtitles(requireProjectRoot(), input) }
    }
  )

  handle(
    'media:detect-subtitle-rect',
    async (_event, path: string, scope?: 'project' | 'global') => {
      const absolute = await resolveMediaPath(requireProjectRoot(), path, scope)
      return detectSubtitleRect(absolute)
    }
  )

  handle('media:vision-start', (_event, input: VisionTaskRequest) =>
    startVisionTask(requireProjectRoot(), input)
  )

  handle('media:vision-cancel', (_event, taskId: string) => {
    cancelVisionTask(taskId)
  })
}
