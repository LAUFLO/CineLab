import { createContext, useContext } from 'react'

/** true 表示检查器被嵌入移动端面板：控件使用 32px 触控高度（不套用桌面 26/28px 紧凑覆盖） */
export const StageEmbeddedContext = createContext(false)

export function useStageEmbedded(): boolean {
  return useContext(StageEmbeddedContext)
}
