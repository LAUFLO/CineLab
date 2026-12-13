import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({
  app: {
    isPackaged: false,
    getAppPath: () => join(process.cwd(), 'out', 'main')
  }
}))

import { deploymentSopPath, readDeploymentSop } from '../team/deployment-sop'

describe('deployment SOP path', () => {
  it('falls back to the repo docs when app path points at out/main', () => {
    expect(deploymentSopPath()).toBe(
      join(process.cwd(), 'docs', 'server-deployment-sop.md')
    )
  })

  it('reads the packaged SOP content in development', async () => {
    await expect(readDeploymentSop()).resolves.toContain(
      '# CineLab Server 部署 SOP'
    )
  })
})
