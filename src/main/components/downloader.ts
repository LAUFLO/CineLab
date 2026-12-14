import { net } from 'electron'
import { AppError } from '@shared/errors'
import { createHash } from 'node:crypto'
import { createReadStream, createWriteStream, promises as fs } from 'node:fs'
import { dirname } from 'node:path'

export interface DownloadOptions {
  urls: string[]
  destination: string
  expectedSha256?: string
  signal?: AbortSignal
  onProgress?: (received: number, total: number) => void
}

/**
 * 顺序尝试 urls，成功且校验通过才落盘。
 * 校验失败会删除半成品并换下一个源重试：单个源内容损坏不应该让整个安装失败。
 */
export async function downloadFile(options: DownloadOptions): Promise<void> {
  const { urls, destination, expectedSha256, signal, onProgress } = options
  if (urls.length === 0) {
    throw new AppError('common.componentDownloadUrlMissing')
  }

  await fs.mkdir(dirname(destination), { recursive: true })
  const part = `${destination}.part`

  let lastError: Error | undefined

  for (const url of urls) {
    // 每个源开始前重新读取已下载字节数，失败后的残留可继续续传。
    let start = 0
    try {
      start = (await fs.stat(part)).size
    } catch {
      start = 0
    }

    try {
      await downloadFrom(url, part, start, signal, onProgress)
    } catch (error) {
      if (signal?.aborted) throw error
      lastError = error instanceof Error ? error : new Error(String(error))
      continue
    }

    if (expectedSha256) {
      const actual = await sha256File(part)
      if (actual !== expectedSha256) {
        await fs.rm(part, { force: true })
        lastError = new AppError('common.componentChecksumFailed')
        continue
      }
    }

    lastError = undefined
    break
  }

  if (lastError) throw lastError

  await fs.rm(destination, { force: true })
  await fs.rename(part, destination)
}

async function downloadFrom(
  url: string,
  part: string,
  start: number,
  signal: AbortSignal | undefined,
  onProgress: ((received: number, total: number) => void) | undefined
): Promise<void> {
  const headers: Record<string, string> = {}
  if (start > 0) headers.Range = `bytes=${start}-`

  const response = await net.fetch(url, {
    headers,
    signal,
    redirect: 'follow'
  })

  if (!response.ok) {
    throw new AppError('common.downloadFailedHttp', {
      status: response.status
    })
  }

  const isResume = response.status === 206
  const offset = isResume ? start : 0
  const length = Number(response.headers.get('content-length') ?? 0)
  const total = length > 0 ? offset + length : 0

  if (!response.body) {
    throw new AppError('common.downloadResponseEmpty')
  }

  const writer = createWriteStream(part, { flags: offset > 0 ? 'a' : 'w' })
  const reader = response.body.getReader()
  let received = offset

  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      if (!value || value.byteLength === 0) continue
      received += value.byteLength
      if (!writer.write(Buffer.from(value))) {
        await new Promise<void>((resolve) => writer.once('drain', resolve))
      }
      onProgress?.(received, total)
    }
  } finally {
    reader.releaseLock()
    await new Promise<void>((resolve, reject) => {
      writer.end((error?: Error | null) => (error ? reject(error) : resolve()))
    })
  }
}

async function sha256File(path: string): Promise<string> {
  const hash = createHash('sha256')
  for await (const chunk of createReadStream(path)) {
    hash.update(chunk as Buffer)
  }
  return hash.digest('hex')
}
