import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import type { PaletteCard } from '@shared/palette-schema'
import { Icon } from '../../components/Icon'
import { ColorBar } from '../../canvas/PaletteLibraryDialog'
import { IconButton } from '../../components/ui'

export function filterPalettes(
  palettes: PaletteCard[],
  query: string
): PaletteCard[] {
  const keyword = query.trim().toLowerCase()
  if (!keyword) return palettes
  return palettes.filter(
    (palette) =>
      palette.name.toLowerCase().includes(keyword) ||
      palette.nameEn?.toLowerCase().includes(keyword) ||
      palette.colors.some((color) => color.toLowerCase().includes(keyword))
  )
}

interface PaletteFolderGridProps {
  palettes: PaletteCard[]
  query: string
  /** 编辑入口（带触发元素锚点，供浮窗定位） */
  onEdit?: (palette: PaletteCard, anchor: HTMLElement) => void
  onDelete?: (palette: PaletteCard) => void
  /** 缺省按 source 兼容：官方不可编辑，其余可编辑 */
  canEditOf?: (palette: PaletteCard) => boolean
  /** 徽标文案缺省派生：官方 → 官方、团队 id（pal_）→ 团队、其余无徽标 */
  badgeOf?: (palette: PaletteCard) => string | null
}

/**
 * 资产库配色专属视图：色条卡片网格，与 PoseFolderGrid 同密度。
 * 本地页签与团队页签共用同一组件，仅数据源与回调分流。
 */
export function PaletteFolderGrid({
  palettes,
  query,
  onEdit,
  onDelete,
  canEditOf,
  badgeOf
}: PaletteFolderGridProps) {
  const { t } = useTranslation('library')
  const filtered = useMemo(() => filterPalettes(palettes, query), [palettes, query])

  const badgeFor = (palette: PaletteCard): string | null => {
    if (badgeOf) return badgeOf(palette)
    if (palette.source === 'official') return t('common.official')
    if (palette.id.startsWith('pal_')) return t('window.sourceTeam')
    return t('window.sourceLocal')
  }
  const canEdit = (palette: PaletteCard): boolean =>
    canEditOf ? canEditOf(palette) : palette.source !== 'official'

  if (filtered.length === 0) {
    return (
      <div className="flex flex-col items-center gap-1.5 px-3 pb-[18px] pt-[30px] text-center text-fg-subtle">
        <Icon name="folder" size={30} className="mb-0.5 opacity-[0.65]" />
        <div className="text-[13px] text-fg-muted">{t('palette.empty')}</div>
      </div>
    )
  }

  return (
    <div className="grid grid-cols-4 gap-2.5 sm:grid-cols-6 lg:grid-cols-8">
      {filtered.map((palette) => {
        const badge = badgeFor(palette)
        const editable = canEdit(palette)
        return (
          <div
            key={palette.id}
            className="group relative flex min-w-0 flex-col rounded-card border border-border bg-surface p-1.5 transition-colors hover:border-border-strong"
          >
            <div className="relative overflow-hidden rounded-md">
              <ColorBar colors={palette.colors} />
              {badge ? (
                <span className="absolute left-1 top-1 rounded-full bg-surface/85 px-1.5 py-0.5 text-[10px] text-fg-muted">
                  {badge}
                </span>
              ) : null}
            </div>
            <div className="flex flex-col items-center px-0.5 py-1">
              <span
                className="w-full truncate text-center text-[11px] text-fg"
                title={palette.name}
              >
                {palette.name}
              </span>
              {palette.nameEn ? (
                <span className="w-full truncate text-center text-[10px] text-fg-subtle">
                  {palette.nameEn}
                </span>
              ) : null}
            </div>
            {editable ? (
              <div className="cm-mobile-always-visible absolute right-1 top-1 flex gap-0.5 opacity-0 transition-opacity group-hover:opacity-100">
                {onEdit ? (
                  <IconButton
                    label={t('style.edit')}
                    unstyled
                    className="flex h-5 w-5 items-center justify-center rounded-md border border-border bg-surface/95 text-fg-muted hover:bg-surface-hover hover:text-fg"
                    onClick={(event) => {
                      event.stopPropagation()
                      onEdit(palette, event.currentTarget)
                    }}
                  >
                    <Icon name="edit" size={11} />
                  </IconButton>
                ) : null}
                {onDelete ? (
                  <IconButton
                    label={t('palette.deleteLabel')}
                    unstyled
                    className="flex h-5 w-5 items-center justify-center rounded-md border border-border bg-surface/95 text-fg-muted hover:bg-surface-hover hover:text-fg"
                    onClick={(event) => {
                      event.stopPropagation()
                      onDelete(palette)
                    }}
                  >
                    <Icon name="trash" size={11} />
                  </IconButton>
                ) : null}
              </div>
            ) : null}
          </div>
        )
      })}
    </div>
  )
}
