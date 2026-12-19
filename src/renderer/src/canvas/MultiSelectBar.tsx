import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { SaveAssetInput } from '@shared/library-schema'
import { Icon } from '../components/Icon'
import { isGroupNode, useCanvasStore } from '../stores/canvas'
import { useStudioStore } from '../stores/studio'
import { useLibraryStore } from '../stores/library'
import { useProjectStore } from '../stores/project'
import { useAnnotationStore } from '../stores/annotations'
import { useUIStore } from '../stores/ui'
import { duplicateSelectionDeep } from './context-actions'
import { requestDeleteSelection } from './delete-actions'
import { createStudioFromNodes } from '../studio/nodes'
import { Button, LAYER, Popover } from '../components/ui'
import { isMobileWeb } from '../lib/mobile-web'

const BTN_CLASS = 'h-8 gap-1.5 rounded-md px-2.5 text-[13px] !font-normal'

export function MultiSelectBar() {
  const { t } = useTranslation('canvas')
  const { t: tAnnotation } = useTranslation('annotation')
  const { t: tMenu } = useTranslation('canvas-menu')
  const mobile = isMobileWeb()
  const nodes = useCanvasStore((state) => state.nodes)
  const groupSelection = useCanvasStore((state) => state.groupSelection)
  const mergeSelection = useCanvasStore((state) => state.mergeSelection)
  const createStoryboard = useCanvasStore((state) => state.createStoryboard)
  const showToast = useUIStore((state) => state.showToast)
  const openStudio = useStudioStore((state) => state.openStudio)
  const studioOpen = useStudioStore((state) => state.open)
  const viewport = useCanvasStore((state) => state.viewport)
  const readOnly = useProjectStore((state) => state.readOnly)
  const selectionSource = useCanvasStore((state) => state.selectionSource)
  const openComposer = useAnnotationStore((state) => state.openComposer)
  const composerOpen = useAnnotationStore((state) => state.composer !== null)

  const selected = useMemo(() => nodes.filter((node) => node.selected), [nodes])
  const selectionKey = selected.map((node) => node.id).join('|')

  const [position, setPosition] = useState<{
    left: number
    top: number
  } | null>(null)
  const [selectionBounds, setSelectionBounds] = useState<{
    left: number
    top: number
    width: number
    height: number
  } | null>(null)
  const [groupMenuOpen, setGroupMenuOpen] = useState(false)
  const groupTriggerRef = useRef<HTMLButtonElement>(null)

  useLayoutEffect(() => {
    if (selected.length < 1) {
      setPosition(null)
      setSelectionBounds(null)
      return
    }

    const update = (): void => {
      const elements = selected
        .map((node) =>
          document.querySelector<HTMLElement>(`[data-id="${node.id}"]`)
        )
        .filter((element): element is HTMLElement => Boolean(element))

      if (elements.length === 0) {
        setSelectionBounds(null)
        return
      }

      const rects = elements.map((element) => element.getBoundingClientRect())
      const left = Math.min(...rects.map((rect) => rect.left))
      const right = Math.max(...rects.map((rect) => rect.right))
      const top = Math.min(...rects.map((rect) => rect.top))
      const bottom = Math.max(...rects.map((rect) => rect.bottom))

      // 框选单选与多选共用同一套选区工具栏；点击单选不显示。
      setPosition({
        left: (left + right) / 2,
        top: Math.max(60, top - 66)
      })
      setSelectionBounds({
        left: left - 10,
        top: top - 10,
        width: right - left + 20,
        height: bottom - top + 20
      })
    }

    update()
    window.addEventListener('resize', update)
    return () => window.removeEventListener('resize', update)
  }, [selectionKey, nodes, viewport])

  const visible =
    selected.length >= 2 ||
    (selected.length === 1 && selectionSource === 'box')
  if (studioOpen || composerOpen || !visible || !position) return null

  // 移动端框选/多选完成后的选区外框由 MultiSelectBar 统一渲染（与桌面 nodesselection 一致）

  const annotate = (): void => {
    openComposer({
      anchorType: 'nodes',
      nodeIds: selected.map((node) => node.id)
    })
  }

  if (readOnly) {
    return (
      <div className={mobile ? 'cm-mobile-bottom-row' : 'contents'}>
        <div
          data-node-chrome
          className={`cm-mobile-multibar ${
            mobile ? '' : 'fixed h-[42px] -translate-x-1/2'
          } flex items-center gap-0.5 whitespace-nowrap rounded-card border border-border bg-surface px-1.5 shadow-float animate-[menu-in_120ms_ease-out] nodrag nopan max-[720px]:!left-1/2 max-[720px]:max-w-[calc(100vw-16px)] max-[720px]:gap-0.5 max-[720px]:py-1`}
          style={{
            zIndex: LAYER.multiSelectBar,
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
            onClick={annotate}
          >
            <Icon name="edit" size={14} />
            <span>{tAnnotation('title')}</span>
          </Button>
        </div>
      </div>
    )
  }

  const paths = (): SaveAssetInput[] => {
    const unique = new Map<string, SaveAssetInput>()

    for (const node of selected) {
      if (isGroupNode(node)) continue
      if (node.type !== 'cine' && node.type !== 'film') continue
      const outputs = node.data.outputs ?? []
      const current =
        outputs.find((item) => item.id === node.data.selectedOutputId) ??
        outputs[0]
      if (!current?.path) continue

      const key = `${current.scope ?? 'project'}:${current.path}`
      if (!unique.has(key)) {
        unique.set(key, {
          path: current.path,
          scope: current.scope,
          name: node.data.title
        })
      }
    }

    return [...unique.values()]
  }

  const saveToLibrary = (): void => {
    const list = paths()
    if (list.length === 0) {
      showToast(t('multiSelect.noAssets'), 'error')
      return
    }

    useLibraryStore.getState().openPicker(
      list.map((item) => ({
        sourcePath: item.path,
        scope: item.scope ?? 'project',
        name: item.name ?? '素材'
      }))
    )
  }

  const duplicate = (): void => {
    void duplicateSelectionDeep()
      .then((count) => {
        if (count > 0) showToast(t('multiSelect.createdCopies', { count }))
        else showToast(t('multiSelect.copyUnsupported'), 'error')
      })
      .catch((error: unknown) => {
        showToast(
          error instanceof Error ? error.message : String(error),
          'error'
        )
      })
  }

  const makeStudio = (): void => {
    const studioId = createStudioFromNodes(selected.map((node) => node.id))
    if (!studioId) {
      showToast(t('multiSelect.noStudioAssets'), 'error')
      return
    }
    openStudio(studioId)
    showToast(t('multiSelect.studioCreated'))
  }

  const exportAssets = async (): Promise<void> => {
    const list = paths()
    if (list.length === 0) {
      showToast(t('multiSelect.noExportAssets'), 'error')
      return
    }

    const result = await window.api.export.assets(list, 'CineLab-选中素材')
    if (result.ok) {
      showToast(t('multiSelect.exported', { path: result.path ?? '' }))
    } else if (!result.canceled) {
      showToast(result.error ?? t('multiSelect.exportFailed'), 'error')
    }
  }

  const looseCount = selected.filter(
    (node) => !isGroupNode(node) && !node.parentId
  ).length
  const groupCount = selected.filter(isGroupNode).length
  const canGroup = looseCount >= 2
  const canMerge = groupCount >= 2 || (groupCount >= 1 && looseCount >= 1)
  const canStoryboard =
    selected.length >= 2 &&
    selected.length <= 25 &&
    selected.every(
      (node) =>
        !isGroupNode(node) && !node.parentId && node.data.kind === 'image'
    )

  const canStudio = selected.some((node) => {
    if (isGroupNode(node)) {
      return nodes.some(
        (child) =>
          child.parentId === node.id &&
          (child.type === 'cine' || child.type === 'film')
      )
    }
    return node.type === 'cine' || node.type === 'film'
  })

  const group = (): void => {
    const id = groupSelection()
    if (id) showToast(t('multiSelect.groupCreated'))
  }

  const storyboard = (): void => {
    const id = createStoryboard()
    if (id) showToast(t('multiSelect.storyboardCreated'))
    else showToast(t('multiSelect.storyboardLimit'), 'error')
  }

  const merge = (): void => {
    const id = mergeSelection()
    if (id) showToast(t('multiSelect.groupMerged'))
  }

  const remove = (): void => {
    requestDeleteSelection()
  }

  return (
    <>
    {mobile && selectionBounds ? (
      <div
        className="cm-mobile-selection-frame"
        aria-hidden="true"
        style={{
          left: selectionBounds.left,
          top: selectionBounds.top,
          width: selectionBounds.width,
          height: selectionBounds.height
        }}
      />
    ) : null}
    <div className={mobile ? 'cm-mobile-bottom-row' : 'contents'}>
    <div
      data-node-chrome
      className={
        mobile
          ? 'cm-mobile-multibar cm-mobile-dock cm-mobile-dock--multi animate-[menu-in_120ms_ease-out]'
          : 'cm-mobile-multibar fixed h-[42px] -translate-x-1/2 flex items-center gap-0.5 whitespace-nowrap rounded-card border border-border bg-surface px-1.5 shadow-float animate-[menu-in_120ms_ease-out] nodrag nopan max-[720px]:!left-1/2 max-[720px]:max-w-[calc(100vw-16px)] max-[720px]:gap-0.5 max-[720px]:py-1'
      }
      style={{
        zIndex: LAYER.multiSelectBar,
        left: position.left,
        top: position.top
      }}
      onPointerDown={(event) => event.stopPropagation()}
    >
      {canGroup ? (
        canStoryboard ? (
          <div>
            <Button
              ref={groupTriggerRef}
              type="button"
              variant="ghost"
              size="none"
              className={BTN_CLASS}
              onClick={() => setGroupMenuOpen((open) => !open)}
            >
              <Icon name="layers" size={14} />
              <span>{t('multiSelect.group')}</span>
              <Icon name="chevron-down" size={12} />
            </Button>
            {groupMenuOpen ? (
              <Popover
                open={groupMenuOpen}
                onClose={() => setGroupMenuOpen(false)}
                anchorRef={groupTriggerRef}
                align="start"
                width={160}
                className="!p-1.5"
              >
                <Button
                  type="button"
                  variant="ghost"
                  size="none"
                  className="!flex h-8 w-full !justify-start !rounded-md px-2.5 text-[13px] !font-normal"
                  onClick={() => {
                    group()
                    setGroupMenuOpen(false)
                  }}
                >
                  {tMenu('multiSelect.groupDirect')}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="none"
                  className="!flex h-8 w-full !justify-start !rounded-md px-2.5 text-[13px] !font-normal"
                  onClick={() => {
                    storyboard()
                    setGroupMenuOpen(false)
                  }}
                >
                  {t('multiSelect.mergeStoryboard')}
                </Button>
              </Popover>
            ) : null}
          </div>
        ) : (
          <Button
            type="button"
            variant="ghost"
            size="none"
            className={BTN_CLASS}
            onClick={group}
          >
            <Icon name="layers" size={14} />
            <span>{t('multiSelect.group')}</span>
          </Button>
        )
      ) : null}

      {selected.length >= 2 ? (
        <Button
          type="button"
          variant="ghost"
          size="none"
          className={BTN_CLASS}
          onClick={() => useUIStore.getState().requestArrangeSelection()}
        >
          <Icon name="grid" size={14} />
          <span>{t('multiSelect.arrange')}</span>
        </Button>
      ) : null}

      {selected.length >= 1 ? (
        <Button
          type="button"
          variant="ghost"
          size="none"
          className={BTN_CLASS}
          onClick={annotate}
        >
          <Icon name="edit" size={14} />
          <span>{tAnnotation('title')}</span>
        </Button>
      ) : null}

      {canMerge ? (
        <Button
          type="button"
          variant="ghost"
          size="none"
          className={BTN_CLASS}
          onClick={merge}
        >
          <Icon name="layers" size={14} />
          <span>{t('multiSelect.mergeGroup')}</span>
        </Button>
      ) : null}

      {canGroup || canMerge ? (
        mobile ? null : <div className="mx-1 h-[18px] w-px bg-divider" />
      ) : null}

      {canStudio ? (
        <Button
          type="button"
          variant="ghost"
          size="none"
          className={`${BTN_CLASS} cm-desktop-only`}
          onClick={makeStudio}
        >
          <Icon name="film" size={14} />
          <span>{t('multiSelect.studio')}</span>
        </Button>
      ) : null}

      <Button
        type="button"
        variant="ghost"
        size="none"
        className={BTN_CLASS}
        onClick={() => void saveToLibrary()}
      >
        <Icon name="folder" size={14} />
        <span>{t('multiSelect.saveToLibrary')}</span>
      </Button>

      <Button
        type="button"
        variant="ghost"
        size="none"
        className={BTN_CLASS}
        onClick={() =>
          useUIStore.getState().openWorkflowSave({
            selectedIds: selected.map((node) => node.id)
          })
        }
      >
        <Icon name="folder-plus" size={14} />
        <span>{t('multiSelect.saveWorkflow')}</span>
      </Button>

      <Button
        type="button"
        variant="ghost"
        size="none"
        className={BTN_CLASS}
        onClick={duplicate}
      >
        <Icon name="plus" size={14} />
        <span>{t('multiSelect.duplicate')}</span>
      </Button>

      <Button
        type="button"
        variant="ghost"
        size="none"
        className={`${BTN_CLASS} cm-desktop-only`}
        onClick={() => void exportAssets()}
      >
        <Icon name="download" size={14} />
        <span>{t('multiSelect.exportSelected')}</span>
      </Button>

      {mobile ? null : <div className="mx-1 h-[18px] w-px bg-divider" />}

      <Button
        type="button"
        variant="ghost"
        size="none"
        className={BTN_CLASS}
        onClick={remove}
      >
        <Icon name="close" size={14} />
        <span>{t('multiSelect.delete')}</span>
      </Button>
    </div>
    </div>
    </>
  )
}
