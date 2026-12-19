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
import { Menu, MenuItem, MenuSeparator } from '../components/ui'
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

  const menuClass = '!p-1.5 [animation:menu-in_120ms_ease-out]'

  if (readOnly) {
    return (
      <Menu
        open
        onClose={close}
        x={menu.screen.x}
        y={menu.screen.y}
        width={224}
        placement="auto"
        className={menuClass}
        onContextMenu={(event) => event.preventDefault()}
      >
        <MenuItem onSelect={annotateHere}>
          {t('canvasMenu.annotateHere')}
        </MenuItem>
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
      className={menuClass}
      onContextMenu={(event) => event.preventDefault()}
    >
      <MenuItem onSelect={annotateHere}>{t('canvasMenu.annotateHere')}</MenuItem>

      <MenuItem
        onSelect={() => {
          close()
          void uploadMaterialsAt(menu.flow)
        }}
      >
        {t('canvasMenu.upload')}
      </MenuItem>

      <MenuItem
        disabled={selectedCount === 0}
        title={selectedCount === 0 ? t('canvasMenu.selectFirst') : undefined}
        onSelect={() => {
          close()
          void saveSelectionToLibrary()
        }}
      >
        {t('canvasMenu.saveToAssets')}
      </MenuItem>

      <MenuItem
        onSelect={() => {
          close()
          openMenu({ screen: menu.screen, flow: menu.flow })
        }}
      >
        {t('canvasMenu.addNode')}
      </MenuItem>

      <MenuItem
        onSelect={() => {
          close()
          const studioId = createStudioAt(menu.flow)
          openStudio(studioId)
        }}
      >
        {t('canvasMenu.studio')}
      </MenuItem>

      <MenuItem
        className="cm-desktop-only"
        onSelect={() => {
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
        {t('canvasMenu.stage')}
      </MenuItem>

      <MenuSeparator />

      <MenuItem
        disabled={!canUndo}
        trailing={undoLabel}
        onSelect={() => {
          undo()
          close()
        }}
      >
        {t('canvasMenu.undo')}
      </MenuItem>

      <MenuItem
        disabled={!canRedo}
        trailing={redoLabel}
        onSelect={() => {
          redo()
          close()
        }}
      >
        {t('canvasMenu.redo')}
      </MenuItem>

      <MenuSeparator />

      <MenuItem
        trailing={pasteLabel}
        onSelect={() => {
          close()
          void pasteAt(menu.flow)
        }}
      >
        {t('canvasMenu.paste')}
      </MenuItem>

      <MenuSeparator />

      <MenuItem
        onSelect={() => {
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
        {t('canvasMenu.saveWorkflow')}
      </MenuItem>
    </Menu>
  )
}
