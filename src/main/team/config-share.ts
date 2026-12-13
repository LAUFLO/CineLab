import { promises as fs } from 'node:fs'
import { basename, dirname, extname, join } from 'node:path'
import { randomUUID } from 'node:crypto'
import type {
  TeamAssetCategory,
  TeamLibraryImportResult,
  TeamLibraryUpload
} from '@shared/team-schema'
import { AppError } from '@shared/errors'
import type { ModelsFile, ModelsFileProvider } from '@shared/models-file'
import {
  mergeModelPreset,
  sanitizeProviderForShare
} from '@shared/model-presets'
import type { PromptTemplate } from '@shared/library-schema'
import {
  enqueueModelsWrite,
  loadModelsConfig,
  modelsFilePath
} from '../settings/models-config'
import { getLibraryRoot } from '../library/config'
import { listStyles, saveStyle } from '../library/styles'
import { listTemplates, saveTemplate } from '../library/templates'
import {
  exportWorkflowZip,
  importWorkflowZip,
  listWorkflows
} from '../library/workflows'

interface StyleBundle {
  version: 1
  category: 'style'
  name: string
  styleCategory: string
  prompt: string
  coverName: string
  coverData: string
}

interface TemplateBundle {
  version: 1
  category: 'template'
  name: string
  kind: PromptTemplate['kind']
  prompt: string
}

interface ModelPresetBundle {
  version: 1
  category: 'model'
  name: string
  providers: ModelsFileProvider[]
}

function extensionOf(file: string): string {
  const ext = extname(file).toLowerCase()
  return ['.png', '.jpg', '.jpeg', '.webp', '.gif', '.bmp'].includes(ext)
    ? ext
    : '.png'
}

function uploadName(name: string, suffix: string): string {
  return `${name.replace(/[\\/:*?"<>|]/g, '-').slice(0, 120)}.${suffix}`
}

export async function buildSharePayload(input: {
  category: TeamAssetCategory
  id: string
}): Promise<{ upload: TeamLibraryUpload; previewName: string }> {
  const { category, id } = input
  if (category === 'workflow') {
    const summary = (await listWorkflows()).find((item) => item.slug === id)
    if (!summary) throw new AppError('team.requestFailed', { message: 'workflow_not_found' })
    const file = join(
      process.env.CINELAB_TMP ?? process.env.TEMP ?? process.env.TMPDIR ?? '.',
      `cinelab-share-${randomUUID()}.zip`
    )
    try {
      await exportWorkflowZip(id, file)
      const bytes = await fs.readFile(file)
      return {
        upload: {
          name: uploadName(summary.name, 'workflow.zip'),
          kind: 'text',
          category,
          folder: 'workflows',
          tags: ['workflow'],
          data: bytes.toString('base64')
        },
        previewName: summary.name
      }
    } finally {
      await fs.rm(file, { force: true }).catch(() => undefined)
    }
  }

  if (category === 'style') {
    const style = (await listStyles()).find(
      (item) => item.id === id && item.source === 'user'
    )
    if (!style) throw new AppError('team.requestFailed', { message: 'style_not_found' })
    const libraryRoot = await getLibraryRoot()
    const coverFile = join(libraryRoot, ...style.cover.split('/'))
    const cover = await fs.readFile(coverFile)
    const bundle: StyleBundle = {
      version: 1,
      category: 'style',
      name: style.name,
      styleCategory: style.category,
      prompt: style.prompt,
      coverName: basename(coverFile),
      coverData: cover.toString('base64')
    }
    return {
      upload: {
        name: uploadName(style.name, 'style.json'),
        kind: 'text',
        category,
        folder: 'styles',
        tags: ['style'],
        data: Buffer.from(JSON.stringify(bundle)).toString('base64')
      },
      previewName: style.name
    }
  }

  if (category === 'model') {
    const { providers } = await loadModelsConfig()
    if (providers.length === 0) {
      throw new AppError('team.requestFailed', {
        message: 'models_not_configured'
      })
    }
    const shared = providers.map(sanitizeProviderForShare)
    const modelCount = shared.reduce((sum, item) => sum + item.models.length, 0)
    const name = `模型参数预设（${modelCount} 个模型）`
    const bundle: ModelPresetBundle = {
      version: 1,
      category: 'model',
      name,
      providers: shared
    }
    return {
      upload: {
        name: uploadName(name, 'models.json'),
        kind: 'text',
        category,
        tags: ['model', 'preset'],
        data: Buffer.from(JSON.stringify(bundle)).toString('base64')
      },
      previewName: name
    }
  }

  if (category === 'project') {
    throw new AppError('team.requestFailed', {
      message: 'project_template_requires_server'
    })
  }

  const template = (await listTemplates()).find(
    (item) => item.id === id && item.source === 'user'
  )
  if (!template) {
    throw new AppError('team.requestFailed', { message: 'template_not_found' })
  }
  const bundle: TemplateBundle = {
    version: 1,
    category: 'template',
    name: template.name,
    kind: template.kind,
    prompt: template.prompt
  }
  return {
    upload: {
      name: uploadName(template.name, 'template.json'),
      kind: 'text',
      category,
      folder: 'prompts',
      tags: ['template'],
      data: Buffer.from(JSON.stringify(bundle)).toString('base64')
    },
    previewName: template.name
  }
}

function parseBundle<T>(bytes: Buffer, category: TeamAssetCategory): T {
  let raw: unknown
  try {
    raw = JSON.parse(bytes.toString('utf8'))
  } catch {
    throw new AppError('team.requestFailed', { message: 'invalid_config' })
  }
  if (!raw || typeof raw !== 'object') {
    throw new AppError('team.requestFailed', { message: 'invalid_config' })
  }
  const bundle = raw as Record<string, unknown>
  if (bundle.version !== 1 || bundle.category !== category) {
    throw new AppError('team.requestFailed', { message: 'invalid_config' })
  }
  return bundle as T
}

async function withUniqueName<T>(
  name: string,
  run: (name: string) => Promise<T>
): Promise<T> {
  let current = name
  for (let index = 0; index < 20; index += 1) {
    try {
      return await run(current)
    } catch (error) {
      const duplicate =
        error instanceof AppError &&
        (String(error.code).includes('Duplicate') ||
          String(error.code).includes('duplicate'))
      if (!duplicate) throw error
      current = `${name}（团队 ${index + 2}）`
    }
  }
  throw new AppError('team.requestFailed', { message: 'name_conflict' })
}

export async function importSharePayload(input: {
  category: TeamAssetCategory
  assetName: string
  bytes: Buffer
}): Promise<TeamLibraryImportResult> {
  const { category, bytes } = input

  if (category === 'workflow') {
    const file = join(
      process.env.CINELAB_TMP ?? process.env.TEMP ?? process.env.TMPDIR ?? '.',
      `cinelab-import-${randomUUID()}.zip`
    )
    try {
      await fs.writeFile(file, bytes)
      const result = await importWorkflowZip(file)
      return {
        category,
        name: result.summary.name,
        warnings: result.warnings
      }
    } finally {
      await fs.rm(file, { force: true }).catch(() => undefined)
    }
  }

  if (category === 'style') {
    const bundle = parseBundle<StyleBundle>(bytes, 'style')
    if (
      !bundle.name ||
      !bundle.prompt ||
      !bundle.styleCategory ||
      !bundle.coverData
    ) {
      throw new AppError('team.requestFailed', { message: 'invalid_config' })
    }
    const coverFile = join(
      process.env.CINELAB_TMP ?? process.env.TEMP ?? process.env.TMPDIR ?? '.',
      `cinelab-style-${randomUUID()}${extensionOf(bundle.coverName)}`
    )
    try {
      await fs.writeFile(coverFile, Buffer.from(bundle.coverData, 'base64'))
      const saved = await withUniqueName(bundle.name, (name) =>
        saveStyle({
          name,
          category: bundle.styleCategory,
          prompt: bundle.prompt,
          coverSourcePath: coverFile
        })
      )
      return { category, name: saved.name }
    } finally {
      await fs.rm(coverFile, { force: true }).catch(() => undefined)
    }
  }

  if (category === 'model') {
    const bundle = parseBundle<ModelPresetBundle>(bytes, 'model')
    if (
      !Array.isArray(bundle.providers) ||
      bundle.providers.length === 0 ||
      !bundle.providers.every(
        (provider) =>
          provider &&
          typeof provider.id === 'string' &&
          typeof provider.baseUrl === 'string' &&
          Array.isArray(provider.models)
      )
    ) {
      throw new AppError('team.requestFailed', { message: 'invalid_config' })
    }
    const file = modelsFilePath()
    const name = bundle.name?.trim() || '模型参数预设'
    await enqueueModelsWrite(async () => {
      let current: ModelsFile = { version: 1, providers: [] }
      try {
        const parsed = JSON.parse(await fs.readFile(file, 'utf8')) as ModelsFile
        if (Array.isArray(parsed.providers)) current = parsed
      } catch {
        // 本地还没有 models.json 时直接创建
      }
      const providers = mergeModelPreset(current.providers, bundle.providers)
      await fs.mkdir(dirname(file), { recursive: true })
      const temp = `${file}.${process.pid}.team.tmp`
      await fs.writeFile(
        temp,
        JSON.stringify({ version: current.version ?? 1, providers }, null, 2),
        'utf8'
      )
      await fs.rename(temp, file)
    })
    return { category, name }
  }

  if (category === 'project') {
    throw new AppError('team.requestFailed', {
      message: 'project_template_requires_server'
    })
  }

  const bundle = parseBundle<TemplateBundle>(bytes, 'template')
  if (!bundle.name || !bundle.prompt) {
    throw new AppError('team.requestFailed', { message: 'invalid_config' })
  }
  const saved = await withUniqueName(bundle.name, (name) =>
    saveTemplate({
      name,
      kind: bundle.kind === 'text' ||
        bundle.kind === 'video' ||
        bundle.kind === 'audio'
        ? bundle.kind
        : 'image',
      prompt: bundle.prompt
    })
  )
  return { category, name: saved.name }
}
