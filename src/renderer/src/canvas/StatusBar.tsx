import { useTranslation } from 'react-i18next'
import { Icon } from '../components/Icon'
import { useCanvasStore } from '../stores/canvas'
import { useLibraryStore } from '../stores/library'
import { usePreferencesStore } from '../stores/preferences'
import { useUIStore } from '../stores/ui'
import { Button, LAYER } from '../components/ui'
import { CHARACTER_FOLDER } from '@shared/library-schema'

export function StatusBar() {
  const { t } = useTranslation('canvas')
  const openLibrary = useLibraryStore((state) => state.openPanel)
  const zoom = useCanvasStore((state) => state.viewport.zoom)
  const snapToGrid = useUIStore((state) => state.snapToGrid)
  const edgesVisible = useUIStore((state) => state.edgesVisible)
  const minimapVisible = useUIStore((state) => state.minimapVisible)
  const toggleEdges = usePreferencesStore((state) => state.toggleEdges)
  const toggleSnap = usePreferencesStore((state) => state.toggleSnap)
  const toggleMinimap = usePreferencesStore((state) => state.toggleMinimap)
  const requestFitView = useUIStore((state) => state.requestFitView)
  const requestArrange = useUIStore((state) => state.requestArrange)

  return (
    <div
      data-slot="statusbar"
      className="absolute bottom-4 left-4 flex h-10 items-center gap-0.5 rounded-card border border-border bg-surface px-1.5 py-1 text-xs text-fg-muted shadow-float"
      style={{ zIndex: LAYER.statusBar }}
    >
      <Button
        type="button"
        variant="ghost"
        size="none"
        className="h-[30px] gap-1.5 rounded-md px-2 !font-normal"
        onClick={() => openLibrary(CHARACTER_FOLDER)}
      >
        <Icon name="folder" size={15} />
        {t('statusBar.assets')}
      </Button>

      <Button
        type="button"
        variant="ghost"
        size="none"
        className="h-[30px] w-[30px] rounded-md"
        title={t('statusBar.tidy', { shortcut: 'Alt+Shift+F' })}
        onClick={requestArrange}
      >
        <Icon name="grid" size={15} />
      </Button>

      <Button
        type="button"
        variant="ghost"
        size="none"
        className="h-[30px] w-[30px] rounded-md"
        title={t('statusBar.fitView')}
        onClick={requestFitView}
      >
        <Icon name="target" size={15} />
      </Button>

      <Button
        type="button"
        variant="ghost"
        size="none"
        className={`h-[30px] w-[30px] rounded-md ${
          edgesVisible ? '' : '!bg-surface-hover !text-fg'
        }`}
        title={t(edgesVisible ? 'statusBar.hideEdges' : 'statusBar.showEdges')}
        onClick={toggleEdges}
      >
        <Icon name="link" size={15} />
      </Button>

      <Button
        type="button"
        variant="ghost"
        size="none"
        className={`h-[30px] w-[30px] rounded-md ${
          snapToGrid ? '!bg-surface-hover !text-fg' : ''
        }`}
        title={t('statusBar.snap')}
        onClick={toggleSnap}
      >
        <Icon name="magnet" size={15} />
      </Button>

      <Button
        type="button"
        variant="ghost"
        size="none"
        className={`h-[30px] w-[30px] rounded-md ${
          minimapVisible ? '!bg-surface-hover !text-fg' : ''
        }`}
        title={t('statusBar.minimap')}
        onClick={toggleMinimap}
      >
        <Icon name="minimap" size={15} />
      </Button>

      <span className="whitespace-nowrap px-1.5 text-fg-muted tabular-nums">
        {Math.round(zoom * 100)}%
      </span>
    </div>
  )
}
