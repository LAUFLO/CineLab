import { AppError } from '@shared/errors'
import { handle } from './handle'
import { shell } from 'electron'
import { promises as fs } from 'node:fs'
import {
  listLocalAdapterStatuses,
  localAdapterRepairPrompt,
  localAdaptersDir,
  reloadLocalAdapter
} from '../local-adapters/registry'

export function registerLocalAdapterIpc(): void {
  handle('local-adapters:list', () => listLocalAdapterStatuses())

  handle('local-adapters:reload', (_event, id: string) =>
    reloadLocalAdapter(String(id))
  )

  handle('local-adapters:repair-prompt', (_event, id: string) => {
    const adapterId = String(id)
    const result = localAdapterRepairPrompt(adapterId)
    if (!result) {
      throw new AppError(
        'provider.adapterNotFound',
        { id: adapterId },
        `找不到本地适配器：${adapterId}`
      )
    }
    return result
  })

  handle('local-adapters:open-dir', async () => {
    const dir = localAdaptersDir()
    await fs.mkdir(dir, { recursive: true })
    return shell.openPath(dir)
  })
}
