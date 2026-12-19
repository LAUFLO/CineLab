import { useLayoutEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  GROUP_RATIOS,
  GROUP_RATIO_LABEL,
  type GroupRatio
} from '@shared/canvas-schema'
import { Icon } from '../components/Icon'
import {
  isGroupNode,
  selectedNodeOutput,
  useCanvasStore
} from '../stores/canvas'
import { useStudioStore } from '../stores/studio'
import { useUIStore } from '../stores/ui'
import { createStudioFromNodes } from '../studio/nodes'
import { useAnnotationStore } from '../stores/annotations'
import { Button, LAYER, Popover } from '../components/ui'
import { isMobileWeb } from '../lib/mobile-web'
import { duplicateSelectionDeep } from './context-actions'
import { requestDeleteSelection } from './delete-actions'

type MenuKind = 'ratio' | 'grid' | null

const GRID_OPTIONS: [number, number][] = [
  [1, 1],
  [2, 1],
  [3, 1],
  [2, 2],
  [3, 2],
  [4, 3],
  [3, 3],
  [4, 4]
]

export function StoryboardToolbar() {
  const { t } = useTranslation('canvas-menu')
  const { t: tCommon } = useTranslation('common')
  const { t: tAnnotation } = useTranslation('annotation')
  const mobile = isMobileWeb()
  const nodes = useCanvasStore((state) => state.nodes)
  const viewport = useCanvasStore((state) => state.viewport)
  const setStoryboardRatio = useCanvasStore((state) => state.setStoryboardRatio)
  const setStoryboardGrid = useCanvasStore((state) => state.setStoryboardGrid)
  const toggleStoryboardIndex = useCanvasStore(
    (state) => state.toggleStoryboardIndex
  )
  const clearGroupChildren = useCanvasStore((state) => state.clearGroupChildren)
  const setGroupMode = useCanvasStore((state) => state.setGroupMode)
  const ungroup = useCanvasStore((state) => state.ungroup)
  const addPendingNodes = useCanvasStore((state) => state.addPendingNodes)
  const applyOutput = useCanvasStore((state) => state.applyOutput)
  const patchNodeData = useCanvasStore((state) => state.patchNodeData)
  const requestConfirm = useUIStore((state) => state.requestConfirm)
  const showToast = useUIStore((state) => state.showToast)
  const openComposer = useAnnotationStore((state) => state.openComposer)
  const openStudio = useStudioStore((state) => state.openStudio)

  const ratioRef = useRef<HTMLButtonElement>(null)
  const gridRef = useRef<HTMLButtonElement>(null)
  const selected = nodes.filter((node) => node.selected)
  const group =
    selected.length === 1 &&
    isGroupNode(selected[0]) &&
    selected[0].data.mode === 'storyboard'
      ? selected[0]
      : undefined

  const [position, setPosition] = useState<{
    left: number
    top: number
  } | null>(null)
  const [menu, setMenu] = useState<MenuKind>(null)
  const [stitching, setStitching] = useState(false)
  const groupId = group?.id

  useLayoutEffect(() => {
    // 移动端改组底部 dock 行，不再按节点附近浮动定位。
    if (!groupId || mobile) {
      setPosition(null)
      return
    }

    const element = document.querySelector<HTMLElement>(
      `.react-flow__node[data-id="${groupId}"]`
    )
    if (!element) {
      setPosition(null)
      return
    }

    const rect = element.getBoundingClientRect()
    const halfWidth = 320
    setPosition({
      left: Math.max(
        halfWidth,
        Math.min(rect.left + rect.width / 2, window.innerWidth - halfWidth)
      ),
      top: Math.max(56, rect.top - 56)
    })
  }, [groupId, nodes, viewport, mobile])

  if (!group || (!mobile && !position)) return null

  const duplicate = (): void => {
    void duplicateSelectionDeep()
      .then((count) => {
        if (count > 0) showToast(tCommon('mobileWeb.duplicated', { count }))
        else showToast(tCommon('mobileWeb.duplicateFailed'), 'error')
      })
      .catch((error: unknown) => {
        showToast(error instanceof Error ? error.message : String(error), 'error')
      })
  }

  const cols = group.data.gridCols ?? 2
  const rows = group.data.gridRows ?? 1
  const ratio = group.data.ratio ?? '16:9'

  const stitch = async (): Promise<void> => {
    const all = useCanvasStore.getState().nodes
    const children = all.filter((node) => node.parentId === group.id)
    const paths: string[] = []

    for (const child of children) {
      if (isGroupNode(child)) continue
      const current = selectedNodeOutput(child)
      if (current?.path) paths.push(current.path)
    }

    if (paths.length === 0) {
      showToast(t('storyboard.noOutputs'), 'error')
      return
    }

    setStitching(true)

    const groupHeight = Number(group.style?.height ?? 400)
    const pendingId = addPendingNodes(
      'image',
      {
        x: group.position.x,
        y: group.position.y + groupHeight + 80
      },
      1,
      t('storyboard.stitchTitle')
    )[0]

    try {
      const result = await window.api.media.stitch({
        paths,
        cols,
        rows,
        ratio,
        outputWidth: 2048
      })

      applyOutput(pendingId, result.asset, 'storyboard-stitch')
      showToast(t('storyboard.stitchDone'))
    } catch (error) {
      patchNodeData(pendingId, {
        status: 'error',
        error: error instanceof Error ? error.message : String(error)
      })
      showToast(error instanceof Error ? error.message : String(error), 'error')
    } finally {
      setStitching(false)
    }
  }

  const clearChildren = (): void => {
    const count = useCanvasStore
      .getState()
      .nodes.filter((node) => node.parentId === group.id).length
    if (count === 0) {
      showToast(t('storyboard.emptyGroup'))
      return
    }

    requestConfirm({
      title: t('storyboard.clearTitle'),
      message: t('storyboard.clearMessage', { count }),
      confirmLabel: t('storyboard.clearConfirm'),
      danger: true,
      onConfirm: () => {
        const removed = clearGroupChildren(group.id)
        if (removed > 0) showToast(t('storyboard.cleared', { count: removed }))
      }
    })
  }

  const makeStudio = (): void => {
    const studioId = createStudioFromNodes(
      [group.id],
      t('storyboard.studioName', { title: group.data.title })
    )
    if (!studioId) {
      showToast(t('storyboard.studioEmpty'), 'error')
      return
    }
    openStudio(studioId)
    showToast(t('storyboard.studioCreated'))
  }

  const toolbar = (
    <div
      data-node-chrome
      className={
        mobile
          ? 'cm-mobile-multibar cm-mobile-dock cm-mobile-dock--multi animate-[menu-in_120ms_ease-out]'
          : 'nodrag nopan fixed flex h-[42px] items-center gap-0.5 rounded-card border border-border bg-surface px-1.5 whitespace-nowrap shadow-float [animation:menu-in_120ms_ease-out] [translate:-50%_0]'
      }
      style={
        mobile
          ? { zIndex: LAYER.storyboardToolbar }
          : {
              zIndex: LAYER.storyboardToolbar,
              left: position?.left,
              top: position?.top
            }
      }
      onPointerDown={(event) => event.stopPropagation()}
    >
      <div className="relative">
        <Button
          type="button"
          variant="ghost"
          size="none"
          className={`h-8 gap-1.5 rounded-md px-2.5 text-[13px] !font-normal ${
            menu === 'ratio' ? 'bg-surface-hover !text-fg' : ''
          }`}
          ref={ratioRef}
          onClick={() => setMenu(menu === 'ratio' ? null : 'ratio')}
        >
          <Icon name="frame" size={14} />
          <span>{GROUP_RATIO_LABEL[ratio]}</span>
          <Icon name="chevron-down" size={12} />
        </Button>
        {menu === 'ratio' ? (
          <Popover
            open={menu === 'ratio'}
            onClose={() => setMenu(null)}
            anchorRef={ratioRef}
            align="center"
            width={120}
            className="!p-1.5"
          >
            {GROUP_RATIOS.map((value) => (
              <Button
                key={value}
                type="button"
                variant="ghost"
                size="none"
                className={`!flex h-8 w-full items-center !justify-start !rounded-md px-2.5 text-[13px] !font-normal ${
                  ratio === value ? 'bg-surface-hover !text-fg' : ''
                }`}
                onClick={() => {
                  setStoryboardRatio(group.id, value as GroupRatio)
                  setMenu(null)
                }}
              >
                {GROUP_RATIO_LABEL[value]}
              </Button>
            ))}
          </Popover>
        ) : null}
      </div>

      <div className="relative">
        <Button
          type="button"
          variant="ghost"
          size="none"
          className={`h-8 gap-1.5 rounded-md px-2.5 text-[13px] !font-normal ${
            menu === 'grid' ? 'bg-surface-hover !text-fg' : ''
          }`}
          ref={gridRef}
          onClick={() => setMenu(menu === 'grid' ? null : 'grid')}
        >
          <Icon name="grid" size={14} />
          <span>{t('storyboard.grid', { cols, rows })}</span>
          <Icon name="chevron-down" size={12} />
        </Button>
        {menu === 'grid' ? (
          <Popover
            open={menu === 'grid'}
            onClose={() => setMenu(null)}
            anchorRef={gridRef}
            align="center"
            width={120}
            className="!p-1.5"
          >
            {GRID_OPTIONS.map(([nextCols, nextRows]) => (
              <Button
                key={`${nextCols}x${nextRows}`}
                type="button"
                variant="ghost"
                size="none"
                className={`!flex h-8 w-full items-center !justify-start !rounded-md px-2.5 text-[13px] !font-normal ${
                  cols === nextCols && rows === nextRows
                    ? 'bg-surface-hover !text-fg'
                    : ''
                }`}
                onClick={() => {
                  setStoryboardGrid(group.id, nextCols, nextRows)
                  setMenu(null)
                }}
              >
                {nextCols}×{nextRows}
              </Button>
            ))}
          </Popover>
        ) : null}
      </div>

      <Button
        type="button"
        variant="ghost"
        size="none"
        className="h-8 gap-1.5 rounded-md px-2.5 text-[13px] !font-normal"
        title={t('storyboard.stitchTooltip')}
        disabled={stitching}
        onClick={() => void stitch()}
      >
        <Icon name="layers" size={14} />
        <span>
          {stitching ? t('storyboard.stitching') : t('storyboard.stitch')}
        </span>
      </Button>

      <Button
        type="button"
        variant="ghost"
        size="none"
        className="h-8 gap-1.5 rounded-md px-2.5 text-[13px] !font-normal cm-desktop-only"
        title={t('storyboard.studioTooltip')}
        onClick={makeStudio}
      >
        <Icon name="film" size={14} />
        <span>{t('storyboard.studio')}</span>
      </Button>

      <Button
        type="button"
        variant="ghost"
        size="none"
        className={`h-8 gap-1.5 rounded-md px-2.5 text-[13px] !font-normal ${
          group.data.showIndex === false ? '' : 'bg-surface-hover !text-fg'
        }`}
        title={t('storyboard.indexTooltip')}
        onClick={() => toggleStoryboardIndex(group.id)}
      >
        <Icon name="text" size={14} />
        <span>{t('storyboard.index')}</span>
      </Button>

      <Button
        type="button"
        variant="ghost"
        size="none"
        className="h-8 gap-1.5 rounded-md px-2.5 text-[13px] !font-normal"
        onClick={clearChildren}
      >
        <Icon name="trash" size={14} />
        <span>{t('storyboard.clear')}</span>
      </Button>

      {mobile ? null : <div className="mx-1 h-[18px] w-px bg-divider" />}

      <Button
        type="button"
        variant="ghost"
        size="none"
        className="h-8 gap-1.5 rounded-md px-2.5 text-[13px] !font-normal"
        onClick={() => setGroupMode(group.id, 'normal')}
      >
        <Icon name="grid" size={14} />
        <span>{t('storyboard.toNormalGroup')}</span>
      </Button>

      <Button
        type="button"
        variant="ghost"
        size="none"
        className="h-8 gap-1.5 rounded-md px-2.5 text-[13px] !font-normal hover:!bg-danger hover:!text-fg-inverse"
        onClick={() => ungroup(group.id)}
      >
        <Icon name="minimize" size={14} />
        <span>{t('storyboard.ungroup')}</span>
      </Button>

      {mobile ? (
        <>
          <Button
            type="button"
            variant="ghost"
            size="none"
            className="h-8 gap-1.5 rounded-md px-2.5 text-[13px] !font-normal"
            onClick={() =>
              openComposer({ anchorType: 'nodes', nodeIds: [group.id] })
            }
          >
            <Icon name="edit" size={14} />
            <span>{tAnnotation('title')}</span>
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="none"
            className="h-8 gap-1.5 rounded-md px-2.5 text-[13px] !font-normal"
            onClick={duplicate}
          >
            <Icon name="copy" size={14} />
            <span>{tCommon('mobileWeb.duplicate')}</span>
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="none"
            className="h-8 gap-1.5 rounded-md px-2.5 text-[13px] !font-normal"
            onClick={() => requestDeleteSelection()}
          >
            <Icon name="trash" size={14} />
            <span>{tCommon('mobileWeb.delete')}</span>
          </Button>
        </>
      ) : null}
    </div>
  )
  return mobile ? (
    <div className="cm-mobile-bottom-row">{toolbar}</div>
  ) : (
    toolbar
  )
}
