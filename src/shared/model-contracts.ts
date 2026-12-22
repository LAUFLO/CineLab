import contractsData from './catalog/model-contracts.json'
import type { ModelDef } from './provider-schema'
import { modelModeIds } from './provider-schema'
import type { ModelModeId } from './model-modes'

/** 媒体进入请求的方式；binary 表示 multipart 文件字段 */
export type ContractTransport = 'data-url' | 'base64' | 'url' | 'binary'

export interface ModelContractFields {
  firstFrame?: string
  lastFrame?: string
  referenceImage?: string
}

export interface ModelContractTransports {
  keyframe?: ContractTransport
  referenceImage?: ContractTransport
}

export interface ModelContractRoles {
  firstFrame?: string
  lastFrame?: string
  reference?: string
}

export interface ModelContractLimits {
  maxImageBytes?: number
  maxRequestBytes?: number
  minWidth?: number
  maxWidth?: number
  minHeight?: number
  maxHeight?: number
  minAspect?: number
  maxAspect?: number
}

export interface ModelContractSource {
  url: string
  retrievedAt: string
  confidence: 'high' | 'medium' | 'low'
  notes?: string
}

/**
 * 协议族契约：描述媒体字段、传输格式、角色名、限制和来源。
 *
 * 能力表（ADAPTER_CAPABILITIES）负责执行器支持的模式和媒体；
 * 契约负责同一模式下的字段与载荷细节。两者由审计测试锁死一致。
 */
export interface ModelContract {
  adapter: string
  provider: string
  apiVersion: string
  fields: ModelContractFields
  transports: ModelContractTransports
  roles: ModelContractRoles
  limits?: ModelContractLimits
  modes: ModelModeId[]
  source: ModelContractSource
}

export interface ContractGap {
  kind: 'contract'
  value: string
  message: string
}

export const OFFICIAL_CONTRACTS: Record<string, ModelContract> = {
  ...(contractsData as unknown as Record<string, ModelContract>)
}

export function applyContractCatalogOverride(
  contracts: Readonly<Record<string, ModelContract>>
): void {
  for (const key of Object.keys(OFFICIAL_CONTRACTS)) {
    delete OFFICIAL_CONTRACTS[key]
  }
  Object.assign(OFFICIAL_CONTRACTS, structuredClone(contracts))
}

export function contractForAdapter(adapter: string): ModelContract | null {
  return OFFICIAL_CONTRACTS[adapter] ?? null
}

/** 官方模型：来自内置预设或官方协议模板；用户自定义模型不算 */
export function isOfficialModel(model: ModelDef): boolean {
  return (
    Boolean(model.preset) ||
    model.source?.kind === 'preset' ||
    model.source?.kind === 'template'
  )
}

/**
 * 校验模型声明与协议族契约是否一致。
 *
 * 只检查官方契约；用户自定义适配器没有契约，不产生缺口。
 * http-template 的字段由模板定义，不做字段级校验。
 */
export function contractGapsForAdapter(
  adapter: string,
  model: ModelDef
): ContractGap[] {
  const contract = OFFICIAL_CONTRACTS[adapter]
  if (!contract || adapter === 'http-template') return []

  const modes = modelModeIds(model)
  const gaps: ContractGap[] = []
  const needsFirst = modes.includes('first-frame') || modes.includes('first-last')
  const needsLast = modes.includes('first-last')
  const needsReference = modes.includes('reference')

  if (needsFirst && !contract.fields.firstFrame) {
    gaps.push({
      kind: 'contract',
      value: 'firstFrame',
      message: `${adapter} 契约没有首帧字段，但模型声明了首帧模式`
    })
  }
  if (needsLast && !contract.fields.lastFrame) {
    gaps.push({
      kind: 'contract',
      value: 'lastFrame',
      message: `${adapter} 契约没有尾帧字段，但模型声明了首尾帧模式`
    })
  }
  if (needsReference && !contract.fields.referenceImage) {
    gaps.push({
      kind: 'contract',
      value: 'referenceImage',
      message: `${adapter} 契约没有参考图字段，但模型声明了参考模式`
    })
  }
  if ((needsFirst || needsLast) && !contract.transports.keyframe) {
    gaps.push({
      kind: 'contract',
      value: 'keyframeTransport',
      message: `${adapter} 契约没有首尾帧传输格式`
    })
  }
  if (needsReference && !contract.transports.referenceImage) {
    gaps.push({
      kind: 'contract',
      value: 'referenceTransport',
      message: `${adapter} 契约没有参考图传输格式`
    })
  }

  return gaps
}
