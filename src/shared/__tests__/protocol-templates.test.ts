import { describe, expect, it } from 'vitest'
import {
  applyProtocolTemplate,
  findProtocolTemplate,
  matchModelRule
} from '../protocol-templates'

describe('protocol templates', () => {
  it('finds templates by id', () => {
    expect(findProtocolTemplate('ark-video')?.label).toBe('火山方舟视频')
    expect(findProtocolTemplate('missing')).toBeUndefined()
  })

  it('applies Seedance 2.5 duration limits', () => {
    const template = findProtocolTemplate('ark-video')
    const rule = matchModelRule('doubao-seedance-2-5-260628')
    expect(template).toBeDefined()
    expect(rule?.template).toBe('ark-video')

    const result = applyProtocolTemplate(template!, rule)
    const reference = result.modes.find((mode) => mode.id === 'reference')

    expect(reference).toBeDefined()
    expect(result.params.find((param) => param.key === 'duration')?.max).toBe(
      30
    )
  })

  it('applies Seedream 5.5 OCR and layer limits', () => {
    const template = findProtocolTemplate('ark-image')
    const rule = matchModelRule('doubao-seedream-5-5-261028')

    const result = applyProtocolTemplate(template!, rule)

    expect(result.features).toContain('ocr')
    expect(
      result.params.find((param) => param.key === 'layer_max_images')?.max
    ).toBe(100)
  })

  it('applies MiniMax H3 modes', () => {
    const template = findProtocolTemplate('minimax-video')
    const rule = matchModelRule('MiniMax-H3')

    const result = applyProtocolTemplate(template!, rule)
    const reference = result.modes.find((mode) => mode.id === 'reference')

    expect(reference).toBeDefined()
  })

  it('ignores a rule that belongs to another template', () => {
    const template = findProtocolTemplate('vidu-video')
    const rule = matchModelRule('doubao-seedance-2-5-260628')

    const result = applyProtocolTemplate(template!, rule)

    expect(result.params.find((param) => param.key === 'duration')?.max).toBe(
      16
    )
  })

  it('exposes http-template defaults for Runway, Wan and BFL', () => {
    const runway = findProtocolTemplate('runway-video')
    expect(runway?.adapter).toBe('http-template')
    expect(runway?.template?.submit.path).toEqual({
      text: '/v1/text_to_video',
      image: '/v1/image_to_video'
    })
    expect(runway?.template?.poll.resultPath).toBe('output[0]')

    const wan = findProtocolTemplate('wan-video')
    expect(wan?.template?.auth?.headers?.['X-DashScope-Async']).toBe('enable')
    expect(wan?.template?.poll.path).toBe('/api/v1/tasks/{{taskId}}')

    const bfl = findProtocolTemplate('bfl-image')
    expect(bfl?.template?.auth?.header).toBe('x-key')
    expect(bfl?.template?.poll.resultPath).toBe('result.sample')
  })
})

describe('P0 protocol fixes', () => {
  it('Vidu uses dedicated endpoints for image/keyframe/reference', () => {
    const submit = findProtocolTemplate('vidu-video')!.template!.submit
    expect(submit.path).toEqual({
      text: '/ent/v2/text2video',
      image: '/ent/v2/img2video',
      keyframe: '/ent/v2/start-end2video',
      reference: '/ent/v2/reference2video'
    })
    expect(submit.bodyByMode?.keyframe).toMatchObject({
      images: { $map: 'refs.frames' }
    })
    expect(submit.bodyByMode?.image).not.toHaveProperty('aspect_ratio')
  })

  it('Wan sends media[] and audio, not input.img_url', () => {
    const submit = findProtocolTemplate('wan-video')!.template!.submit
    const text = submit.bodyByMode?.text as Record<string, unknown>
    const keyframe = submit.bodyByMode?.keyframe as Record<string, unknown>
    expect(text).not.toHaveProperty('img_url')
    expect(text.parameters).toMatchObject({ audio: '{{params.generate_audio}}' })
    expect(keyframe.input).toMatchObject({
      media: { $map: 'refs.frames' }
    })
  })

  it('Runway sends pixel ratio and duration, without resolution', () => {
    const submit = findProtocolTemplate('runway-video')!.template!.submit
    const body = submit.body as Record<string, unknown>
    expect(body.ratio).toBe('{{params.ratio}}')
    expect(body.duration).toBe('{{params.duration}}')
    expect(body).not.toHaveProperty('resolution')
    expect(matchModelRule('gen4.5')?.template).toBe('runway-video')
  })

  it('Luma uses the agents v1 endpoint and nested video fields', () => {
    const http = findProtocolTemplate('luma-video')!.template!
    expect(http.submit.path).toBe('/v1/generations')
    expect(http.poll.path).toBe('/v1/generations/{{taskId}}')
    expect(http.submit.body).toMatchObject({
      type: 'video',
      video: {
        aspect_ratio: '{{params.ratio}}',
        resolution: '{{params.resolution}}'
      }
    })
  })

  it('Ideogram 4.6 uses the v2 multipart endpoint', () => {
    const http = findProtocolTemplate('ideogram-image')!.template!
    expect(http.submit.path).toBe('/v2/image/generate/ideogram-4-6')
    expect(http.submit.contentType).toBe('multipart')
    expect(http.submit.body).toMatchObject({
      size: '{{params.size}}',
      quality: '{{params.quality}}'
    })
  })

  it('Zhipu GLM-Image uses the async image endpoint', () => {
    const http = findProtocolTemplate('zhipu-image-async')!.template!
    expect(http.submit.path).toBe('/api/paas/v4/async/images/generations')
    expect(http.poll.path).toBe('/api/paas/v4/async-result/{{taskId}}')
    expect(http.poll.resultPath).toBe('image_result[0].url')
    expect(matchModelRule('glm-image')?.template).toBe('zhipu-image-async')
  })

  it('Baidu steam engine uses content[] and task_id polling', () => {
    const http = findProtocolTemplate('baidu-video')!.template!
    expect(http.submit.path).toBe('/video/generations')
    expect(http.poll.path).toBe('/video/generations?task_id={{taskId}}')
    expect(http.poll.resultPath).toBe('content.video_url')
    expect(matchModelRule('musesteamer-air')?.template).toBe('baidu-video')
  })

  it('MOSS image uses a text-only OpenAI-style image call', () => {
    const http = findProtocolTemplate('moss-image')!.template!
    expect(http.submit.path).toBe('/images/generations')
    expect(http.submit.body).toMatchObject({ n: 1 })
  })
})
