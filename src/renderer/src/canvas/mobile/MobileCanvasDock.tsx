import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { isResultOutput } from '@shared/node-operation-specs'
import { Icon, type IconName } from '../../components/Icon'
import { Button, Popover } from '../../components/ui'
import {
  isGroupNode,
  selectedNodeOutput,
  useCanvasStore,
  type CanvasNode
} from '../../stores/canvas'
import { useProjectStore } from '../../stores/project'
import { useLibraryStore } from '../../stores/library'
import { useAnnotationStore } from '../../stores/annotations'
import { useMobileCanvasStore } from '../../stores/mobile-canvas'
import { usePreferencesStore } from '../../stores/preferences'
import { useUIStore } from '../../stores/ui'
import { useStageStore } from '../../stage/stageStore'
import { isMobileWeb } from '../../lib/mobile-web'
import { duplicateSelectionDeep } from '../context-actions'
import { requestDeleteSelection } from '../delete-actions'
import { MobileAgentButton } from './MobileAgentButton'

function isEditablePromptNode(node: CanvasNode | undefined): boolean {
  if (!node || node.type !== 'cine') return false
  const data = node.data
  if (data.kind === 'study') return false
  if (data.assetOnly === true) return false
  if (data.outputs?.some((output) => isResultOutput(output)) === true) return false
  if (
    !data.prompt &&
    (data.outputs?.length ?? 0) === 1 &&
    ['本地上传', '资产库'].includes(data.outputs?.[0]?.model ?? '')
  ) {
    return false
  }
  return true
}

function isTextNode(node: CanvasNode | undefined): boolean {
  return node?.type === 'cine' && node.data.kind === 'text'
}

function hasNodeToolbar(node: CanvasNode | undefined): boolean {
  if (!node || node.type !== 'cine') return false
  if (node.data.kind === 'study') return false
  if (node.data.status === 'running' || node.data.status === 'queued') {
    return false
  }
  return selectedNodeOutput(node) !== null
}

interface DockAction {
  id: string
  icon: IconName
  label: string
  disabled?: boolean
  active?: boolean
  accent?: boolean
  onClick: () => void
}

/**
 * 移动端画布底部 dock：
 * 未选中 = 全局画布操作；单选 = 节点操作（固定五项，不支持置灰）；多选由 MultiSelectBar 接管。
 */
export function MobileCanvasDock() {
  const { t: tm } = useTranslation('common')
  const { t: tAnnotation } = useTranslation('annotation')
  const { t: tCanvas } = useTranslation('canvas')
  const nodes = useCanvasStore((state) => state.nodes)
  const edges = useCanvasStore((state) => state.edges)
  const pastLength = useCanvasStore((state) => state.past.length)
  const futureLength = useCanvasStore((state) => state.future.length)
  const zoom = useCanvasStore((state) => state.viewport.zoom)
  const snapToGrid = useUIStore((state) => state.snapToGrid)
  const edgesVisible = useUIStore((state) => state.edgesVisible)
  const minimapVisible = useUIStore((state) => state.minimapVisible)
  const requestAddMenu = useUIStore((state) => state.requestAddMenu)
  const openSearch = useUIStore((state) => state.openSearch)
  const openHistory = useUIStore((state) => state.openHistory)
  const requestArrange = useUIStore((state) => state.requestArrange)
  const requestFitView = useUIStore((state) => state.requestFitView)
  const activeNodeEditor = useUIStore((state) => state.activeNodeEditor)
  const inlineEditor = useUIStore((state) => state.inlineEditor)
  const mobileSheet = useMobileCanvasStore((state) => state.sheet)
  const mobileSheetNodeId = useMobileCanvasStore((state) => state.sheetNodeId)
  const toggleEdges = usePreferencesStore((state) => state.toggleEdges)
  const toggleSnap = usePreferencesStore((state) => state.toggleSnap)
  const toggleMinimap = usePreferencesStore((state) => state.toggleMinimap)
  const openLibrary = useLibraryStore((state) => state.openPanel)
  const showToast = useUIStore((state) => state.showToast)
  const openComposer = useAnnotationStore((state) => state.openComposer)
  const readOnly = useProjectStore((state) => state.readOnly)
  const selectionSource = useCanvasStore((state) => state.selectionSource)

  const [moreOpen, setMoreOpen] = useState(false)
  const moreButtonRef = useRef<HTMLButtonElement>(null)

  const selected = nodes.filter((node) => node.selected)
  const single = selected.length === 1 ? selected[0] : undefined
  const multi = selected.length > 1
  const selectionKey = selected.map((node) => node.id).join(',')

  // 选中态变化时关闭节点浮层（切换节点/取消选中/进入多选）
  useEffect(() => {
    if (!isMobileWeb()) return
    const state = useMobileCanvasStore.getState()
    if (
      state.sheet &&
      (selected.length !== 1 || state.sheetNodeId !== selected[0]?.id)
    ) {
      state.closeSheet()
    }
    setMoreOpen(false)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectionKey])

  if (!isMobileWeb()) return null
  if (activeNodeEditor || inlineEditor) return null
  // 单选分组由 GroupToolbar / StoryboardToolbar 的底部 dock 行接管，框选单选由 MultiSelectBar 接管，避免双层 dock 重叠
  if (
    selected.length === 1 &&
    (selectionSource === 'box' ||
      (!readOnly && isGroupNode(selected[0])))
  ) {
    return null
  }

  const selectedNode = single
  if (
    selectedNode &&
    mobileSheet === 'tools' &&
    mobileSheetNodeId === selectedNode.id
  ) {
    return null
  }
  const promptEditable = isEditablePromptNode(selectedNode)
  const textNode = isTextNode(selectedNode)
  const toolsEnabled = hasNodeToolbar(selectedNode)
  const selectedOutput = selectedNode ? selectedNodeOutput(selectedNode) : null
  const canPreviewLarge = Boolean(
    selectedNode?.type === 'cine' &&
      (selectedNode.data.kind === 'image' ||
        selectedNode.data.kind === 'video') &&
      selectedOutput
  )
  const connections = selectedNode
    ? edges.filter(
        (edge) =>
          edge.source === selectedNode.id || edge.target === selectedNode.id
      )
    : []

  const openPrompt = (): void => {
    if (!selectedNode || !promptEditable) return
    useMobileCanvasStore.getState().openSheet('prompt', selectedNode.id)
  }

  const openTextEditor = (): void => {
    if (!selectedNode || !textNode) return
    useUIStore.getState().openTextEditor(selectedNode.id)
  }

  const openTools = (): void => {
    if (!selectedNode || !toolsEnabled) return
    const state = useMobileCanvasStore.getState()
    if (state.sheet === 'tools' && state.sheetNodeId === selectedNode.id) {
      state.closeSheet()
    } else {
      state.openSheet('tools', selectedNode.id)
    }
  }

  const duplicate = (): void => {
    void duplicateSelectionDeep()
      .then((count) => {
        if (count > 0) {
          showToast(tm('mobileWeb.duplicated', { count }))
        } else {
          showToast(tm('mobileWeb.duplicateFailed'), 'error')
        }
      })
      .catch((error: unknown) => {
        showToast(
          error instanceof Error ? error.message : String(error),
          'error'
        )
      })
  }

  const disconnect = (): void => {
    if (connections.length === 0) return
    useCanvasStore
      .getState()
      .removeEdges(connections.map((edge) => edge.id))
  }

  const addNode = (): void => {
    const button = document.querySelector<HTMLElement>(
      '.cm-mobile-dock-btn.is-accent'
    )
    const rect = button?.getBoundingClientRect()
    if (rect) {
      requestAddMenu({
        x: Math.round(rect.left + rect.width / 2),
        y: Math.round(rect.top)
      })
      return
    }
    const height = window.visualViewport?.height ?? window.innerHeight
    requestAddMenu({
      x: Math.round(window.innerWidth / 2),
      y: Math.round(Math.max(120, height - 180))
    })
  }

  const canAnnotate = Boolean(
    selectedNode &&
      (readOnly ||
        selectedNode.type !== 'cine' ||
        selectedNode.data.kind === 'study')
  )
  const nodeActions: DockAction[] = selectedNode
    ? [
        ...(selectedNode.type === 'stage'
          ? [
              {
                id: 'stage',
                icon: 'frame' as const,
                label: tm('mobileWeb.openStage'),
                onClick: () =>
                  void useStageStore.getState().openStage(selectedNode.id)
              }
            ]
          : []),
        {
          id: 'edit',
          icon: 'edit',
          label: tm('mobileWeb.prompt'),
          disabled: !promptEditable,
          onClick: openPrompt
        },
        ...(textNode
          ? [
              {
                id: 'text',
                icon: 'text' as const,
                label: tm('mobileWeb.editText'),
                onClick: openTextEditor
              }
            ]
          : []),
        {
          id: 'tools',
          icon: 'settings',
          label: tm('mobileWeb.tools'),
          disabled: !toolsEnabled,
          onClick: openTools
        },
        ...(selectedNode.type === 'cine' && selectedNode.data.kind !== 'study'
          ? [
              {
                id: 'download',
                icon: 'download' as const,
                label: tCanvas('nodeToolbar.download'),
                disabled: !toolsEnabled || readOnly,
                onClick: () =>
                  useUIStore.getState().runNodeCommand({
                    nodeId: selectedNode.id,
                    action: 'download'
                  })
              },
              {
                id: 'view-large',
                icon: 'expand' as const,
                label: textNode
                  ? tCanvas('nodeToolbar.zoom')
                  : tCanvas('nodeToolbar.viewLarge'),
                disabled: !textNode && !canPreviewLarge,
                onClick: () =>
                  textNode
                    ? openTextEditor()
                    : useUIStore
                        .getState()
                        .requestNodePreview(selectedNode.id)
              },
              ...(textNode
                ? []
                : [
                    {
                      id: 'library',
                      icon: 'folder' as const,
                      label:
                        selectedOutput?.scope === 'global'
                          ? tCanvas('node.inLibrary')
                          : tCanvas('node.addToLibrary'),
                      disabled: !toolsEnabled || readOnly,
                      onClick: () =>
                        useUIStore.getState().runNodeCommand({
                          nodeId: selectedNode.id,
                          action: 'library'
                        })
                    }
                  ])
            ]
          : []),
        ...(canAnnotate
          ? [
              {
                id: 'annotate',
                icon: 'edit' as const,
                label: tAnnotation('title'),
                onClick: () =>
                  openComposer({
                    anchorType: 'nodes',
                    nodeIds: [selectedNode.id]
                  })
              }
            ]
          : []),
        {
          id: 'duplicate',
          icon: 'copy',
          label: tm('mobileWeb.duplicate'),
          onClick: duplicate
        },
        {
          id: 'disconnect',
          icon: 'plug',
          label: tm('mobileWeb.disconnect'),
          disabled: connections.length === 0,
          onClick: disconnect
        },
        {
          id: 'delete',
          icon: 'trash',
          label: tm('mobileWeb.delete'),
          onClick: () => requestDeleteSelection()
        }
      ]
    : []

  const globalActions: DockAction[] = [
    {
      id: 'add',
      icon: 'plus',
      label: tm('mobileWeb.addNode'),
      accent: true,
      onClick: addNode
    },
    {
      id: 'undo',
      icon: 'undo',
      label: tm('mobileWeb.undo'),
      disabled: pastLength === 0,
      onClick: () => useCanvasStore.getState().undo()
    },
    {
      id: 'redo',
      icon: 'redo',
      label: tm('mobileWeb.redo'),
      disabled: futureLength === 0,
      onClick: () => useCanvasStore.getState().redo()
    },
    {
      id: 'search',
      icon: 'search',
      label: tm('mobileWeb.search'),
      onClick: openSearch
    },
    {
      id: 'history',
      icon: 'history',
      label: tm('mobileWeb.history'),
      onClick: openHistory
    },
    {
      id: 'assets',
      icon: 'folder',
      label: tm('mobileWeb.assets'),
      onClick: () => openLibrary()
    },
    {
      id: 'more',
      icon: 'more',
      label: tm('mobileWeb.canvasMore'),
      onClick: () => setMoreOpen(true)
    }
  ]

  const actions = multi ? [] : selectedNode ? nodeActions : globalActions
  if (actions.length === 0) return null

  const renderDockButton = (action: DockAction, withLabel: boolean): ReactNode => (
    <Button
      key={action.id}
      ref={action.id === 'more' ? moreButtonRef : undefined}
      type="button"
      variant="ghost"
      size="none"
      className={`cm-mobile-dock-btn ${withLabel ? 'cm-mobile-dock-btn--node' : ''} ${
        action.disabled ? 'is-disabled' : ''
      } ${action.active ? 'is-active' : ''} ${action.accent ? 'is-accent' : ''}`}
      disabled={action.disabled}
      aria-disabled={action.disabled}
      aria-label={action.label}
      title={action.label}
      onClick={action.onClick}
    >
      <Icon name={action.icon} size={withLabel ? 15 : 17} />
      {withLabel ? (
        <span className="cm-mobile-dock-btn-label">{action.label}</span>
      ) : null}
    </Button>
  )

  return (
    <>
      <div className="cm-mobile-bottom-row">
        <div
          key={selectedNode ? `dock-node-${selectedNode.id}` : 'dock-global'}
          className={`cm-mobile-dock animate-[panel-in_140ms_ease-out] ${selectedNode ? 'cm-mobile-dock--node' : 'cm-mobile-dock--global'}`}
          role="toolbar"
          aria-label={tm('mobileWeb.dockLabel')}
          onPointerDown={(event) => event.stopPropagation()}
        >
          {actions.map((action) => renderDockButton(action, Boolean(selectedNode)))}
        </div>
        {selectedNode ? null : <MobileAgentButton />}
      </div>

      <Popover
        open={moreOpen}
        onClose={() => setMoreOpen(false)}
        anchorRef={moreButtonRef}
        placement="top"
        align="end"
        width={260}
        className="!p-1.5 cm-mobile-canvas-more-popover"
        ariaLabel={tm('mobileWeb.canvasMoreTitle')}
      >
        <div className="cm-mobile-action-list">
          <Button
            type="button"
            variant="ghost"
            size="none"
            className="cm-mobile-action-row"
            onClick={() => {
              setMoreOpen(false)
              requestArrange()
            }}
          >
            <Icon name="grid" size={18} />
            <span>{tm('mobileWeb.arrangeCanvas')}</span>
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="none"
            className="cm-mobile-action-row"
            onClick={() => {
              setMoreOpen(false)
              requestFitView()
            }}
          >
            <Icon name="target" size={18} />
            <span>{tm('mobileWeb.fitView')}</span>
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="none"
            className={`cm-mobile-action-row ${edgesVisible ? 'is-active' : ''}`}
            onClick={() => toggleEdges()}
          >
            <Icon name="link" size={18} />
            <span>{tm('mobileWeb.toggleEdges')}</span>
            <span className="cm-mobile-action-state">
              {edgesVisible ? tm('mobileWeb.on') : tm('mobileWeb.off')}
            </span>
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="none"
            className={`cm-mobile-action-row ${snapToGrid ? 'is-active' : ''}`}
            onClick={() => toggleSnap()}
          >
            <Icon name="magnet" size={18} />
            <span>{tm('mobileWeb.snap')}</span>
            <span className="cm-mobile-action-state">
              {snapToGrid ? tm('mobileWeb.on') : tm('mobileWeb.off')}
            </span>
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="none"
            className={`cm-mobile-action-row ${minimapVisible ? 'is-active' : ''}`}
            onClick={() => toggleMinimap()}
          >
            <Icon name="minimap" size={18} />
            <span>{tm('mobileWeb.minimap')}</span>
            <span className="cm-mobile-action-state">
              {minimapVisible ? tm('mobileWeb.on') : tm('mobileWeb.off')}
            </span>
          </Button>
          <div className="cm-mobile-action-row cm-mobile-action-row--static">
            <Icon name="search" size={18} />
            <span>{tm('mobileWeb.zoom')}</span>
            <span className="cm-mobile-action-state">{Math.round(zoom * 100)}%</span>
          </div>
        </div>
      </Popover>
    </>
  )
}
