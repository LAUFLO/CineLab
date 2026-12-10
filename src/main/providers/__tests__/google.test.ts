import { describe, expect, it } from 'vitest'
import { MODEL_PRESETS } from '@shared/provider-schema'
import type { LoadedRef } from '../media'
import {
  buildGeminiImageBody,
  buildGeminiTtsBody,
  buildLyriaBody,
  buildOmniBody,
  buildVeoRequest
} from '../google'

function ref(role: string, base64 = 'AAAA'): LoadedRef {
  return {
    dataUrl: `data:image/png;base64,${base64}`,
    base64,
    mime: 'image/png',
    role,
    media: 'image'
  }
}

describe('Nano Banana 2.1', () => {
  it('builds contents with reference images before the prompt', () => {
    const body = buildGeminiImageBody('生成海报', { aspect_ratio: '16:9', image_size: '2K' }, [
      ref('reference', 'BBBB')
    ])

    expect(body).toEqual({
      contents: [
        {
          role: 'user',
          parts: [
            {
              inlineData: { mimeType: 'image/png', data: 'BBBB' }
            },
            { text: '生成海报' }
          ]
        }
      ],
      generationConfig: {
        responseModalities: ['IMAGE'],
        imageConfig: { aspectRatio: '16:9', imageSize: '2K' }
      }
    })
  })

  it('reads the resolved nested image_config when present', () => {
    const body = buildGeminiImageBody('x', {
      image_config: { aspect_ratio: '9:16', image_size: '4K' }
    }, [])
    expect(body.generationConfig).toMatchObject({
      imageConfig: { aspectRatio: '9:16', imageSize: '4K' }
    })
  })
})

describe('Veo 3.1', () => {
  it('maps duration/ratio/resolution/audio into parameters', () => {
    const { instances, parameters } = buildVeoRequest(
      '一只猫',
      {
        duration: 6,
        ratio: '9:16',
        resolution: '1080p',
        generate_audio: false,
        negative_prompt: '模糊'
      },
      [],
      true
    )

    expect(parameters).toEqual({
      durationSeconds: 6,
      aspectRatio: '9:16',
      resolution: '1080p',
      generateAudio: false,
      sampleCount: 1,
      negativePrompt: '模糊'
    })
    expect(instances).toEqual([{ prompt: '一只猫' }])
  })

  it('sends first and last frames as inline base64', () => {
    const { instances } = buildVeoRequest(
      '过渡',
      { duration: 4 },
      [ref('firstFrame', 'FIRST'), ref('lastFrame', 'LAST')],
      true
    )

    expect(instances[0]).toMatchObject({
      image: { bytesBase64Encoded: 'FIRST', mimeType: 'image/png' },
      lastFrame: { bytesBase64Encoded: 'LAST', mimeType: 'image/png' }
    })
  })

  it('sends reference images as referenceImages', () => {
    const { instances } = buildVeoRequest(
      '参考',
      {},
      [ref('reference', 'REF')],
      true
    )
    expect(instances[0].referenceImages).toEqual([
      { bytesBase64Encoded: 'REF', mimeType: 'image/png' }
    ])
  })
})

describe('Gemini Omni 1.2 Flash', () => {
  const omniModel = {
    id: 'omni',
    name: 'Omni',
    capability: 'video.t2v' as const,
    remoteModel: 'gemini-omni-1.2-flash',
    params: []
  }

  it('builds text-to-video with inline video response', () => {
    const body = buildOmniBody(
      omniModel,
      '一段城市延时',
      { duration: 10, ratio: '16:9', resolution: '1080p' },
      []
    )
    expect(body).toMatchObject({
      model: 'gemini-omni-1.2-flash',
      store: true,
      input: [{ type: 'text', text: '一段城市延时' }],
      response_format: [
        {
          type: 'video',
          delivery: 'inline',
          aspect_ratio: '16:9',
          resolution: '1080p',
          duration: '10s'
        }
      ],
      generation_config: { video_config: { task: 'text_to_video' } }
    })
  })

  it('infers image_to_video and sends the first frame inline', () => {
    const body = buildOmniBody(omniModel, '让画面动起来', {}, [
      ref('firstFrame', 'FIRST')
    ])
    expect(body.generation_config).toEqual({
      video_config: { task: 'image_to_video' }
    })
    expect(body.input).toEqual([
      { type: 'text', text: '让画面动起来' },
      { type: 'image', data: 'FIRST', mime_type: 'image/png' }
    ])
    expect(body.response_format).toMatchObject([{ duration: '10s' }])
  })

  it('infers reference_to_video and caps references at 6', () => {
    const refs = Array.from({ length: 8 }, (_, index) =>
      ref('reference', `REF${index}`)
    )
    const body = buildOmniBody(omniModel, '参考角色', {}, refs)
    expect(body.generation_config).toEqual({
      video_config: { task: 'reference_to_video' }
    })
    expect((body.input as unknown[]).length).toBe(7)
  })

  it('clamps duration to 3–15s', () => {
    expect(
      (buildOmniBody(omniModel, 'x', { duration: 1 }, []).response_format as Array<{ duration: string }>)[0]
        .duration
    ).toBe('3s')
    expect(
      (buildOmniBody(omniModel, 'x', { duration: 99 }, []).response_format as Array<{ duration: string }>)[0]
        .duration
    ).toBe('15s')
  })
})

describe('Gemini TTS / Lyria', () => {
  it('builds Gemini TTS audio config', () => {
    const body = buildGeminiTtsBody('你好', {
      voice: 'Kore',
      style: 'cheerful',
      language: 'zh'
    })
    expect(body).toMatchObject({
      contents: [
        {
          role: 'user',
          parts: [{ text: '你好', speechMetadata: { style: 'cheerful' } }]
        }
      ],
      generationConfig: {
        responseModalities: ['AUDIO'],
        speechConfig: {
          voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Kore' } },
          languageCode: 'zh'
        }
      }
    })
  })

  it('builds Lyria for Gemini API and Vertex', () => {
    const lyriaModel = {
      id: 'lyria',
      name: 'Lyria',
      capability: 'audio.music' as const,
      remoteModel: 'lyria-3-clip-preview',
      params: []
    }
    const gemini = buildLyriaBody(lyriaModel, '轻快的吉他', {}, false)
    expect(gemini).toMatchObject({
      model: 'lyria-3-clip-preview',
      input: '轻快的吉他',
      response_modalities: ['audio']
    })

    const vertex = buildLyriaBody(lyriaModel, '轻快的吉他', {}, true)
    expect(vertex.input).toEqual([
      { type: 'user_input', content: [{ type: 'text', text: '轻快的吉他' }] }
    ])
    expect(vertex.response_modalities).toEqual(['audio'])
  })
})

describe('Google presets', () => {
  it('ships Nano Banana 2.1 and Veo 3.1 presets', () => {
    const gemini = MODEL_PRESETS.find(
      (item) => item.id === 'gemini-nano-banana-2-1'
    )
    expect(gemini).toMatchObject({
      capability: 'image.t2i',
      remoteModel: 'gemini-nano-banana-2.1',
      adapter: 'gemini-image'
    })
    expect(
      gemini?.params.find((param) => param.key === 'image_size' || param.legacyKey === 'image_size')?.options
    ).toHaveLength(3)

    const veo = MODEL_PRESETS.find((item) => item.id === 'veo-3-1')
    expect(veo).toMatchObject({
      capability: 'video.t2v',
      remoteModel: 'veo-3.1-generate-001',
      adapter: 'veo-video'
    })
    expect(
      veo?.params.find((param) => param.key === 'duration' || param.legacyKey === 'duration')?.options?.map(
        (option) => option.value
      )
    ).toEqual(['4', '6', '8'])

    const omni = MODEL_PRESETS.find(
      (item) => item.id === 'gemini-omni-1-2-flash'
    )
    expect(omni).toMatchObject({
      capability: 'video.t2v',
      remoteModel: 'gemini-omni-1.2-flash',
      adapter: 'gemini-omni'
    })
    expect(
      omni?.params.find((param) => param.key === 'duration' || param.legacyKey === 'duration')
    ).toMatchObject({ min: 3, max: 15 })

    for (const [id, capability, adapter] of [
      ['gemini-3-8-flash-tts', 'audio.tts', 'gemini-tts'],
      ['gemini-3-8-flash-lite-tts', 'audio.tts', 'gemini-tts'],
      ['lyria-3-clip', 'audio.music', 'lyria'],
      ['lyria-3-pro', 'audio.music', 'lyria']
    ] as const) {
      const preset = MODEL_PRESETS.find((item) => item.id === id)
      expect(preset, id).toBeDefined()
      expect(preset?.capability, id).toBe(capability)
      expect(preset?.adapter, id).toBe(adapter)
    }
  })
})
