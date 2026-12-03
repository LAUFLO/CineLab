import type { PipelinePlan } from '@shared/pipeline-schema'
import { AppError } from '@shared/errors'
import { getCurrentProjectRoot } from '../project/manager'
import { loadPipelinePlan, savePipelinePlan } from '../pipeline/storage'
import { handle } from './handle'

function requireProjectRoot(): string {
  const root = getCurrentProjectRoot()
  if (!root) {
    throw new AppError(
      'pipeline.projectNotOpen',
      undefined,
      '当前没有打开的项目'
    )
  }
  return root
}

export function registerPipelineIpc(): void {
  handle('pipeline:save-plan', async (_event, plan: PipelinePlan) => {
    await savePipelinePlan(requireProjectRoot(), plan)
  })

  handle('pipeline:load-plan', async (_event, planId: string) => {
    return loadPipelinePlan(requireProjectRoot(), planId)
  })
}
