import { useEffect, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'
import { Icon } from '../../components/Icon'
import { IconButton } from '../../components/ui'
import { isMobileWeb } from '../../lib/mobile-web'

interface MobileSheetProps {
  open: boolean
  onClose: () => void
  title?: ReactNode
  /** 标题右侧额外按钮（如展开/收起） */
  headerExtra?: ReactNode
  children: ReactNode
  footer?: ReactNode
  /** 层级：编辑/工具浮窗 880，弹窗 900，Popover 1000 */
  zIndex?: number
  panelClassName?: string
  bodyClassName?: string
  ariaLabel?: string
  dismissOnBackdrop?: boolean
}

/**
 * 移动端统一底部浮层外壳：顶部拖动条 + 标题/关闭，内容区可滚动，底部避让安全区。
 * 仅在移动 Web 端渲染，桌面端不受影响。
 */
export function MobileSheet({
  open,
  onClose,
  title,
  headerExtra,
  children,
  footer,
  zIndex = 880,
  panelClassName = '',
  bodyClassName = '',
  ariaLabel,
  dismissOnBackdrop = true
}: MobileSheetProps) {
  const { t } = useTranslation('common')
  const visible = open && isMobileWeb()

  useEffect(() => {
    if (!visible) return
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') return
      event.stopPropagation()
      onClose()
    }
    document.addEventListener('keydown', onKeyDown, true)
    return () => document.removeEventListener('keydown', onKeyDown, true)
  }, [visible, onClose])

  if (!visible) return null

  return createPortal(
    <div className="cm-mobile-sheet-layer" style={{ zIndex }}>
      <div
        className="cm-mobile-sheet-backdrop"
        onPointerDown={(event) => {
          event.stopPropagation()
          if (dismissOnBackdrop) onClose()
        }}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={ariaLabel}
        className={`cm-mobile-sheet-panel ${panelClassName}`}
        onPointerDown={(event) => event.stopPropagation()}
      >
        <div className="cm-mobile-sheet-grabber" aria-hidden />
        {title || headerExtra ? (
          <div className="cm-mobile-sheet-head">
            <div className="cm-mobile-sheet-title">{title}</div>
            <div className="cm-mobile-sheet-head-actions">
              {headerExtra}
              <IconButton
                label={t('actions.close')}
                size="sm"
                className="cm-mobile-sheet-close"
                onClick={onClose}
              >
                <Icon name="close" size={16} />
              </IconButton>
            </div>
          </div>
        ) : (
          <div className="cm-mobile-sheet-head cm-mobile-sheet-head--plain">
            <div className="cm-mobile-sheet-title" />
            <div className="cm-mobile-sheet-head-actions">
              {headerExtra}
              <IconButton
                label={t('actions.close')}
                size="sm"
                className="cm-mobile-sheet-close"
                onClick={onClose}
              >
                <Icon name="close" size={16} />
              </IconButton>
            </div>
          </div>
        )}
        <div className={`cm-mobile-sheet-body ${bodyClassName}`}>{children}</div>
        {footer ? <div className="cm-mobile-sheet-foot">{footer}</div> : null}
      </div>
    </div>,
    document.body
  )
}
