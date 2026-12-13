import { mkdtemp, mkdir, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({
  app: {
    getPath: () => tmpdir(),
    getVersion: () => '0.0.0-test'
  },
  BrowserWindow: {
    getAllWindows: () => []
  }
}))

import {
  attachWorkspace,
  detachWorkspace,
  maybeEnqueueUpload,
  pendingUploadPaths
} from '../asset-sync'
import { collectAssetPaths } from '../workspace'

describe('collectAssetPaths', () => {
  it('收集画布 project scope 输出与文档内嵌套资产路径，跳过 global 与外部 URL', () => {
    const canvas = {
      nodes: [
        {
          data: {
            outputs: [
              { path: 'assets/vid/a.mp4', scope: 'project' },
              { path: 'assets/img/b.png', scope: 'global', thumbPath: 'assets/thumb/b.png' },
              { path: 'https://cdn.example.com/x.mp4' },
              { thumbPath: 'assets/thumb/c.png', scope: 'project' }
            ]
          }
        },
        { data: { timelineRef: { clip: { src: 'assets/vid/nested.mp4' } } } }
      ]
    }
    const collected = collectAssetPaths(canvas)
    expect(collected).toContain('assets/vid/a.mp4')
    expect(collected).toContain('assets/thumb/c.png')
    expect(collected).toContain('assets/vid/nested.mp4')
    expect(collected).not.toContain('assets/img/b.png')
    expect(collected).not.toContain('assets/thumb/b.png')
    expect(collected.some((path) => path.startsWith('http'))).toBe(false)
  })
})

describe('asset-sync 队列', () => {
  afterEach(() => {
    detachWorkspace()
  })

  it('登记后持久化到投影目录，重新 attach 后恢复待传清单', async () => {
    const root = await mkdtemp(join(tmpdir(), 'cinelab-ws-'))
    await mkdir(join(root, 'assets', 'vid'), { recursive: true })
    await writeFile(join(root, 'assets', 'vid', 'x.mp4'), Buffer.from('fake-video'))
    await attachWorkspace({
      serverId: 's1',
      baseUrl: 'http://127.0.0.1:9',
      token: 't',
      projectId: 'p1',
      root
    })

    await maybeEnqueueUpload(root, 'assets/vid/x.mp4')
    // 非投影根目录不登记
    await maybeEnqueueUpload(join(tmpdir(), 'elsewhere'), 'assets/vid/x.mp4')

    expect(pendingUploadPaths()).toContain('assets/vid/x.mp4')

    // 等待持久化落盘
    let persisted = ''
    for (let i = 0; i < 20 && !persisted.includes('assets/vid/x.mp4'); i++) {
      await new Promise((resolve) => setTimeout(resolve, 25))
      persisted = await readFile(
        join(root, '.pending-uploads.json'),
        'utf8'
      ).catch(() => '')
    }
    expect(persisted).toContain('assets/vid/x.mp4')

    detachWorkspace()
    expect(pendingUploadPaths()).toEqual([])

    await attachWorkspace({
      serverId: 's1',
      baseUrl: 'http://127.0.0.1:9',
      token: 't',
      projectId: 'p1',
      root
    })
    expect(pendingUploadPaths()).toContain('assets/vid/x.mp4')
  })
})
