import type { AssetScope } from './asset-schema'
import type { CalibratedScene, DepthStats } from './scene-calibrate'
import type { SceneDraft } from './scene-draft'

export interface SceneAnalyzeInput {
  /** 项目内或全局资产库中的图片相对路径 */
  imagePath: string
  imageScope?: AssetScope
  /** providerId/modelId；省略时自动选第一个 text.chat 模型 */
  modelKey?: string
  /** 可选深度统计；缺省按 16:9 估计 */
  depth?: DepthStats
  /** 用户一句话场景描述，与参考图一起送给 VLM */
  prompt?: string
}

export interface SceneAnalyzeResult {
  draft: SceneDraft
  calibration: CalibratedScene
  confidence: 'high' | 'medium' | 'low'
  /** 是否使用了深度组件校准（未安装/失败时为 false） */
  depthApplied?: boolean
}
