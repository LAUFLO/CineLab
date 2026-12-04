import { handle } from './handle'
import { AppError } from '@shared/errors'
import { BrowserWindow } from 'electron'
import type {
  GenerateRequest,
  GeneratedAsset,
  GenerationEvent
} from '@shared/generation'
import { generationQueue, type QueueJob } from '../engine/queue'
import { startGeneration } from '../engine/start-generation'
import { getCurrentProjectRoot } from '../project/manager'
import { isRetryable } from '../providers/retry'
import { log } from '../logger'
import { updateProposalFromRun } from '../agent/proposals'
import { toGenerationAppError } from '../engine/generation-error'
import { currentMainLanguage, translateErrorCode } from '../i18n'

function broadcast(event: GenerationEvent): void {
  for (const win of BrowserWindow.getAllWindows()) {
    win.webContents.send('generation:event', event)
  }
}

export function registerGenerateIpc(): void {
  generationQueue.on('queued', (job: QueueJob) => {
    void updateProposalFromRun(job.id, 'submitted')
    broadcast({ type: 'queued', nodeId: job.nodeId, runId: job.id })
  })

  generationQueue.on('progress', (job: QueueJob, percent: number, message?: string) => {
    broadcast({ type: 'progress', nodeId: job.nodeId, runId: job.id, percent, message })
  })

  generationQueue.on('done', (job: QueueJob, assets: GeneratedAsset[]) => {
    void updateProposalFromRun(job.id, 'completed')
    broadcast({ type: 'done', nodeId: job.nodeId, runId: job.id, assets })
  })

  generationQueue.on('error', (job: QueueJob, error: unknown) => {
    const appError = toGenerationAppError(error)
    const translated = translateErrorCode(appError.code, appError.params)
    const message =
      appError.code === 'common.unknown' && currentMainLanguage() === 'zh-CN'
        ? appError.message
        : (translated ?? appError.message)
    void updateProposalFromRun(job.id, 'failed', message)
    log.error('generation failed', {
      nodeId: job.nodeId,
      runId: job.id,
      code: appError.code,
      message,
      rawMessage: appError.message,
      retryable: isRetryable(error)
    })
    broadcast({
      type: 'error',
      nodeId: job.nodeId,
      runId: job.id,
      message,
      detail: appError.message.slice(0, 2000),
      retryable: isRetryable(error)
    })
  })

  generationQueue.on('cancelled', (job: QueueJob) => {
    void updateProposalFromRun(job.id, 'cancelled')
    broadcast({ type: 'cancelled', nodeId: job.nodeId, runId: job.id })
  })

  handle('generate:run', async (_event, request: GenerateRequest) => {
    const projectRoot = getCurrentProjectRoot()
    if (!projectRoot) throw new AppError('project.notOpen')
    return startGeneration(projectRoot, request)
  })

  handle('generate:cancel', (_event, runId: string) => {
    generationQueue.cancel(runId)
  })

  handle('generate:cancel-all', () => {
    generationQueue.cancelAll()
  })
}
