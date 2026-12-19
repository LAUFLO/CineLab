import { describe, expect, it } from 'vitest'
import { channelKind } from '../rpc-policy'

describe('mobile rpc policy', () => {
  it('业务通道默认直通（全量放行）', () => {
    expect(channelKind('project:open')).toBe('passthrough')
    expect(channelKind('settings:save-provider')).toBe('passthrough')
    expect(channelKind('brand-new:channel')).toBe('passthrough')
  })

  it('Web 适配通道与 no-op 通道分类正确', () => {
    expect(channelKind('project:import-assets')).toBe('web-adapter')
    expect(channelKind('library:pick-image-data-url')).toBe('web-adapter')
    expect(channelKind('scene:save-model-thumb')).toBe('web-adapter')
    expect(channelKind('team:download-library-asset')).toBe('passthrough')
    expect(channelKind('team:export-project')).toBe('passthrough')
    expect(channelKind('app:set-zoom')).toBe('noop')
    expect(channelKind('window:minimize')).toBe('noop')
  })
})