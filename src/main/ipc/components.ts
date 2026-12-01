import { handle } from './handle'
import { AppError } from '@shared/errors'

import type { ComponentKind } from '@shared/components'
import { COMPONENTS } from '../components/manifest'
import {
  checkComponentUpdates,
  installComponent,
  isComponentInstalled,
  listComponentStatus,
  pauseComponent,
  removeComponent
} from '../components/service'
import { listDepthTasks } from '../media/depth-tasks'
import { hasActiveStemTasks } from '../media/stem-tasks'
import { listVisionTasks } from '../media/vision-tasks'
import { hasActiveTranscriptions } from '../timeline/transcribe'

function assertKind(value: unknown): ComponentKind {
  if (typeof value !== 'string' || !Object.hasOwn(COMPONENTS, value)) {
    throw new AppError('common.componentKindUnknown')
  }
  return value as ComponentKind
}

function isActive(status: string): boolean {
  return status === 'queued' || status === 'running'
}

function componentInUse(kind: ComponentKind): boolean {
  switch (kind) {
    case 'vision-models':
      return listVisionTasks().some((task) => isActive(task.status))
    case 'depth-model':
      return listDepthTasks().some((task) => isActive(task.status))
    case 'stem-model':
      return hasActiveStemTasks()
    case 'depth-runtime':
      return (
        hasActiveStemTasks() ||
        listVisionTasks().some((task) => isActive(task.status)) ||
        listDepthTasks().some((task) => isActive(task.status)) ||
        hasActiveTranscriptions()
      )
    case 'whisper-runtime':
    case 'whisper-model':
      return hasActiveTranscriptions()
    default:
      return false
  }
}

export function registerComponentsIpc(): void {
  handle('components:status', () => listComponentStatus())

  handle('components:check-updates', (_event, force?: unknown) =>
    checkComponentUpdates(force === true)
  )

  handle('components:install', async (_event, kind: unknown) => {
    const target = assertKind(kind)
    if (
      (await isComponentInstalled(target)) &&
      componentInUse(target)
    ) {
      throw new AppError('common.componentInUse')
    }
    void installComponent(target).catch(() => undefined)
    return { started: true }
  })

  handle('components:pause', (_event, kind: unknown) =>
    pauseComponent(assertKind(kind))
  )

  handle('components:remove', (_event, kind: unknown) => {
    const target = assertKind(kind)
    if (
      (target === 'stem-model' || target === 'depth-runtime') &&
      hasActiveStemTasks()
    ) {
      throw new AppError('common.componentStemTaskActive')
    }
    return removeComponent(target)
  })
}
