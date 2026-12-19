import { useTranslation } from 'react-i18next'
import { useCanvasStore } from '../stores/canvas'
import { useAnnotationStore } from '../stores/annotations'
import { useProjectStore } from '../stores/project'
import { useStudioStore } from '../stores/studio'
import { useUIStore } from '../stores/ui'
import { createStudioAt } from '../studio/nodes'
import {
  pasteAt,
  saveSelectionToLibrary,
  uploadMaterialsAt
} from './context-actions'
import { Button, Menu } from '../components/ui'
import { nodesIntersectingRegion } from './annotation-model'
import { useShortcutLabel } from '../shortcuts/useShortcut'

export function CanvasContextMenu() {
  const { t } = useTranslation('canvas-menu')
  const menu = useUIStore((state) => state.contextMenu)
  const close = useUIStore((state) => state.closeContextMenu)
  const openMenu = useUIStore((state) => state.openMenu)
  const openStudio = useStudioStore((state) => state.openStudio)
  const readOnly = useProjectStore((state) => state.readOnly)
  const openComposer = useAnnotationStore((state) => state.openComposer)

  const selectedCount = useCanvasStore(
    (state) => state.nodes.filter((node) => node.selected).length
  )
  const canUndo = useCanvasStore((state) => state.past.length > 0)
  const canRedo = useCanvasStore((state) => state.future.length > 0)
  const undo = useCanvasStore((state) => state.undo)
  const redo = useCanvasStore((state) => state.redo)
  const undoLabel = useShortcutLabel('canvas.undo')
  const redoLabel = useShortcutLabel('canvas.redo')
  const pasteLabel = useShortcutLabel('canvas.paste')

  if (!menu) return null

  const annotateHere = (): void => {
    close()
    const region = {
      x: menu.flow.x - 240,
      y: menu.flow.y - 140,
      width: 480,
      height: 280
    }
    openComposer({
      anchorType: 'area',
      region,
      nodeIds: nodesIntersectingRegion(
        region,
        useCanvasStore.getState().nodes
      )
    })
  }

  if (readOnly) {
    return (
      <Menu
        open
        onClose={close}
        x={menu.screen.x}
        y={menu.screen.y}
        width={224}
        placement="auto"
        className="!p-1.5 !pb-3 [animation:menu-in_120ms_ease-out]"
        onContextMenu={(event) => event.preventDefault()}
      >
        <Button
          type="button"
          variant="ghost"
          size="none"
          className="!flex h-[38px] w-full items-center !justify-between gap-3 rounded-md px-3 text-[13px] !font-normal !text-fg"
          onClick={annotateHere}
        >
          <span>{t('canvasMenu.annotateHere')}</span>
        </Button>
      </Menu>
    )
  }

  return (
    <Menu
      open
      onClose={close}
      x={menu.screen.x}
      y={menu.screen.y}
      width={224}
      placement="auto"
      className="!p-1.5 !pb-3 [animation:menu-in_120ms_ease-out]"
      onContextMenu={(event) => event.preventDefault()}
    >
      <Button
        type="button"
        variant="ghost"
        size="none"
        className="!flex h-[38px] w-full items-center !justify-between gap-3 rounded-md px-3 text-[13px] !font-normal !text-fg disabled:!text-fg-subtle disabled:!opacity-100"
        onClick={annotateHere}
      >
        <span>{t('canvasMenu.annotateHere')}</span>
      </Button>

      <Button
        type="button"
        variant="ghost"
        size="none"
        className="!flex h-[38px] w-full items-center !justify-between gap-3 rounded-md px-3 text-[13px] !font-normal !text-fg disabled:!text-fg-subtle disabled:!opacity-100"
        onClick={() => {
          close()
          void uploadMaterialsAt(menu.flow)
        }}
      >
        <span>{t('canvasMenu.upload')}</span>
      </Button>

      <Button
        type="button"
        variant="ghost"
        size="none"
        className="!flex h-[38px] w-full items-center !justify-between gap-3 rounded-md px-3 text-[13px] !font-normal !text-fg disabled:!text-fg-subtle disabled:!opacity-100"
        disabled={selectedCount === 0}
        title={selectedCount === 0 ? t('canvasMenu.selectFirst') : undefined}
        onClick={() => {
          close()
          void saveSelectionToLibrary()
        }}
      >
        <span>{t('canvasMenu.saveToAssets')}</span>
      </Button>

      <Button
        type="button"
        variant="ghost"
        size="none"
        className="!flex h-[38px] w-full items-center !justify-between gap-3 rounded-md px-3 text-[13px] !font-normal !text-fg disabled:!text-fg-subtle disabled:!opacity-100"
        onClick={() => {
          close()
          openMenu({ screen: menu.screen, flow: menu.flow })
        }}
      >
        <span>{t('canvasMenu.addNode')}</span>
      </Button>

      <Button
        type="button"
        variant="ghost"
        size="none"
        className="!flex h-[38px] w-full items-center !justify-between gap-3 rounded-md px-3 text-[13px] !font-normal !text-fg disabled:!text-fg-subtle disabled:!opacity-100 cm-desktop-only"
        onClick={() => {
          close()
          const studioId = createStudioAt(menu.flow)
          openStudio(studioId)
        }}
      >
        <span>{t('canvasMenu.studio')}</span>
      </Button>

      <Button
        type="button"
        variant="ghost"
        size="none"
        className="!flex h-[38px] w-full items-center !justify-between gap-3 rounded-md px-3 text-[13px] !font-normal !text-fg disabled:!text-fg-subtle disabled:!opacity-100 cm-desktop-only"
        onClick={() => {
          close()
          const count = useCanvasStore
            .getState()
            .nodes.filter((node) => node.type === 'stage').length
          void window.api.stage
            .create(t('canvasMenu.stageName', { index: count + 1 }))
            .then((doc) => {
              useCanvasStore.getState().addStageNode(doc, menu.flow)
            })
            .catch((error) => {
              useUIStore
                .getState()
                .showToast(
                  error instanceof Error
                    ? error.message
                    : t('canvasMenu.stageFailed'),
                  'error'
                )
            })
        }}
      >
        <span>{t('canvasMenu.stage')}</span>
      </Button>

      <div className="mx-2 my-[5px] h-px bg-divider" />

      <Button
        type="button"
        variant="ghost"
        size="none"
        className="!flex h-[38px] w-full items-center !justify-between gap-3 rounded-md px-3 text-[13px] !font-normal !text-fg disabled:!text-fg-subtle disabled:!opacity-100"
        disabled={!canUndo}
        onClick={() => {
          undo()
          close()
        }}
      >
        <span>{t('canvasMenu.undo')}</span>
        <span className="text-xs text-fg-subtle">{undoLabel}</span>
      </Button>

      <Button
        type="button"
        variant="ghost"
        size="none"
        className="!flex h-[38px] w-full items-center !justify-between gap-3 rounded-md px-3 text-[13px] !font-normal !text-fg disabled:!text-fg-subtle disabled:!opacity-100"
        disabled={!canRedo}
        onClick={() => {
          redo()
          close()
        }}
      >
        <span>{t('canvasMenu.redo')}</span>
        <span className="text-xs text-fg-subtle">{redoLabel}</span>
      </Button>

      <div className="mx-2 my-[5px] h-px bg-divider" />

      <Button
        type="button"
        variant="ghost"
        size="none"
        className="!flex h-[38px] w-full items-center !justify-between gap-3 rounded-md px-3 text-[13px] !font-normal !text-fg disabled:!text-fg-subtle disabled:!opacity-100"
        onClick={() => {
          close()
          void pasteAt(menu.flow)
        }}
      >
        <span>{t('canvasMenu.paste')}</span>
        <span className="text-xs text-fg-subtle">{pasteLabel}</span>
      </Button>

      <div className="mx-2 my-[5px] h-px bg-divider" />

      <Button
        type="button"
        variant="ghost"
        size="none"
        className="!flex h-[38px] w-full items-center !justify-between gap-3 rounded-md px-3 text-[13px] !font-normal !text-fg"
        onClick={() => {
          const selectedIds = useCanvasStore
            .getState()
            .nodes.filter((node) => node.selected)
            .map((node) => node.id)
          close()
          useUIStore.getState().openWorkflowSave({
            selectedIds: selectedIds.length > 0 ? selectedIds : undefined
          })
        }}
      >
        <span>{t('canvasMenu.saveWorkflow')}</span>
      </Button>
    </Menu>
  )
}
