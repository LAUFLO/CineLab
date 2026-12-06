import { describe, expect, it } from 'vitest'
import type { ModelDef } from '../provider-schema'
import { validateOutputContract } from '../output/validation'

function imageModel(output: ModelDef['output']): ModelDef {
  return {
    id: 'image',
    name: 'Image',
    capability: 'image.t2i',
    remoteModel: 'image',
    params: [],
    output
  }
}

function videoModel(output: ModelDef['output']): ModelDef {
  return {
    id: 'video',
    name: 'Video',
    capability: 'video.t2v',
    remoteModel: 'video',
    params: [],
    output
  }
}

describe('validateOutputContract', () => {
  it('accepts a complete ratio-size-map contract', () => {
    const result = validateOutputContract(
      imageModel({
        strategy: 'ratio-size-map',
        wire: { size: 'size' },
        ratios: ['1:1', '16:9'],
        resolutions: ['1K', '2K'],
        presets: [
          { tier: '1K', ratio: '16:9', width: 1424, height: 800 }
        ]
      })
    )

    expect(result.errors).toEqual([])
  })

  it('reports missing ratios and invalid preset dimensions', () => {
    const result = validateOutputContract(
      imageModel({
        strategy: 'ratio-size-map',
        wire: { size: 'size' },
        ratios: [],
        presets: [{ ratio: '16:9', width: 0, height: 800 }]
      })
    )

    expect(result.errors.map((issue) => issue.code)).toEqual(
      expect.arrayContaining([
        'image.ratiosMissing',
        'image.presetWidthInvalid'
      ])
    )
    expect(result.warnings.map((issue) => issue.code)).not.toContain(
      'image.presetsMissing'
    )
  })

  it('validates byMode overrides without infinite recursion', () => {
    const result = validateOutputContract(
      imageModel({
        strategy: 'native-ratio',
        wire: { ratio: 'ratio' },
        ratios: ['1:1'],
        byMode: { t2i: { strategy: 'native-size', ratios: ['1:1'] } }
      })
    )

    expect(result.errors.map((issue) => issue.code)).toContain(
      'image.byMode.t2i.wireMissing'
    )
  })

  it('reports invalid video duration ranges', () => {
    const result = validateOutputContract(
      videoModel({
        strategy: 'ratio+resolution+duration',
        wire: { ratio: 'ratio', resolution: 'resolution', duration: 'duration' },
        ratios: ['16:9'],
        resolutions: ['720P'],
        duration: { min: 10, max: 5, values: [0] }
      })
    )

    expect(result.errors.map((issue) => issue.code)).toEqual(
      expect.arrayContaining(['video.durationRange', 'video.durationValue'])
    )
  })

  it('warns for voice+format without voices but keeps it non-blocking', () => {
    const result = validateOutputContract({
      id: 'tts',
      name: 'TTS',
      capability: 'audio.tts',
      remoteModel: 'tts',
      params: [],
      output: { strategy: 'voice+format', formats: ['mp3'] }
    })

    expect(result.errors).toEqual([])
    expect(result.warnings.map((issue) => issue.code)).toContain(
      'audio.voicesMissing'
    )
  })
})
