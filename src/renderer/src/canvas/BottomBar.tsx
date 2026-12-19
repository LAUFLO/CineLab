import { useRef, useState, type MouseEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Icon } from '../components/Icon'
import { useUIStore } from '../stores/ui'
import { useCanvasStore } from '../stores/canvas'
import { Button, LAYER, Popover } from '../components/ui'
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
      <Button
        type="button"
        variant="ghost"
        size="none"
        className="cm-mobile-only h-7 w-7 rounded-md"
        title={tMenu('canvasMenu.undo')}
        disabled={!canUndo}
        onClick={() => undo()}
      >
        <Icon name="undo" />
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="none"
        className="cm-mobile-only h-7 w-7 rounded-md"
        title={tMenu('canvasMenu.redo')}
        disabled={!canRedo}
        onClick={() => redo()}
      >
        <Icon name="redo" />
      </Button>
      <div className="cm-mobile-only mx-1 h-4 w-px bg-divider" />
      <Button
        type="button"
        variant="ghost"
        size="none"
        className="h-7 w-7 rounded-md !bg-accent !text-accent-text hover:!bg-accent-hover hover:!text-accent-text"
        title={t('bottomBar.addNode')}
        onClick={add}
      >
        <Icon name="plus" />
      </Button>

      <div className="mx-1 h-4 w-px bg-divider" />

      <div className="relative flex" ref={toolWrapRef}>
        <Button
          type="button"
          variant="ghost"
          size="none"
          className={`h-7 w-7 rounded-md ${toolMenuOpen ? '!bg-surface-hover !text-fg' : ''}`}
          title={t('bottomBar.currentTool', { tool: tool === 'select' ? t('bottomBar.select') : t('bottomBar.hand') })}
          onClick={() => setToolMenuOpen((open) => !open)}
        >
          <Icon name={tool === 'select' ? 'cursor' : 'move'} />
        </Button>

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
              size="none"
              className={`!flex h-8 w-full items-center gap-2 !rounded-md px-2 text-[13px] !font-normal hover:bg-surface-hover hover:text-fg ${
                tool === 'select' ? '!bg-surface-hover !text-fg' : ''
              }`}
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
              size="none"
              className={`!flex h-8 w-full items-center gap-2 !rounded-md px-2 text-[13px] !font-normal hover:bg-surface-hover hover:text-fg ${
                tool === 'hand' ? '!bg-surface-hover !text-fg' : ''
              }`}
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

      <Button
        type="button"
        variant="ghost"
        size="none"
        className="h-7 w-7 rounded-md"
        title={t('bottomBar.searchNodes', { shortcut: searchShortcut })}
        onClick={openSearch}
      >
        <Icon name="search" />
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="none"
        className="h-7 w-7 rounded-md"
        title={t('bottomBar.history')}
        onClick={openHistory}
      >
        <Icon name="history" />
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="none"
        className="h-7 w-7 rounded-md cm-desktop-only"
        title={t('bottomBar.shortcuts')}
        onClick={openShortcuts}
      >
        <Icon name="keyboard" />
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="none"
        className="h-7 w-7 rounded-md"
        title={t('bottomBar.tutorial')}
        onClick={() => showToast(t('bottomBar.tutorialHint'))}
      >
        <Icon name="help" />
      </Button>
    </div>
  )
}
