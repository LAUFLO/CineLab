import { describe, expect, it } from 'vitest'
import type { ModelDef } from '@shared/provider-schema'
import { buildPaidTestParams, paidTestPromptKey } from './model-test'

const video: ModelDef = {
  id: 'video',
  name: 'Video',
  capability: 'video.t2v',
  remoteModel: 'video',
  params: [
    {
      key: 'duration',
      label: '时长',
      type: 'select',
      role: 'duration',
      options: [
        { value: '10', label: '10s' },
        { value: '5', label: '5s' }
      ]
    },
    {
      key: 'n',
      label: '数量',
      type: 'number',
      role: 'count',
      defaultValue: 4
    }
  ]
}

describe('buildPaidTestParams', () => {
  it('uses the smallest duration and one output', () => {
    const params = { duration: '10', n: 4, style: 'cinematic' }
    expect(buildPaidTestParams(video, params)).toEqual({
      duration: 5,
      n: 1,
      style: 'cinematic'
    })
    expect(params).toEqual({ duration: '10', n: 4, style: 'cinematic' })
  })

  it('prefers the declared minimum over options', () => {
    const withMin: ModelDef = {
      ...video,
      params: [
        {
          key: 'seconds',
          label: '秒',
          type: 'number',
          role: 'duration',
          min: 3,
          options: [{ value: '5', label: '5' }]
        },
        video.params[1]
      ]
    }
    expect(buildPaidTestParams(withMin, {}).seconds).toBe(3)
  })
})

describe('paidTestPromptKey', () => {
  it('maps capabilities to short sample prompts', () => {
    expect(paidTestPromptKey('image.t2i')).toBe('modelConfig.testPromptImage')
    expect(paidTestPromptKey('video.t2v')).toBe('modelConfig.testPromptVideo')
    expect(paidTestPromptKey('audio.music')).toBe('modelConfig.testPromptMusic')
    expect(paidTestPromptKey('audio.tts')).toBe('modelConfig.testPromptSpeech')
    expect(paidTestPromptKey('text.chat')).toBe('modelConfig.testPromptText')
  })
})
