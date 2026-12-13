import type { RefObject } from 'react'
import { useTranslation } from 'react-i18next'
import { Button, Popover } from '../components/ui'
import type { MentionMember } from '../lib/mentions'
import { annotationColor } from './annotation-style'

/** 用隐藏镜像层测量 textarea 内光标的相对坐标（@浮窗跟随光标定位）。 */
export function measureCaretPosition(
  textarea: HTMLTextAreaElement,
  mirror: HTMLDivElement,
  value: string,
  cursor: number
): { x: number; y: number } {
  const style = window.getComputedStyle(textarea)
  mirror.style.fontFamily = style.fontFamily
  mirror.style.fontSize = style.fontSize
  mirror.style.fontWeight = style.fontWeight
  mirror.style.lineHeight = style.lineHeight
  mirror.style.letterSpacing = style.letterSpacing
  mirror.style.padding = style.padding
  mirror.style.width = `${textarea.clientWidth}px`
  mirror.textContent = value.slice(0, Math.max(0, cursor))
  const marker = document.createElement('span')
  marker.textContent = '\u200b'
  mirror.appendChild(marker)
  const lineHeight = Number.parseFloat(style.lineHeight) || 20
  const result = {
    x: textarea.offsetLeft + marker.offsetLeft - textarea.scrollLeft,
    y:
      textarea.offsetTop +
      marker.offsetTop -
      textarea.scrollTop +
      lineHeight
  }
  mirror.textContent = ''
  return result
}

/**
 * @提及选择浮窗：锚定到光标所在的 0 尺寸锚点div，随光标移动（follow）。
 * 成员色点与光标/批注颜色同源（annotationColor）。
 */
export function MentionPicker({
  open,
  anchorRef,
  candidates,
  users,
  activeIndex,
  onHover,
  onPick
}: {
  open: boolean
  anchorRef: RefObject<HTMLElement | null>
  candidates: MentionMember[]
  users: Array<{ id: string; role?: string }>
  activeIndex: number
  onHover: (index: number) => void
  onPick: (member: MentionMember) => void
}) {
  const { t } = useTranslation()
  if (!open || candidates.length === 0) return null
  return (
    <Popover
      open
      onClose={() => undefined}
      anchorRef={anchorRef}
      align="start"
      width={260}
      follow
      className="!p-1"
    >
      <div className="max-h-[220px] overflow-y-auto">
        {candidates.map((member, index) => (
          <Button
            key={member.id}
            type="button"
            variant="ghost"
            size="none"
            className={`!flex h-9 w-full items-center gap-2 rounded-md px-2.5 text-left text-xs !font-normal ${
              index === activeIndex ? '!bg-surface-hover text-fg' : 'text-fg'
            }`}
            onMouseEnter={() => onHover(index)}
            onMouseDown={(event) => {
              event.preventDefault()
              onPick(member)
            }}
            onClick={() => onPick(member)}
          >
            <span
              className="h-2 w-2 shrink-0 rounded-full"
              style={{ backgroundColor: annotationColor(member.id) }}
            />
            <span className="min-w-0 flex-1 truncate">{member.name}</span>
            <span className="shrink-0 text-[10px] text-fg-subtle">
              {users.find((user) => user.id === member.id)?.role === 'admin'
                ? t('teamProjects.roleAdmin')
                : t('teamProjects.roleMember')}
            </span>
          </Button>
        ))}
      </div>
    </Popover>
  )
}
