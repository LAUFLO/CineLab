import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import ffmpegPath from 'ffmpeg-static'
import { parseStudySfxPeaks } from '../service'

function line(time: number, db: number | string): string {
  return [
    `frame:0    pts:${Math.round(time * 44100)}    pts_time:${time}`,
    `lavfi.astats.Overall.RMS_level=${db}`
  ].join('\n')
}

describe('parseStudySfxPeaks', () => {
  it('detects peak segments above the median and merges neighbours', () => {
    const captured = [
      line(0, -30),
      line(1, -31),
      line(2, -29),
      line(3, -30),
      line(4, -30),
      line(5, -8),
      line(6, -10),
      line(7, -30),
      line(8, -29),
      line(9, -30),
      line(10, -16),
      line(11, -30)
    ].join('\n')
    const events = parseStudySfxPeaks(captured)
    expect(events).toEqual([
      { time: 5, type: 'peak', event: '强' },
      { time: 10, type: 'peak', event: '中' }
    ])
  })

  it('returns empty when there is no astats output', () => {
    expect(parseStudySfxPeaks('ffmpeg banner only')).toEqual([])
  })

  it('handles -inf samples', () => {
    const captured = [line(0, '-inf'), line(1, -30), line(2, -30)].join('\n')
    expect(parseStudySfxPeaks(captured)).toEqual([])
  })

  it('end-to-end: detects the boosted segment in a real wav', async () => {
    if (!ffmpegPath) throw new Error('ffmpeg-static binary missing')
    const dir = mkdtempSync(join(tmpdir(), 'cslb-sfx-'))
    const wav = join(dir, 'test.wav')
    try {
      execFileSync(
        ffmpegPath,
        [
          '-y',
          '-f',
          'lavfi',
          '-i',
          'sine=frequency=440:sample_rate=44100:duration=3',
          '-f',
          'lavfi',
          '-i',
          'anullsrc=r=44100:cl=mono:d=3',
          '-f',
          'lavfi',
          '-i',
          'sine=frequency=880:sample_rate=44100:duration=3',
          '-filter_complex',
          '[2:a]volume=8[2v];[0:a][1:a][2v]concat=n=3:v=0:a=1[out]',
          '-map',
          '[out]',
          '-c:a',
          'pcm_s16le',
          wav
        ],
        { stdio: 'ignore' }
      )
      // 与 detectStudySfx 相同的滤镜链；直调二进制绕开测试环境里不可用的 electron app
      const stdout = execFileSync(
        ffmpegPath,
        [
          '-i',
          wav,
          '-vn',
          '-af',
          'aresample=44100,astats=metadata=1:reset=1,ametadata=print:key=lavfi.astats.Overall.RMS_level:file=-',
          '-f',
          'null',
          '-'
        ],
        { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }
      )
      const events = parseStudySfxPeaks(stdout)
      // 帧对齐使第三段首帧可能落在 5.x 秒桶，时间按 ±1s 近似断言
      expect(events).toHaveLength(1)
      expect(events[0].type).toBe('peak')
      expect(events[0].event).toBe('中')
      expect(events[0].time).toBeGreaterThanOrEqual(5)
      expect(events[0].time).toBeLessThanOrEqual(6)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  }, 60000)
})
