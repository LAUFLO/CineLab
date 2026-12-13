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
