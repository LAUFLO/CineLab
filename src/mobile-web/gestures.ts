import i18n from '../renderer/src/i18n'
import { useCanvasStore, type CanvasNode } from '../renderer/src/stores/canvas'
import { assetUrl } from '../renderer/src/lib/asset-url'

let attachedFlow: Element | null = null
let previewOpen = false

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
 * 双击空白建节点由桌面 AddNodeMenu 处理（不要重复实现）；
 * 双击节点 → 全屏验收；长按节点 → 右键上下文菜单。
 */
function onDoubleClick(event: MouseEvent): void {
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
  openPreview(node)
}

function onPointerDown(event: PointerEvent): void {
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

/** 长按画布空白处 → 打开画布右键菜单（粘贴/上传/标注/撤销重做等） */
function onPanePointerDown(event: PointerEvent): void {
  if (event.pointerType === 'mouse' && event.button !== 0) return
  const target = event.target
  if (!(target instanceof Element)) return
  if (
    target.closest(
      '.react-flow__node, .react-flow__edge, .react-flow__handle, .react-flow__controls, .react-flow__minimap, .react-flow__panel, [data-node-chrome], button, input, textarea, select, a, [role="menu"], [role="dialog"]'
    )
  ) {
    return
  }
  if (!target.closest('.react-flow')) return
  const startX = event.clientX
  const startY = event.clientY
  const timer = window.setTimeout(() => {
    if (!target.isConnected) return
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

function attach(): void {
  const flow = document.querySelector('.react-flow')
  if (flow && flow !== attachedFlow) {
    attachedFlow = flow
    if (!flow.hasAttribute('data-cm-gestures')) {
      flow.setAttribute('data-cm-gestures', '1')
      flow.addEventListener('dblclick', onDoubleClick as EventListener, true)
      flow.addEventListener('pointerdown', onPointerDown as EventListener, true)
      flow.addEventListener('pointerdown', onPanePointerDown as EventListener, true)
    }
    window.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') closePreview()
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