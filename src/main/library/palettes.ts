import { app } from 'electron'
import { AppError } from '@shared/errors'
import { promises as fs } from 'node:fs'
import { extname, join, resolve, sep } from 'node:path'
import {
  PALETTE_FOLDER,
  isPaletteRule,
  normalizePaletteColors,
  paletteFolderName,
  paletteNameKey,
  validatePaletteColors,
  validatePaletteName,
  type PaletteCard,
  type PaletteSaveInput,
  type PaletteValidationError
} from '@shared/palette-schema'
import { getLibraryRoot } from './config'

const PALETTE_META = 'palette.json'
const IMAGE_EXT = new Set(['.png', '.jpg', '.jpeg', '.webp'])
const MAX_SOURCE_BYTES = 20 * 1024 * 1024

function paletteErrorKey(error: PaletteValidationError): string {
  switch (error) {
    case 'palette.nameRequired':
      return 'library.paletteNameRequired'
    case 'palette.nameTooLong':
      return 'library.paletteNameTooLong'
    case 'palette.nameIllegal':
      return 'library.paletteNameIllegal'
    case 'palette.nameDuplicateOfficial':
      return 'library.paletteNameDuplicateOfficial'
    case 'palette.nameDuplicateUser':
      return 'library.paletteNameDuplicateUser'
    case 'palette.colorsInvalid':
      return 'library.paletteColorsInvalid'
    case 'palette.colorsTooMany':
      return 'library.paletteColorsTooMany'
    default:
      return 'library.paletteRuleInvalid'
  }
}

interface PaletteMeta {
  name: string
  nameEn?: string
  colors: string[]
  rule: string
  version: number
  updatedAt?: string
  sourceImage?: string
}

function officialPalettesRoot(): string {
  return app.isPackaged
    ? join(process.resourcesPath, 'palettes')
    : join(app.getAppPath(), 'docs/palette-library')
}

async function existingOfficialRoot(): Promise<string | null> {
  const candidates = [
    officialPalettesRoot(),
    join(process.cwd(), 'docs/palette-library')
  ]
  for (const dir of candidates) {
    try {
      await fs.access(join(dir, 'palettes.json'))
      return dir
    } catch {
      // 继续尝试下一个候选目录
    }
  }
  return null
}

function toCard(
  item: Record<string, unknown>,
  source: PaletteCard['source'],
  id: string
): PaletteCard | null {
  const name = String(item.name ?? '').trim()
  const nameEn = String(item.nameEn ?? '').trim()
  const colors = normalizePaletteColors(
    Array.isArray(item.colors) ? item.colors.map(String) : []
  )
  const rule = isPaletteRule(item.rule) ? item.rule : 'custom'
  if (!name || !colors) return null
  return {
    id,
    name,
    ...(nameEn ? { nameEn } : {}),
    colors,
    rule,
    version: Number.isInteger(item.version) ? Number(item.version) : 1,
    source
  }
}

async function listOfficialPalettes(): Promise<PaletteCard[]> {
  const root = await existingOfficialRoot()
  if (!root) return []
  try {
    const raw = JSON.parse(
      await fs.readFile(join(root, 'palettes.json'), 'utf8')
    ) as unknown
    if (!Array.isArray(raw)) return []
    const result: PaletteCard[] = []
    for (const item of raw) {
      if (!item || typeof item !== 'object') continue
      const record = item as Record<string, unknown>
      const id = String(record.id ?? '').trim()
      if (!id) continue
      const card = toCard(record, 'official', id)
      if (card) result.push(card)
    }
    return result
  } catch {
    return []
  }
}

async function listUserPalettes(): Promise<PaletteCard[]> {
  const root = join(await getLibraryRoot(), PALETTE_FOLDER)
  let entries
  try {
    entries = await fs.readdir(root, { withFileTypes: true })
  } catch {
    return []
  }

  const result: Array<PaletteCard & { updatedAt: string }> = []
  for (const entry of entries) {
    if (!entry.isDirectory()) continue
    const dir = join(root, entry.name)
    try {
      const meta = JSON.parse(
        await fs.readFile(join(dir, PALETTE_META), 'utf8')
      ) as PaletteMeta
      const card = toCard(
        meta as unknown as Record<string, unknown>,
        'user',
        `${PALETTE_FOLDER}/${entry.name}`
      )
      if (!card) continue
      result.push({
        ...card,
        updatedAt: String(meta.updatedAt ?? '')
      })
    } catch {
      // 跳过损坏的配色目录
    }
  }

  return result
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .map(({ updatedAt: _updatedAt, ...card }) => card)
}

export async function listPalettes(): Promise<PaletteCard[]> {
  const [official, user] = await Promise.all([
    listOfficialPalettes(),
    listUserPalettes()
  ])
  return [...official, ...user]
}

async function findUserPalette(
  id: string
): Promise<{ card: PaletteCard; dir: string; meta: PaletteMeta } | null> {
  if (!id.startsWith(`${PALETTE_FOLDER}/`)) return null
  const folder = id.slice(PALETTE_FOLDER.length + 1)
  const dir = join(await getLibraryRoot(), PALETTE_FOLDER, folder)
  try {
    const meta = JSON.parse(
      await fs.readFile(join(dir, PALETTE_META), 'utf8')
    ) as PaletteMeta
    const card = toCard(
      meta as unknown as Record<string, unknown>,
      'user',
      id
    )
    return card ? { card, dir, meta } : null
  } catch {
    return null
  }
}

async function uniqueFolder(name: string): Promise<string> {
  const root = join(await getLibraryRoot(), PALETTE_FOLDER)
  await fs.mkdir(root, { recursive: true })
  const base = paletteFolderName(name) || 'palette'
  let candidate = base
  let index = 2
  for (;;) {
    try {
      await fs.access(join(root, candidate))
      candidate = `${base}-${index}`
      index += 1
    } catch {
      return candidate
    }
  }
}

async function copySourceImage(
  dir: string,
  sourcePath: string | undefined,
  previous?: string
): Promise<string | undefined> {
  if (!sourcePath) return previous
  const extension = extname(sourcePath).toLowerCase()
  if (!IMAGE_EXT.has(extension)) {
    throw new AppError('library.paletteSourceInvalid')
  }
  const stat = await fs.stat(sourcePath)
  if (stat.size > MAX_SOURCE_BYTES) {
    throw new AppError('library.paletteSourceTooLarge')
  }
  for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
    if (entry.isFile() && entry.name.startsWith('source.')) {
      await fs.rm(join(dir, entry.name), { force: true })
    }
  }
  const file = `source${extension}`
  await fs.writeFile(join(dir, file), await fs.readFile(sourcePath))
  return file
}

async function writeMeta(dir: string, meta: PaletteMeta): Promise<void> {
  await fs.writeFile(
    join(dir, PALETTE_META),
    JSON.stringify(meta, null, 2),
    'utf8'
  )
}

export async function savePalette(
  input: PaletteSaveInput
): Promise<PaletteCard> {
  const name = input.name.trim()
  const nameError = validatePaletteName(name)
  if (nameError) throw new AppError(paletteErrorKey(nameError))

  const colors = normalizePaletteColors(input.colors)
  if (!colors) {
    const colorError = validatePaletteColors(input.colors)
    throw new AppError(
      paletteErrorKey(colorError ?? 'palette.colorsInvalid')
    )
  }
  if (!isPaletteRule(input.rule)) {
    throw new AppError('library.paletteRuleInvalid')
  }

  const existing = input.id ? await findUserPalette(input.id) : null
  if (input.id && !existing) {
    throw new AppError('library.paletteOfficialReadonly')
  }

  const all = await listPalettes()
  const key = paletteNameKey(name)
  const duplicate = all.find(
    (palette) => paletteNameKey(palette.name) === key && palette.id !== input.id
  )
  if (duplicate) {
    throw new AppError(
      duplicate.source === 'official'
        ? 'library.paletteNameDuplicateOfficial'
        : 'library.paletteNameDuplicateUser',
      { name: duplicate.name }
    )
  }

  const libraryRoot = join(await getLibraryRoot(), PALETTE_FOLDER)
  await fs.mkdir(libraryRoot, { recursive: true })

  if (existing) {
    const sourceImage = await copySourceImage(
      existing.dir,
      input.sourceImagePath,
      existing.meta.sourceImage
    )
    const version = (existing.meta.version || 1) + 1
    const meta: PaletteMeta = {
      name,
      colors,
      rule: input.rule,
      version,
      updatedAt: new Date().toISOString(),
      ...(sourceImage ? { sourceImage } : {})
    }
    await writeMeta(existing.dir, meta)
    return {
      id: existing.card.id,
      name,
      colors,
      rule: input.rule,
      version,
      source: 'user'
    }
  }

  const folder = await uniqueFolder(name)
  const dir = join(libraryRoot, folder)
  await fs.mkdir(dir, { recursive: true })
  const sourceImage = await copySourceImage(dir, input.sourceImagePath)
  const meta: PaletteMeta = {
    name,
    colors,
    rule: input.rule,
    version: 1,
    updatedAt: new Date().toISOString(),
    ...(sourceImage ? { sourceImage } : {})
  }
  await writeMeta(dir, meta)
  return {
    id: `${PALETTE_FOLDER}/${folder}`,
    name,
    colors,
    rule: input.rule,
    version: 1,
    source: 'user'
  }
}

export async function deletePalette(id: string): Promise<void> {
  if (!id.startsWith(`${PALETTE_FOLDER}/`)) {
    throw new AppError('library.paletteOfficialReadonly')
  }
  const libraryRoot = await getLibraryRoot()
  const palettesRoot = resolve(libraryRoot, PALETTE_FOLDER)
  const target = resolve(libraryRoot, id)
  const prefix = palettesRoot.endsWith(sep)
    ? palettesRoot
    : `${palettesRoot}${sep}`
  if (!target.startsWith(prefix)) {
    throw new AppError('library.palettePathInvalid')
  }
  await fs.rm(target, { recursive: true, force: true })
}
