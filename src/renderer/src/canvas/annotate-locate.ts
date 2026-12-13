import type { CanvasAnnotation } from '@shared/annotation-schema'
import { sharedT } from '@shared/i18n'
import { useAnnotationStore } from '../stores/annotations'
import { useCanvasStore } from '../stores/canvas'
import { useProjectStore } from '../stores/project'
import { useUIStore } from '../stores/ui'
import {
  annotationRegion,
  focusViewportForRegion,
  regionToScreen
} from './annotation-model'

function paneSize(): { width: number; height: number } {
  const pane = document.querySelector('.react-flow')
  const rect = pane?.getBoundingClientRect()
  if (rect && rect.width > 0 && rect.height > 0) {
    return { width: rect.width, height: rect.height }
  }
  return { width: window.innerWidth, height: window.innerHeight }
}

/** 切换画布并缩放至批注区域，闪烁高亮编号。 */
export async function locateAnnotation(
  annotation: CanvasAnnotation
): Promise<boolean> {
  const project = useProjectStore.getState()
  if (project.canvasId !== annotation.canvasId) {
    await project.switchCanvas(annotation.canvasId)
    if (useProjectStore.getState().canvasId !== annotation.canvasId) {
      useUIStore
        .getState()
        .showToast(
          sharedT(
            'annotation',
            'canvasNotSwitched',
            undefined,
            '无法切换到该批注所在画布。'
          ),
          'error'
        )
      return false
    }
  }

  const canvas = useCanvasStore.getState()
  const region = annotationRegion(annotation, canvas.nodes)
  if (!region) {
    useUIStore
      .getState()
      .showToast(
        sharedT(
          'annotation',
          'anchorMissing',
          undefined,
          '批注对应的节点已被删除。'
        ),
        'error'
      )
    return false
  }

  const size = paneSize()
  const targetViewport = focusViewportForRegion(region, size)
  canvas.setViewport(targetViewport)
  // 校验区域确实进入画面（弹窗关闭动画/切画布后尺寸可能变化）；不可见则按其实测尺寸再居中一次
  const screen = regionToScreen(region, targetViewport)
  const margin = 80
  const visible =
    screen.left + screen.width > -margin &&
    screen.top + screen.height > -margin &&
    screen.left < size.width + margin &&
    screen.top < size.height + margin
  if (!visible) {
    canvas.setViewport(focusViewportForRegion(region, paneSize()))
  }
  if (annotation.nodeIds && annotation.nodeIds.length > 0) {
    const ids = new Set(annotation.nodeIds)
    useCanvasStore.setState({
      nodes: canvas.nodes.map((node) => ({
        ...node,
        selected: ids.has(node.id)
      }))
    })
  }
  useAnnotationStore.getState().flash(annotation.id)
  return true
}
