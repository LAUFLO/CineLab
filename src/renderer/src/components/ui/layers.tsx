import { createContext, useContext, useLayoutEffect, useState, type ReactNode } from 'react'
import { LAYER_GROUPS, createLayerStackManager, type LayerGroup } from './layer-stack'
import { isMobileWeb } from '../../lib/mobile-web'

/** 应用级唯一组内打开顺序栈。 */
export const layerStack = createLayerStackManager()

/** 移动端固定浮层（dock、抽屉、媒体预览等）占用 700–10000 区间，层栈在移动端整体上移。 */
export const MOBILE_LAYER_OFFSET = 1000

export function mobileLayerZ(z: number): number {
  return isMobileWeb() ? z + MOBILE_LAYER_OFFSET : z
}

const LayerGroupContext = createContext<LayerGroup>('canvas')

export function LayerGroupProvider({
  group,
  children
}: {
  group: LayerGroup
  children: ReactNode
}): ReactNode {
  return (
    <LayerGroupContext.Provider value={group}>
      {children}
    </LayerGroupContext.Provider>
  )
}


/**
 * 同一归属层组内按打开顺序分配 z-index：后打开的浮层永远在当前最上层之上。
 * open=false 时不占栈位；关闭自动出栈并让其余层重排。
 */
export function useLayerStackZ(open: boolean, groupOverride?: LayerGroup): number {
  const contextGroup = useContext(LayerGroupContext)
  const group = groupOverride ?? contextGroup
  const [z, setZ] = useState<number>(() => LAYER_GROUPS[group].base)

  useLayoutEffect(() => {
    if (!open) return
    return layerStack.register(group, setZ)
  }, [open, group])

  return mobileLayerZ(z)
}
