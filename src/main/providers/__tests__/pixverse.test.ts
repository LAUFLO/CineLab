import { describe, expect, it } from 'vitest'
import type { ModelDef } from '@shared/provider-schema'
import { buildPixVerseBody } from '../pixverse'

const model: ModelDef = {
  id: 'pixverse-v7',
  name: 'PixVerse V7',
  capability: 'video.t2v',
  remoteModel: 'v7',
  adapter: 'pixverse-video',
  inputs: ['text', 'image'],
  params: [
    {
      key: 'duration',
      label: '时长',
      type: 'number',
      role: 'duration',
      defaultValue: 5,
      min: 5,
      max: 15
    },
    {
      key: 'quality',
      label: '分辨率',
      type: 'select',
      role: 'resolution',
      options: [{ value: '720p', label: '720P' }],
      defaultValue: '720p'
    },
    {
      key: 'aspect_ratio',
      label: '画面比例',
      type: 'select',
      role: 'ratio',
      options: [{ value: '16:9', label: '16:9' }],
      defaultValue: '16:9'
    },
    {
      key: 'generate_audio',
      label: '生成音频',
      type: 'boolean',
      defaultValue: true
    }
  ]
}

describe('buildPixVerseBody', () => {
  it('builds a text-to-video body with numeric duration', () => {
    const body = buildPixVerseBody(model, 'a cat on a rooftop', {
      duration: 10,
      quality: '720p',
      aspect_ratio: '16:9',
      generate_audio: true
    })
    expect(body).toEqual({
      model: 'v7',
      prompt: 'a cat on a rooftop',
      duration: 10,
      quality: '720p',
      aspect_ratio: '16:9',
      generate_audio_switch: true
    })
  })

  it('sends img_id and omits aspect_ratio for image-to-video', () => {
    const body = buildPixVerseBody(
      model,
      'make it move',
      { duration: 5, quality: '720p', aspect_ratio: '9:16' },
      123456789
    )
    expect(body.img_id).toBe(123456789)
    expect(body.aspect_ratio).toBeUndefined()
    expect(body.model).toBe('v7')
  })
})
