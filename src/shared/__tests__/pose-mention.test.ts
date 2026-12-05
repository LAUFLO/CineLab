import { describe, expect, it } from 'vitest'
import {
  hasPoseMention,
  removePoseMention,
  stripPoseMentions
} from '@shared/pose-mention'
import type { PoseRef } from '@shared/pose-schema'

const ref: PoseRef = {
  poseId: 'std_P001_front',
  groupId: 'std_P001',
  mention: '后仰坐・单膝立起·正面',
  mentionEn: 'Sitting leaning back·正面',
  name: '后仰坐・单膝立起',
  nameEn: 'Sitting leaning back',
  angle: '正面',
  path: 'images/std_P001_front.webp',
  scope: 'official',
  cover: 'covers/std_P001_front.webp',
  source: 'official'
}

describe('pose mentions', () => {
  it('strips Chinese and English mentions before generation', () => {
    expect(
      stripPoseMentions(`参考 @${ref.mention} 和 @${ref.mentionEn} 生成`, [ref])
    ).toBe('参考 和 生成')
  })

  it('strips legacy narrow-dot mentions', () => {
    expect(
      stripPoseMentions('参考 @后仰坐・单膝立起·正面 生成', [ref])
    ).toBe('参考 生成')
  })

  it('leaves unrelated mentions alone', () => {
    expect(stripPoseMentions('@画布节点 生成', [ref])).toBe('@画布节点 生成')
  })

  it('detects a remaining mention', () => {
    expect(hasPoseMention(`@${ref.mention}`, ref)).toBe(true)
    expect(hasPoseMention('没有引用', ref)).toBe(false)
  })

  it('removes a single mention', () => {
    expect(removePoseMention(`前 @${ref.mention} 后`, ref)).toBe('前 后')
  })
})
