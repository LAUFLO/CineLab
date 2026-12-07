import { describe, expect, it } from 'vitest'
import { MODEL_PRESETS, type ModelDef } from '@shared/provider-schema'
import { buildGenerationPlan, resolveRequestMode } from '../plan'

const videoModel: ModelDef = {
  id: 'video',
  name: 'Video',
  capability: 'video.t2v',
  remoteModel: 'video',
  modes: ['t2v', 'first-frame', 'first-last', 'reference', 'video-edit', 'video-extend'],
  params: []
}

describe('resolveRequestMode', () => {
  it('selects image modes from reference count', () => {
    const imageModel: ModelDef = {
      id: 'image',
      name: 'Image',
      capability: 'image.t2i',
      remoteModel: 'image',
      modes: ['t2i', 'i2i'],
      params: []
    }
    const base = {
      model: imageModel,
      hasFirstFrame: false,
      hasLastFrame: false,
      hasSourceVideo: false
    }

    expect(resolveRequestMode({ ...base, imageCount: 0 })).toBe('t2i')
    expect(resolveRequestMode({ ...base, imageCount: 1 })).toBe('i2i')
  })

  it('prioritizes video operations, source video and keyframes', () => {
    const base = {
      model: videoModel,
      imageCount: 0,
      hasFirstFrame: false,
      hasLastFrame: false,
      hasSourceVideo: false
    }

    expect(
      resolveRequestMode({ ...base, videoOperation: 'extend' })
    ).toBe('video-extend')
    expect(
      resolveRequestMode({ ...base, videoOperation: 'subject-replace' })
    ).toBe('video-edit')
    expect(
      resolveRequestMode({ ...base, hasSourceVideo: true })
    ).toBe('reference')
    expect(resolveRequestMode({ ...base, hasFirstFrame: true })).toBe(
      'first-frame'
    )
    expect(
      resolveRequestMode({ ...base, hasFirstFrame: true, hasLastFrame: true })
    ).toBe('first-last')
  })
})

describe('buildGenerationPlan', () => {
  it('resolves the shipped Seedream preset to 1424x800 without mutating input', () => {
    const preset = MODEL_PRESETS.find(
      (item) => item.id === 'doubao-seedream-5-5'
    )
    expect(preset).toBeDefined()

    const params = { ratio: '16:9', size: '1K' }
    const built = buildGenerationPlan({
      model: preset!,
      params,
      prompt: 'a cat',
      refs: {
        imageCount: 0,
        hasFirstFrame: false,
        hasLastFrame: false,
        hasSourceVideo: false
      }
    })

    expect(built.mode).toBe('t2i')
    expect(built.params.size).toBe('1424x800')
    expect(built.params.ratio).toBeUndefined()
    expect(built.plan.effective).toMatchObject({
      ratio: '16:9',
      width: 1424,
      height: 800,
      precision: 'exact'
    })
    expect(built.prompt).toBe('a cat')
    expect(params).toEqual({ ratio: '16:9', size: '1K' })
  })

  it('keeps user-defined geometry params after resolver cleanup', () => {
    const preset = MODEL_PRESETS.find(
      (item) => item.id === 'doubao-seedream-5-5'
    )
    expect(preset).toBeDefined()

    const model: ModelDef = {
      ...preset!,
      params: preset!.params.map((param) =>
        param.key === 'ratio'
          ? { ...param, origin: 'user' as const, transport: 'body' as const }
          : param
      )
    }

    const built = buildGenerationPlan({
      model,
      params: { ratio: '16:9', size: '1K' },
      prompt: 'a cat',
      refs: {
        imageCount: 0,
        hasFirstFrame: false,
        hasLastFrame: false,
        hasSourceVideo: false
      }
    })

    expect(built.params.ratio).toBe('16:9')
    expect(built.params.size).toBe('1424x800')
  })

  it('appends promptSuffix and exposes prompt-controlled warnings', () => {
    const tierPromptModel: ModelDef = {
      id: 'tier-prompt',
      name: 'Tier Prompt',
      capability: 'image.t2i',
      remoteModel: 'tier-prompt',
      modes: ['t2i'],
      params: [
        {
          key: 'size',
          label: '档位',
          type: 'select',
          role: 'size',
          options: [{ value: '1K', label: '1K' }],
          defaultValue: '1K'
        }
      ],
      output: {
        strategy: 'tier+prompt',
        wire: { size: 'size' },
        ratios: ['16:9', '1:1'],
        resolutions: ['1K']
      }
    }

    const built = buildGenerationPlan({
      model: tierPromptModel,
      params: { ratio: '16:9' },
      prompt: 'a cat',
      refs: {
        imageCount: 0,
        hasFirstFrame: false,
        hasLastFrame: false,
        hasSourceVideo: false
      }
    })

    expect(built.prompt).toContain('画面比例为 16:9。')
    expect(built.params.ratio).toBeUndefined()
    expect(built.warnings.map((warning) => warning.code)).toContain(
      'output.promptControlled'
    )
  })
})
