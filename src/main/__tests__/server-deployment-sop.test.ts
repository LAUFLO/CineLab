import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const root = process.cwd()
const sopPath = join(root, 'docs', 'server-deployment-sop.md')

describe('server deployment SOP', () => {
  it('exists and covers the supported deployment routes', () => {
    expect(existsSync(sopPath)).toBe(true)
    const doc = readFileSync(sopPath, 'utf8')

    expect(doc.length).toBeGreaterThan(10_000)

    for (const heading of [
      '### 0.3 Agent 执行协议',
      '## 1. 选择部署方式',
      '## 3. Linux + Docker Compose',
      '## 4. Windows',
      '## 5. macOS',
      '## 6. NAS',
      '### 6.2 Synology DSM 7 Container Manager',
      '### 6.3 QNAP Container Station',
      '### 6.4 TrueNAS SCALE',
      '### 6.5 Unraid',
      '## 7. 裸机 Node 22',
      '### 8.3 Caddy 反向代理',
      '### 8.4 Nginx 反向代理',
      '## 13. 验收清单',
      '## 14. 故障排查',
      '### 14.10 紧急：管理员密码丢失',
      '### 14.11 紧急：容器被删除'
    ]) {
      expect(doc).toContain(heading)
    }

    expect(doc).toContain('"version": "0.1.0"')
    expect(doc).toContain('"minClientVersion": "0.6.0"')
  })

  it('is included in the packaged extra resources', () => {
    for (const file of ['electron-builder.yml', 'electron-builder.mac.yml']) {
      const config = readFileSync(join(root, file), 'utf8')
      expect(config).toContain('docs/server-deployment-sop.md')
    }
  })
})
