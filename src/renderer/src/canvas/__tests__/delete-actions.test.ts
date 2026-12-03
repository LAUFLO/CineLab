// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import type { CanvasNode } from '../../stores/canvas'
import { collectDeleteTarget } from '../delete-actions'

const group = {
  id: 'group-1',
  type: 'group',
  position: { x: 0, y: 0 },
  data: { title: '组', color: 'blue' },
  selected: false
} as unknown as CanvasNode

function child(id: string, selected: boolean): CanvasNode {
  return {
    id,
    type: 'cine',
    parentId: 'group-1',
    position: { x: 0, y: 0 },
    selected,
    data: {
      kind: 'image',
      title: id,
      status: 'done',
      templates: []
    }
  } as unknown as CanvasNode
}

describe('collectDeleteTarget', () => {
  it('把子节点全部选中的分组一起加入删除范围', () => {
    const target = collectDeleteTarget([
      group,
      child('a', true),
      child('b', true)
    ])
    expect([...target.ids].sort()).toEqual(['a', 'b', 'group-1'])
  })

  it('只选中部分子节点时保留分组', () => {
    const target = collectDeleteTarget([
      group,
      child('a', true),
      child('b', false)
    ])
    expect([...target.ids]).toEqual(['a'])
  })
})
