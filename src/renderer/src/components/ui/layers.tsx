import { createContext, useContext, useLayoutEffect, useState, type ReactNode } from 'react'
import { LAYER_GROUPS, createLayerStackManager, type LayerGroup } from './layer-stack'

/** 应用级唯一组内打开顺序栈。 */
export const layerStack = createLayerStackManager()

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

  return z
}
