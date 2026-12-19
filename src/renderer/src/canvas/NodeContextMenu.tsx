import { AUDIO_FOLDER, SCENE_FOLDER } from '@shared/library-schema'
import { useEffect, useRef, useState } from 'react'
import { useReactFlow } from '@xyflow/react'
import { createPortal } from 'react-dom'
import {
  isGroupNode,
  isStudioNode,
  useCanvasStore,
  type CanvasNode
} from '../stores/canvas'
import { useFilmStudyStore } from '../stores/film-study'
import { useLibraryStore } from '../stores/library'
import { useStudioStore } from '../stores/studio'
import i18n from '../i18n'
import { useUIStore } from '../stores/ui'

const ct = i18n.getFixedT(null, 'canvas') as unknown as (
  key: string,
  options?: Record<string, unknown>
) => string
import {
  copySelection,
  duplicateSelectionDeep,
  pasteAt
} from './context-actions'
import { requestDeleteSelection } from './delete-actions'
import { Button, Menu, useLayerStackZ } from '../components/ui'
import { Icon } from '../components/Icon'
import { useShortcutLabel } from '../shortcuts/useShortcut'
import { motionDuration } from './node-motion'

interface MenuAction {
  label: string
  hint?: string
  disabled?: boolean
  danger?: boolean
  run?: () => void
  submenu?: MenuAction[]
}

interface MenuSection {
  title?: string
  actions: MenuAction[]
}

const ACTION_CLASS =
  '!flex h-8 w-full items-center !justify-between gap-3 rounded-md px-3 text-[12.5px] !font-normal disabled:!text-fg-subtle disabled:!opacity-100'

const SUBMENU_WIDTH = 196
const SUBMENU_GAP = 6
const SUBMENU_ITEM_HEIGHT = 34

interface SubmenuAnchor {
  left: number
  top: number
  maxHeight: number
}

function ContextMenuAction({
  action,
  onClose
}: {
  action: MenuAction
  onClose: () => void
}) {
  const [open, setOpen] = useState(false)
  const [anchor, setAnchor] = useState<SubmenuAnchor | null>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const closeTimer = useRef<number | null>(null)
  const submenuZ = useLayerStackZ(open && Boolean(anchor))

  const cancelClose = (): void => {
    if (closeTimer.current === null) return
    window.clearTimeout(closeTimer.current)
    closeTimer.current = null
  }

  const scheduleClose = (): void => {
    cancelClose()
    closeTimer.current = window.setTimeout(() => {
      closeTimer.current = null
      setOpen(false)
    }, 140)
  }

  const openSubmenu = (): void => {
    const trigger = triggerRef.current
    if (!trigger || !action.submenu) return

    cancelClose()
    const rect = trigger.getBoundingClientRect()
    const container = trigger.closest<HTMLElement>('[role="menu"]')
    const containerRect = container?.getBoundingClientRect()
    const anchorRight = containerRect ? containerRect.right : rect.right
    const anchorLeft = containerRect ? containerRect.left : rect.left
    const estimatedHeight = Math.min(
      360,
      action.submenu.length * SUBMENU_ITEM_HEIGHT + 8
    )
    const spaceRight = window.innerWidth - anchorRight - 8
    const left =
      spaceRight >= SUBMENU_WIDTH + SUBMENU_GAP
        ? anchorRight + SUBMENU_GAP
        : Math.max(
            8,
            Math.min(
              anchorLeft - SUBMENU_WIDTH - SUBMENU_GAP,
              window.innerWidth - SUBMENU_WIDTH - 8
            )
          )
    const top = Math.max(
      8,
      Math.min(rect.top - 6, window.innerHeight - estimatedHeight - 8)
    )

    setAnchor({
      left,
      top,
      maxHeight: Math.max(120, window.innerHeight - top - 8)
    })
    setOpen(true)
  }

  useEffect(() => {
    return () => {
      if (closeTimer.current !== null) {
        window.clearTimeout(closeTimer.current)
      }
    }
  }, [])

  useEffect(() => {
    if (!open) return
    const close = (): void => setOpen(false)
    window.addEventListener('scroll', close, true)
    window.addEventListener('resize', close)
    return () => {
      window.removeEventListener('scroll', close, true)
      window.removeEventListener('resize', close)
    }
  }, [open])

  return (
    <>
      <Button
        ref={triggerRef}
        type="button"
        variant="ghost"
        size="none"
        aria-haspopup={action.submenu ? 'menu' : undefined}
        aria-expanded={action.submenu ? open : undefined}
        className={`${ACTION_CLASS} ${
          action.danger
            ? '!text-danger hover:!bg-[color-mix(in_srgb,var(--danger)_12%,transparent)] hover:!text-danger'
            : '!text-fg'
        }`}
        disabled={action.disabled}
        onMouseEnter={() => {
          if (action.submenu) openSubmenu()
        }}
        onMouseLeave={action.submenu ? scheduleClose : undefined}
        onClick={() => {
          if (action.submenu) {
            if (!open) openSubmenu()
            return
          }
          onClose()
          action.run?.()
        }}
      >
        <span>{action.label}</span>
        <span className="flex shrink-0 items-center gap-1.5">
          {action.hint ? (
            <span className="text-xs text-fg-subtle">{action.hint}</span>
          ) : null}
          {action.submenu ? <Icon name="chevron-right" size={12} /> : null}
        </span>
      </Button>

      {action.submenu && open && anchor
        ? createPortal(
            <div
              role="menu"
              data-context-submenu
              className="fixed overflow-y-auto rounded-card border border-border bg-surface-raised p-1 shadow-float [animation:menu-in_120ms_ease-out]"
              style={{
                zIndex: submenuZ,
                left: anchor.left,
                top: anchor.top,
                width: SUBMENU_WIDTH,
                maxHeight: anchor.maxHeight
              }}
              onMouseEnter={cancelClose}
              onMouseLeave={scheduleClose}
              onContextMenu={(event) => event.preventDefault()}
            >
              {action.submenu.map((item, index) => (
                <ContextMenuAction
                  key={`${item.label}-${index}`}
                  action={item}
                  onClose={onClose}
                />
              ))}
            </div>,
            document.body
          )
        : null}
    </>
  )
}

export function NodeContextMenu() {
  const menu = useUIStore((state) => state.nodeContextMenu)
  const close = useUIStore((state) => state.closeNodeContextMenu)
  const runCommand = useUIStore((state) => state.runNodeCommand)
  const startGroupRename = useUIStore((state) => state.startGroupRename)
  const showToast = useUIStore((state) => state.showToast)
  const openStudio = useStudioStore((state) => state.openStudio)
  const runAuto = useFilmStudyStore((state) => state.runAuto)
  const { fitView } = useReactFlow()
  const node = useCanvasStore((state) =>
    menu ? state.nodes.find((entry) => entry.id === menu.nodeId) : undefined
  )
  const copyLabel = useShortcutLabel('canvas.copy')
  const pasteLabel = useShortcutLabel('canvas.paste')
  const deleteLabel = useShortcutLabel('canvas.delete')
  if (!menu || !node) return null

  const focusStudySheet = (studyId: string): void => {
    const nodes = useCanvasStore
      .getState()
      .nodes.filter(
        (item) =>
          item.type === 'cine' &&
          item.data.studyRef?.studyId === studyId &&
          item.data.studyRef.kind === 'sheet'
      )
    if (nodes.length === 0) {
      showToast(ct('contextMenu.noShotList'), 'error')
      return
    }
    void fitView({ nodes, padding: '20%', duration: motionDuration(300) })
  }

  const sections = buildSections(node, {
    runCommand,
    startGroupRename,
    showToast,
    openStudio,
    focusStudySheet,
    runAuto,
    close,
    shortcuts: {
      copy: copyLabel,
      paste: pasteLabel,
      delete: deleteLabel
    }
  })

  return (
    <Menu
      open
      onClose={close}
      x={menu.screen.x}
      y={menu.screen.y}
      width={224}
      placement="auto"
      keepOpenSelector="[data-context-submenu]"
      maxHeight={520}
      className="!p-1.5 !pb-3 [animation:menu-in_120ms_ease-out]"
      onContextMenu={(event) => event.preventDefault()}
    >
      {sections.map((section, index) => (
        <div key={`${section.title ?? 'section'}-${index}`}>
          {index > 0 ? <div className="mx-2 my-[5px] h-px bg-divider" /> : null}
          {section.title ? (
            <div className="px-2.5 pt-1.5 pb-[3px] text-[10.5px] text-fg-subtle">
              {section.title}
            </div>
          ) : null}
          {section.actions.map((action, actionIndex) => (
            <ContextMenuAction
              key={`${action.label}-${actionIndex}`}
              action={action}
              onClose={close}
            />
          ))}
        </div>
      ))}
    </Menu>
  )
}

interface MenuContext {
  runCommand: ReturnType<typeof useUIStore.getState>['runNodeCommand']
  startGroupRename: (id: string) => void
  showToast: (message: string, tone?: 'info' | 'error') => void
  openStudio: (nodeId: string) => void
  focusStudySheet: (studyId: string) => void
  runAuto: (nodeId: string, config?: { interval?: number }) => Promise<void>
  close: () => void
  shortcuts: { copy: string; paste: string; delete: string }
}

async function saveNodeToLibrary(
  node: CanvasNode,
  folder: string
): Promise<void> {
  if (node.type !== 'cine') return
  const output =
    node.data.outputs?.find((item) => item.id === node.data.selectedOutputId) ??
    node.data.outputs?.[0]
  if (!output) return
  try {
    await window.api.library.saveAssets(
      [
        {
          path: output.path,
          scope: output.scope ?? 'project',
          name: node.data.title
        }
      ],
      folder
    )
    await useLibraryStore.getState().refresh()
    useUIStore.getState().showToast(ct('contextMenu.savedToLibrary', { folder }))
  } catch (error) {
    useUIStore
      .getState()
      .showToast(
        error instanceof Error ? error.message : ct('contextMenu.saveFailed'),
        'error'
      )
  }
}

function buildSections(node: CanvasNode, ctx: MenuContext): MenuSection[] {
  const sections: MenuSection[] = []
  const command = (
    action: 'expand' | 'download' | 'library' | 'operation',
    opId?: string,
    itemId?: string
  ): void => {
    ctx.runCommand({ nodeId: node.id, action, opId, itemId })
  }
  const cine = node.type === 'cine' ? node : null
  const group = isGroupNode(node) ? node : null
  const studio = isStudioNode(node) ? node : null
  const videoOp = node.type === 'video-op' ? node : null

  const hasOutput =
    (cine?.data.outputs?.length ?? 0) > 0 ||
    (studio?.data.outputs?.length ?? 0) > 0

  const common: MenuAction[] = []
  if (cine) {
    common.push({
      label: ct('contextMenu.view'),
      disabled: !hasOutput,
      run: () => command('expand')
    })
    common.push({
      label: ct('contextMenu.download'),
      disabled: !hasOutput,
      run: () => command('download')
    })
  }
  if (cine) {
    common.push({
      label: ct('contextMenu.saveToLibrary'),
      disabled: !hasOutput,
      run: () => command('library')
    })
  }
  sections.push({ actions: common })

  if (cine?.data.kind === 'image') {
    const libraryActions: MenuAction[] = []
    if (cine.data.studyRef?.kind === 'scene') {
      libraryActions.push({
        label: ct('contextMenu.addScene'),
        run: () => void saveNodeToLibrary(node, SCENE_FOLDER)
      })
    }
    if (libraryActions.length > 0) {
      sections.push({ title: ct('contextMenu.images'), actions: libraryActions })
    }
  }

  if (cine?.data.kind === 'audio') {
    sections.push({
      title: ct('contextMenu.audio'),
      actions: [
        {
          label: ct('contextMenu.addAudio'),
          run: () => void saveNodeToLibrary(node, AUDIO_FOLDER)
        }
      ]
    })
  }

  if (cine?.data.kind === 'text') {
    sections.push({
      title: ct('contextMenu.text'),
      actions: [
        ...(cine.data.studyRef?.kind === 'shot-text'
          ? [
              {
                label: ct('contextMenu.rerunShot'),
                run: () => void useFilmStudyStore.getState().rerunShot(node.id)
              }
            ]
          : []),
        ...(cine.data.studyRef?.kind === 'style'
          ? [
              {
                label: ct('contextMenu.saveAsPreset'),
                disabled: !cine.data.text?.trim(),
                run: () => {
                  void useLibraryStore.getState().saveTemplate({
                    kind: 'text',
                    name: ct('contextMenu.styleProfile'),
                    prompt: cine.data.text ?? ''
                  })
                }
              }
            ]
          : []),
        {
          label: ct('contextMenu.editText'),
          run: () => {
            useUIStore.getState().openTextEditor(node.id)
          }
        },
        {
          label: ct('contextMenu.copyText'),
          disabled: !cine.data.text?.trim(),
          run: () => {
            void navigator.clipboard
              .writeText(cine.data.text ?? '')
              .then(() => ctx.showToast(ct('contextMenu.copied')))
              .catch(() => ctx.showToast(ct('contextMenu.copyFailed'), 'error'))
          }
        },
        {
          label: ct('contextMenu.useAsPrompt'),
          disabled: !cine.data.text?.trim(),
          run: () => {
            if (cine.data.text) {
              useUIStore.getState().applyPrompt(cine.data.text)
            }
          }
        }
      ]
    })
  }

  if (cine?.data.kind === 'study') {
    sections.push({
      title: ct('contextMenu.filmStudy'),
      actions: [
        {
          label: ct('contextMenu.viewShotList'),
          disabled: !cine.data.studyId,
          run: () => {
            if (cine.data.studyId) ctx.focusStudySheet(cine.data.studyId)
          }
        },
        {
          label: ct('contextMenu.reanalyze'),
          disabled: !cine.data.sourcePath,
          run: () => void ctx.runAuto(node.id)
        }
      ]
    })
  }

  if (studio) {
    const outputs = studio.data.outputs ?? []
    const output =
      outputs.find((item) => item.id === studio.data.selectedOutputId) ??
      outputs[0]

    sections.push({
      title: ct('contextMenu.studio'),
      actions: [
        {
          label: ct('contextMenu.enterStudio'),
          run: () => ctx.openStudio(node.id)
        },
        {
          label: ct('contextMenu.saveAsFilm'),
          disabled: !output,
          run: () => {
            if (!output) return
            void window.api.export
              .asset(output.path, studio.data.title)
              .then((result) => {
                if (result.ok) {
                  ctx.showToast(ct('contextMenu.exported', { path: result.path ?? '' }))
                } else if (!result.canceled) {
                  ctx.showToast(result.error ?? ct('contextMenu.exportFailed'), 'error')
                }
              })
          }
        }
      ]
    })
  }

  if (videoOp) {
    sections.push({
      title: ct('contextMenu.videoOp'),
      actions: [
        {
          label: videoOp.data.expanded
            ? ct('contextMenu.collapseParams')
            : ct('contextMenu.expandParams'),
          run: () =>
            useCanvasStore
              .getState()
              .patchVideoOpNode(node.id, { expanded: !videoOp.data.expanded })
        }
      ]
    })
  }

  if (group) {
    const isStoryboard = group.data.mode === 'storyboard'
    sections.push({
      title: ct('contextMenu.group'),
      actions: [
        {
          label: ct('contextMenu.rename'),
          run: () => ctx.startGroupRename(group.id)
        },
        {
          label: ct('contextMenu.arrangeRow'),
          run: () => useCanvasStore.getState().arrangeGroup(group.id, 'row')
        },
        {
          label: ct('contextMenu.arrangeColumn'),
          run: () => useCanvasStore.getState().arrangeGroup(group.id, 'column')
        },
        {
          label: ct('contextMenu.arrangeGrid'),
          run: () => useCanvasStore.getState().arrangeGroup(group.id, 'grid')
        },
        {
          label: isStoryboard
              ? ct('contextMenu.toNormalGroup')
              : ct('contextMenu.toStoryboardGroup'),
          run: () =>
            useCanvasStore
              .getState()
              .setGroupMode(group.id, isStoryboard ? 'normal' : 'storyboard')
        },
        {
          label: ct('contextMenu.ungroup'),
          run: () => useCanvasStore.getState().ungroup(group.id)
        }
      ]
    })
  }

  sections.push({
    actions: [
      {
        label: ct('contextMenu.duplicate'),
        run: () => void duplicateSelectionDeep()
      },
      {
        label: ct('contextMenu.copy'),
        hint: ctx.shortcuts.copy,
        run: () => copySelection()
      },
      {
        label: ct('contextMenu.paste'),
        hint: ctx.shortcuts.paste,
        run: () => void pasteAt()
      },
      {
        label: ct('contextMenu.delete'),
        hint: ctx.shortcuts.delete,
        danger: true,
        run: () => requestDeleteSelection()
      }
    ]
  })

  return sections.filter((section) => section.actions.length > 0)
}
