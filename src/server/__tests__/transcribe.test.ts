import { describe, expect, it } from 'vitest'
import { formatSrt, parseWhisperJson } from '../transcribe'

describe('whisper transcription helpers', () => {
  it('parses offsets and timestamp segments', () => {
    const result = parseWhisperJson({
      result: { language: 'zh' },
      transcription: [
        { offsets: { from: 0, to: 1200 }, text: ' 你好 ' },
        {
          timestamps: { from: '00:00:02,500', to: '00:00:04,000' },
          text: 'world'
        },
        { offsets: { from: 5, to: 10 }, text: '   ' }
      ]
    })
    expect(result.language).toBe('zh')
    expect(result.segments).toEqual([
      { startMs: 0, endMs: 1200, text: '你好' },
      { startMs: 2500, endMs: 4000, text: 'world' }
    ])
  })

  it('formats SRT', () => {
    expect(
      formatSrt([
        { startMs: 0, endMs: 1200, text: '你好' },
        { startMs: 3723500, endMs: 3724000, text: 'end' }
      ])
    ).toBe(
      '1\n00:00:00,000 --> 00:00:01,200\n你好\n\n' +
        '2\n01:02:03,500 --> 01:02:04,000\nend\n'
    )
  })
})
