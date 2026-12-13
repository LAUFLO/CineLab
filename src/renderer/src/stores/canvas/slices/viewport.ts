

import type { StateCreator } from 'zustand'
import type { CanvasStore } from '../../canvas'

type ViewportSlice = Pick<
  CanvasStore,
  'setBoxSelecting' | 'setSelectionSource' | 'setViewport'
>

export const createViewportSlice: StateCreator<
  CanvasStore,
  [],
  [],
  ViewportSlice
> = (set, get) => ({
  setBoxSelecting: (value) => {
    set({ boxSelecting: value })
  },
  setSelectionSource: (value) => {
    set({ selectionSource: value })
  },
  setViewport: (viewport) => {
    set({ viewport })
  }
})
