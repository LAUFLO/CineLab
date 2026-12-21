import { create } from 'zustand'
import type { TimelineExportQuality, TimelineVideoCodec } from '@shared/ipc-contract'
import { loadLayout, saveLayout } from '../studio/persist'

export type StudioTab = 'linked' | 'library' | 'upload' | 'sounds'

interface StudioStore {
  open: boolean
  nodeId: string | null
  /** 时间线占剪辑室高度的比例，0.25 - 0.6 */
  timelineRatio: number
  tab: StudioTab
  exportCodec: TimelineVideoCodec
  exportQuality: TimelineExportQuality
  exportHardware: boolean
  scriptFilmOpen: boolean
  openStudio: (nodeId?: string) => void
  closeStudio: () => void
  setTimelineRatio: (ratio: number) => void
  setTab: (tab: StudioTab) => void
  setExportCodec: (codec: TimelineVideoCodec) => void
  setExportQuality: (quality: TimelineExportQuality) => void
  setExportHardware: (hardware: boolean) => void
  setScriptFilmOpen: (open: boolean) => void
}

const initialLayout = loadLayout()

export const useStudioStore = create<StudioStore>((set) => ({
  open: false,
  nodeId: null,
  timelineRatio: initialLayout?.timelineRatio ?? 0.4,
  tab: 'linked',
  exportCodec: initialLayout?.exportCodec ?? 'h264',
  exportQuality: initialLayout?.exportQuality ?? 'high',
  exportHardware: initialLayout?.exportHardware ?? true,
  scriptFilmOpen: false,
  openStudio: (nodeId) =>
    set((state) => ({
      open: true,
      nodeId: nodeId ?? state.nodeId
    })),
  closeStudio: () => set({ open: false }),
  setTimelineRatio: (timelineRatio) =>
    set((state) => {
      const next = Math.min(0.6, Math.max(0.25, timelineRatio))
      saveLayout({
        timelineRatio: next,
        exportCodec: state.exportCodec,
        exportQuality: state.exportQuality,
        exportHardware: state.exportHardware
      })
      return { timelineRatio: next }
    }),
  setTab: (tab) => set({ tab }),
  setExportCodec: (exportCodec) =>
    set((state) => {
      saveLayout({
        timelineRatio: state.timelineRatio,
        exportCodec,
        exportQuality: state.exportQuality,
        exportHardware: state.exportHardware
      })
      return { exportCodec }
    }),
  setExportQuality: (exportQuality) =>
    set((state) => {
      saveLayout({
        timelineRatio: state.timelineRatio,
        exportCodec: state.exportCodec,
        exportQuality,
        exportHardware: state.exportHardware
      })
      return { exportQuality }
    }),
  setExportHardware: (exportHardware) =>
    set((state) => {
      saveLayout({
        timelineRatio: state.timelineRatio,
        exportCodec: state.exportCodec,
        exportQuality: state.exportQuality,
        exportHardware
      })
      return { exportHardware }
    }),
  setScriptFilmOpen: (scriptFilmOpen) => set({ scriptFilmOpen })
}))

if (import.meta.env.DEV && typeof window !== 'undefined') {
  ;(
    window as unknown as { __studioStore?: typeof useStudioStore }
  ).__studioStore = useStudioStore
}
