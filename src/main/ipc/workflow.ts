import { dialogText } from './dialog'
import { AppError } from '@shared/errors'
import { handle } from './handle'
import { BrowserWindow, dialog } from 'electron'
import type { ExportResult } from '@shared/ipc-contract'
import type {
  WorkflowApplyResult,
  WorkflowSaveInput
} from '@shared/workflow-schema'
import {
  deleteWorkflow,
  exportWorkflowZip,
  importWorkflowZip,
  listWorkflows,
  readWorkflow,
  renameWorkflow,
  saveWorkflow
} from '../library/workflows'
import { buildWorkflow } from '../workflows/build'
import { instantiateWorkflow } from '../workflows/instantiate'
import {
  getCurrentProjectRoot,
  openProject,
  saveCanvas
} from '../project/manager'
import { getActiveRemote } from '../team/active'
import * as client from '../team/client'

function windowFromEvent(
  sender: Electron.WebContents
): BrowserWindow | null {
  return BrowserWindow.fromWebContents(sender)
}

export function registerWorkflowIpc(): void {
  handle('workflow:list', () => listWorkflows())

  handle('workflow:read', (_event, slug: string) =>
    readWorkflow(slug)
  )

  handle(
    'workflow:save',
    async (_event, input: WorkflowSaveInput) => {
      const projectPath = getCurrentProjectRoot()
      if (!projectPath) throw new AppError('project.openFirst')
      const { package: pkg, thumbnail } = await buildWorkflow({
        ...input,
        projectPath
      })
      return saveWorkflow(pkg, thumbnail, {
        overwriteSlug: input.overwriteSlug
      })
    }
  )

  handle(
    'workflow:rename',
    (_event, slug: string, name: string) => renameWorkflow(slug, name)
  )

  handle('workflow:delete', (_event, slug: string) =>
    deleteWorkflow(slug)
  )

  handle(
    'workflow:export',
    async (event, slug: string): Promise<ExportResult> => {
      const win = windowFromEvent(event.sender)
      const result = win
        ? await dialog.showSaveDialog(win, {
            title: dialogText('exportWorkflow'),
            defaultPath: `${slug}.cinelab-workflow.zip`,
            filters: [{ name: dialogText('filters.workflow'), extensions: ['zip'] }]
          })
        : await dialog.showSaveDialog({
            title: dialogText('exportWorkflow'),
            defaultPath: `${slug}.cinelab-workflow.zip`,
            filters: [{ name: dialogText('filters.workflow'), extensions: ['zip'] }]
          })

      if (result.canceled || !result.filePath) {
        return { ok: false, canceled: true }
      }

      try {
        await exportWorkflowZip(slug, result.filePath)
        return { ok: true, path: result.filePath }
      } catch (error) {
        return { ok: false, error: String(error) }
      }
    }
  )

  handle('workflow:import', async (event) => {
    const win = windowFromEvent(event.sender)
    const result = win
      ? await dialog.showOpenDialog(win, {
          title: dialogText('importWorkflow'),
          properties: ['openFile'],
          filters: [{ name: dialogText('filters.workflow'), extensions: ['zip'] }]
        })
      : await dialog.showOpenDialog({
          title: dialogText('importWorkflow'),
          properties: ['openFile'],
          filters: [{ name: dialogText('filters.workflow'), extensions: ['zip'] }]
        })

    if (result.canceled || result.filePaths.length === 0) return null
    return importWorkflowZip(result.filePaths[0])
  })

  handle(
    'workflow:apply',
    async (
      _event,
      slug: string,
      offset?: { x: number; y: number }
    ): Promise<WorkflowApplyResult> => {
      const projectPath = getCurrentProjectRoot()
      if (!projectPath) throw new AppError('project.openFirst')

      // 远程项目：本地投影根没有 project.json，走服务端快照合并 + PUT 回写
      const remote = getActiveRemote()
      if (remote) {
        const pkg = await readWorkflow(slug)
        const result = await instantiateWorkflow(pkg, {
          projectPath,
          offset
        })
        const { snapshot } = await client.openProject(
          remote.baseUrl,
          remote.token,
          remote.projectId
        )
        const canvas = {
          ...snapshot.canvas,
          nodes: [...snapshot.canvas.nodes, ...result.nodes],
          edges: [...snapshot.canvas.edges, ...result.edges]
        }
        await client.saveCanvas(
          remote.baseUrl,
          remote.token,
          remote.projectId,
          canvas,
          snapshot.canvasHash
        )
        return {
          canvas,
          nodeIds: result.nodeIds,
          warnings: result.warnings
        }
      }

      const snapshot = await openProject(projectPath)
      const pkg = await readWorkflow(slug)
      const result = await instantiateWorkflow(pkg, {
        projectPath,
        offset
      })

      const canvas = {
        ...snapshot.canvas,
        nodes: [...snapshot.canvas.nodes, ...result.nodes],
        edges: [...snapshot.canvas.edges, ...result.edges]
      }
      await saveCanvas(projectPath, canvas)

      return {
        canvas,
        nodeIds: result.nodeIds,
        warnings: result.warnings
      }
    }
  )
}
