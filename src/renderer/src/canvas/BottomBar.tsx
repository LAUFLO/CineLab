import { useRef, useState, type MouseEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Icon } from '../components/Icon'
import { useUIStore } from '../stores/ui'
import { useCanvasStore } from '../stores/canvas'
import { Button, IconButton, LAYER, Popover } from '../components/ui'
import { useShortcutLabel } from '../shortcuts/useShortcut'

export function BottomBar() {
  const { t } = useTranslation('canvas')
  const { t: tMenu } = useTranslation('canvas-menu')
  const canUndo = useCanvasStore((state) => state.past.length > 0)
  const canRedo = useCanvasStore((state) => state.future.length > 0)
  const undo = useCanvasStore((state) => state.undo)
  const redo = useCanvasStore((state) => state.redo)
  const tool = useUIStore((state) => state.tool)
  const setTool = useUIStore((state) => state.setTool)
  const requestAddMenu = useUIStore((state) => state.requestAddMenu)
  const openHistory = useUIStore((state) => state.openHistory)
  const openSearch = useUIStore((state) => state.openSearch)
  const openShortcuts = useUIStore((state) => state.openShortcuts)
  const showToast = useUIStore((state) => state.showToast)

  const [toolMenuOpen, setToolMenuOpen] = useState(false)
  const toolWrapRef = useRef<HTMLDivElement>(null)
  const selectShortcut = useShortcutLabel('canvas.tool.select')
  const handShortcut = useShortcutLabel('canvas.tool.hand')
  const searchShortcut = useShortcutLabel('canvas.search')

  const add = (event: MouseEvent<HTMLButtonElement>): void => {
    const rect = event.currentTarget.getBoundingClientRect()
    requestAddMenu({
      x: rect.left + rect.width / 2,
      y: rect.top
    })
  }

  return (
    <div
      data-slot="bottombar"
      className="absolute bottom-4 left-1/2 flex h-10 -translate-x-1/2 items-center gap-0.5 rounded-card border border-border bg-surface p-1 shadow-float"
      style={{ zIndex: LAYER.bottomBar }}
    >
      <IconButton
        label={tMenu('canvasMenu.undo')}
        size="sm"
        variant="ghost"
        className="cm-mobile-only"
        disabled={!canUndo}
        onClick={() => undo()}
      >
        <Icon name="undo" />
      </IconButton>
      <IconButton
        label={tMenu('canvasMenu.redo')}
        size="sm"
        variant="ghost"
        className="cm-mobile-only"
        disabled={!canRedo}
        onClick={() => redo()}
      >
        <Icon name="redo" />
      </IconButton>
      <div className="cm-mobile-only mx-1 h-4 w-px bg-divider" />
      <IconButton
        label={t('bottomBar.addNode')}
        size="sm"
        variant="primary"
        onClick={add}
      >
        <Icon name="plus" />
      </IconButton>

      <div className="mx-1 h-4 w-px bg-divider" />

      <div className="relative flex" ref={toolWrapRef}>
        <IconButton
          label={t('bottomBar.currentTool', { tool: tool === 'select' ? t('bottomBar.select') : t('bottomBar.hand') })}
          size="sm"
          variant="ghost"
          className={toolMenuOpen ? '!bg-surface-hover !text-fg' : undefined}
          onClick={() => setToolMenuOpen((open) => !open)}
        >
          <Icon name={tool === 'select' ? 'cursor' : 'move'} />
        </IconButton>

        {toolMenuOpen ? (
          <Popover
            open={toolMenuOpen}
            onClose={() => setToolMenuOpen(false)}
            anchorRef={toolWrapRef}
            align="center"
            width={148}
            className="!p-1.5 animate-[menu-in_120ms_ease-out]"
          >
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className={`!flex w-full items-center gap-2 !rounded-md px-2 text-[13px] !font-normal hover:bg-surface-hover hover:text-fg ${ tool === 'select' ? '!bg-surface-hover !text-fg' : '' }`}
              onClick={() => {
                setTool('select')
                setToolMenuOpen(false)
              }}
            >
              <Icon name="cursor" size={14} />
              <span>{t('bottomBar.select')}</span>
              <kbd className="ml-auto font-[inherit] text-[11px] text-fg-subtle">
                {selectShortcut}
              </kbd>
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className={`!flex w-full items-center gap-2 !rounded-md px-2 text-[13px] !font-normal hover:bg-surface-hover hover:text-fg ${ tool === 'hand' ? '!bg-surface-hover !text-fg' : '' }`}
              onClick={() => {
                setTool('hand')
                setToolMenuOpen(false)
              }}
            >
              <Icon name="move" size={14} />
              <span>{t('bottomBar.hand')}</span>
              <kbd className="ml-auto font-[inherit] text-[11px] text-fg-subtle">
                {handShortcut}
              </kbd>
            </Button>
          </Popover>
        ) : null}
      </div>

      <div className="mx-1 h-4 w-px bg-divider" />

      <IconButton
        label={t('bottomBar.searchNodes', { shortcut: searchShortcut })}
        size="sm"
        variant="ghost"
        onClick={openSearch}
      >
        <Icon name="search" />
      </IconButton>
      <IconButton
        label={t('bottomBar.history')}
        size="sm"
        variant="ghost"
        onClick={openHistory}
      >
        <Icon name="history" />
      </IconButton>
      <IconButton
        label={t('bottomBar.shortcuts')}
        size="sm"
        variant="ghost"
        className="cm-desktop-only"
        onClick={openShortcuts}
      >
        <Icon name="keyboard" />
      </IconButton>
      <IconButton
        label={t('bottomBar.tutorial')}
        size="sm"
        variant="ghost"
        onClick={() => showToast(t('bottomBar.tutorialHint'))}
      >
        <Icon name="help" />
      </IconButton>
    </div>
  )
}
