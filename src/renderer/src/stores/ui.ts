import { create } from 'zustand'
import type { XYPosition } from '@xyflow/react'

export interface MenuSource {
  nodeId: string
  handle: 'source' | 'target'
}

export interface MenuState {
  screen: XYPosition
  flow: XYPosition
  source?: MenuSource
  placement?: 'above' | 'cursor'
}

export interface ContextMenuState {
  screen: XYPosition
  flow: XYPosition
}

export interface NodeContextMenuState {
  screen: XYPosition
  nodeId: string
}

export interface EdgeContextMenuState {
  screen: XYPosition
  edgeId: string
}

export interface NodeCommandState {
  nodeId: string
  action: 'operation' | 'expand' | 'download' | 'library'
  opId?: string
  itemId?: string
  nonce: number
}

export interface ConfirmState {
  title: string
  message: string
  confirmLabel?: string
  danger?: boolean
  onConfirm: () => void | Promise<void>
  onCancel?: () => void | Promise<void>
  secondaryLabel?: string
  secondaryDanger?: boolean
  onSecondary?: () => void | Promise<void>
}

export interface ToastState {
  message: string
  tone: 'info' | 'error'
  nonce: number
  action?: { label: string; onClick: () => void }
}

export type CanvasTool = 'select' | 'hand'

export type InlineEditorMode =
  | 'box'
  | 'mask'
  | 'sphere'
  | 'outpaint'
  | 'timeline'
  | 'grid'
  | 'panel'
  | 'prompt'
  | 'subject'
  | 'image-subject'
  | 'matting'
  | 'retexture'

export interface InlineEditorRect {
  x: number
  y: number
  width: number
  height: number
}

export interface InlineEditorState {
  nodeId: string
  operationId: string
  itemId?: string
  mode: InlineEditorMode
  /** 主体编辑的具体功能 */
  subjectMode?: 'remove' | 'modify' | 'replace'
  /** 预设比例，如 16:9；空为自由框。 */
  ratio?: string
  prompt?: string
  rect?: InlineEditorRect
}

interface UIStore {
  menu: MenuState | null
  contextMenu: ContextMenuState | null
  nodeContextMenu: NodeContextMenuState | null
  edgeContextMenu: EdgeContextMenuState | null
  nodeCommand: NodeCommandState | null
  previewRequest: { nodeId: string; token: number } | null
  pendingPrompt: string | null
  pendingInsertPrompt: { text: string; nonce: number } | null
  confirm: ConfirmState | null
  toast: ToastState | null
  snapToGrid: boolean
  edgesVisible: boolean
  minimapVisible: boolean
  fitViewToken: number
  arrangeToken: number
  selectionArrangeToken: number
  focusNodeId: string | null
  focusNodeToken: number
  groupRenameId: string | null
  tool: CanvasTool
  addMenuToken: number
  addMenuAnchor: XYPosition | null
  shortcutsOpen: boolean
  historyOpen: boolean
  searchOpen: boolean
  textEditorNodeId: string | null
  attachTargetNodeId: string | null
  selectedCount: number
  activeNodeEditor:
    | 'layer-split'
    | 'portrait'
    | 'emotion'
    | 'color-grade'
    | 'outpaint'
    | 'grid-split'
    | 'mask'
    | 'matting'
    | 'motion'
    | 'timeline'
    | 'sphere'
    | 'box'
    | 'prompt'
    | 'subject'
    | 'retexture'
    | null
  inlineEditor: InlineEditorState | null
  setActiveNodeEditor: (
    editor:
      | 'layer-split'
      | 'portrait'
      | 'emotion'
      | 'color-grade'
      | 'outpaint'
      | 'grid-split'
      | 'mask'
      | 'matting'
      | 'motion'
      | 'timeline'
      | 'sphere'
      | 'box'
      | 'prompt'
      | 'subject'
      | 'retexture'
      | null
  ) => void
  openInlineEditor: (state: InlineEditorState) => void
  closeInlineEditor: () => void
  setTool: (tool: CanvasTool) => void
  requestAddMenu: (anchor?: XYPosition) => void
  projectCenterOpen: boolean
  openProjectCenter: () => void
  closeProjectCenter: () => void
  openShortcuts: () => void
  closeShortcuts: () => void
  openHistory: () => void
  closeHistory: () => void
  openSearch: () => void
  closeSearch: () => void
  startGroupRename: (id: string) => void
  clearGroupRename: () => void
  openMenu: (menu: MenuState) => void
  closeMenu: () => void
  openContextMenu: (menu: ContextMenuState) => void
  closeContextMenu: () => void
  openNodeContextMenu: (menu: NodeContextMenuState) => void
  closeNodeContextMenu: () => void
  openEdgeContextMenu: (menu: EdgeContextMenuState) => void
  closeEdgeContextMenu: () => void
  runNodeCommand: (command: Omit<NodeCommandState, 'nonce'>) => void
  consumeNodeCommand: () => void
  requestNodePreview: (nodeId: string) => void
  clearNodePreviewRequest: () => void
  openTextEditor: (nodeId: string) => void
  closeTextEditor: () => void
  setAttachTarget: (nodeId: string | null) => void
  setSelectedCount: (count: number) => void
  applyPrompt: (prompt: string) => void
  clearPendingPrompt: () => void
  insertPrompt: (prompt: string) => void
  clearPendingInsertPrompt: () => void
  requestConfirm: (confirm: ConfirmState) => void
  closeConfirm: () => void
  workflowSaveRequest: { selectedIds?: string[]; overwriteSlug?: string } | null
  openWorkflowSave: (request?: {
    selectedIds?: string[]
    overwriteSlug?: string
  }) => void
  closeWorkflowSave: () => void
  showToast: (
    message: string,
    tone?: ToastState['tone'],
    action?: ToastState['action']
  ) => void
  clearToast: () => void
  requestFitView: () => void
  requestArrange: () => void
  requestArrangeSelection: () => void
  requestFocusNode: (nodeId: string) => void
}

export const useUIStore = create<UIStore>((set) => ({
  menu: null,
  contextMenu: null,
  nodeContextMenu: null,
  edgeContextMenu: null,
  nodeCommand: null,
  previewRequest: null,
  pendingPrompt: null,
  pendingInsertPrompt: null,
  confirm: null,
  workflowSaveRequest: null,
  toast: null,
  snapToGrid: false,
  edgesVisible: true,
  minimapVisible: false,
  fitViewToken: 0,
  arrangeToken: 0,
  selectionArrangeToken: 0,
  focusNodeId: null,
  focusNodeToken: 0,
  groupRenameId: null,
  tool: 'select',
  addMenuToken: 0,
  addMenuAnchor: null,
  projectCenterOpen: false,
  shortcutsOpen: false,
  historyOpen: false,
  searchOpen: false,
  textEditorNodeId: null,
  attachTargetNodeId: null,
  selectedCount: 0,
  activeNodeEditor: null,
  inlineEditor: null,
  setTool: (tool) => set({ tool }),
  requestAddMenu: (anchor) =>
    set((state) => ({
      addMenuToken: state.addMenuToken + 1,
      addMenuAnchor: anchor ?? null
    })),
  openProjectCenter: () =>
    set({
      projectCenterOpen: true,
      shortcutsOpen: false,
      historyOpen: false,
      searchOpen: false,
      textEditorNodeId: null
    }),
  closeProjectCenter: () => set({ projectCenterOpen: false }),
  openShortcuts: () =>
    set({ shortcutsOpen: true, historyOpen: false, searchOpen: false }),
  closeShortcuts: () => set({ shortcutsOpen: false }),
  openHistory: () =>
    set({ historyOpen: true, shortcutsOpen: false, searchOpen: false }),
  closeHistory: () => set({ historyOpen: false }),
  openSearch: () =>
    set({ searchOpen: true, historyOpen: false, shortcutsOpen: false }),
  closeSearch: () => set({ searchOpen: false }),
  startGroupRename: (id) => set({ groupRenameId: id }),
  clearGroupRename: () => set({ groupRenameId: null }),
  openMenu: (menu) => set({ menu, contextMenu: null }),
  closeMenu: () => set({ menu: null }),
  openContextMenu: (contextMenu) => set({ contextMenu, menu: null }),
  closeContextMenu: () => set({ contextMenu: null }),
  openNodeContextMenu: (nodeContextMenu) =>
    set({
      nodeContextMenu,
      menu: null,
      contextMenu: null,
      edgeContextMenu: null
    }),
  closeNodeContextMenu: () => set({ nodeContextMenu: null }),
  openEdgeContextMenu: (edgeContextMenu) =>
    set({
      edgeContextMenu,
      menu: null,
      contextMenu: null,
      nodeContextMenu: null
    }),
  closeEdgeContextMenu: () => set({ edgeContextMenu: null }),
  runNodeCommand: (command) =>
    set((state) => ({
      nodeCommand: { ...command, nonce: (state.nodeCommand?.nonce ?? 0) + 1 }
    })),
  consumeNodeCommand: () => set({ nodeCommand: null }),
  requestNodePreview: (nodeId) =>
    set((state) => ({
      previewRequest: {
        nodeId,
        token: (state.previewRequest?.token ?? 0) + 1
      }
    })),
  clearNodePreviewRequest: () => set({ previewRequest: null }),
  openTextEditor: (nodeId) => set({ textEditorNodeId: nodeId }),
  closeTextEditor: () => set({ textEditorNodeId: null }),
  setAttachTarget: (nodeId) =>
    set((state) =>
      state.attachTargetNodeId === nodeId
        ? state
        : { attachTargetNodeId: nodeId }
    ),
  setSelectedCount: (count) =>
    set((state) =>
      state.selectedCount === count ? state : { selectedCount: count }
    ),
  setActiveNodeEditor: (activeNodeEditor) => set({ activeNodeEditor }),
  openInlineEditor: (inlineEditor) =>
    set({
      inlineEditor,
      menu: null,
      contextMenu: null,
      nodeContextMenu: null,
      edgeContextMenu: null
    }),
  closeInlineEditor: () => set({ inlineEditor: null }),
  applyPrompt: (prompt) => set({ pendingPrompt: prompt }),
  clearPendingPrompt: () => set({ pendingPrompt: null }),
  insertPrompt: (text) =>
    set({ pendingInsertPrompt: { text, nonce: Date.now() } }),
  clearPendingInsertPrompt: () => set({ pendingInsertPrompt: null }),
  requestConfirm: (confirm) => set({ confirm }),
  closeConfirm: () => set({ confirm: null }),
  openWorkflowSave: (request) => set({ workflowSaveRequest: request ?? {} }),
  closeWorkflowSave: () => set({ workflowSaveRequest: null }),
  showToast: (message, tone = 'info', action) =>
    set({
      toast: { message, tone, nonce: Date.now(), ...(action ? { action } : {}) }
    }),
  clearToast: () => set({ toast: null }),
  requestFitView: () =>
    set((state) => ({ fitViewToken: state.fitViewToken + 1 })),
  requestArrange: () =>
    set((state) => ({ arrangeToken: state.arrangeToken + 1 })),
  requestArrangeSelection: () =>
    set((state) => ({
      selectionArrangeToken: state.selectionArrangeToken + 1
    })),
  requestFocusNode: (nodeId) =>
    set((state) => ({
      focusNodeId: nodeId,
      focusNodeToken: state.focusNodeToken + 1
    }))
}))
