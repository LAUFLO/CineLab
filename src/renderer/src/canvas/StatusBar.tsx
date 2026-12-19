import { useTranslation } from 'react-i18next'
import { Icon } from '../components/Icon'
import { useCanvasStore } from '../stores/canvas'
import { useLibraryStore } from '../stores/library'
import { usePreferencesStore } from '../stores/preferences'
import { useUIStore } from '../stores/ui'
import { Button, IconButton, LAYER } from '../components/ui'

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
        size="sm"
        className="gap-1.5 rounded-md px-2 !font-normal"
        onClick={() => openLibrary()}
      >
        <Icon name="folder" />
        {t('statusBar.assets')}
      </Button>

      <IconButton
        label={t('statusBar.tidy', { shortcut: 'Alt+Shift+F' })}
        size="sm"
        variant="ghost"
        onClick={requestArrange}
      >
        <Icon name="grid" />
      </IconButton>

      <IconButton
        label={t('statusBar.fitView')}
        size="sm"
        variant="ghost"
        onClick={requestFitView}
      >
        <Icon name="target" />
      </IconButton>

      <IconButton
        label={t(edgesVisible ? 'statusBar.hideEdges' : 'statusBar.showEdges')}
        size="sm"
        variant="ghost"
        className={edgesVisible ? undefined : '!bg-surface-hover !text-fg'}
        onClick={toggleEdges}
      >
        <Icon name="link" />
      </IconButton>

      <IconButton
        label={t('statusBar.snap')}
        size="sm"
        variant="ghost"
        className={snapToGrid ? '!bg-surface-hover !text-fg' : undefined}
        onClick={toggleSnap}
      >
        <Icon name="magnet" />
      </IconButton>

      <IconButton
        label={t('statusBar.minimap')}
        size="sm"
        variant="ghost"
        className={minimapVisible ? '!bg-surface-hover !text-fg' : undefined}
        onClick={toggleMinimap}
      >
        <Icon name="minimap" />
      </IconButton>

      <span className="whitespace-nowrap px-1.5 text-fg-muted tabular-nums">
        {Math.round(zoom * 100)}%
      </span>
    </div>
  )
}
