import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'
import type { NodeKind } from '@shared/canvas-schema'
import { Icon, type IconName } from '../../components/Icon'
import { Button, Popover } from '../../components/ui'
import { isMobileWeb } from '../../lib/mobile-web'
import type {
  NodeOperation,
  OperationMenuItem
} from '../nodes/node-operations'

interface MobileNodeToolsBarProps {
  open: boolean
  onClose: () => void
  kind: NodeKind
  /** 可见操作（主操作在前，其余按分组顺序展开），单行横向滚动展示 */
  ops: NodeOperation[]
  opLabel: (op: NodeOperation) => string
  itemLabel: (item?: OperationMenuItem) => string
  itemHint: (item: OperationMenuItem) => string | undefined
  disabledReasonOf: (op: NodeOperation) => string | null
  onActivate: (op: NodeOperation, item?: OperationMenuItem) => void
  running?: boolean
  onDownload?: () => void
  onExpand?: () => void
  onEdit?: () => void
  onAudioTrim?: () => void
  onAudioSpeed?: () => void
  /** 从当前节点创建并打开剪辑室（移动端节点工具栏入口） */
  onStudio?: () => void
  libraryAction?: { label: string; title: string; onClick: () => void }
  /** 内嵌渲染：不走底部固定行 portal，供双击预览底部 dock 直接复用 */
  inline?: boolean
  /** 隐藏「查看大图」固定动作（预览内已是放大态） */
  hideExpand?: boolean
  /** 显示返回折叠钮（预览内顶栏已有关闭，默认不显示由调用方决定） */
  showBack?: boolean
  /** 预览内二级菜单挂载容器；不传则挂到 document.body */
  popoverPortalTargetRef?: RefObject<HTMLElement | null>
}

interface ToolbarFixedAction {
  id: string
  icon: IconName
  label: string
  onClick: () => void
}

/**
 * 移动端节点底部工具栏：替代底部浮窗，单行横向滚动展示全部节点操作与固定动作。
 * 带二级菜单的操作在按钮上方弹出锚定小菜单，不占用底部浮层。
 */
export function MobileNodeToolsBar({
  open,
  onClose,
  kind,
  ops,
  opLabel,
  itemLabel,
  itemHint,
  disabledReasonOf,
  onActivate,
  running,
  onDownload,
  onExpand,
  onEdit,
  onAudioTrim,
  onAudioSpeed,
  onStudio,
  libraryAction,
  inline = false,
  hideExpand = false,
  showBack = true,
  popoverPortalTargetRef
}: MobileNodeToolsBarProps) {
  const { t } = useTranslation('canvas')
  const { t: tCommon } = useTranslation('common')
  const [menuOp, setMenuOp] = useState<NodeOperation | null>(null)
  const menuAnchorRef = useRef<HTMLElement | null>(null)

  useEffect(() => {
    if (!open) setMenuOp(null)
  }, [open])

  if (!open || !isMobileWeb()) return null

  const fixedActions: ToolbarFixedAction[] = []
  if (onEdit) {
    fixedActions.push({
      id: 'edit',
      icon: 'edit',
      label: t('nodeToolbar.editText'),
      onClick: onEdit
    })
  }
  if (onDownload) {
    fixedActions.push({
      id: 'download',
      icon: 'download',
      label: t('nodeToolbar.download'),
      onClick: onDownload
    })
  }
  if (!hideExpand && onExpand) {
    fixedActions.push({
      id: 'expand',
      icon: 'expand',
      label:
        kind === 'text' ? t('nodeToolbar.zoom') : t('nodeToolbar.viewLarge'),
      onClick: onExpand
    })
  }
  if (libraryAction) {
    fixedActions.push({
      id: 'library',
      icon: 'folder',
      label: libraryAction.label,
      onClick: libraryAction.onClick
    })
  }
  if (kind === 'audio') {
    fixedActions.push({
      id: 'audio-trim',
      icon: 'scissors',
      label: t('nodeToolbar.trimAudio'),
      onClick: () => onAudioTrim?.()
    })
    fixedActions.push({
      id: 'audio-speed',
      icon: 'audio',
      label: t('nodeToolbar.speedTitle'),
      onClick: () => onAudioSpeed?.()
    })
  }

  const openedMenu = menuOp && menuOp.menu?.length ? menuOp : null

  const bar = (
      <div
        className="cm-mobile-node-tools"
        role="toolbar"
        aria-label={tCommon('mobileWeb.nodeTools')}
        onPointerDown={(event) => event.stopPropagation()}
      >
        {showBack ? (
          <>
            <Button
              type="button"
              variant="ghost"
              size="none"
              className="cm-mobile-toolbar-back"
              title={tCommon('mobileWeb.collapseTools')}
              aria-label={tCommon('mobileWeb.collapseTools')}
              onClick={onClose}
            >
              <Icon name="chevron-down" size={16} />
            </Button>
            <span className="cm-mobile-toolbar-sep" aria-hidden />
          </>
        ) : null}
        <div className="cm-mobile-toolbar-scroll">
        {onStudio ? (
          <Button
            type="button"
            variant="ghost"
            size="none"
            className="cm-mobile-toolbar-item"
            title={t('nodeToolbar.studioTitle')}
            aria-label={t('nodeToolbar.studio')}
            onClick={() => {
              onClose()
              onStudio()
            }}
          >
            <Icon name="film" size={16} />
            <span className="cm-mobile-toolbar-label">
              {t('nodeToolbar.studio')}
            </span>
          </Button>
        ) : null}
        {ops.map((op) => {
          const reason = disabledReasonOf(op)
          const disabled = Boolean(reason) || Boolean(running)
          const hasMenu = Boolean(op.menu?.length)
          const expanded = menuOp?.id === op.id
          return (
            <Button
              key={op.id}
              type="button"
              variant="ghost"
              size="none"
              className={`cm-mobile-toolbar-item ${
                expanded ? 'is-active' : ''
              } ${disabled ? 'is-disabled' : ''}`}
              disabled={disabled}
              title={reason ?? opLabel(op)}
              aria-haspopup={hasMenu ? 'menu' : undefined}
              aria-expanded={hasMenu ? expanded : undefined}
              onClick={(event) => {
                if (hasMenu) {
                  menuAnchorRef.current = event.currentTarget
                  setMenuOp(expanded ? null : op)
                  return
                }
                onActivate(op)
              }}
            >
              <Icon name={op.icon} size={15} />
              <span className="cm-mobile-toolbar-label">
                {opLabel(op)}
                {hasMenu ? <Icon name="chevron-down" size={9} /> : null}
              </span>
            </Button>
          )
        })}
        </div>
        {fixedActions.length ? (
          <>
            <span className="cm-mobile-toolbar-sep" aria-hidden />
            <div className="cm-mobile-toolbar-fixed">
        {fixedActions.map((action) => (
          <Button
            key={action.id}
            type="button"
            variant="ghost"
            size="none"
            className="cm-mobile-toolbar-item"
            title={action.label}
            onClick={action.onClick}
          >
            <Icon name={action.icon} size={15} />
            <span>{action.label}</span>
          </Button>
        ))}
            </div>
          </>
        ) : null}

      {openedMenu ? (
        <Popover
          key={openedMenu.id}
          open
          onClose={() => setMenuOp(null)}
          anchorRef={menuAnchorRef}
          align="center"
          placement="top"
          width={220}
          maxHeight={320}
          gap={10}
          className="!p-1.5 cm-mobile-toolbar-popover"
          portalTargetRef={popoverPortalTargetRef}
        >
          {openedMenu.menu?.map(
            (item: OperationMenuItem): ReactNode => (
              <Button
                key={item.id}
                type="button"
                variant="ghost"
                size="none"
                disabled={item.disabled}
                className="cm-mobile-toolbar-menu-item"
                onClick={() => {
                  const op = openedMenu
                  setMenuOp(null)
                  onActivate(op, item)
                }}
              >
                <span>{itemLabel(item)}</span>
                {itemHint(item) ? (
                  <span className="cm-mobile-toolbar-menu-hint">
                    {itemHint(item)}
                  </span>
                ) : null}
              </Button>
            )
          )}
        </Popover>
      ) : null}
      </div>
  )

  if (inline) return bar
  return createPortal(
    <div className="cm-mobile-bottom-row">{bar}</div>,
    document.body
  )
}
