import { create } from 'zustand'
import { loadLayout, saveLayout } from '../studio/persist'

export type StudioTab = 'linked' | 'library' | 'upload' | 'sounds'

interface StudioStore {
  open: boolean
  nodeId: string | null
  /** 时间线占剪辑室高度的比例，0.25 - 0.6 */
  timelineRatio: number
  tab: StudioTab
  openStudio: (nodeId?: string) => void
  closeStudio: () => void
  setTimelineRatio: (ratio: number) => void
  setTab: (tab: StudioTab) => void
}

const initialLayout = loadLayout()

export const useStudioStore = create<StudioStore>((set) => ({
  open: false,
  nodeId: null,
  timelineRatio: initialLayout?.timelineRatio ?? 0.4,
  tab: 'linked',
  openStudio: (nodeId) =>
    set((state) => ({
      open: true,
      nodeId: nodeId ?? state.nodeId
    })),
  closeStudio: () => set({ open: false }),
  setTimelineRatio: (timelineRatio) =>
    set(() => {
      const next = Math.min(0.6, Math.max(0.25, timelineRatio))
      saveLayout({ timelineRatio: next })
      return { timelineRatio: next }
    }),
  setTab: (tab) => set({ tab })
}))

if (import.meta.env.DEV && typeof window !== 'undefined') {
  ;(
    window as unknown as { __studioStore?: typeof useStudioStore }
  ).__studioStore = useStudioStore
}
