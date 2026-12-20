import { mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({
  nativeImage: {
    createFromBuffer: () => ({
      isEmpty: () => true,
      getSize: () => ({ width: 0, height: 0 }),
      resize: () => ({ toPNG: () => Buffer.alloc(0) }),
      toPNG: () => Buffer.alloc(0)
    }),
    createFromPath: () => ({
      isEmpty: () => false,
      getSize: () => ({ width: 640, height: 480 }),
      resize: () => ({ toPNG: () => Buffer.from('thumb') })
    })
  }
}))
vi.mock('../../media/ffmpeg', () => ({ probeMedia: async () => ({}) }))

import { ingestAsset, ingestAssetFile } from '../ingest'

describe('ingestAsset model kind', () => {
  it('把 GLB 写入 assets/model 并返回项目内 .glb 路径', async () => {
    const root = await mkdtemp(join(tmpdir(), 'cinelab-model-'))
    const data = Buffer.from('glTF-test')
    const asset = await ingestAsset({
      projectPath: root,
      data,
      kind: 'model',
      mime: 'model/gltf-binary',
      model: '导入'
    })

    expect(asset.kind).toBe('model')
    expect(asset.path).toMatch(/^assets\/model\/[a-f0-9]{32}\.glb$/)
    expect(await readFile(join(root, asset.path))).toEqual(data)
  })

  it('gltf+json 使用 .gltf 扩展名', async () => {
    const root = await mkdtemp(join(tmpdir(), 'cinelab-model-'))
    const asset = await ingestAsset({
      projectPath: root,
      data: Buffer.from('{}'),
      kind: 'model',
      mime: 'model/gltf+json',
      model: '导入'
    })
    expect(asset.path).toMatch(/\.gltf$/)
  })
})

describe('ingestAsset audio kind', () => {
  it('writes OGG audio under assets/aud with the .ogg extension', async () => {
    const root = await mkdtemp(join(tmpdir(), 'cinelab-audio-'))
    const data = Buffer.from('ogg-test')
    const asset = await ingestAsset({
      projectPath: root,
      data,
      kind: 'audio',
      mime: 'audio/ogg',
      model: 'Custom Audio'
    })

    expect(asset.kind).toBe('audio')
    expect(asset.path).toMatch(/^assets\/aud\/[a-f0-9]{32}\.ogg$/)
    expect(await readFile(join(root, asset.path))).toEqual(data)
  })
})

describe('ingestAssetFile', () => {
  it('把本地图片复制到项目 assets/img 并生成缩略图', async () => {
    const root = await mkdtemp(join(tmpdir(), 'cinelab-file-'))
    const projectRoot = join(root, 'project')
    const source = join(root, 'photo.png')
    const data = Buffer.from('image-bytes')
    await writeFile(source, data)

    const asset = await ingestAssetFile({
      projectPath: projectRoot,
      sourcePath: source,
      model: '本地上传'
    })

    expect(asset.kind).toBe('image')
    expect(asset.path).toMatch(/^assets\/img\/[a-f0-9]{32}\.png$/)
    expect(asset.thumbPath).toMatch(/^assets\/thumb\/[a-f0-9]{32}\.png$/)
    expect(asset.width).toBe(640)
    expect(asset.height).toBe(480)
    expect(await readFile(join(projectRoot, asset.path))).toEqual(data)
    expect(
      await readFile(join(projectRoot, asset.thumbPath as string))
    ).toEqual(Buffer.from('thumb'))
  })

  it('同一内容重复入项目时复用同一路径', async () => {
    const root = await mkdtemp(join(tmpdir(), 'cinelab-file-'))
    const projectRoot = join(root, 'project')
    const source = join(root, 'photo.png')
    await writeFile(source, Buffer.from('same-image'))

    const first = await ingestAssetFile({
      projectPath: projectRoot,
      sourcePath: source,
      model: '本地上传'
    })
    const second = await ingestAssetFile({
      projectPath: projectRoot,
      sourcePath: source,
      model: '本地上传'
    })

    expect(second.path).toBe(first.path)
  })

  it('拒绝不支持的文件类型', async () => {
    const root = await mkdtemp(join(tmpdir(), 'cinelab-file-'))
    const source = join(root, 'note.txt')
    await writeFile(source, 'not media')

    await expect(
      ingestAssetFile({
        projectPath: join(root, 'project'),
        sourcePath: source,
        model: '本地上传'
      })
    ).rejects.toThrow()
  })
})
