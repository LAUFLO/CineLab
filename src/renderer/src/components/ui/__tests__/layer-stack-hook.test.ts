// @vitest-environment jsdom
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { LayerGroupProvider, MOBILE_LAYER_OFFSET, useLayerStackZ } from '../layers'
import { LAYER_GROUPS, type LayerGroup } from '../layer-stack'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

function Probe({ open, name }: { open: boolean; name: string }) {
  const z = useLayerStackZ(open)
  if (!open) return null
  return createElement('div', {
    'data-testid': name,
    style: { zIndex: String(z) }
  })
}

function Host({
  group = 'canvas',
  a,
  b
}: {
  group?: LayerGroup
  a: boolean
  b: boolean
}) {
  return createElement(LayerGroupProvider, {
    group,
    children: [
      createElement(Probe, { open: a, name: 'a' }),
      createElement(Probe, { open: b, name: 'b' })
    ]
  })
}

describe('useLayerStackZ', () => {
  let container: HTMLDivElement
  let root: Root
  const zOf = (testId: string): number =>
    Number(
      container.querySelector<HTMLElement>(`[data-testid="${testId}"]`)?.style
        .zIndex
    )

  beforeEach(() => {
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
  })

  it('places newly opened B above A and compacts after A closes', () => {
    act(() => root.render(createElement(Host, { a: true, b: false })))
    expect(zOf('a')).toBe(LAYER_GROUPS.canvas.base)

    act(() => root.render(createElement(Host, { a: true, b: true })))
    expect(zOf('b')).toBe(LAYER_GROUPS.canvas.base + LAYER_GROUPS.canvas.step)
    expect(zOf('b')).toBeGreaterThan(zOf('a'))

    act(() => root.render(createElement(Host, { a: false, b: true })))
    expect(container.querySelector('[data-testid="a"]')).toBeNull()
    expect(zOf('b')).toBe(LAYER_GROUPS.canvas.base)

    // 后重新打开 A：A 在已打开的 B 之上
    act(() => root.render(createElement(Host, { a: true, b: true })))
    expect(zOf('a')).toBeGreaterThan(zOf('b'))
  })

  it('shifts the stack above mobile chrome while keeping open order', () => {
    document.documentElement.dataset.mobileWeb = '1'
    try {
      act(() => root.render(createElement(Host, { a: true, b: true })))
      expect(zOf('a')).toBe(LAYER_GROUPS.canvas.base + MOBILE_LAYER_OFFSET)
      expect(zOf('b')).toBe(
        LAYER_GROUPS.canvas.base + LAYER_GROUPS.canvas.step + MOBILE_LAYER_OFFSET
      )
    } finally {
      delete document.documentElement.dataset.mobileWeb
    }
  })

  it('uses the group band from the nearest provider', () => {
    act(() =>
      root.render(createElement(Host, { group: 'workbench', a: true, b: true }))
    )
    expect(zOf('a')).toBe(LAYER_GROUPS.workbench.base)
    expect(zOf('b')).toBe(
      LAYER_GROUPS.workbench.base + LAYER_GROUPS.workbench.step
    )
    act(() =>
      root.render(createElement(Host, { group: 'settings', a: true, b: true }))
    )
    expect(zOf('a')).toBe(LAYER_GROUPS.settings.base)
    expect(zOf('b')).toBeGreaterThan(zOf('a'))
  })
})
