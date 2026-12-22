import { nativeImage, type NativeImage } from 'electron'
import { probeMedia } from '../media/ffmpeg'
import { maybeEnqueueUpload } from '../team/asset-sync'
import { inlineGltfResources } from './gltf-package'
import { createHash, randomUUID } from 'node:crypto'
import { createReadStream, promises as fs } from 'node:fs'
import { basename, dirname, extname, join } from 'node:path'
import { AppError } from '@shared/errors'
import type {
  AssetLayer,
  GeneratedAsset,
  OutputKind,
  TextRecognition
} from '@shared/generation'

const EXT_BY_MIME: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  'audio/mpeg': 'mp3',
  'audio/mp3': 'mp3',
  'audio/mp4': 'm4a',
  'audio/x-m4a': 'm4a',
  'audio/wav': 'wav',
  'audio/x-wav': 'wav',
  'audio/wave': 'wav',
  'audio/ogg': 'ogg',
  'model/gltf-binary': 'glb',
  'application/gltf-binary': 'glb',
  'model/gltf+json': 'gltf',
  'model/obj': 'obj',
  'model/usd': 'usd',
  'model/usdz': 'usdz',
  'model/fbx': 'fbx',
  'model/stl': 'stl'
}

const KIND_BY_EXT: Record<string, 'image' | 'video' | 'audio' | 'model'> = {
  '.png': 'image',
  '.jpg': 'image',
  '.jpeg': 'image',
  '.webp': 'image',
  '.gif': 'image',
  '.bmp': 'image',
  '.mp4': 'video',
  '.webm': 'video',
  '.mov': 'video',
  '.mkv': 'video',
  '.mp3': 'audio',
  '.wav': 'audio',
  '.m4a': 'audio',
  '.ogg': 'audio',
  '.flac': 'audio',
  '.glb': 'model',
  '.gltf': 'model',
  '.obj': 'model',
  '.fbx': 'model',
  '.stl': 'model',
  '.usdz': 'model',
  '.usd': 'model'
}

const FOLDER_BY_KIND: Record<'image' | 'video' | 'audio' | 'model', string> = {
  image: 'img',
  video: 'vid',
  audio: 'aud',
  model: 'model'
}

function extFromMime(mime: string, fallback: string): string {
  return EXT_BY_MIME[mime.toLowerCase()] ?? fallback
}

function hashBuffer(data: Buffer): string {
  return createHash('sha256').update(data).digest('hex').slice(0, 32)
}

function hashFile(path: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = createHash('sha256')
    const stream = createReadStream(path)
    stream.on('data', (chunk) => hash.update(chunk))
    stream.on('end', () => resolve(hash.digest('hex').slice(0, 32)))
    stream.on('error', reject)
  })
}

async function fileExists(path: string): Promise<boolean> {
  return fs
    .access(path)
    .then(() => true)
    .catch(() => false)
}

export interface IngestInput {
  projectPath: string
  data: Buffer
  kind: OutputKind
  mime: string
  model: string
  text?: string
  width?: number
  height?: number
  layer?: AssetLayer
  textRecognition?: TextRecognition
  /** 产物文件名（含扩展名）；模型产物优先用其扩展名落盘 */
  filename?: string
}

export async function ingestAsset(input: IngestInput): Promise<GeneratedAsset> {
  const hash = hashBuffer(input.data)
  const ext =
    input.kind === 'image'
      ? extFromMime(input.mime, 'png')
      : input.kind === 'video'
        ? extFromMime(input.mime, 'mp4')
        : input.kind === 'audio'
          ? extFromMime(input.mime, 'mp3')
          : input.kind === 'model'
            ? (input.filename
                ? extname(input.filename).slice(1).toLowerCase() ||
                  extFromMime(input.mime, 'glb')
                : extFromMime(input.mime, 'glb'))
            : 'txt'

  const folder =
    input.kind === 'image'
      ? 'img'
      : input.kind === 'video'
        ? 'vid'
        : input.kind === 'audio'
          ? 'aud'
          : input.kind === 'model'
            ? 'model'
            : 'txt'
  const relativePath = `assets/${folder}/${hash}.${ext}`
  const absolutePath = join(input.projectPath, relativePath)

  if (!(await fileExists(absolutePath))) {
    await fs.mkdir(dirname(absolutePath), { recursive: true })
    await fs.writeFile(absolutePath, input.data)
  }

  let width = input.width
  let height = input.height
  let duration: number | undefined
  let fps: number | undefined
  let hasAudio: boolean | undefined
  let thumbPath: string | undefined

  if (input.kind === 'image') {
    try {
      const size = nativeImage.createFromBuffer(input.data).getSize()
      if (size.width > 0 && size.height > 0) {
        width = size.width
        height = size.height
      }
    } catch {
      // 尺寸读取失败时保留调用方传入值
    }

    thumbPath = await writeThumbnail(input.projectPath, hash, input.data)
  }

  if (input.kind === 'video' || input.kind === 'audio') {
    try {
      const probe = await probeMedia(absolutePath)
      if (input.kind === 'video') {
        width = probe.width ?? width
        height = probe.height ?? height
      }
      duration = probe.duration
      fps = probe.fps
      hasAudio = probe.hasAudio
    } catch (error) {
      console.warn('[assets] video probe failed', error)
    }
  }
  void maybeEnqueueUpload(input.projectPath, relativePath)
  if (thumbPath) void maybeEnqueueUpload(input.projectPath, thumbPath)
  return {
    id: randomUUID(),
    path: relativePath,
    kind: input.kind,
    createdAt: new Date().toISOString(),
    model: input.model,
    text: input.text,
    width,
    height,
    duration,
    fps,
    hasAudio,
    ...(thumbPath ? { thumbPath } : {}),
    ...(input.layer ? { layer: input.layer } : {}),
    ...(input.textRecognition
      ? { textRecognition: input.textRecognition }
      : {})
  }
}

export interface IngestFileInput {
  projectPath: string
  sourcePath: string
  model: string
}

/** 按文件路径入库，避免视频等大文件先读成 Buffer。 */
export async function ingestAssetFile(
  input: IngestFileInput
): Promise<GeneratedAsset> {
  const ext = extname(input.sourcePath).toLowerCase()
  if (ext === '.gltf') {
    try {
      const packaged = await inlineGltfResources(input.sourcePath)
      return await ingestAsset({
        projectPath: input.projectPath,
        data: packaged.data,
        kind: 'model',
        mime: 'model/gltf+json',
        model: input.model,
        filename: input.sourcePath
      })
    } catch {
      // 解析失败时按原文件入库
    }
  }
  const kind = KIND_BY_EXT[ext]
  const folder = kind ? FOLDER_BY_KIND[kind] : undefined
  if (!kind || !folder) throw new AppError('library.unsupportedAssetKind')

  const hash = await hashFile(input.sourcePath)
  const relativePath = `assets/${folder}/${hash}${ext}`
  const absolutePath = join(input.projectPath, relativePath)

  if (!(await fileExists(absolutePath))) {
    await fs.mkdir(dirname(absolutePath), { recursive: true })
    await fs.copyFile(input.sourcePath, absolutePath)
  }

  let width: number | undefined
  let height: number | undefined
  let duration: number | undefined
  let fps: number | undefined
  let hasAudio: boolean | undefined
  let thumbPath: string | undefined

  if (kind === 'image') {
    try {
      const image = nativeImage.createFromPath(absolutePath)
      const size = image.getSize()
      if (size.width > 0 && size.height > 0) {
        width = size.width
        height = size.height
      }
      thumbPath = await writeThumbnailImage(input.projectPath, hash, image)
    } catch (error) {
      console.warn('[assets] image probe failed', error)
    }
  } else if (kind !== 'model') {
    try {
      const probe = await probeMedia(absolutePath)
      if (kind === 'video') {
        width = probe.width
        height = probe.height
      }
      duration = probe.duration
      fps = probe.fps
      hasAudio = probe.hasAudio
    } catch (error) {
      console.warn('[assets] media probe failed', error)
    }
  }

  void maybeEnqueueUpload(input.projectPath, relativePath)
  if (thumbPath) void maybeEnqueueUpload(input.projectPath, thumbPath)
  return {
    id: randomUUID(),
    path: relativePath,
    kind,
    createdAt: new Date().toISOString(),
    model: input.model,
    width,
    height,
    duration,
    fps,
    hasAudio,
    ...(thumbPath ? { thumbPath } : {})
  }
}

/** 保存 3D 模型产物缩略图（assets/thumb/<hash>.png）；模型路径非法或图片为空时返回空串。 */
export async function saveModelThumbnail(
  projectPath: string,
  modelPath: string,
  png: Buffer
): Promise<string> {
  const base = basename(modelPath, extname(modelPath))
  if (!/^[a-z0-9_-]{6,80}$/i.test(base)) return ''
  try {
    const image = nativeImage.createFromBuffer(png)
    if (image.isEmpty()) return ''
    return (await writeThumbnailImage(projectPath, base, image)) ?? ''
  } catch {
    return ''
  }
}

async function writeThumbnail(
  projectPath: string,
  hash: string,
  data: Buffer
): Promise<string | undefined> {
  return writeThumbnailImage(
    projectPath,
    hash,
    nativeImage.createFromBuffer(data)
  )
}

async function writeThumbnailImage(
  projectPath: string,
  hash: string,
  image: NativeImage
): Promise<string | undefined> {
  try {
    if (image.isEmpty()) return undefined

    const size = image.getSize()
    const width = Math.min(320, size.width)
    if (!(width > 0)) return undefined
    const thumb = image.resize({ width, quality: 'good' })
    const relativePath = `assets/thumb/${hash}.png`
    const thumbPath = join(projectPath, relativePath)

    if (!(await fileExists(thumbPath))) {
      await fs.mkdir(dirname(thumbPath), { recursive: true })
      await fs.writeFile(thumbPath, thumb.toPNG())
    }
    return relativePath
  } catch (error) {
    console.warn('[assets] thumbnail failed', error)
    return undefined
  }
}

