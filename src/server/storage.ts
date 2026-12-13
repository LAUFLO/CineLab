import { promises as fs } from 'node:fs'
import { join } from 'node:path'

/** 统计文件或目录的实际磁盘占用；路径不存在时返回 0。 */
export async function pathSize(target: string): Promise<number> {
  let stat: Awaited<ReturnType<typeof fs.lstat>>
  try {
    stat = await fs.lstat(target)
  } catch {
    return 0
  }
  if (stat.isFile()) return stat.size
  if (!stat.isDirectory()) return 0
  let total = 0
  let entries: string[] = []
  try {
    entries = await fs.readdir(target)
  } catch {
    return 0
  }
  for (const entry of entries) {
    total += await pathSize(join(target, entry))
  }
  return total
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  let value = bytes
  let unit = 0
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024
    unit += 1
  }
  return `${value.toFixed(unit === 0 ? 0 : 1)} ${units[unit]}`
}
