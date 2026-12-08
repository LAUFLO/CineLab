import { BrowserWindow, dialog, type OpenDialogOptions } from 'electron'
import { promises as fs } from 'node:fs'
import { extname } from 'node:path'
import { AppError } from '@shared/errors'
import type { PaletteSaveInput } from '@shared/palette-schema'
import {
  deletePalette,
  listPalettes,
  savePalette
} from '../library/palettes'
import { dialogText } from './dialog'
import { handle } from './handle'

const MAX_SOURCE_BYTES = 20 * 1024 * 1024
const IMAGE_EXT = new Set(['.png', '.jpg', '.jpeg', '.webp'])

function windowFromEvent(
  event: Electron.IpcMainInvokeEvent
): BrowserWindow | null {
  return BrowserWindow.fromWebContents(event.sender)
}

export function registerPaletteIpc(): void {
  handle('library:list-palettes', () => listPalettes())

  handle('library:save-palette', (_event, input: PaletteSaveInput) =>
    savePalette(input)
  )

  handle('library:delete-palette', (_event, id: string) => deletePalette(id))

  handle('library:pick-palette-source', async (event) => {
    const win = windowFromEvent(event)
    const options: OpenDialogOptions = {
      title: dialogText('choosePaletteSource'),
      properties: ['openFile'],
      filters: [
        {
          name: dialogText('filters.image'),
          extensions: ['png', 'jpg', 'jpeg', 'webp']
        }
      ]
    }

    const result = win
      ? await dialog.showOpenDialog(win, options)
      : await dialog.showOpenDialog(options)
    if (result.canceled || result.filePaths.length === 0) return null

    const filePath = result.filePaths[0]
    const extension = extname(filePath).toLowerCase()
    if (!IMAGE_EXT.has(extension)) {
      throw new AppError('library.paletteSourceInvalid')
    }
    const stat = await fs.stat(filePath)
    if (stat.size > MAX_SOURCE_BYTES) {
      throw new AppError('library.paletteSourceTooLarge')
    }

    const data = await fs.readFile(filePath)
    const mime =
      extension === '.png'
        ? 'image/png'
        : extension === '.webp'
          ? 'image/webp'
          : 'image/jpeg'
    return {
      path: filePath,
      dataUrl: `data:${mime};base64,${data.toString('base64')}`
    }
  })
}
