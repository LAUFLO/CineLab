import { z } from 'zod'

/** 批注区域，单位为画布坐标。 */
export const annotationRegionSchema = z.object({
  x: z.number().finite(),
  y: z.number().finite(),
  width: z.number().finite().positive(),
  height: z.number().finite().positive()
})

export type AnnotationRegion = z.infer<typeof annotationRegionSchema>

export type AnnotationAnchorType = 'nodes' | 'area'

/**
 * 画布批注统一模型。
 *
 * 本地项目写入 `.cinelab/annotations/annotations.json`；
 * 团队项目映射为 `ProjectComment`。
 */
export const canvasAnnotationSchema = z.object({
  id: z.string().min(1).max(160),
  canvasId: z.string().min(1).max(160),
  anchorType: z.enum(['nodes', 'area']),
  nodeIds: z.array(z.string().min(1).max(160)).max(120).optional(),
  region: annotationRegionSchema.optional(),
  authorId: z.string().min(1).max(160),
  authorName: z.string().min(1).max(160),
  body: z.string().min(1).max(4000),
  mentions: z.array(z.string().min(1).max(160)).max(120).optional(),
  parentId: z.string().min(1).max(160).optional(),
  resolved: z.boolean(),
  createdAt: z.string().min(1).max(64)
})

export type CanvasAnnotation = z.infer<typeof canvasAnnotationSchema>

export const localAnnotationsFileSchema = z.object({
  version: z.literal(1),
  items: z.array(canvasAnnotationSchema)
})

export type LocalAnnotationsFile = z.infer<typeof localAnnotationsFileSchema>

/** 本地批注文件写入后广播给所有渲染端与移动端的变更事件载荷。 */
export interface AnnotationsChangedPayload {
  path: string
  items: CanvasAnnotation[]
  at: number
  sourceDeviceId?: string
}

export const ANNOTATION_MAX_BODY = 4000
export const LOCAL_ANNOTATION_AUTHOR_ID = 'local'

export function normalizeAnnotationRegion(
  input: unknown
): AnnotationRegion | undefined {
  const parsed = annotationRegionSchema.safeParse(input)
  if (!parsed.success) return undefined
  return {
    x: parsed.data.x,
    y: parsed.data.y,
    width: Math.max(1, parsed.data.width),
    height: Math.max(1, parsed.data.height)
  }
}

export function normalizeNodeIds(input: unknown): string[] | undefined {
  if (!Array.isArray(input)) return undefined
  const ids = [
    ...new Set(
      input.filter(
        (id): id is string =>
          typeof id === 'string' && id.length > 0 && id.length <= 160
      )
    )
  ].slice(0, 120)
  return ids.length > 0 ? ids : undefined
}

export function normalizeMentions(input: unknown): string[] | undefined {
  if (!Array.isArray(input)) return undefined
  const ids = [
    ...new Set(
      input.filter(
        (id): id is string =>
          typeof id === 'string' && id.length > 0 && id.length <= 160
      )
    )
  ].slice(0, 120)
  return ids.length > 0 ? ids : undefined
}

export function normalizeAnnotationAnchorType(
  input: unknown
): AnnotationAnchorType | undefined {
  return input === 'nodes' || input === 'area' ? input : undefined
}
