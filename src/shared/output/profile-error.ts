import type { ModelDef } from '../provider-schema'
import { modelModeIds } from '../provider-schema'
import type { ModelProfileOverride } from './profile'

export type CapabilityErrorKind =
  | 'parameter'
  | 'size'
  | 'ratio'
  | 'mode'
  | 'auth'
  | 'quota'

export interface CapabilitySuggestion {
  kind: CapabilityErrorKind
  /** 稳定标识，便于日志与测试；UI 用 kind 渲染文案 */
  code: string
  paramKey?: string
  modeId?: string
  /** 可一键写入 profileOverrides 的补丁；没有安全补丁时为空 */
  override?: ModelProfileOverride
}

export interface CapabilityErrorInput {
  message: string
  status?: number
  model?: ModelDef
}

const AUTH_PATTERN =
  /(401|403|unauthorized|invalid\s+api[\s_-]*key|authentication|permission\s+denied|forbidden|鉴权|认证失败|无效.{0,6}(key|密钥))/i
const QUOTA_PATTERN =
  /(429|quota|rate[\s_-]?limit|insufficient|balance|billing|余额|额度|限流|欠费)/i
const PARAMETER_PATTERN =
  /(unsupported|unknown|unrecognized|invalid|extra|not\s+permitted|not\s+allowed).{0,30}(parameter|field|argument|参数|字段)|(parameter|field|argument|参数|字段).{0,30}(unsupported|unknown|invalid|not\s+supported|不支持|无效)/i
const MODE_PATTERN =
  /(unsupported|invalid|not\s+supported|不支持|无效).{0,30}(?:\bmode\b|模式)|(?:\bmode\b|模式).{0,30}(unsupported|invalid|not\s+supported|不支持|无效)|only\s+supports?.{0,40}(?:\bmode\b|模式)/i
const RATIO_PATTERN =
  /(aspect[\s_-]?ratio|ratio|比例|画幅).{0,40}(unsupported|invalid|not\s+supported|不支持|无效)|(unsupported|invalid|not\s+supported|不支持|无效).{0,40}(aspect[\s_-]?ratio|ratio|比例|画幅)/i
const SIZE_PATTERN =
  /(invalid|unsupported|not\s+supported|不支持|无效).{0,40}(size|尺寸|resolution|分辨率)|(size|尺寸|resolution|分辨率).{0,40}(invalid|unsupported|not\s+supported|不支持|无效)/i

function quotedNames(message: string): string[] {
  const names: string[] = []
  const pattern = /["'`]([A-Za-z0-9_.-]{2,48})["'`]/g
  let match: RegExpExecArray | null
  while ((match = pattern.exec(message))) {
    names.push(match[1])
  }
  return names
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function mentions(text: string, token: string): boolean {
  if (!token) return false
  if (/^[A-Za-z0-9_.-]+$/.test(token)) {
    return new RegExp(`\\b${escapeRegExp(token)}\\b`, 'i').test(text)
  }
  return text.toLowerCase().includes(token.toLowerCase())
}

function findParamKey(message: string, model: ModelDef | undefined): string | undefined {
  if (!model) return undefined
  const byMessage = model.params.find((param) => mentions(message, param.key))
  if (byMessage) return byMessage.key

  const quoted = quotedNames(message)
  return model.params.find((param) => quoted.includes(param.key))?.key
}

function findModeId(message: string, model: ModelDef | undefined): string | undefined {
  if (!model) return undefined
  const ids = modelModeIds(model)
  const direct = ids.find((id) => mentions(message, id))
  if (direct) return direct

  const quoted = quotedNames(message)
  return ids.find((id) => quoted.includes(id))
}

function modeOverride(
  model: ModelDef | undefined,
  modeId: string | undefined
): ModelProfileOverride | undefined {
  if (!model || !modeId) return undefined
  const ids = modelModeIds(model)
  if (!(ids as string[]).includes(modeId)) return undefined
  return { modes: ids.filter((id) => id !== modeId) }
}

function imageStrategyOverride(
  model: ModelDef | undefined,
  kind: 'ratio' | 'size'
): ModelProfileOverride | undefined {
  if (!model || !model.capability.startsWith('image.')) return undefined

  const ratio = model.params.find((param) => param.role === 'ratio')
  const size = model.params.find((param) => param.role === 'size')

  if (kind === 'ratio' && size) {
    return {
      output: { strategy: 'native-size', wire: { size: size.key } },
      ...(ratio ? { params: { disable: [ratio.key] } } : {})
    }
  }

  if (kind === 'size' && ratio) {
    return {
      output: { strategy: 'native-ratio', wire: { ratio: ratio.key } },
      ...(size ? { params: { disable: [size.key] } } : {})
    }
  }

  return undefined
}

/**
 * 上游能力错误分类。
 *
 * 只根据错误原文、HTTP 状态和模型定义判断；不发起请求，也不自动重试。
 * 可安全写入 profileOverrides 的情况才返回 override，其余只给分类。
 */
export function classifyCapabilityError(
  input: CapabilityErrorInput
): CapabilitySuggestion | null {
  const message = input.message.trim()
  if (!message) return null

  const status = input.status
  if (status === 401 || status === 403 || AUTH_PATTERN.test(message)) {
    return { kind: 'auth', code: 'capability.auth' }
  }
  if (status === 429 || QUOTA_PATTERN.test(message)) {
    return { kind: 'quota', code: 'capability.quota' }
  }

  if (PARAMETER_PATTERN.test(message)) {
    const paramKey = findParamKey(message, input.model)
    return {
      kind: 'parameter',
      code: 'capability.parameter',
      ...(paramKey ? { paramKey } : {}),
      ...(paramKey ? { override: { params: { disable: [paramKey] } } } : {})
    }
  }

  if (MODE_PATTERN.test(message)) {
    const modeId = findModeId(message, input.model)
    const override = modeOverride(input.model, modeId)
    return {
      kind: 'mode',
      code: 'capability.mode',
      ...(modeId ? { modeId } : {}),
      ...(override ? { override } : {})
    }
  }

  if (RATIO_PATTERN.test(message)) {
    const override = imageStrategyOverride(input.model, 'ratio')
    return {
      kind: 'ratio',
      code: 'capability.ratio',
      ...(override ? { override } : {})
    }
  }

  if (SIZE_PATTERN.test(message)) {
    const override = imageStrategyOverride(input.model, 'size')
    return {
      kind: 'size',
      code: 'capability.size',
      ...(override ? { override } : {})
    }
  }

  return null
}
