import { promises as fs } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { describe, expect, it } from 'vitest'
import type { ModelsFile } from '@shared/models-file'
import {
  migrateModelsFile,
  migrateModelsFileOnDisk
} from '../model-params'

function modelsFile(): ModelsFile {
  return {
    version: 1,
    providers: [
      {
        id: 'p1',
        name: 'Agnes',
        baseUrl: 'https://example.com/v1',
        models: [
          {
            id: 'doubao-seedream-5-5',
            preset: 'doubao-seedream-5-5',
            remoteModel: 'doubao-seedream-5-5-261028',
            params: [
              {
                key: 'layer_max_images',
                label: '图层数量',
                type: 'number'
              }
            ],
            extraBody: {
              layer_decomposition_options: {
                max_images: '{{params.layer_max_images}}'
              }
            },
            omitBody: ['n']
          }
        ]
      }
    ]
  }
}

describe('migrateModelsFile', () => {
  it('moves extraBody mappings into param keys and removes Seedream n', () => {
    const file = modelsFile()
    const result = migrateModelsFile(file)

    expect(result.changed).toBe(true)
    expect(file.providers[0].models[0].extraBody).toBeUndefined()
    expect(file.providers[0].models[0].omitBody).toBeUndefined()
    expect(file.providers[0].models[0].params?.[0].key).toBe(
      'layer_decomposition_options.max_images'
    )
    expect(file.providers[0].models[0].params?.[0].legacyKey).toBe('layer_max_images')
  })

  it('migrates Agnes duration/ratio/resolution keys to wire names', () => {
    const file: ModelsFile = {
      version: 1,
      providers: [
        {
          id: 'p1',
          name: 'Agnes',
          baseUrl: 'https://example.com/v1',
          models: [
            {
              id: 'agnes-video-2.5-flash',
              preset: 'agnes-video-2.5-flash',
              remoteModel: 'agnes-video-2.5-flash',
              params: [
                { key: 'duration', label: '时长', type: 'number' },
                { key: 'ratio', label: '比例', type: 'text' },
                { key: 'resolution', label: '分辨率', type: 'text' },
                {
                  key: 'generate_audio',
                  label: '生成音频',
                  type: 'boolean'
                }
              ]
            }
          ]
        }
      ]
    }

    const result = migrateModelsFile(file)
    expect(result.changed).toBe(true)

    const params = file.providers[0].models[0].params ?? []
    expect(params.map((param) => param.key)).toEqual([
      'seconds',
      'aspect_ratio',
      'size',
      'generate_audio'
    ])
    expect(params.map((param) => param.legacyKey)).toEqual([
      'duration',
      'ratio',
      'resolution',
      undefined
    ])
  })

  it('keeps fixed extraBody values and reports a warning', () => {
    const file = modelsFile()
    file.providers[0].models[0].id = 'custom-model'
    delete file.providers[0].models[0].preset
    file.providers[0].models[0].remoteModel = 'custom-model'
    file.providers[0].models[0].extraBody = {
      watermark: false
    }
    file.providers[0].models[0].omitBody = undefined

    const result = migrateModelsFile(file)

    expect(result.changed).toBe(false)
    expect(file.providers[0].models[0].extraBody).toEqual({ watermark: false })
    expect(result.warnings.join('\n')).toContain('固定值')
  })

  it('backs up and writes the migrated file', async () => {
    const dir = await fs.mkdtemp(join(tmpdir(), 'cinelab-migrate-'))
    const file = join(dir, 'models.json')
    const source = modelsFile()
    await fs.writeFile(file, JSON.stringify(source, null, 2), 'utf8')

    const result = await migrateModelsFileOnDisk(file, source)
    expect(result.changed).toBe(true)

    const raw = JSON.parse(await fs.readFile(file, 'utf8')) as ModelsFile
    expect(raw.providers[0].models[0].extraBody).toBeUndefined()
    expect(raw.providers[0].models[0].params?.[0].key).toBe(
      'layer_decomposition_options.max_images'
    )

    const entries = await fs.readdir(dir)
    expect(entries.some((name) => name.startsWith('models.json.bak-'))).toBe(
      true
    )
  })
})
