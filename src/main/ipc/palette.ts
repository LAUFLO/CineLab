import { BrowserWindow, dialog, type OpenDialogOptions } from 'electron'
import { createHash } from 'node:crypto'
import { promises as fs } from 'node:fs'
import { extname, join } from 'node:path'
import { AppError } from '@shared/errors'
import type { PaletteSaveInput } from '@shared/palette-schema'
import {
  deletePalette,
  listPalettes,
  savePalette
} from '../library/palettes'
import { getCurrentProjectRoot } from '../project/manager'
import { dialogText } from './dialog'
import { handle } from './handle'

const MAX_SOURCE_BYTES = 20 * 1024 * 1024
const IMAGE_EXT = new Set(['.png', '.jpg', '.jpeg', '.webp'])

function windowFromEvent(
  event: Electron.IpcMainInvokeEvent
): BrowserWindow | null {
  return BrowserWindow.fromWebContents(event.sender)
}

export interface SavePaletteSwatchInput {
  paletteId: string
  orientation: 'h' | 'v'
  png: ArrayBuffer
}

export interface SavedPaletteSwatch {
  path: string
  scope: 'project'
  orientation: 'h' | 'v'
  colorsHash: string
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

  handle(
    'palette:save-swatch',
    async (_event, input: SavePaletteSwatchInput): Promise<SavedPaletteSwatch> => {
      const projectRoot = getCurrentProjectRoot()
      if (!projectRoot) throw new AppError('project.notOpen')
      if (input.orientation !== 'h' && input.orientation !== 'v') {
        throw new AppError('library.paletteRuleInvalid')
      }

      const buffer = Buffer.from(new Uint8Array(input.png))
      if (buffer.length === 0) {
        throw new AppError('library.paletteColorsInvalid')
      }
      const colorsHash = createHash('sha1')
        .update(buffer)
        .digest('hex')
        .slice(0, 16)
      const relativePath = `assets/palette/${colorsHash}-${input.orientation}.png`
      await fs.mkdir(join(projectRoot, 'assets/palette'), { recursive: true })
      await fs.writeFile(join(projectRoot, relativePath), buffer)
      return {
        path: relativePath,
        scope: 'project',
        orientation: input.orientation,
        colorsHash
      }
    }
  )
}
