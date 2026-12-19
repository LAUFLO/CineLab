import { useEffect, useRef, useState, type MouseEvent } from 'react'
import { useTranslation } from 'react-i18next'
import type { TFunction } from 'i18next'
import type { StyleCard } from '@shared/style-schema'
import { Popover } from '../../components/ui'
import { styleCoverUrl } from '../../lib/style-url'
import { teamRefIds } from '../../lib/team-asset-url'
import { useTeamStore } from '../../stores/team'

export function filterStyles(styles: StyleCard[], query: string): StyleCard[] {
  const keyword = query.trim().toLowerCase()
  if (!keyword) return styles

  return styles.filter(
    (style) =>
      style.name.toLowerCase().includes(keyword) ||
      style.category.toLowerCase().includes(keyword) ||
      style.prompt.toLowerCase().includes(keyword)
  )
}

interface StyleFolderGridProps {
  styles: StyleCard[]
  query: string
}

function sourceLabel(style: StyleCard, t: TFunction<'library'>): string {
  if (style.source === 'official') return t('common.official')
  // 团队条目以 style_ 前缀 id 区分，显示团队来源；其余为本地条目
  return style.id.startsWith('style_')
    ? t('window.sourceTeam')
    : t('window.sourceLocal')
}

export function StyleFolderGrid({ styles, query }: StyleFolderGridProps) {
  const { t } = useTranslation('library')
  const filtered = filterStyles(styles, query)
  const [hover, setHover] = useState<StyleCard | null>(null)
  const hoverAnchor = useRef<HTMLElement | null>(null)
  const ensureFileUrls = useTeamStore((state) => state.ensureFileUrls)

  // 团队封面直链预热（无团队条目时为空操作）
  useEffect(() => {
    void ensureFileUrls(teamRefIds(styles.map((style) => style.cover)))
  }, [styles, ensureFileUrls])

  if (styles.length === 0) {
    return (
      <div className="flex h-48 items-center justify-center text-sm text-fg-muted">
        {t('styleFolder.loading')}
      </div>
    )
  }

  if (filtered.length === 0) {
    return (
      <div className="flex h-48 items-center justify-center text-sm text-fg-muted">
        {t('styleFolder.empty')}
      </div>
    )
  }

  return (
    <>
      <div className="grid grid-cols-4 gap-2 sm:grid-cols-6 lg:grid-cols-8">
        {filtered.map((style) => (
          <div
            key={style.id}
            className="group relative"
            onMouseEnter={(event: MouseEvent<HTMLDivElement>) => {
              hoverAnchor.current = event.currentTarget
              setHover(style)
            }}
            onMouseLeave={() => setHover(null)}
          >
            <div className="relative">
              <img
                src={styleCoverUrl(style)}
                alt={style.name}
                className="aspect-square w-full rounded-md object-cover"
                loading="lazy"
              />
              <span className="absolute left-1 top-1 rounded-full bg-surface/85 px-1.5 py-0.5 text-[10px] text-fg-muted">
                {sourceLabel(style, t)}
              </span>
            </div>
            <div className="flex flex-col items-center px-1 py-1">
              <span className="w-full truncate text-center text-[11px] text-fg">
                {style.name}
              </span>
              <span className="w-full truncate text-center text-[10px] text-fg-subtle">
                {style.category}
              </span>
            </div>
          </div>
        ))}
      </div>

      <Popover
        open={Boolean(hover)}
        onClose={() => setHover(null)}
        anchorRef={hoverAnchor}
        width={300}
        className="p-3"
        ariaLabel={t('styleFolder.previewAria')}
      >
        {hover ? (
          <>
            <div className="text-xs font-medium text-fg">{hover.name}</div>
            <div className="mt-1 text-[11px] text-fg-muted">
              {hover.category} · {sourceLabel(hover, t)}
            </div>
            <p className="mt-2 whitespace-pre-wrap text-xs leading-5 text-fg-muted">
              {hover.prompt}
            </p>
          </>
        ) : null}
      </Popover>
    </>
  )
}
