/** 功能预设：只描述能力与固定参数，不写死任何模型名（模型来自用户 models.json） */
export interface OperationModelPreset {
  requiredMode: 'i2i'
  ratio: string
  qualities: string[]
  defaultQuality: string
  token?: string
}

export const OPERATION_MODEL_PRESETS: Record<string, OperationModelPreset> = {
  panorama: {
    requiredMode: 'i2i',
    ratio: '21:9',
    qualities: ['1K', '2K', '4K'],
    defaultQuality: '2K',
    token: 'PANORAMA_720'
  },
  'time-shift': {
    requiredMode: 'i2i',
    ratio: '16:9',
    qualities: ['medium', 'high'],
    defaultQuality: 'high'
  }
}
