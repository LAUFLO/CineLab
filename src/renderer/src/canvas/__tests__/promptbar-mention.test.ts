import { describe, expect, it } from 'vitest'
import { dedupeMentionItems, type MentionItem } from '../promptbar-model'

function item(overrides: Partial<MentionItem>): MentionItem {
  return {
    key: 'node:1',
    name: 'same-file',
    group: '已引用',
    kind: 'image',
    ...overrides
  }
}

describe('dedupeMentionItems', () => {
  it('同一 scope:path 只保留画布节点', () => {
    const node = item({
      key: 'node:image_1',
      path: 'scenes/photo.png',
      scope: 'global'
    })
    const asset = item({
      key: 'asset:scenes/photo.png',
      path: 'scenes/photo.png',
      scope: 'global'
    })

    expect(dedupeMentionItems([node, asset])).toEqual([node])
  })

  it('不同 scope 的同一相对路径都保留', () => {
    const project = item({
      key: 'node:image_1',
      path: 'assets/img/photo.png',
      scope: 'project'
    })
    const global = item({
      key: 'asset:assets/img/photo.png',
      path: 'assets/img/photo.png',
      scope: 'global'
    })

    expect(dedupeMentionItems([project, global])).toEqual([project, global])
  })

  it('角色条目不参与文件去重', () => {
    const node = item({
      key: 'node:image_1',
      path: 'characters/hero.png',
      scope: 'global'
    })
    const character = item({
      key: 'character:hero',
      name: 'Hero',
      group: '角色',
      path: 'characters/hero.png',
      scope: 'global'
    })

    expect(dedupeMentionItems([node, character])).toEqual([node, character])
  })

  it('文本条目只按 key 去重', () => {
    const text = item({
      key: 'text:1',
      name: '提示词',
      group: '画布',
      kind: 'text',
      path: undefined,
      scope: undefined
    })
    const duplicate = { ...text, name: '重复' }

    expect(dedupeMentionItems([text, duplicate])).toEqual([text])
  })

  it('同一 scope:path 在不同分组也只保留第一条', () => {
    const node = item({
      key: 'node:image_1',
      group: '已引用',
      path: 'assets/img/photo.png',
      scope: 'project'
    })
    const library = item({
      key: 'asset:assets/img/photo.png',
      group: '资产库',
      path: 'assets/img/photo.png',
      scope: 'project'
    })

    expect(dedupeMentionItems([node, library])).toEqual([node])
  })
})
