/**
 * 资产作用域：
 * - project：相对当前项目根，例如 assets/img/xxx.png
 * - global：相对全局资产库根，例如 场景/雪夜街道.png
 */
export type AssetScope = 'project' | 'global'

/**
 * 生成参考作用域：
 * - project / global：现有项目与全局资产库
 * - official：应用内置只读资源（例如动作姿势库），不复制进项目
 */
export type ReferenceScope = AssetScope | 'official'

export interface AssetRef {
  path: string
  scope?: AssetScope
}
