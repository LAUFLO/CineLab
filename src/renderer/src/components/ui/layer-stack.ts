export type LayerGroup = 'canvas' | 'workbench' | 'settings'

/**
 * 全应用唯一直觉层级表。
 * 画布内局部 stacking context（节点内部 1–15 的微层、ReactFlow 内部）保持局部，
 * 跨容器/固定的浮层、工具条与面板统一引用这里或通过组内栈 useLayerStackZ 获取。
 */
export const LAYER = {
  // 画布局部/静态层（Canvas 容器或节点局部 stacking context 内）
  appDragStrip: 15,
  annotationLayer: 50,
  promptBar: 50,
  audioActionBar: 60,
  projectReadOnlyBanner: 69,
  projectConflictBanner: 70,
  alignmentGuides: 80,
  nodeToolbarMenu: 80,
  annotationSelectionBar: 90,
  multiSelectBar: 90,
  annotationMarker: 91,
  groupToolbar: 92,
  storyboardToolbar: 92,
  addNodeOverlay: 99,
  canvasFileDrop: 120,
  promptBarPickBar: 120,
  promptBarExpanded: 240,
  promptBarRefPreview: 390,
  topBar: 300,
  bottomBar: 300,
  statusBar: 300,
  agentPanel: 95,
  projectCenterInnerModal: 150,
  reactFlowRaised: 60,

  // superseding 面板（非栈）
  workbenchWindow: 900,
  agentPanelOverlay: 905,
  settingsWindow: 1200,

  // 顶层固定反馈（不参与组内栈）
  toast: 1500,
  confirm: 1600,
  tooltip: 1700,
  windowControls: 2000
} as const

export const LAYER_GROUPS = {
  canvas: { base: 400, step: 10, maxRank: 49 },
  workbench: { base: 910, step: 10, maxRank: 28 },
  settings: { base: 1210, step: 10, maxRank: 28 }
} as const satisfies Record<LayerGroup, { base: number; step: number; maxRank: number }>

export interface LayerStackEntry {
  id: number
  notify: (z: number) => void
}

export interface LayerStackManager {
  register: (group: LayerGroup, notify: (z: number) => void) => () => void
  zFor: (group: LayerGroup, rank: number) => number
  maxZ: (group: LayerGroup) => number
  activeCount: (group: LayerGroup) => number
  reset: () => void
}

export function layerZForRank(group: LayerGroup, rank: number): number {
  const config = LAYER_GROUPS[group]
  const safeRank = Math.max(0, Math.min(rank, config.maxRank))
  return config.base + safeRank * config.step
}

export function createLayerStackManager(): LayerStackManager {
  const stacks: Record<LayerGroup, LayerStackEntry[]> = {
    canvas: [],
    workbench: [],
    settings: []
  }
  let nextId = 1

  const notify = (group: LayerGroup): void => {
    stacks[group].forEach((entry, index) => {
      entry.notify(layerZForRank(group, index))
    })
  }

  return {
    register(group, callback) {
      const entry: LayerStackEntry = { id: nextId++, notify: callback }
      stacks[group].push(entry)
      notify(group)
      let active = true
      return () => {
        if (!active) return
        active = false
        const list = stacks[group]
        const index = list.findIndex((item) => item.id === entry.id)
        if (index === -1) return
        list.splice(index, 1)
        notify(group)
      }
    },
    zFor: layerZForRank,
    maxZ: (group) => layerZForRank(group, LAYER_GROUPS[group].maxRank),
    activeCount: (group) => stacks[group].length,
    reset() {
      stacks.canvas = []
      stacks.workbench = []
      stacks.settings = []
      nextId = 1
    }
  }
}
