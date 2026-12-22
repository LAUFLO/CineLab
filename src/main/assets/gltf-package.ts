import { promises as fs } from 'node:fs'
import { dirname, extname, resolve, sep } from 'node:path'

const MIME_BY_EXT: Record<string, string> = {
  '.bin': 'application/octet-stream',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ktx2': 'image/ktx2',
  '.basis': 'image/basis',
  '.gif': 'image/gif',
  '.bmp': 'image/bmp'
}

export interface InlineGltfResult {
  data: Buffer
  missing: string[]
  inlined: number
}

/**
 * 将 .gltf 引用的外部 buffer/图片内嵌为 data URI，使产物自包含。
 * 只读取 gltf 所在目录及其子目录内的文件（防止路径穿越）；
 * 缺失或越界资源保留原 uri 并记录在 missing 中。
 */
export async function inlineGltfResources(
  filePath: string
): Promise<InlineGltfResult> {
  const raw = await fs.readFile(filePath, 'utf8')
  const json = JSON.parse(raw) as Record<string, unknown>
  const baseDir = resolve(dirname(filePath))
  const missing: string[] = []
  let inlined = 0

  const inlineArray = async (key: 'buffers' | 'images'): Promise<void> => {
    const list = json[key]
    if (!Array.isArray(list)) return
    for (const entry of list) {
      if (!entry || typeof entry !== 'object') continue
      const item = entry as { uri?: unknown }
      if (typeof item.uri !== 'string' || !item.uri.trim()) continue
      const uri = item.uri.trim()
      if (/^(data:|https?:|blob:)/i.test(uri)) continue
      let decoded = uri
      try {
        decoded = decodeURIComponent(uri)
      } catch {
        decoded = uri
      }
      const absolute = resolve(baseDir, decoded)
      if (absolute !== baseDir && !absolute.startsWith(baseDir + sep)) {
        missing.push(uri)
        continue
      }
      try {
        const data = await fs.readFile(absolute)
        const mime =
          key === 'buffers'
            ? 'application/octet-stream'
            : (MIME_BY_EXT[extname(absolute).toLowerCase()] ??
              'application/octet-stream')
        item.uri = `data:${mime};base64,${data.toString('base64')}`
        inlined += 1
      } catch {
        missing.push(uri)
      }
    }
  }

  await inlineArray('buffers')
  await inlineArray('images')
  return {
    data: Buffer.from(JSON.stringify(json), 'utf8'),
    missing,
    inlined
  }
}
