import { useMemo } from 'react'
import type { CanvasAnnotation } from '@shared/annotation-schema'
import { useAnnotationStore } from '../stores/annotations'
import { useProjectStore } from '../stores/project'
import { useTeamStore } from '../stores/team'
import { commentToAnnotation } from './annotation-model'

/** 当前项目的全部批注，团队项目映射自评论。 */
export function useAllAnnotations(): CanvasAnnotation[] {
  const remote = useProjectStore((state) => state.remote)
  const localItems = useAnnotationStore((state) => state.items)
  const comments = useTeamStore((state) => state.comments)
  const users = useTeamStore((state) => state.users)

  return useMemo(() => {
    if (!remote) return localItems
    const names = new Map(users.map((user) => [user.id, user.name]))
    return comments
      .filter((comment) => comment.projectId === remote.projectId)
      .map((comment) => {
        const annotation = commentToAnnotation(comment)
        if (!annotation) return null
        return {
          ...annotation,
          authorName: names.get(annotation.authorId) ?? annotation.authorName
        }
      })
      .filter((item): item is CanvasAnnotation => Boolean(item))
  }, [comments, localItems, remote, users])
}

/** 当前画布的批注，用于画布覆盖层和列表。 */
export function useCanvasAnnotations(): CanvasAnnotation[] {
  const annotations = useAllAnnotations()
  const canvasId = useProjectStore((state) => state.canvasId)
  return useMemo(
    () =>
      canvasId
        ? annotations.filter((annotation) => annotation.canvasId === canvasId)
        : [],
    [annotations, canvasId]
  )
}

export function useAnnotation(id: string | null): CanvasAnnotation | null {
  const annotations = useAllAnnotations()
  return useMemo(
    () => annotations.find((annotation) => annotation.id === id) ?? null,
    [annotations, id]
  )
}

export function useAnnotationReplies(id: string | null): CanvasAnnotation[] {
  const annotations = useAllAnnotations()
  return useMemo(
    () =>
      id
        ? annotations.filter((annotation) => annotation.parentId === id)
        : [],
    [annotations, id]
  )
}
