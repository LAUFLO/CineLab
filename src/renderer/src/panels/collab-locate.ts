export interface NodeFocusInput {
  position: { x: number; y: number }
  style?: { width?: number | string; height?: number | string }
}

export const DEFAULT_NODE_WIDTH = 220
export const DEFAULT_NODE_HEIGHT = 160

function sizeValue(value: number | string | undefined, fallback: number): number {
  const parsed = typeof value === 'string' ? Number(value) : value
  return typeof parsed === 'number' && Number.isFinite(parsed)
    ? parsed
    : fallback
}

/** 计算让节点居中的画布视口。 */
export function focusViewportForNode(
  node: NodeFocusInput,
  size: { width: number; height: number },
  zoom = 1
): { x: number; y: number; zoom: number } {
  const width = sizeValue(node.style?.width, DEFAULT_NODE_WIDTH)
  const height = sizeValue(node.style?.height, DEFAULT_NODE_HEIGHT)
  return {
    x: size.width / 2 - (node.position.x + width / 2) * zoom,
    y: size.height / 2 - (node.position.y + height / 2) * zoom,
    zoom
  }
}

/** 秒数转 `mm:ss.SSS` 或 `hh:mm:ss.SSS`。 */
export function formatTimecode(seconds: number): string {
  const total = Math.max(0, Math.round(seconds * 1000))
  const hours = Math.floor(total / 3_600_000)
  const minutes = Math.floor((total % 3_600_000) / 60_000)
  const secs = Math.floor((total % 60_000) / 1000)
  const millis = total % 1000
  const mm = String(minutes).padStart(2, '0')
  const ss = String(secs).padStart(2, '0')
  const mmm = String(millis).padStart(3, '0')
  return hours > 0 ? `${String(hours).padStart(2, '0')}:${mm}:${ss}.${mmm}` : `${mm}:${ss}.${mmm}`
}
