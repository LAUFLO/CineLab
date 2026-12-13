import { afterEach, describe, expect, it } from 'vitest'
import { promises as fs } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { AssetLibrary, LibraryError } from '../library'

const created: string[] = []

async function tempDir(): Promise<string> {
  const dir = await fs.mkdtemp(join(tmpdir(), 'cinelab-library-'))
  created.push(dir)
  return dir
}

afterEach(async () => {
  await Promise.all(
    created.splice(0).map((dir) => fs.rm(dir, { recursive: true, force: true }))
  )
})

describe('team asset library', () => {
  it('stores assets by content hash and deduplicates', async () => {
    const library = new AssetLibrary(await tempDir())
    const first = await library.add({
      name: 'a.png',
      kind: 'image',
      bytes: Buffer.from('same-bytes'),
      ownerId: 'user_a'
    })
    const second = await library.add({
      name: 'b.png',
      kind: 'image',
      bytes: Buffer.from('same-bytes'),
      ownerId: 'user_b'
    })

    expect(second.id).toBe(first.id)
    expect(first.hash).toMatch(/^[a-f0-9]{64}$/)
    expect(await library.stats()).toMatchObject({ count: 1 })

    const stored = await library.fileFor(first.id)
    expect(stored).toBeTruthy()
    expect(await fs.readFile(stored!.file, 'utf8')).toBe('same-bytes')
  })

  it('lists and filters assets', async () => {
    const library = new AssetLibrary(await tempDir())
    await library.add({
      name: 'hero.png',
      kind: 'image',
      bytes: Buffer.from('image'),
      ownerId: 'user_a',
      tags: ['character', 'hero']
    })
    await library.add({
      name: 'voice.mp3',
      kind: 'audio',
      bytes: Buffer.from('audio'),
      ownerId: 'user_a'
    })

    expect(await library.list()).toHaveLength(2)
    expect(await library.list({ kind: 'image' })).toHaveLength(1)
    expect(await library.list({ query: 'hero' })).toHaveLength(1)
    expect(await library.list({ section: 'official' })).toHaveLength(0)
  })

  it('stores shared config categories and filters by category', async () => {
    const library = new AssetLibrary(await tempDir())
    const workflow = await library.add({
      name: 'wf.json',
      kind: 'text',
      category: 'workflow',
      bytes: Buffer.from('workflow'),
      ownerId: 'user_a'
    })
    await library.add({
      name: 'style.json',
      kind: 'text',
      category: 'style',
      bytes: Buffer.from('style'),
      ownerId: 'user_a'
    })

    expect(workflow.category).toBe('workflow')
    expect(await library.list({ category: 'workflow' })).toHaveLength(1)
    expect(await library.list({ category: 'style' })).toHaveLength(1)
    expect(await library.list({ category: 'template' })).toHaveLength(0)
    await expect(
      library.add({
        name: 'bad.json',
        kind: 'text',
        category: 'nope' as never,
        bytes: Buffer.from('bad'),
        ownerId: 'user_a'
      })
    ).rejects.toThrow(LibraryError)
  })

  it('soft-deletes and restores with owner or admin permission', async () => {
    const library = new AssetLibrary(await tempDir())
    const asset = await library.add({
      name: 'take.mp4',
      kind: 'video',
      bytes: Buffer.from('video'),
      ownerId: 'user_a'
    })

    await expect(library.remove(asset.id, 'user_b', false)).rejects.toThrow(
      LibraryError
    )
    await library.remove(asset.id, 'user_a', false)
    expect(await library.get(asset.id)).toBeNull()
    expect(await library.list()).toHaveLength(0)
    expect(await library.list({ includeDeleted: true })).toHaveLength(1)

    const restored = await library.restore(asset.id, 'user_a', false)
    expect(restored.deletedAt).toBeUndefined()
    expect(await library.list()).toHaveLength(1)
  })

  it('only admins can modify official assets', async () => {
    const library = new AssetLibrary(await tempDir())
    const asset = await library.add({
      name: 'official-style.json',
      kind: 'text',
      bytes: Buffer.from('{"style":true}'),
      ownerId: 'user_a',
      section: 'official'
    })

    await expect(library.remove(asset.id, 'user_a', false)).rejects.toThrow(
      LibraryError
    )
    await library.remove(asset.id, 'user_b', true)
    await expect(library.restore(asset.id, 'user_a', false)).rejects.toThrow(
      LibraryError
    )
    const restored = await library.restore(asset.id, 'user_b', true)
    expect(restored.section).toBe('official')
  })

  it('rejects empty and oversized assets', async () => {
    const library = new AssetLibrary(await tempDir())
    await expect(
      library.add({
        name: 'empty.png',
        kind: 'image',
        bytes: Buffer.alloc(0),
        ownerId: 'user_a'
      })
    ).rejects.toThrow(LibraryError)
  })
})

describe('structured special libraries', () => {
  async function imageAsset(library: AssetLibrary, name: string): Promise<string> {
    const asset = await library.add({
      name,
      kind: 'image',
      bytes: Buffer.from(`img-${name}`),
      ownerId: 'user_a'
    })
    return `team:${asset.id}`
  }

  it('updates asset name/folder/tags with owner permission', async () => {
    const library = new AssetLibrary(await tempDir())
    const asset = await library.add({
      name: 'old.png',
      kind: 'image',
      bytes: Buffer.from('x'),
      ownerId: 'user_a'
    })
    await expect(
      library.updateAsset(asset.id, { name: 'new.png' }, 'user_b', false)
    ).rejects.toThrow(LibraryError)
    const updated = await library.updateAsset(
      asset.id,
      { name: 'new.png', folder: 'characters', tags: ['hero', 'hero', ''] },
      'user_a',
      false
    )
    expect(updated.name).toBe('new.png')
    expect(updated.folder).toBe('characters')
    expect(updated.tags).toEqual(['hero'])
    const root = await library.updateAsset(
      asset.id,
      { folder: '' },
      'user_a',
      false
    )
    expect(root.folder).toBeUndefined()
  })

  it('saves poses with team image refs, categories and permissions', async () => {
    const library = new AssetLibrary(await tempDir())
    const front = await imageAsset(library, 'front.png')
    const side = await imageAsset(library, 'side.png')

    const category = await library.savePoseCategory('自定义分类', 'user_a')
    expect(category.entry.name).toBe('自定义分类')
    await expect(
      library.savePoseCategory('站姿', 'user_a')
    ).rejects.toThrow(LibraryError)

    const group = await library.savePose(
      {
        name: '我的坐姿',
        nameEn: 'Sitting',
        category: '自定义分类',
        views: [
          { angle: '正面', image: front },
          { angle: '侧面', image: side }
        ]
      },
      'user_a',
      false
    )
    expect(group.id).toMatch(/^pose_/)
    expect(group.views).toHaveLength(2)
    expect(group.cover).toBe(front)
    expect(await library.listPoses()).toHaveLength(1)

    // 重名拒绝、跨用户编辑拒绝、非法图片引用拒绝、未知分类拒绝
    await expect(
      library.savePose(
        {
          name: '我的坐姿',
          category: '自定义分类',
          views: [{ angle: '正面', image: front }]
        },
        'user_a',
        false
      )
    ).rejects.toThrow(LibraryError)
    await expect(
      library.savePose(
        {
          id: group.id,
          name: '改名',
          category: '自定义分类',
          views: [{ angle: '正面', image: side }]
        },
        'user_b',
        false
      )
    ).rejects.toThrow(LibraryError)
    await expect(
      library.savePose(
        {
          name: '另一姿势',
          category: '自定义分类',
          views: [{ angle: '正面', image: 'poses/local/front.png' }]
        },
        'user_a',
        false
      )
    ).rejects.toThrow(LibraryError)
    await expect(
      library.savePose(
        {
          name: '另一姿势',
          category: '不存在的分类',
          views: [{ angle: '正面', image: front }]
        },
        'user_a',
        false
      )
    ).rejects.toThrow(LibraryError)

    // 改名分类级联回写组
    const renamed = await library.renamePoseCategory('自定义分类', '新分类')
    expect(renamed.entry.name).toBe('新分类')
    const poses = await library.listPoses()
    expect(poses[0]?.category).toBe('新分类')
    await expect(
      library.deletePoseCategory('新分类')
    ).rejects.toThrow(LibraryError)

    await expect(library.deletePose(group.id, 'user_b', false)).rejects.toThrow(
      LibraryError
    )
    await library.deletePose(group.id, 'user_a', false)
    expect(await library.listPoses()).toHaveLength(0)
    await library.deletePoseCategory('新分类')
    expect(await library.listPoseCategories()).toHaveLength(0)
  })

  it('saves styles/templates/palettes with validation and ownership', async () => {
    const library = new AssetLibrary(await tempDir())
    const cover = await imageAsset(library, 'cover.png')

    const style = await library.saveStyle(
      { name: '团队风格', category: '电影感', prompt: 'cinematic', cover },
      'user_a',
      false
    )
    expect(style.id).toMatch(/^style_/)
    expect(style.cover).toBe(cover)
    await expect(
      library.saveStyle(
        { name: '团队风格', category: '电影感', prompt: 'x', cover },
        'user_b',
        false
      )
    ).rejects.toThrow(LibraryError)
    await expect(
      library.saveStyle(
        { id: style.id, name: '改', category: '电影感', prompt: 'x' },
        'user_b',
        false
      )
    ).rejects.toThrow(LibraryError)
    await expect(
      library.saveStyle(
        { name: '无封面', category: '电影感', prompt: 'x' },
        'user_a',
        false
      )
    ).rejects.toThrow(LibraryError)
    await expect(
      library.saveStyle(
        { name: '坏分类', category: '不存在', prompt: 'x', cover },
        'user_a',
        false
      )
    ).rejects.toThrow(LibraryError)

    const template = await library.saveTemplate(
      { name: '团队模板', kind: 'image', prompt: 'a prompt' },
      'user_a',
      false
    )
    expect(template.id).toMatch(/^tpl_/)
    await expect(
      library.saveTemplate(
        { name: '团队模板', kind: 'video', prompt: 'other' },
        'user_b',
        false
      )
    ).rejects.toThrow(LibraryError)
    await expect(
      library.saveTemplate(
        { name: '坏类型', kind: 'stage' as never, prompt: 'x' },
        'user_a',
        false
      )
    ).rejects.toThrow(LibraryError)
    await library.deleteTemplate(template.id, 'user_a', false)
    expect(await library.listTemplates()).toHaveLength(0)

    const palette = await library.savePalette(
      { name: '团队配色', colors: ['#112233', '#445566'], rule: 'custom' },
      'user_a',
      false
    )
    expect(palette.id).toMatch(/^pal_/)
    expect(palette.colors).toEqual(['#112233', '#445566'])
    await expect(
      library.savePalette(
        { name: '团队配色', colors: ['#000000'], rule: 'custom' },
        'user_b',
        false
      )
    ).rejects.toThrow(LibraryError)
    await expect(
      library.savePalette(
        { name: '坏颜色', colors: ['red'], rule: 'custom' },
        'user_a',
        false
      )
    ).rejects.toThrow(LibraryError)
    await expect(library.deletePalette(palette.id, 'user_b', false)).rejects.toThrow(
      LibraryError
    )
    await library.deletePalette(palette.id, 'user_a', false)
    expect(await library.listPalettes()).toHaveLength(0)
  })

  it('stores workflows as content-addressed packages without size cap', async () => {
    const library = new AssetLibrary(await tempDir())
    const pkg = {
      version: 1,
      id: 'local-wf-uuid',
      name: '示例工作流',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      canvas: { nodes: [], edges: [] },
      stages: {},
      meta: {
        nodeCount: 0,
        edgeCount: 0,
        generationCount: 0,
        uploadSlotCount: 0,
        missingGlobalAssets: 0,
        sizeBytes: 0
      }
    }
    const bytes = Buffer.from(JSON.stringify(pkg))
    const entry = await library.createWorkflow(
      { name: '示例工作流', packageBytes: bytes, thumbnailSvg: '<svg/>' },
      'user_a'
    )
    expect(entry.id).toMatch(/^wf_/)
    expect(entry.packageHash).toMatch(/^[a-f0-9]{64}$/)
    const roundTrip = await library.workflowPackageBytes(entry.id)
    expect(roundTrip?.toString('utf8')).toBe(bytes.toString('utf8'))

    const renamed = await library.updateWorkflowMeta(
      entry.id,
      { name: '改名工作流' },
      'user_a',
      false
    )
    expect(renamed.name).toBe('改名工作流')
    await expect(
      library.updateWorkflowMeta(entry.id, { name: 'x' }, 'user_b', false)
    ).rejects.toThrow(LibraryError)

    await expect(
      library.createWorkflow(
        { name: '坏包', packageBytes: Buffer.from('not json') },
        'user_a'
      )
    ).rejects.toThrow(LibraryError)

    await library.deleteWorkflow(entry.id, 'user_a', false)
    expect(await library.listWorkflows()).toHaveLength(0)
    expect(await library.workflowPackageBytes(entry.id)).toBeNull()
  })
})
