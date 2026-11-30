import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({
  BrowserWindow: { getAllWindows: () => [] },
  Notification: { isSupported: () => false },
  nativeImage: { createFromPath: () => ({}) }
}))

vi.mock('../../window', () => ({
  brandIconPath: () => ''
}))

vi.mock('../stems', () => ({
  separateStems: vi.fn()
}))

import { separateStems } from '../stems'
import {
  cancelStemTask,
  hasActiveStemTasks,
  startStemTask
} from '../stem-tasks'

const audio = {
  id: 'asset',
  path: 'assets/aud/test.m4a',
  kind: 'audio' as const,
  createdAt: '2026-11-22T00:00:00.000Z',
  model: 'test'
}

function wait(ms = 20): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

afterEach(() => {
  vi.mocked(separateStems).mockReset()
})
