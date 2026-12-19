import { useLayoutEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Icon } from '../components/Icon'
import { Button, LAYER } from '../components/ui'
import { useAnnotationStore } from '../stores/annotations'
import { useCanvasStore } from '../stores/canvas'
import { useProjectStore } from '../stores/project'
import { isMobileWeb } from '../lib/mobile-web'

const BTN_CLASS = 'h-8 gap-1.5 rounded-md px-2.5 text-[13px] !font-normal'

/** 只读成员选中单个节点时的批注入口。 */
export function AnnotationSelectionBar() {
  const { t } = useTranslation('annotation')
  const nodes = useCanvasStore((state) => state.nodes)
  const viewport = useCanvasStore((state) => state.viewport)
  const readOnly = useProjectStore((state) => state.readOnly)
  const openComposer = useAnnotationStore((state) => state.openComposer)
  const selected = useMemo(() => nodes.filter((node) => node.selected), [nodes])
  const selectedId = selected.length === 1 ? selected[0].id : null
  const selectedNode = selected.length === 1 ? selected[0] : null
  const hasNodeToolbar =
    !readOnly &&
    selectedNode?.type === 'cine' &&
    selectedNode.data.kind !== 'study'
  // 移动端批注入口统一收进底部 dock / 分组工具栏，不再在节点上方浮动
  const show = !isMobileWeb() && Boolean(selectedId) && !hasNodeToolbar
  const [position, setPosition] = useState<{ left: number; top: number } | null>(
    null
  )

  useLayoutEffect(() => {
    if (!show || !selectedId) {
      setPosition(null)
      return
    }
    const update = (): void => {
      const element = document.querySelector<HTMLElement>(
        `[data-id="${selectedId}"]`
      )
      if (!element) return
      const rect = element.getBoundingClientRect()
      setPosition({
        left: rect.left + rect.width / 2,
        top: Math.max(56, rect.top - 54)
      })
    }
    update()
    window.addEventListener('resize', update)
    return () => window.removeEventListener('resize', update)
  }, [selectedId, show, viewport])

  if (!show || !selectedId || !position) return null

  return (
    <div
      data-node-chrome
      className="fixed flex h-[38px] -translate-x-1/2 items-center rounded-card border border-border bg-surface px-1.5 shadow-float animate-[menu-in_120ms_ease-out] nodrag nopan"
      style={{
        zIndex: LAYER.annotationSelectionBar,
        left: position.left,
        top: position.top
      }}
      onPointerDown={(event) => event.stopPropagation()}
    >
      <Button
        type="button"
        variant="ghost"
        size="none"
        className={BTN_CLASS}
        onClick={() => openComposer({ anchorType: 'nodes', nodeIds: [selectedId] })}
      >
        <Icon name="edit" size={14} />
        <span>{t('title')}</span>
      </Button>
    </div>
  )
}
