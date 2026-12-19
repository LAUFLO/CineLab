import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  GROUP_COLORS,
  GROUP_LABELS,
  type GroupColor
} from '@shared/canvas-schema'
import { Icon } from '../components/Icon'
import { isGroupNode, useCanvasStore } from '../stores/canvas'
import { useUIStore } from '../stores/ui'
import { useAnnotationStore } from '../stores/annotations'
import { Button, LAYER, Popover } from '../components/ui'
import { isMobileWeb } from '../lib/mobile-web'
import { duplicateSelectionDeep } from './context-actions'

type MenuKind = 'arrange' | 'color'

const GROUP_BG: Record<GroupColor, string> = {
  blue: 'bg-group-blue',
  cyan: 'bg-group-cyan',
  teal: 'bg-group-teal',
  green: 'bg-group-green',
  lime: 'bg-group-lime',
  amber: 'bg-group-amber',
  orange: 'bg-group-orange',
  rose: 'bg-group-rose',
  violet: 'bg-group-violet',
  slate: 'bg-group-slate',
  pink: 'bg-group-pink',
  brown: 'bg-group-brown'
}

export function GroupToolbar() {
  const { t } = useTranslation('canvas-menu')
  const { t: tCommon } = useTranslation('common')
  const { t: tAnnotation } = useTranslation('annotation')
  const mobile = isMobileWeb()
  const nodes = useCanvasStore((state) => state.nodes)
  const viewport = useCanvasStore((state) => state.viewport)
  const ungroup = useCanvasStore((state) => state.ungroup)
  const arrangeGroup = useCanvasStore((state) => state.arrangeGroup)
  const arrangeGroupLayout = useCanvasStore(
    (state) => state.arrangeGroupLayout
  )
  const setGroupColor = useCanvasStore((state) => state.setGroupColor)
  const deleteGroupWithChildren = useCanvasStore(
    (state) => state.deleteGroupWithChildren
  )
  const startGroupRename = useUIStore((state) => state.startGroupRename)
  const requestConfirm = useUIStore((state) => state.requestConfirm)
  const showToast = useUIStore((state) => state.showToast)
  const openComposer = useAnnotationStore((state) => state.openComposer)

  const arrangeRef = useRef<HTMLButtonElement>(null)
  const colorRef = useRef<HTMLButtonElement>(null)
  const selected = nodes.filter((node) => node.selected)
  const group =
    selected.length === 1 &&
    isGroupNode(selected[0]) &&
    selected[0].data.mode !== 'storyboard'
      ? selected[0]
      : undefined

  const [position, setPosition] = useState<{
    left: number
    top: number
  } | null>(null)
  const [menu, setMenu] = useState<MenuKind | null>(null)
  const groupId = group?.id

  // 切换分组时关闭菜单，避免菜单内容作用到新分组；浮窗位置由 Popover 跟随锚点。
  useEffect(() => {
    setMenu(null)
  }, [groupId])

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
    const halfWidth = 220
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

  const remove = (): void => {
    requestConfirm({
      title: t('group.deleteTitle'),
      message: t('group.deleteMessage', { title: group.data.title }),
      confirmLabel: t('group.deleteConfirm'),
      danger: true,
      onConfirm: () => {
        const count = deleteGroupWithChildren(group.id)
        if (count > 0) showToast(t('group.deleted', { count }))
      }
    })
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
          ? { zIndex: LAYER.groupToolbar }
          : {
              zIndex: LAYER.groupToolbar,
              left: position?.left,
              top: position?.top
            }
      }
      onPointerDown={(event) => event.stopPropagation()}
    >
      <Button
        type="button"
        variant="ghost"
        size="none"
        className="h-8 gap-1.5 rounded-md px-2.5 text-[13px] !font-normal"
        onClick={() => startGroupRename(group.id)}
      >
        <Icon name="text" size={14} />
        <span>{t('group.rename')}</span>
      </Button>

      <div className="relative">
        <Button
          type="button"
          variant="ghost"
          size="none"
          className={`h-8 gap-1.5 rounded-md px-2.5 text-[13px] !font-normal ${
            menu === 'arrange' ? 'bg-surface-hover !text-fg' : ''
          }`}
          ref={arrangeRef}
          onClick={() => setMenu(menu === 'arrange' ? null : 'arrange')}
        >
          <Icon name="grid" size={14} />
          <span>{t('group.arrange')}</span>
        </Button>
        {menu === 'arrange' ? (
          <Popover
            open={menu === 'arrange'}
            onClose={() => setMenu(null)}
            anchorRef={arrangeRef}
            align="center"
            width={120}
            follow
            className="!p-1.5"
          >
            {(
              [
                {
                  key: 'tidy',
                  label: t('group.arrangeLayout'),
                  run: () => arrangeGroupLayout(group.id)
                },
                {
                  key: 'row',
                  label: t('group.arrangeRow'),
                  run: () => arrangeGroup(group.id, 'row')
                },
                {
                  key: 'column',
                  label: t('group.arrangeColumn'),
                  run: () => arrangeGroup(group.id, 'column')
                },
                {
                  key: 'grid',
                  label: t('group.arrangeGrid'),
                  run: () => arrangeGroup(group.id, 'grid')
                }
              ] as const
            ).map((action) => (
              <Button
                key={action.key}
                type="button"
                variant="ghost"
                size="none"
                className="!flex h-8 w-full items-center !justify-start !rounded-md px-2.5 text-[13px] !font-normal"
                onClick={() => {
                  action.run()
                  setMenu(null)
                }}
              >
                {action.label}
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
            menu === 'color' ? 'bg-surface-hover !text-fg' : ''
          }`}
          ref={colorRef}
          onClick={() => setMenu(menu === 'color' ? null : 'color')}
        >
          <span
            className={`h-2.5 w-2.5 rounded-full ${GROUP_BG[group.data.color]}`}
          />
          <span>{t('group.color')}</span>
        </Button>
        {menu === 'color' ? (
          <Popover
            open={menu === 'color'}
            onClose={() => setMenu(null)}
            anchorRef={colorRef}
            align="center"
            width={160}
            follow
            className="!overflow-visible !p-2 grid grid-cols-5 justify-items-center gap-1.5"
          >
            {GROUP_COLORS.map((color) => (
              <Button
                key={color}
                type="button"
                variant="ghost"
                size="none"
                title={GROUP_LABELS[color]}
                aria-label={GROUP_LABELS[color]}
                className={`h-[22px] w-[22px] !rounded-full border-2 p-0 hover:!bg-transparent ${
                  group.data.color === color
                    ? '!border-fg shadow-[0_0_0_1px_var(--surface-raised),0_0_0_2px_var(--text-1)]'
                    : 'border-transparent hover:!border-border-strong'
                } ${GROUP_BG[color]}`}
                onClick={() => {
                  setGroupColor(group.id, color)
                  setMenu(null)
                }}
              />
            ))}
          </Popover>
        ) : null}
      </div>

      {mobile ? null : (
        <div className="mx-1 h-[18px] w-px bg-divider" />
      )}

      <Button
        type="button"
        variant="ghost"
        size="none"
        className="h-8 gap-1.5 rounded-md px-2.5 text-[13px] !font-normal"
        onClick={() => ungroup(group.id)}
      >
        <Icon name="minimize" size={14} />
        <span>{t('group.ungroup')}</span>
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
        </>
      ) : null}

      <Button
        type="button"
        variant="ghost"
        size="none"
        className="h-8 gap-1.5 rounded-md px-2.5 text-[13px] !font-normal hover:!bg-danger hover:!text-fg-inverse"
        onClick={remove}
      >
        <Icon name="close" size={14} />
        <span>{t('group.delete')}</span>
      </Button>
    </div>
  )
  return mobile ? (
    <div className="cm-mobile-bottom-row">{toolbar}</div>
  ) : (
    toolbar
  )
}
