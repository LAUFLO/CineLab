import type {
  AnnotationRegion,
  CanvasAnnotation
} from '@shared/annotation-schema'
import type { ProjectComment } from '@shared/team-schema'
import type { CanvasNode } from '../stores/canvas-model'
import { absolutePosition, nodeSize } from '../stores/canvas-model'

export interface ViewportLike {
  x: number
  y: number
  zoom: number
}

export interface ScreenRect {
  left: number
  top: number
  width: number
  height: number
}

export const ANNOTATION_MARKER_SIZE = 24

/** 普通节点评论不是画布批注。 */
export function isAnnotationComment(comment: ProjectComment): boolean {
  return (
    comment.anchorType === 'nodes' ||
    comment.anchorType === 'area' ||
    Array.isArray(comment.nodeIds) ||
    Boolean(comment.region)
  )
}

export function commentToAnnotation(
  comment: ProjectComment
): CanvasAnnotation | null {
  if (!isAnnotationComment(comment)) return null
  if (!comment.canvasId) return null
  const nodeIds =
    comment.nodeIds && comment.nodeIds.length > 0
      ? comment.nodeIds
      : comment.nodeId
        ? [comment.nodeId]
        : undefined
  const anchorType =
    comment.anchorType ??
    (comment.region && !nodeIds ? 'area' : 'nodes')
  return {
    id: comment.id,
    canvasId: comment.canvasId,
    anchorType,
    ...(anchorType === 'nodes' && nodeIds ? { nodeIds } : {}),
    ...(comment.region ? { region: comment.region } : {}),
    authorId: comment.authorId,
    authorName: comment.authorId,
    body: comment.body,
    ...(comment.mentions.length > 0 ? { mentions: comment.mentions } : {}),
    ...(comment.parentId ? { parentId: comment.parentId } : {}),
    resolved: comment.resolved,
    createdAt: comment.createdAt
  }
}

/** 节点在画布坐标系中的区域，包含分组父级偏移。 */
export function nodeCanvasRegion(
  node: CanvasNode,
  nodes: CanvasNode[]
): AnnotationRegion {
  const position = absolutePosition(node, nodes)
  const size = nodeSize(node)
  return {
    x: position.x,
    y: position.y,
    width: size.width,
    height: size.height
  }
}

/** 多个节点外接矩形；节点缺失时忽略。 */
export function unionNodeRegion(
  nodeIds: string[],
  nodes: CanvasNode[]
): AnnotationRegion | null {
  const regions = nodeIds
    .map((id) => nodes.find((node) => node.id === id))
    .filter((node): node is CanvasNode => Boolean(node))
    .map((node) => nodeCanvasRegion(node, nodes))
  return unionRegions(regions)
}

export function unionRegions(
  regions: AnnotationRegion[]
): AnnotationRegion | null {
  if (regions.length === 0) return null
  const left = Math.min(...regions.map((region) => region.x))
  const top = Math.min(...regions.map((region) => region.y))
  const right = Math.max(
    ...regions.map((region) => region.x + region.width)
  )
  const bottom = Math.max(
    ...regions.map((region) => region.y + region.height)
  )
  return {
    x: left,
    y: top,
    width: Math.max(1, right - left),
    height: Math.max(1, bottom - top)
  }
}

/** 与矩形相交的节点 id（按区域中心所在节点、部分重叠均算命中）。 */
export function nodesIntersectingRegion(
  region: AnnotationRegion,
  nodes: CanvasNode[]
): string[] {
  return nodes
    .filter((node) => {
      const r = nodeCanvasRegion(node, nodes)
      return (
        r.x < region.x + region.width &&
        r.x + r.width > region.x &&
        r.y < region.y + region.height &&
        r.y + r.height > region.y
      )
    })
    .map((node) => node.id)
}

/** 批注当前应显示的区域；节点锚点跟随节点。
 * 区域锚点：已保存 nodeIds 时跟随其外接矩形；存量无 nodeIds 时按当前相交节点动态折算（节点移开则回退固定 region）。 */
export function annotationRegion(
  annotation: CanvasAnnotation,
  nodes: CanvasNode[]
): AnnotationRegion | null {
  if (annotation.anchorType === 'nodes') {
    if (!annotation.nodeIds || annotation.nodeIds.length === 0) {
      return annotation.region ?? null
    }
    return unionNodeRegion(annotation.nodeIds, nodes)
  }
  if (!annotation.region) return null
  const followedIds =
    annotation.nodeIds && annotation.nodeIds.length > 0
      ? annotation.nodeIds
      : nodesIntersectingRegion(annotation.region, nodes)
  return unionNodeRegion(followedIds, nodes) ?? annotation.region
}

export function regionToScreen(
  region: AnnotationRegion,
  viewport: ViewportLike
): ScreenRect {
  return {
    left: region.x * viewport.zoom + viewport.x,
    top: region.y * viewport.zoom + viewport.y,
    width: Math.max(1, region.width * viewport.zoom),
    height: Math.max(1, region.height * viewport.zoom)
  }
}

export function screenRectVisible(
  rect: ScreenRect,
  viewportSize: { width: number; height: number },
  margin = 240
): boolean {
  return (
    rect.left + rect.width >= -margin &&
    rect.top + rect.height >= -margin &&
    rect.left <= viewportSize.width + margin &&
    rect.top <= viewportSize.height + margin
  )
}

export function focusViewportForRegion(
  region: AnnotationRegion,
  viewportSize: { width: number; height: number },
  padding = 0.22
): { x: number; y: number; zoom: number } {
  const usableWidth = Math.max(120, viewportSize.width * (1 - padding))
  const usableHeight = Math.max(120, viewportSize.height * (1 - padding))
  const zoom = Math.min(
    2,
    Math.max(
      0.15,
      Math.min(
        usableWidth / Math.max(region.width, 1),
        usableHeight / Math.max(region.height, 1)
      )
    )
  )
  return {
    x: viewportSize.width / 2 - (region.x + region.width / 2) * zoom,
    y: viewportSize.height / 2 - (region.y + region.height / 2) * zoom,
    zoom
  }
}

export interface AnnotationMarker {
  id: string
  left: number
  top: number
}

export interface AnnotationMarkerInput {
  id: string
  rect: ScreenRect
  /** nodes: 编号贴在节点右侧靠上；area: 保持区域右上角。 */
  placement?: 'nodes' | 'area'
}

/**
 * 节点编号固定在节点右侧外沿、靠近顶部；区域编号固定在区域右上角。
 * 邻近编号向下错开，避免完全重叠；右侧放不下时回退到节点内侧右上角。
 */
export function layoutAnnotationMarkers(
  items: AnnotationMarkerInput[],
  markerSize = ANNOTATION_MARKER_SIZE,
  avoidRects: ScreenRect[] = [],
  viewportWidth = typeof window === 'undefined' ? 1280 : window.innerWidth
): AnnotationMarker[] {
  const placed: AnnotationMarker[] = []
  const collision = (left: number, top: number): boolean =>
    placed.some(
      (marker) =>
        Math.abs(marker.left - left) < markerSize &&
        Math.abs(marker.top - top) < markerSize
    ) ||
    avoidRects.some(
      (rect) =>
        left < rect.left + rect.width &&
        left + markerSize > rect.left &&
        top < rect.top + rect.height &&
        top + markerSize > rect.top
    )
  for (const item of items) {
    const isNode = item.placement === 'nodes'
    let left: number
    let top: number
    if (isNode) {
      // entries 的 rect 已按节点锚点外扩 8px，这里把编号放到虚线框外 6px。
      left = item.rect.left + item.rect.width + 6
      top = item.rect.top + 13
      if (left + markerSize > viewportWidth - 8) {
        left = item.rect.left + item.rect.width - markerSize
      }
    } else {
      left = item.rect.left + item.rect.width - markerSize
      top = item.rect.top - markerSize / 2
    }
    let guard = 0
    while (guard < 60 && collision(left, top)) {
      top += markerSize + 2
      guard += 1
    }
    left = Math.max(8, left)
    top = Math.max(8, top)
    placed.push({ id: item.id, left, top })
  }
  return placed
}

/** 嵌套回复按根批注聚合；父评论缺失时按顶层显示。 */
export function annotationThreads<T extends { id: string; parentId?: string }>(
  items: T[]
): Array<{ root: T; replies: T[] }> {
  const ids = new Set(items.map((item) => item.id))
  const roots = items.filter(
    (item) => !item.parentId || !ids.has(item.parentId)
  )
  const byParent = new Map<string, T[]>()
  for (const item of items) {
    if (!item.parentId || !ids.has(item.parentId)) continue
    const list = byParent.get(item.parentId) ?? []
    list.push(item)
    byParent.set(item.parentId, list)
  }
  const descendants = (parentId: string): T[] =>
    (byParent.get(parentId) ?? []).flatMap((item) => [
      item,
      ...descendants(item.id)
    ])
  return roots.map((root) => ({
    root,
    replies: descendants(root.id)
  }))
}
