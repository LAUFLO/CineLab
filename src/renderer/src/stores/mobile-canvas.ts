import { create } from 'zustand'

/** 移动端画布浮层：编辑浮窗与工具栏浮窗互斥，并绑定到当前节点 */
export type MobileCanvasSheet = 'prompt' | 'tools'

interface MobileCanvasState {
  sheet: MobileCanvasSheet | null
  sheetNodeId: string | null
  openSheet: (sheet: MobileCanvasSheet, nodeId: string) => void
  closeSheet: () => void
}

export const useMobileCanvasStore = create<MobileCanvasState>((set) => ({
  sheet: null,
  sheetNodeId: null,
  openSheet: (sheet, nodeId) => set({ sheet, sheetNodeId: nodeId }),
  closeSheet: () => set({ sheet: null, sheetNodeId: null })
}))
