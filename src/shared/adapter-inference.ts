import type { Capability } from './provider-schema'

interface AdapterInferenceRule {
  match: RegExp
  adapter: string
  /** 仅对这些能力生效；省略表示全部能力 */
  capabilities?: Capability[]
}

/**
 * 模型名 → 适配器推断规则（唯一一份）。
 *
 * 只用于没有显式 adapter / protocol 的模型；官方预设应显式声明 adapter。
 * 顺序敏感：更具体的规则必须放在宽泛规则前面。
 */
export const ADAPTER_INFERENCE_RULES: AdapterInferenceRule[] = [
  { match: /^agnes-video/i, adapter: 'agnes-video' },
  { match: /^kling-image/i, adapter: 'kling-image' },
  { match: /^kling-/i, adapter: 'kling-video' },
  { match: /^firefly[_-]?image/i, adapter: 'firefly-image' },
  { match: /^pixverse/i, adapter: 'pixverse-video' },
  { match: /^minimax-h3/i, adapter: 'minimax-video' },
  { match: /^minimax-hailuo/i, adapter: 'minimax-legacy' },
  { match: /^doubao-seed-audio/i, adapter: 'ark-audio' },
  { match: /^doubao-seed-tts/i, adapter: 'volcengine-tts' },
  { match: /^music-|gen-song|gen-bgm/i, adapter: 'volcengine-music' },
  { match: /^gemini-.*image|nano-banana/i, adapter: 'gemini-image' },
  { match: /^veo-3/i, adapter: 'veo-video' },
  { match: /^grok-imagine-image/i, adapter: 'grok-image' },
  { match: /^grok-imagine-video/i, adapter: 'grok-video' },
  { match: /^recraftv4/i, adapter: 'recraft-image' },
  { match: /^flux-3(?:\.1)?-image/i, adapter: 'flux-image' },
  { match: /^flux-3-video/i, adapter: 'flux-video' },
  { match: /^gemini-omni/i, adapter: 'gemini-omni' },
  {
    match: /^eleven_|^music_v|^eleven_text_to_sound|^dubbing_v/i,
    adapter: 'elevenlabs'
  },
  { match: /^gemini-.*tts/i, adapter: 'gemini-tts' },
  { match: /^lyria-/i, adapter: 'lyria' },
  { match: /^sonic-/i, adapter: 'cartesia' },
  {
    match: /^(s3-pro|drama-3|s2\.1-pro|s2-pro)/i,
    adapter: 'fish-audio'
  },
  { match: /^stable-audio/i, adapter: 'stability-audio' },
  { match: /^chirp-v6/i, adapter: 'suno-experimental' },
  { match: /seedance/i, adapter: 'volcengine-video' },
  { match: /seed3d|hyper3d|hitem3d/i, adapter: 'volcengine-3d' }
]

export interface AdapterInferenceInput {
  remoteModel?: string
  capability?: Capability
}

export function inferAdapterForModel(input: AdapterInferenceInput): string {
  const remote = input.remoteModel ?? ''
  for (const rule of ADAPTER_INFERENCE_RULES) {
    if (rule.capabilities && input.capability && !rule.capabilities.includes(input.capability)) {
      continue
    }
    if (rule.match.test(remote)) return rule.adapter
  }
  if (input.capability === 'video.t2v') return 'volcengine-video'
  if (input.capability === 'model3d.generate') return 'volcengine-3d'
  return 'openai-compat'
}
