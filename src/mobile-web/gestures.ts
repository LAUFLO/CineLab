import i18n from '../renderer/src/i18n'
import { useCanvasStore, type CanvasNode } from '../renderer/src/stores/canvas'
import { useUIStore } from '../renderer/src/stores/ui'
import { assetUrl } from '../renderer/src/lib/asset-url'

let attachedFlow: Element | null = null
let previewOpen = false
let marqueeArmed = false
let marqueeArmTimer = 0
let marqueeActive = false
let marqueeOverlay: HTMLDivElement | null = null
let marqueeStart: { x: number; y: number } | null = null
let marqueeTouchId: number | null = null
let marqueeMoved = false
let marqueeFrame = 0
let marqueePendingRect: { left: number; top: number; right: number; bottom: number } | null =
  null
let lastBlankTap: { time: number; x: number; y: number } | null = null
let pendingAddMenuTimer = 0

const MARQUEE_ARM_MS = 3000
const TAP_MAX_MS = 450
const DOUBLE_TAP_MS = 450
const DOUBLE_TAP_DISTANCE_PX = 36
const TAP_MOVE_PX = 10
const MARQUEE_MOVE_PX = 8

function isBlankFlowTarget(target: EventTarget | null): target is Element {
  if (!(target instanceof Element)) return false
  if (
    target.closest(
      '.react-flow__node, .react-flow__edge, .react-flow__handle, .react-flow__controls, .react-flow__minimap, .react-flow__panel, [data-node-chrome], button, input, textarea, select, a, [role="menu"], [role="dialog"]'
    )
  ) {
    return false
  }
  return Boolean(target.closest('.react-flow__pane, .react-flow__viewport'))
}

function isReferencePicking(): boolean {
  return document.body.dataset.picking !== undefined
}

function disarmMarquee(): void {
  marqueeArmed = false
  if (marqueeArmTimer) {
    window.clearTimeout(marqueeArmTimer)
    marqueeArmTimer = 0
  }
  document.documentElement.removeAttribute('data-mobile-marquee-armed')
}

/** 双击空白松开后显式打开建节点菜单（与桌面 openMenu 同一状态） */
function openAddNodeMenuAt(clientX: number, clientY: number): void {
  const flowEl = attachedFlow ?? document.querySelector('.react-flow')
  const rect = flowEl?.getBoundingClientRect()
  const viewport = useCanvasStore.getState().viewport
  const zoom = viewport.zoom || 1
  const flow = rect
    ? {
        x: (clientX - rect.left - viewport.x) / zoom,
        y: (clientY - rect.top - viewport.y) / zoom
      }
    : { x: clientX, y: clientY }
  useUIStore.getState().openMenu({
    screen: { x: clientX, y: clientY },
    flow
  })
}

function armMarquee(): void {
  if (marqueeArmed) {
    if (marqueeArmTimer) window.clearTimeout(marqueeArmTimer)
    marqueeArmTimer = window.setTimeout(() => {
      if (!marqueeActive) disarmMarquee()
    }, MARQUEE_ARM_MS)
    return
  }
  marqueeArmed = true
  document.documentElement.dataset.mobileMarqueeArmed = '1'
  marqueeArmTimer = window.setTimeout(() => {
    if (!marqueeActive) disarmMarquee()
  }, MARQUEE_ARM_MS)
}

function removeMarqueeOverlay(): void {
  if (marqueeOverlay) {
    marqueeOverlay.remove()
    marqueeOverlay = null
  }
  if (marqueeFrame) {
    cancelAnimationFrame(marqueeFrame)
    marqueeFrame = 0
  }
  marqueePendingRect = null
  marqueeStart = null
  marqueeTouchId = null
  marqueeMoved = false
  marqueeActive = false
}

function applyMarqueeSelection(rect: {
  left: number
  top: number
  right: number
  bottom: number
}): void {
  const store = useCanvasStore.getState()
  const elements = new Map<string, DOMRect>()
  document.querySelectorAll<HTMLElement>('.react-flow__node').forEach((el) => {
    if (el.dataset.id) elements.set(el.dataset.id, el.getBoundingClientRect())
  })
  const changes = store.nodes.map((node) => {
    const box = elements.get(node.id)
    const selected = box
      ? !(
          box.right < rect.left ||
          box.left > rect.right ||
          box.bottom < rect.top ||
          box.top > rect.bottom
        )
      : false
    return { type: 'select' as const, id: node.id, selected }
  })
  store.onNodesChange(changes)
}

function scheduleMarqueeSelection(rect: {
  left: number
  top: number
  right: number
  bottom: number
}): void {
  marqueePendingRect = rect
  if (marqueeFrame) return
  marqueeFrame = requestAnimationFrame(() => {
    marqueeFrame = 0
    const pending = marqueePendingRect
    marqueePendingRect = null
    if (pending && marqueeActive) applyMarqueeSelection(pending)
  })
}

function onMarqueeTouchStart(event: TouchEvent): void {
  if (isReferencePicking()) return
  if (!marqueeArmed || marqueeActive || event.touches.length !== 1) return
  if (!isBlankFlowTarget(event.target)) return
  const touch = event.touches[0]
  event.preventDefault()
  event.stopPropagation()
  marqueeActive = true
  marqueeMoved = false
  marqueeStart = { x: touch.clientX, y: touch.clientY }
  marqueeTouchId = touch.identifier
  const store = useCanvasStore.getState()
  store.setBoxSelecting(true)
  store.setSelectionSource('box')
  useUIStore.getState().closeMenu()
  marqueeOverlay = document.createElement('div')
  marqueeOverlay.className = 'cm-mobile-marquee'
  marqueeOverlay.style.display = 'none'
  document.body.append(marqueeOverlay)
}

function onMarqueeTouchMove(event: TouchEvent): void {
  if (!marqueeActive || !marqueeStart) return
  let touch: Touch | undefined
  for (const item of Array.from(event.touches)) {
    if (item.identifier === marqueeTouchId) {
      touch = item
      break
    }
  }
  if (!touch) return
  event.preventDefault()
  event.stopPropagation()
  if (Math.hypot(touch.clientX - marqueeStart.x, touch.clientY - marqueeStart.y) > MARQUEE_MOVE_PX) {
    marqueeMoved = true
  }
  const left = Math.min(marqueeStart.x, touch.clientX)
  const top = Math.min(marqueeStart.y, touch.clientY)
  const right = Math.max(marqueeStart.x, touch.clientX)
  const bottom = Math.max(marqueeStart.y, touch.clientY)
  if (marqueeOverlay) {
    marqueeOverlay.style.display = marqueeMoved ? 'block' : 'none'
    marqueeOverlay.style.left = `${left}px`
    marqueeOverlay.style.top = `${top}px`
    marqueeOverlay.style.width = `${right - left}px`
    marqueeOverlay.style.height = `${bottom - top}px`
  }
  if (marqueeMoved) scheduleMarqueeSelection({ left, top, right, bottom })
}

function onMarqueeTouchEnd(event: TouchEvent): void {
  if (!marqueeActive) return
  if (event.type === 'touchend' && event.touches.length > 0) return
  const store = useCanvasStore.getState()
  if (!marqueeMoved) {
    // 第二下只是轻点未拖动 = 双击空白：打开建节点菜单。touchstart 已
    // preventDefault 抑制兼容鼠标事件，合成 dblclick 不可靠，故显式打开；
    // 延迟一帧窗口等合成 click 落定，且菜单已被打开时不重复开。
    const touch = event.changedTouches?.[0]
    const menuX = touch?.clientX ?? marqueeStart?.x
    const menuY = touch?.clientY ?? marqueeStart?.y
    store.clearSelection()
    store.setSelectionSource(null)
    store.setBoxSelecting(false)
    removeMarqueeOverlay()
    disarmMarquee()
    lastBlankTap = null
    if (pendingAddMenuTimer) window.clearTimeout(pendingAddMenuTimer)
    pendingAddMenuTimer = window.setTimeout(() => {
      pendingAddMenuTimer = 0
      if (
        !useUIStore.getState().menu &&
        menuX !== undefined &&
        menuY !== undefined
      ) {
        openAddNodeMenuAt(menuX, menuY)
      }
    }, 120)
    return
  }
  event.preventDefault()
  event.stopPropagation()
  if (marqueePendingRect) {
    const pending = marqueePendingRect
    marqueePendingRect = null
    applyMarqueeSelection(pending)
  }
  store.setSelectionSource(
    store.nodes.some((node) => node.selected) ? 'box' : null
  )
  store.setBoxSelecting(false)
  removeMarqueeOverlay()
  lastBlankTap = null
  disarmMarquee()
}

function tm(key: string): string {
  const t = i18n.t as unknown as (k: string, o?: Record<string, unknown>) => string
  return t(`mobileWeb.${key}`, { ns: 'common' })
}

function nodeData(node: CanvasNode): Record<string, unknown> {
  return node.data as unknown as Record<string, unknown>
}

function nodeOutputPath(node: CanvasNode): string | null {
  const data = nodeData(node)
  if (typeof data.outputUrl === 'string' && data.outputUrl) return data.outputUrl
  const outputs = Array.isArray(data.outputs)
    ? (data.outputs as Array<{ id?: string; path?: string; url?: string }>)
    : []
  if (outputs.length === 0) return null
  const selectedId = typeof data.selectedOutputId === 'string' ? data.selectedOutputId : null
  const picked =
    (selectedId ? outputs.find((output) => output.id === selectedId) : undefined) ?? outputs[0]
  return picked?.path ?? picked?.url ?? null
}

function nodeKind(node: CanvasNode): string {
  if (node.type === 'cine') {
    const kind = nodeData(node).kind
    return typeof kind === 'string' ? kind : 'image'
  }
  return node.type
}

function closePreview(): void {
  document.querySelector('.cm-node-preview-overlay')?.remove()
  previewOpen = false
}

function openPreview(node: CanvasNode): void {
  closePreview()
  const overlay = document.createElement('div')
  overlay.className = 'cm-node-preview-overlay'
  const panel = document.createElement('div')
  panel.className = 'cm-node-preview'
  const header = document.createElement('div')
  header.className = 'cm-node-preview-header'
  const title = document.createElement('span')
  title.textContent = String(nodeData(node).title ?? node.id)
  const close = document.createElement('button')
  close.type = 'button'
  close.className = 'cm-node-preview-close'
  close.textContent = tm('close')
  close.onclick = closePreview
  header.append(title, close)
  const body = document.createElement('div')
  body.className = 'cm-node-preview-body'

  const kind = nodeKind(node)
  const path = nodeOutputPath(node)
  if ((kind === 'image' || kind === 'video' || kind === 'audio') && path) {
    const url = assetUrl(path, 'project')
    if (kind === 'video') {
      const video = document.createElement('video')
      video.src = url
      video.controls = true
      video.autoplay = true
      video.playsInline = true
      body.append(video)
    } else if (kind === 'audio') {
      const audio = document.createElement('audio')
      audio.src = url
      audio.controls = true
      audio.autoplay = true
      body.append(audio)
    } else {
      const img = document.createElement('img')
      img.src = url
      img.alt = title.textContent ?? ''
      body.append(img)
    }
  } else if (kind === 'text') {
    const text = document.createElement('div')
    text.className = 'cm-node-preview-text'
    text.textContent = String(nodeData(node).text ?? tm('previewTextEmpty'))
    body.append(text)
  } else {
    const empty = document.createElement('div')
    empty.className = 'cm-node-preview-text'
    empty.textContent = tm('previewEmpty')
    body.append(empty)
  }

  panel.append(header, body)
  overlay.append(panel)
  overlay.onclick = (event) => {
    if (event.target === overlay) closePreview()
  }
  document.body.append(overlay)
  previewOpen = true
}

/**
 * 触控语义：只补桌面没有等价操作的映射。
 * 双击空白 → 放行给桌面 AddNodeMenu（建节点菜单）；
 * 双击第二下按住拖动 → 框选（由 pointerdown 预 arm + touch 接管）；
 * 双击节点 → 全屏验收；长按节点 → 右键上下文菜单。
 */
function onDoubleClick(event: MouseEvent): void {
  if (isReferencePicking()) return
  const target = event.target as HTMLElement
  if (target.closest('input, textarea, [contenteditable="true"]')) return
  const nodeEl = target.closest('.react-flow__node') as HTMLElement | null
  if (!nodeEl) return
  const id = nodeEl.dataset.id
  const node = useCanvasStore.getState().nodes.find((entry) => entry.id === id)
  if (!node) return
  if (nodeKind(node) === 'text') return
  event.preventDefault()
  event.stopPropagation()
  if (nodeKind(node) === 'image' || nodeKind(node) === 'video') {
    // 图片/视频走 React 预览（媒体铺满 + 底部节点工具栏）
    useUIStore.getState().requestNodePreview(node.id)
    return
  }
  openPreview(node)
}

function onPointerDown(event: PointerEvent): void {
  if (pendingAddMenuTimer) {
    window.clearTimeout(pendingAddMenuTimer)
    pendingAddMenuTimer = 0
  }
  if (isReferencePicking()) return
  const target = event.target as HTMLElement
  const nodeEl = target.closest('.react-flow__node') as HTMLElement | null
  if (!nodeEl) return
  const startX = event.clientX
  const startY = event.clientY
  const timer = window.setTimeout(() => {
    nodeEl.dispatchEvent(
      new MouseEvent('contextmenu', {
        bubbles: true,
        cancelable: true,
        clientX: startX,
        clientY: startY
      })
    )
  }, 500)
  const cancel = (): void => {
    window.clearTimeout(timer)
    window.removeEventListener('pointermove', onMove)
    window.removeEventListener('pointerup', cancel)
    window.removeEventListener('pointercancel', cancel)
  }
  const onMove = (move: PointerEvent): void => {
    if (Math.hypot(move.clientX - startX, move.clientY - startY) > 10) cancel()
  }
  window.addEventListener('pointermove', onMove)
  window.addEventListener('pointerup', cancel)
  window.addEventListener('pointercancel', cancel)
}

/**
 * 长按画布空白处 → 打开画布右键菜单（粘贴/上传/标注/撤销重做等）；
 * 轻点空白 → 取消选中并关闭菜单；双击空白松开 → 建节点菜单；
 * 双击第二下按住拖动 → 框选节点。
 */
function onPanePointerDown(event: PointerEvent): void {
  if (event.pointerType === 'mouse' && event.button !== 0) return
  const target = event.target
  if (!(target instanceof Element)) return
  if (!isBlankFlowTarget(target)) return
  if (!target.closest('.react-flow')) return
  if (pendingAddMenuTimer) {
    window.clearTimeout(pendingAddMenuTimer)
    pendingAddMenuTimer = 0
  }
  if (isReferencePicking()) return
  if (marqueeArmed) {
    // 触摸框选由捕获阶段的 touchstart 接管；鼠标仍走桌面选择逻辑
    return
  }
  const startX = event.clientX
  const startY = event.clientY
  if (
    event.pointerType !== 'mouse' &&
    lastBlankTap !== null &&
    Date.now() - lastBlankTap.time <= DOUBLE_TAP_MS &&
    Math.hypot(startX - lastBlankTap.x, startY - lastBlankTap.y) <=
      DOUBLE_TAP_DISTANCE_PX
  ) {
    // 双击空白时第二下按下即进入框选待命：按住可以直接拖动框选，不必先松开
    lastBlankTap = null
    armMarquee()
    return
  }
  const startedAt = Date.now()
  let longPressFired = false
  let moved = false
  const timer = window.setTimeout(() => {
    if (moved || !target.isConnected) return
    longPressFired = true
    target.dispatchEvent(
      new MouseEvent('contextmenu', {
        bubbles: true,
        cancelable: true,
        button: 2,
        clientX: startX,
        clientY: startY
      })
    )
  }, 500)
  const cleanup = (): void => {
    window.clearTimeout(timer)
    window.removeEventListener('pointermove', onMove)
    window.removeEventListener('pointerup', onUp)
    window.removeEventListener('pointercancel', onCancel)
  }
  const onMove = (move: PointerEvent): void => {
    if (Math.hypot(move.clientX - startX, move.clientY - startY) > TAP_MOVE_PX) {
      moved = true
      window.clearTimeout(timer)
    }
  }
  const onCancel = (): void => {
    cleanup()
  }
  const onUp = (up: PointerEvent): void => {
    cleanup()
    if (longPressFired || event.pointerType === 'mouse') return
    const duration = Date.now() - startedAt
    const distance = Math.hypot(up.clientX - startX, up.clientY - startY)
    if (moved || distance > TAP_MOVE_PX || duration > TAP_MAX_MS) {
      lastBlankTap = null
      return
    }
    const now = Date.now()
    const isDoubleTap =
      lastBlankTap !== null &&
      now - lastBlankTap.time <= DOUBLE_TAP_MS &&
      Math.hypot(startX - lastBlankTap.x, startY - lastBlankTap.y) <= 32
    lastBlankTap = null
    if (isDoubleTap) {
      // 双击松开不进框选待命：随后合成的 dblclick 打开桌面建节点菜单
      return
    }
    lastBlankTap = { time: now, x: startX, y: startY }
    const store = useCanvasStore.getState()
    if (store.nodes.some((node) => node.selected)) {
      store.clearSelection()
    }
    store.setSelectionSource(null)
    const ui = useUIStore.getState()
    ui.closeMenu()
    ui.closeContextMenu()
    ui.closeNodeContextMenu()
    ui.closeEdgeContextMenu()
  }
  window.addEventListener('pointermove', onMove)
  window.addEventListener('pointerup', onUp)
  window.addEventListener('pointercancel', onCancel)
}

function attach(): void {
  const flow = document.querySelector('.react-flow')
  if (flow && flow !== attachedFlow) {
    attachedFlow = flow
    if (!flow.hasAttribute('data-cm-gestures')) {
      flow.setAttribute('data-cm-gestures', '1')
      flow.addEventListener('dblclick', onDoubleClick as EventListener, true)
      flow.addEventListener('pointerdown', onPointerDown as EventListener, true)
      flow.addEventListener('pointerdown', onPanePointerDown as EventListener, true)
      flow.addEventListener('touchstart', onMarqueeTouchStart as EventListener, {
        capture: true,
        passive: false
      })
      flow.addEventListener('touchmove', onMarqueeTouchMove as EventListener, {
        capture: true,
        passive: false
      })
      flow.addEventListener('touchend', onMarqueeTouchEnd as EventListener, {
        capture: true,
        passive: false
      })
      flow.addEventListener('touchcancel', onMarqueeTouchEnd as EventListener, {
        capture: true,
        passive: false
      })
    }
    window.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') {
        closePreview()
        if (marqueeActive) {
          removeMarqueeOverlay()
          useCanvasStore.getState().setBoxSelecting(false)
        }
        disarmMarquee()
      }
    })
  }
}

export function installGestures(): void {
  attach()
  const observer = new MutationObserver(() => {
    if (!previewOpen) attach()
  })
  observer.observe(document.body, { childList: true, subtree: true })
}