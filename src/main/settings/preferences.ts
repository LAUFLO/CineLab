import { app } from 'electron'
import { promises as fs, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import {
  DEFAULT_PREFERENCES,
  normalizePreferences,
  type Preferences
} from '@shared/preferences'

let cached: Preferences | null = null
let loading: Promise<Preferences> | null = null
let writeChain: Promise<void> = Promise.resolve()

function preferencesFile(): string {
  return join(app.getPath('userData'), 'preferences.json')
}

async function readPreferences(): Promise<Preferences> {
  try {
    const raw = JSON.parse(
      await fs.readFile(preferencesFile(), 'utf8')
    ) as unknown
    return normalizePreferences(raw)
  } catch {
    return normalizePreferences(DEFAULT_PREFERENCES)
  }
}

export async function getPreferences(): Promise<Preferences> {
  if (cached) return cached
  if (!loading) {
    loading = readPreferences()
      .then((value) => {
        cached = value
        return value
      })
      .finally(() => {
        loading = null
      })
  }
  return loading
}

/**
 * 启动早期同步读取偏好。
 *
 * 单实例锁必须在 app ready 之前决定，而 `getPreferences` 是异步的；
 * 这里只读启动所需的最小字段，失败时按默认值处理，不填充缓存。
 */
export function getPreferencesSync(): Preferences {
  try {
    const raw = JSON.parse(
      readFileSync(preferencesFile(), 'utf8')
    ) as unknown
    return normalizePreferences(raw)
  } catch {
    return normalizePreferences(DEFAULT_PREFERENCES)
  }
}

async function writePreferences(value: Preferences): Promise<void> {
  const target = preferencesFile()
  const temp = `${target}.tmp`

  writeChain = writeChain.then(
    async () => {
      await fs.mkdir(dirname(target), { recursive: true })
      await fs.writeFile(temp, `${JSON.stringify(value, null, 2)}\n`, 'utf8')
      await fs.rename(temp, target)
    },
    async () => {
      await fs.mkdir(dirname(target), { recursive: true })
      await fs.writeFile(temp, `${JSON.stringify(value, null, 2)}\n`, 'utf8')
      await fs.rename(temp, target)
    }
  )

  await writeChain
}

export async function savePreferences(input: unknown): Promise<Preferences> {
  const next = normalizePreferences(input)
  cached = next
  await writePreferences(next)
  return next
}

export async function resetPreferences(): Promise<Preferences> {
  return savePreferences(DEFAULT_PREFERENCES)
}
