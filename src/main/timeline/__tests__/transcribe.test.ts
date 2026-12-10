import { describe, expect, it } from 'vitest'
import { mergeWhisperTokens } from '../transcribe'

describe('mergeWhisperTokens', () => {
  it('merges -ojf tokens into words by leading-space boundary', () => {
    const words = mergeWhisperTokens([
      { offsets: { from: 0, to: 50 }, text: '[_BEG_]' },
      { offsets: { from: 100, to: 400 }, text: ' Hello' },
      { offsets: { from: 450, to: 800 }, text: ' world' },
      { offsets: { from: 800, to: 900 }, text: '!' },
      { offsets: { from: 900, to: 950 }, text: '[_TT_0]' }
    ])
    expect(words).toEqual([
      { startMs: 100, endMs: 400, text: 'Hello' },
      { startMs: 450, endMs: 900, text: 'world!' }
    ])
  })

  it('falls back to timestamps when offsets are absent', () => {
    const words = mergeWhisperTokens([
      {
        timestamps: { from: '00:00:01,000', to: '00:00:01,500' },
        text: '你好'
      },
      {
        timestamps: { from: '00:00:01,500', to: '00:00:02,000' },
        text: '世界'
      }
    ])
    expect(words).toEqual([
      { startMs: 1000, endMs: 2000, text: '你好世界' }
    ])
  })

  it('merges a real -ojf token sequence (whisper-cli output shape)', () => {
    // 取自 whisper-cli -ojf 对真实人声 wav 的实测输出（large-v3-turbo）
    const words = mergeWhisperTokens([
      { offsets: { from: 0, to: 0 }, text: '[_BEG_]' },
      { offsets: { from: 110, to: 280 }, text: ' This' },
      { offsets: { from: 280, to: 420 }, text: ' is' },
      { offsets: { from: 420, to: 460 }, text: ' a' },
      { offsets: { from: 540, to: 730 }, text: ' test' },
      { offsets: { from: 810, to: 1140 }, text: ' audio' },
      { offsets: { from: 2720, to: 3160 }, text: ' video' },
      { offsets: { from: 3320, to: 3320 }, text: '.' },
      { offsets: { from: 3320, to: 3320 }, text: '[_TT_166]' }
    ])
    expect(words).toEqual([
      { startMs: 110, endMs: 280, text: 'This' },
      { startMs: 280, endMs: 420, text: 'is' },
      { startMs: 420, endMs: 460, text: 'a' },
      { startMs: 540, endMs: 730, text: 'test' },
      { startMs: 810, endMs: 1140, text: 'audio' },
      // 零长标点 token 沿用 segmentRange 的至少 1ms 规则，endMs=3321
      { startMs: 2720, endMs: 3321, text: 'video.' }
    ])
  })

  it('returns empty for missing tokens', () => {
    expect(mergeWhisperTokens(undefined)).toEqual([])
    expect(mergeWhisperTokens([])).toEqual([])
    expect(mergeWhisperTokens([{ text: '  ' }, { text: '[_BEG_]' }])).toEqual(
      []
    )
  })
})
