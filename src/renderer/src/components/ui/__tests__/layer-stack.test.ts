import { describe, expect, it, vi } from 'vitest'
import {
  LAYER,
  LAYER_GROUPS,
  createLayerStackManager,
  layerZForRank
} from '../layer-stack'

describe('layer-stack', () => {
  it('places later opened layers above earlier ones and compacts after close', () => {
    const manager = createLayerStackManager()
    const a = vi.fn()
    const b = vi.fn()
    const c = vi.fn()

    const closeA = manager.register('canvas', a)
    expect(a).toHaveBeenLastCalledWith(LAYER_GROUPS.canvas.base)

    const closeB = manager.register('canvas', b)
    expect(b).toHaveBeenLastCalledWith(LAYER_GROUPS.canvas.base + LAYER_GROUPS.canvas.step)
    expect(a).toHaveBeenLastCalledWith(LAYER_GROUPS.canvas.base)

    closeA()
    expect(b).toHaveBeenLastCalledWith(LAYER_GROUPS.canvas.base)

    const closeC = manager.register('canvas', c)
    expect(c).toHaveBeenLastCalledWith(LAYER_GROUPS.canvas.base + LAYER_GROUPS.canvas.step)
    expect(b).toHaveBeenLastCalledWith(LAYER_GROUPS.canvas.base)

    closeC()
    closeB()
    expect(manager.activeCount('canvas')).toBe(0)
  })

  it('keeps groups independent and caps at maxRank', () => {
    const manager = createLayerStackManager()
    for (let index = 0; index < LAYER_GROUPS.canvas.maxRank + 3; index += 1) {
      manager.register('canvas', () => {})
    }
    const cb = vi.fn()
    manager.register('workbench', cb)
    expect(cb).toHaveBeenLastCalledWith(LAYER_GROUPS.workbench.base)
    expect(layerZForRank('canvas', 999)).toBe(manager.maxZ('canvas'))
    expect(layerZForRank('canvas', -3)).toBe(LAYER_GROUPS.canvas.base)
  })

  it('keeps static group/top-layer ordering invariants', () => {
    const manager = createLayerStackManager()
    expect(LAYER.agentPanel).toBeLessThan(LAYER.topBar)
    expect(LAYER.topBar).toBeLessThan(LAYER_GROUPS.canvas.base)
    expect(manager.maxZ('canvas')).toBeLessThan(LAYER.workbenchWindow)
    expect(LAYER.workbenchWindow).toBeLessThanOrEqual(LAYER.agentPanelOverlay)
    expect(LAYER.agentPanelOverlay).toBeLessThan(LAYER_GROUPS.workbench.base)
    expect(manager.maxZ('workbench')).toBeLessThan(LAYER.settingsWindow)
    expect(LAYER.settingsWindow).toBeLessThan(LAYER_GROUPS.settings.base)
    expect(manager.maxZ('settings')).toBeLessThan(LAYER.toast)
    expect(LAYER.toast).toBeLessThan(LAYER.confirm)
    expect(LAYER.confirm).toBeLessThan(LAYER.tooltip)
    expect(LAYER.tooltip).toBeLessThan(LAYER.windowControls)
  })
})
