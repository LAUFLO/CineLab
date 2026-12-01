import { AppError } from '@shared/errors'
import type { SubjectCropRequest, SubjectCropResult } from '@shared/media'
import { probeMedia, runFfmpegBuffer } from './ffmpeg'
import { resolveMediaPath } from './paths'

/**
 * 从视频指定时间点截帧并按原视频像素坐标裁剪，返回 JPEG data URL。
 * 不落素材库，专供主体编辑对话框使用。
 */
export async function subjectCrop(
  projectRoot: string,
  request: SubjectCropRequest
): Promise<SubjectCropResult> {
  const input = await resolveMediaPath(projectRoot, request.path, request.scope)
  const probe = await probeMedia(input)
  if (!probe.width || !probe.height)
    throw new AppError('media.videoSizeReadFailed', undefined, '无法读取视频尺寸')

  const duration = probe.duration ?? request.time
  const time = Math.max(
    0,
    Math.min(request.time, Math.max(0, duration - 0.05))
  )
  const x = Math.max(0, Math.min(probe.width - 2, Math.round(request.rect.x)))
  const y = Math.max(0, Math.min(probe.height - 2, Math.round(request.rect.y)))
  const width = Math.max(
    2,
    Math.min(probe.width - x, Math.round(request.rect.width))
  )
  const height = Math.max(
    2,
    Math.min(probe.height - y, Math.round(request.rect.height))
  )

  const data = await runFfmpegBuffer([
    '-y',
    '-ss',
    time.toFixed(3),
    '-i',
    input,
    '-frames:v',
    '1',
    '-vf',
    `crop=${width}:${height}:${x}:${y}`,
    '-f',
    'image2pipe',
    '-vcodec',
    'mjpeg',
    '-q:v',
    '2',
    '-'
  ])

  if (data.length === 0)
    throw new AppError('media.frameCaptureFailed', undefined, '无法截取当前帧')

  return {
    dataUrl: `data:image/jpeg;base64,${data.toString('base64')}`,
    time,
    width,
    height
  }
}
