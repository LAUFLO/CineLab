import { createHash } from 'node:crypto'
import { AppError } from '@shared/errors'
import { promises as fs } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, extname, join, relative } from 'node:path'
import type { CanvasData, ProjectMeta } from '@shared/project-schema'
import type { PoseRef } from '@shared/pose-schema'
import { officialPosesRoot } from '../library/poses'
import { zipDirectory } from './zip'

interface ExportResult {
  copiedAssets: number
}

function globalOutputs(canvas: CanvasData): Array<{
  node: CanvasData['nodes'][number]
  output: {
    path: string
    scope?: 'project' | 'global'
    [key: string]: unknown
  }
}> {
  const result: Array<{
    node: CanvasData['nodes'][number]
    output: {
      path: string
      scope?: 'project' | 'global'
      [key: string]: unknown
    }
  }> = []

  for (const node of canvas.nodes) {
    if (node.type !== 'cine') continue
    const outputs = Array.isArray(node.data.outputs) ? node.data.outputs : []
    for (const output of outputs) {
      if (output.scope === 'global') {
        result.push({ node, output })
      }
    }
  }

  return result
}

export async function stageProjectExport(
  projectRoot: string,
  staging: string,
  libraryRoot: string,
  options: { includePoseImages?: boolean } = {}
): Promise<number> {
  let copiedAssets = 0

  await fs.cp(projectRoot, staging, {
    recursive: true,
    filter: (source) => {
      const name = basename(source)
      if (name === '.lock' || name === '.trash') return false

      // Agent sessions and proposals are local-only data. They must not be
      // included when a project is shared or exported.
      const rel = relative(projectRoot, source).replace(/\\/g, '/')
      if (rel === '.cinelab/agent' || rel.startsWith('.cinelab/agent/')) {
        return false
      }

      return true
    }
  })

  const meta = JSON.parse(
    await fs.readFile(join(staging, 'project.json'), 'utf8')
  ) as ProjectMeta
  const copied = new Map<string, string>()

  for (const entry of meta.canvases) {
    const canvasPath = join(staging, entry.file)
    const canvas = JSON.parse(
      await fs.readFile(canvasPath, 'utf8')
    ) as CanvasData

    for (const { output } of globalOutputs(canvas)) {
      const source = join(libraryRoot, output.path)
      let exists = true
      try {
        await fs.access(source)
      } catch {
        exists = false
      }
      if (!exists) {
        throw new AppError('project.globalAssetMissing', {
          path: output.path
        })
      }

      let localPath = copied.get(output.path)
      if (!localPath) {
        const data = await fs.readFile(source)
        const hash = createHash('sha256').update(data).digest('hex').slice(0, 16)
        const ext = extname(source).toLowerCase() || '.bin'
        localPath = `assets/global/${hash}${ext}`
        await fs.mkdir(join(staging, 'assets', 'global'), { recursive: true })
        await fs.writeFile(join(staging, localPath), data)
        copied.set(output.path, localPath)
        copiedAssets += 1
      }

      output.scope = 'project'
      output.path = localPath
    }

    if (options.includePoseImages) {
      const poseCopies = new Map<string, string>()
      for (const node of canvas.nodes) {
        if (node.type !== 'cine') continue
        const refs = Array.isArray(node.data.poseRefs)
          ? (node.data.poseRefs as PoseRef[])
          : []
        for (const ref of refs) {
          if (ref.scope !== 'official' && ref.scope !== 'global') continue
          const key = `${ref.scope}:${ref.path}`
          let localPath = poseCopies.get(key)
          if (!localPath) {
            const sourceRoot =
              ref.scope === 'official' ? officialPosesRoot() : libraryRoot
            const source = join(sourceRoot, ref.path)
            const data = await fs.readFile(source)
            const hash = createHash('sha256')
              .update(data)
              .digest('hex')
              .slice(0, 16)
            const ext = extname(source).toLowerCase() || '.webp'
            localPath = `assets/poses/${hash}${ext}`
            await fs.mkdir(join(staging, 'assets', 'poses'), { recursive: true })
            await fs.writeFile(join(staging, localPath), data)
            poseCopies.set(key, localPath)
            copiedAssets += 1
          }
          ref.scope = 'project'
          ref.path = localPath
          ref.cover = localPath
        }
      }
    }

    await fs.writeFile(canvasPath, JSON.stringify(canvas, null, 2), 'utf8')
  }

  return copiedAssets
}

export async function exportProjectWithAssets(
  projectRoot: string,
  targetFile: string,
  options: { includePoseImages?: boolean } = {}
): Promise<ExportResult> {
  // 远程项目的当前根是本地投影缓存，打成本地包会缺文档、引用错位；明确拦截走服务端导出
  const { isProjectionRoot } = await import('../team/workspace')
  if (await isProjectionRoot(projectRoot)) {
    throw new AppError('team.remoteExportViaServer')
  }
  const staging = await fs.mkdtemp(join(tmpdir(), 'cinelab-export-'))

  try {
    const { getLibraryRoot } = await import('../library/config')
    const copiedAssets = await stageProjectExport(
      projectRoot,
      staging,
      await getLibraryRoot(),
      options
    )

    await zipDirectory(staging, targetFile, {
      rootName: basename(projectRoot),
      ignore: ['.lock', '.trash']
    })

    return { copiedAssets }
  } finally {
    await fs.rm(staging, { recursive: true, force: true }).catch(() => undefined)
  }
}
