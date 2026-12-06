import { handle } from './handle'
import { AppError } from '@shared/errors'
import { BrowserWindow } from 'electron'
import { randomUUID } from 'node:crypto'
import type {
  GenerateRequest,
  GeneratedAsset,
  GenerationEvent,
  ModelTestResult
} from '@shared/generation'
import { generationQueue, type QueueJob } from '../engine/queue'
import { startGeneration } from '../engine/start-generation'
import { getCurrentProjectRoot } from '../project/manager'
import { isRetryable } from '../providers/retry'
import { log } from '../logger'
import { updateProposalFromRun } from '../agent/proposals'
import { toGenerationAppError } from '../engine/generation-error'
import { currentMainLanguage, translateErrorCode } from '../i18n'
import type { RequestCaptureSink } from '../providers/request-capture'

const INTERNAL_TEST_PREFIX = 'model-test:'

function isInternalTest(nodeId: string): boolean {
  return nodeId.startsWith(INTERNAL_TEST_PREFIX)
}

function broadcast(event: GenerationEvent): void {
  for (const win of BrowserWindow.getAllWindows()) {
    win.webContents.send('generation:event', event)
  }
}

function broadcastUnlessTest(event: GenerationEvent): void {
  if (isInternalTest(event.nodeId)) return
  broadcast(event)
}

export function registerGenerateIpc(): void {
  generationQueue.on('queued', (job: QueueJob) => {
    void updateProposalFromRun(job.id, 'submitted')
    broadcastUnlessTest({ type: 'queued', nodeId: job.nodeId, runId: job.id })
  })

  generationQueue.on('progress', (job: QueueJob, percent: number, message?: string) => {
    broadcastUnlessTest({ type: 'progress', nodeId: job.nodeId, runId: job.id, percent, message })
  })

  generationQueue.on('done', (job: QueueJob, assets: GeneratedAsset[]) => {
    void updateProposalFromRun(job.id, 'completed')
    broadcastUnlessTest({ type: 'done', nodeId: job.nodeId, runId: job.id, assets })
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
    broadcastUnlessTest({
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
    broadcastUnlessTest({ type: 'cancelled', nodeId: job.nodeId, runId: job.id })
  })

  handle('generate:run', async (_event, request: GenerateRequest) => {
    const projectRoot = getCurrentProjectRoot()
    if (!projectRoot) throw new AppError('project.notOpen')
    return startGeneration(projectRoot, request)
  })

  handle(
    'generate:test-model',
    async (
      _event,
      input: {
        modelKey?: unknown
        params?: unknown
        prompt?: unknown
      }
    ): Promise<ModelTestResult> => {
      const projectRoot = getCurrentProjectRoot()
      if (!projectRoot) throw new AppError('project.notOpen')

      const modelKey =
        typeof input?.modelKey === 'string' ? input.modelKey.trim() : ''
      if (!modelKey.includes('/')) {
        throw new AppError('generation.modelKeyInvalid')
      }
      const prompt =
        typeof input?.prompt === 'string' ? input.prompt.trim() : ''
      if (!prompt) throw new AppError('generation.promptEmpty')
      const params =
        input?.params &&
        typeof input.params === 'object' &&
        !Array.isArray(input.params)
          ? (input.params as Record<string, unknown>)
          : {}

      const nodeId = `${INTERNAL_TEST_PREFIX}${randomUUID()}`
      const capture: RequestCaptureSink = { requests: [] }
      const startedAt = Date.now()
      const elapsed = (): number => Date.now() - startedAt
      const requests = () => [...capture.requests]

      return await new Promise<ModelTestResult>((resolve) => {
        let settled = false

        const onDone = (job: QueueJob, assets: GeneratedAsset[]): void => {
          if (job.nodeId !== nodeId) return
          finish({ ok: true, assets, elapsedMs: elapsed(), requests: requests() })
        }
        const onError = (job: QueueJob, error: unknown): void => {
          if (job.nodeId !== nodeId) return
          const appError = toGenerationAppError(error)
          finish({
            ok: false,
            error: appError.message,
            detail: appError.message.slice(0, 2000),
            elapsedMs: elapsed(),
            requests: requests()
          })
        }
        const onCancelled = (job: QueueJob): void => {
          if (job.nodeId !== nodeId) return
          finish({
            ok: false,
            error: translateErrorCode('common.cancelled') ?? 'Cancelled',
            elapsedMs: elapsed(),
            requests: requests()
          })
        }
        const cleanup = (): void => {
          generationQueue.off('done', onDone)
          generationQueue.off('error', onError)
          generationQueue.off('cancelled', onCancelled)
        }
        const finish = (result: ModelTestResult): void => {
          if (settled) return
          settled = true
          cleanup()
          resolve(result)
        }

        generationQueue.on('done', onDone)
        generationQueue.on('error', onError)
        generationQueue.on('cancelled', onCancelled)

        void startGeneration(
          projectRoot,
          {
            nodeId,
            modelKey,
            prompt,
            params
          },
          { capture }
        ).catch((error) => {
          const appError = toGenerationAppError(error)
          finish({
            ok: false,
            error: appError.message,
            detail: appError.message.slice(0, 2000),
            elapsedMs: elapsed(),
            requests: requests()
          })
        })
      })
    }
  )

  handle('generate:cancel', (_event, runId: string) => {
    generationQueue.cancel(runId)
  })

  handle('generate:cancel-all', () => {
    generationQueue.cancelAll()
  })
}
