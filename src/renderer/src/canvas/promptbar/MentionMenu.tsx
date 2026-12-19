import type { RefObject } from 'react'
import { useTranslation } from 'react-i18next'
import { Icon } from '../../components/Icon'
import { Input, MenuItem, Popover } from '../../components/ui'
import { assetUrl } from '../../lib/asset-url'
import type { MentionItem } from '../promptbar-model'

/** 远程缩略图直链直接用作 src；本地路径走 assetUrl 协议拼接。 */
function thumbSrc(thumb: string, scope: MentionItem['scope']): string {
  return /^https?:\/\//.test(thumb) ? thumb : assetUrl(thumb, scope)
}

interface MentionMenuProps {
  open: boolean
  query: string
  groups: Array<{ name: string; items: MentionItem[] }>
  flat: MentionItem[]
  activeIndex: number
  onHover: (index: number) => void
  onSelect: (item: MentionItem) => void
  onClose: () => void
  onQueryChange: (query: string) => void
  onMove: (delta: number) => void
  onCommit: () => void
  anchorRef: RefObject<HTMLElement | null>
}

const MENU =
  'mention-menu !p-0 flex !max-h-[340px] flex-col !overflow-hidden animate-[menu-in_120ms_ease-out]'
const HEAD =
  'mx-1.5 mt-1.5 flex h-8 shrink-0 items-center gap-[7px] rounded-md bg-surface-hover/45 px-2.5 text-xs text-fg-subtle'
const SEARCH =
  '!h-7 !min-w-0 !flex-1 !rounded-md !border-0 !bg-transparent !px-0 !text-xs !text-fg placeholder:!text-fg-subtle focus:!border-0'
const LIST = 'flex-1 overflow-y-auto p-[5px]'
const SECTION = '[&+&]:mt-1'
const SECTION_TITLE = 'px-2 py-[5px] text-[10.5px] text-fg-subtle'
const ITEM =
  'mention-menu__item !min-h-[34px] !rounded-md !px-2 !py-1 text-xs [&>span:first-child]:text-current'
const ITEM_IDLE = '!text-fg-muted hover:!text-fg'
const ITEM_ACTIVE = '!text-fg'
const EMPTY = 'px-2.5 py-[18px] text-center text-xs text-fg-subtle'

export function MentionMenu({
  open,
  query,
  groups,
  flat,
  activeIndex,
  onHover,
  onSelect,
  onClose,
  onQueryChange,
  onMove,
  onCommit,
  anchorRef
}: MentionMenuProps) {
  const { t } = useTranslation('canvas-menu')

  /** 分组名是逻辑值，渲染时再映射文案 */
  const groupLabel = (name: string): string => {
    if (name === '已引用') return t('mention.groupReferenced')
    if (name === '画布') return t('mention.groupCanvas')
    if (name === '资产库') return t('mention.groupLibrary')
    if (name === '团队资产') return t('mention.groupTeam')
    if (name === '角色') return t('mention.groupCharacter')
    if (name === '姿势') return t('mention.groupPose')
    return name
  }

  return (
    <Popover
      open={open}
      onClose={onClose}
      anchorRef={anchorRef}
      width={330}
      className={MENU}
    >
      <div className={HEAD}>
        <Icon name="search" size={12} />
        <Input
          className={SEARCH}
          value={query}
          placeholder={t('mention.searchPlaceholder')}
          aria-label={t('mention.searchLabel')}
          onChange={(event) => onQueryChange(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
              event.preventDefault()
              onMove(event.key === 'ArrowDown' ? 1 : -1)
              return
            }
            if (event.key === 'Enter') {
              if (event.nativeEvent.isComposing) return
              event.preventDefault()
              onCommit()
              return
            }
            if (event.key === 'Escape') {
              event.preventDefault()
              onClose()
            }
          }}
        />
      </div>

      <div className={LIST}>
        {groups.map((group) => (
          <div className={SECTION} key={group.name}>
            <div className={SECTION_TITLE}>{groupLabel(group.name)}</div>

            {group.items.map((item) => {
              const index = flat.findIndex((entry) => entry.key === item.key)

              return (
                <MenuItem
                  key={item.key}
                  className={`${ITEM} ${
                    index === activeIndex ? ITEM_ACTIVE : ITEM_IDLE
                  }`}
                  icon={
                    <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center overflow-hidden rounded-md bg-surface-hover">
                      {item.thumb ? (
                        item.kind === 'video' ? (
                          <video
                            className="h-full w-full object-cover"
                            src={`${thumbSrc(item.thumb, item.scope)}#t=0.1`}
                            muted
                            playsInline
                            preload="metadata"
                          />
                        ) : (
                          <img
                            className="h-full w-full object-cover"
                            src={thumbSrc(item.thumb, item.scope)}
                            alt=""
                          />
                        )
                      ) : (
                        <Icon
                          name={
                            item.kind === 'video'
                              ? 'video'
                              : item.kind === 'audio'
                                ? 'audio'
                                : item.kind === 'text'
                                  ? 'text'
                                  : 'image'
                          }
                          size={12}
                        />
                      )}
                    </span>
                  }
                  active={index === activeIndex}
                  onMouseDown={(event) => event.preventDefault()}
                  onMouseEnter={() => onHover(index)}
                  onSelect={() => onSelect(item)}
                  trailing={
                    <span className="shrink-0 text-[10px] text-fg-subtle">
                      {item.group === '角色'
                        ? t('mention.trailingCharacter')
                        : item.kind === 'text'
                          ? t('mention.trailingText')
                          : item.kind === 'video'
                            ? t('mention.trailingVideo')
                            : item.kind === 'audio'
                              ? t('mention.trailingAudio')
                              : t('mention.trailingImage')}
                    </span>
                  }
                >
                  <span className="text-xs">{item.name}</span>
                </MenuItem>
              )
            })}
          </div>
        ))}

        {flat.length === 0 ? (
          <div className={EMPTY}>{t('mention.empty')}</div>
        ) : null}
      </div>
    </Popover>
  )
}
