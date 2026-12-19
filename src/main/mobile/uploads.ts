import { createWriteStream, mkdirSync } from 'node:fs'
import { unlink, copyFile, rm } from 'node:fs/promises'
import { basename, extname, join } from 'node:path'
import { randomUUID } from 'node:crypto'
import type { IncomingMessage } from 'node:http'
import { app } from 'electron'
import { AppError } from '../../shared/errors'
import { ingestAssetFile } from '../assets/ingest'
import { getCurrentProjectRoot } from '../project/manager'
import { log } from '../logger'

export const MAX_UPLOAD_BYTES = 500 * 1024 * 1024

export interface UploadedTempFile {
  path: string
  name: string
  size: number
}

function safeName(name: string): string {
  const base = basename(String(name || 'upload.bin')).replace(/[<>:"/\\|?*\u0000-\u001f]/g, '-')
  const trimmed = base.trim()
  return trimmed.length > 0 ? trimmed.slice(0, 160) : 'upload.bin'
}

function uploadDir(): string {
  return join(app.getPath('userData'), 'mobile', 'uploads')
}

/** 流式落盘，避免 500MB 全量进内存；超限即中止并删除半成品 */
export async function saveRequestToTemp(
  req: IncomingMessage,
  rawName: string
): Promise<UploadedTempFile> {
  const name = safeName(rawName)
  mkdirSync(uploadDir(), { recursive: true })
  const target = join(uploadDir(), `${randomUUID()}-${name}`)
  let size = 0
  const stream = createWriteStream(target)
  try {
    await new Promise<void>((resolve, reject) => {
      req.on('data', (chunk: Buffer) => {
        size += chunk.length
        if (size > MAX_UPLOAD_BYTES) {
          req.destroy()
          reject(new AppError('mobile.uploadTooLarge', { maxMb: 500 }, '上传文件超过 500MB'))
          return
        }
        if (!stream.write(chunk)) req.pause()
      })
      stream.on('drain', () => req.resume())
      req.on('end', () => {
        stream.end(() => resolve())
      })
      req.on('error', (error) => reject(error))
      stream.on('error', (error) => reject(error))
    })
  } catch (error) {
    stream.destroy()
    await unlink(target).catch(() => undefined)
    throw error
  }
  return { path: target, name, size }
}

export async function removeTemp(path: string): Promise<void> {
  await unlink(path).catch(() => undefined)
}

/** 导入到当前项目 assets，返回与桌面 importAssets 相同的结构 */
export async function ingestIntoProject(temp: UploadedTempFile): Promise<{
  asset: Awaited<ReturnType<typeof ingestAssetFile>>
  name: string
}> {
  const projectPath = getCurrentProjectRoot()
  if (!projectPath) {
    await removeTemp(temp.path)
    throw new AppError('project.notOpen')
  }
  try {
    const asset = await ingestAssetFile({
      projectPath,
      sourcePath: temp.path,
      model: '移动端上传'
    })
    return {
      asset,
      name: basename(temp.name, extname(temp.name))
    }
  } finally {
    await removeTemp(temp.path)
  }
}

/** 供其他 pick 流程使用的临时文件（返回绝对路径，主进程可直接读取） */
export async function keepTempForPath(temp: UploadedTempFile): Promise<UploadedTempFile> {
  log.info(`[mobile-upload] temp kept ${temp.path}`)
  return temp
}

/** 保留原始文件名的临时上传（供资产库导入等需要原名称的流程使用） */
export async function saveRequestToNamedTemp(
  req: IncomingMessage,
  rawName: string
): Promise<UploadedTempFile & { dir: string }> {
  const name = safeName(rawName)
  const dir = join(uploadDir(), `named-${randomUUID()}`)
  mkdirSync(dir, { recursive: true })
  const target = join(dir, name)
  let size = 0
  const stream = createWriteStream(target)
  try {
    await new Promise<void>((resolve, reject) => {
      req.on('data', (chunk: Buffer) => {
        size += chunk.length
        if (size > MAX_UPLOAD_BYTES) {
          req.destroy()
          reject(new AppError('mobile.uploadTooLarge', { maxMb: 500 }, '上传文件超过 500MB'))
          return
        }
        if (!stream.write(chunk)) req.pause()
      })
      stream.on('drain', () => req.resume())
      req.on('end', () => stream.end(() => resolve()))
      req.on('error', (error) => reject(error))
      stream.on('error', (error) => reject(error))
    })
  } catch (error) {
    stream.destroy()
    await removeTempDir(dir)
    throw error
  }
  return { path: target, name, size, dir }
}

export async function removeTempDir(dir: string): Promise<void> {
  await rm(dir, { recursive: true, force: true }).catch(() => undefined)
}
