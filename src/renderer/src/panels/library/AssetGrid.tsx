import { useRef, useState } from 'react'
import type { LibraryAsset } from '@shared/library-schema'
import { useTranslation } from 'react-i18next'
import { Icon } from '../../components/Icon'
import { IconButton, Button, Popover } from '../../components/ui'
import { assetUrl } from '../../lib/asset-url'
import { isMobileWeb } from '../../lib/mobile-web'
import { isReduceMotion } from '../../canvas/node-motion'

interface AssetGridProps {
  assets: LibraryAsset[]
  query: string
  selectionMode: boolean
  selectedPaths: Set<string>
  onToggleSelect: (asset: LibraryAsset) => void
  onAddToCanvas: (asset: LibraryAsset) => void
  onExport: (asset: LibraryAsset) => void
  onMove: (asset: LibraryAsset) => void
  onRename: (asset: LibraryAsset) => void
  onEditTags: (asset: LibraryAsset) => void
  onDelete: (asset: LibraryAsset) => void
  onReveal: (asset: LibraryAsset) => void
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

function assetIconName(asset: LibraryAsset): 'image' | 'video' | 'audio' {
  if (asset.kind === 'video') return 'video'
  if (asset.kind === 'audio') return 'audio'
  return 'image'
}

interface MobileAssetCardProps {
  asset: LibraryAsset
  selected: boolean
  selectionMode: boolean
  onToggleSelect: (asset: LibraryAsset) => void
  onAddToCanvas: (asset: LibraryAsset) => void
  onExport: (asset: LibraryAsset) => void
  onMove: (asset: LibraryAsset) => void
  onRename: (asset: LibraryAsset) => void
  onEditTags: (asset: LibraryAsset) => void
  onDelete: (asset: LibraryAsset) => void
}

/** 移动端资产卡：4:3 内嵌圆角缩略图 + 主操作 + 锚定「更多」菜单 */
function MobileAssetCard({
  asset,
  selected,
  selectionMode,
  onToggleSelect,
  onAddToCanvas,
  onExport,
  onMove,
  onRename,
  onEditTags,
  onDelete
}: MobileAssetCardProps) {
  const { t } = useTranslation('library')
  const menuRef = useRef<HTMLButtonElement>(null)
  const [menuOpen, setMenuOpen] = useState(false)
  const tags = asset.tags ?? []
  const coverUrl = asset.thumbnail
    ? assetUrl(asset.thumbnail, 'global')
    : asset.kind === 'image'
      ? assetUrl(asset.path, 'global')
      : null
  const run = (action: () => void) => () => {
    setMenuOpen(false)
    action()
  }

  return (
    <div
      className={`flex min-w-0 flex-col overflow-hidden rounded-card border bg-surface-raised ${
        selected
          ? '!border-border-selected shadow-[0_0_0_1px_var(--border-selected)]'
          : 'border-border'
      }`}
    >
      {selectionMode ? (
        <Button
          type="button"
          variant="ghost"
          size="none"
          className="relative block w-full cursor-pointer overflow-hidden !rounded-none bg-canvas p-0 hover:!bg-canvas"
          onClick={() => onToggleSelect(asset)}
          title={t('assets.select')}
          aria-label={t('assets.select')}
        >
          <span className="block aspect-[4/3] w-full p-1.5">
            <span className="relative block h-full w-full overflow-hidden rounded-md bg-canvas">
              {coverUrl ? (
                <img
                  className="block h-full w-full object-cover"
                  src={coverUrl}
                  alt=""
                  loading="lazy"
                  decoding="async"
                />
              ) : (
                <span className="flex h-full w-full flex-col items-center justify-center gap-1.5 text-[11px] text-fg-subtle">
                  <Icon name={assetIconName(asset)} size={28} />
                  <span>
                    {asset.kind === 'video'
                      ? t('assets.video')
                      : asset.kind === 'audio'
                        ? t('assets.audio')
                        : ''}
                  </span>
                </span>
              )}
            </span>
          </span>
          <span
            className={`absolute left-2 top-2 flex h-5 w-5 items-center justify-center rounded-full border text-xs text-accent-text ${
              selected
                ? 'border-accent bg-accent'
                : 'border-border-strong bg-surface'
            }`}
          >
            {selected ? '✓' : ''}
          </span>
        </Button>
      ) : (
        <div className="relative block w-full overflow-hidden bg-canvas">
          <span className="block aspect-[4/3] w-full p-1.5">
            <span className="relative block h-full w-full overflow-hidden rounded-md bg-canvas">
              {coverUrl ? (
                <img
                  className="block h-full w-full object-cover"
                  src={coverUrl}
                  alt={asset.name}
                  loading="lazy"
                  decoding="async"
                />
              ) : (
                <span className="flex h-full w-full flex-col items-center justify-center gap-1.5 text-[11px] text-fg-subtle">
                  <Icon name={assetIconName(asset)} size={28} />
                  <span>
                    {asset.kind === 'video'
                      ? t('assets.video')
                      : asset.kind === 'audio'
                        ? t('assets.audio')
                        : ''}
                  </span>
                </span>
              )}
            </span>
          </span>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col px-2.5 pb-2 pt-1.5">
        <div
          className="truncate text-xs font-medium text-fg"
          title={asset.fileName}
        >
          {asset.name}
        </div>
        <div className="mt-0.5 truncate text-[10.5px] text-fg-subtle">
          {formatSize(asset.size)}
          {tags.length > 0 ? ` · ${tags.slice(0, 2).join(' · ')}` : ''}
        </div>
        {!selectionMode ? (
          <div className="mt-2 flex items-center gap-1.5">
            <Button
              size="sm"
              variant="secondary"
              className="min-w-0 flex-1 !justify-center !px-1.5 whitespace-nowrap"
              onClick={() => onAddToCanvas(asset)}
            >
              {t('assets.addToCanvas')}
            </Button>
            <IconButton
              ref={menuRef}
              label={t('window.moreActions')}
              size="sm"
              onClick={() => setMenuOpen((open) => !open)}
            >
              <Icon name="more" size={15} />
            </IconButton>
          </div>
        ) : null}
      </div>

      {menuOpen ? (
        <Popover
          open={menuOpen}
          onClose={() => setMenuOpen(false)}
          anchorRef={menuRef}
          align="end"
          width={176}
          className="!p-1"
          ariaLabel={t('window.moreActions')}
        >
          <div className="flex flex-col gap-0.5">
            <Button
              variant="ghost"
              size="sm"
              className="w-full !justify-start gap-2"
              onClick={run(() => onExport(asset))}
            >
              <Icon name="download" size={13} />
              {t('assets.export')}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className="w-full !justify-start gap-2"
              onClick={run(() => onMove(asset))}
            >
              <Icon name="move" size={13} />
              {t('assets.move')}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className="w-full !justify-start gap-2"
              onClick={run(() => onRename(asset))}
            >
              <Icon name="edit" size={13} />
              {t('common.rename')}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className="w-full !justify-start gap-2"
              onClick={run(() => onEditTags(asset))}
            >
              <Icon name="pin" size={13} />
              {t('assets.editTags')}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className="w-full !justify-start gap-2 !text-danger hover:!text-danger"
              onClick={run(() => onDelete(asset))}
            >
              <Icon name="trash" size={13} />
              {t('common.delete')}
            </Button>
          </div>
        </Popover>
      ) : null}
    </div>
  )
}

export function AssetGrid({
  assets,
  query,
  selectionMode,
  selectedPaths,
  onToggleSelect,
  onAddToCanvas,
  onExport,
  onMove,
  onRename,
  onEditTags,
  onDelete,
  onReveal
}: AssetGridProps) {
  const { t } = useTranslation('library')
  const mobile = isMobileWeb()
  const keyword = query.trim().toLowerCase()
  const filtered = keyword
    ? assets.filter(
        (asset) =>
          asset.name.toLowerCase().includes(keyword) ||
          (asset.tags ?? []).some((tag) => tag.toLowerCase().includes(keyword))
      )
    : assets

  if (filtered.length === 0) {
    return (
      <div className="col-span-full flex flex-col items-center gap-1.5 px-3 pb-[18px] pt-[30px] text-center text-fg-subtle">
        <Icon name="image" size={30} className="mb-0.5 opacity-[0.65]" />
        <div className="text-[13px] text-fg-muted">
          {keyword ? t('assets.emptyTitleSearch') : t('assets.emptyTitle')}
        </div>
        <div className="max-w-[236px] text-xs leading-[1.7]">
          {keyword ? t('assets.emptyHintSearch') : t('assets.emptyHint')}
        </div>
      </div>
    )
  }

  if (mobile) {
    return (
      <div className="grid grid-cols-2 gap-2.5">
        {filtered.map((asset) => (
          <MobileAssetCard
            key={asset.path}
            asset={asset}
            selected={selectedPaths.has(asset.path)}
            selectionMode={selectionMode}
            onToggleSelect={onToggleSelect}
            onAddToCanvas={onAddToCanvas}
            onExport={onExport}
            onMove={onMove}
            onRename={onRename}
            onEditTags={onEditTags}
            onDelete={onDelete}
          />
        ))}
      </div>
    )
  }

  return (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(148px,1fr))] gap-3 max-[720px]:grid-cols-2 max-[720px]:gap-2.5">
      {filtered.map((asset, index) => (
        <div
          key={asset.path}
          style={
            index < 12 && !isReduceMotion()
              ? { animationDelay: `${index * 30}ms` }
              : undefined
          }
          className={`group relative flex flex-col overflow-hidden rounded-card border bg-surface-raised p-[5px] pb-[7px] shadow-[var(--ctl-card-shadow)] transition-[border-color,box-shadow] duration-150 [contain-intrinsic-size:auto_240px] [content-visibility:auto] hover:border-[var(--ctl-secondary-border-hover)] hover:shadow-[var(--ctl-card-shadow-hover)] ${
            selectedPaths.has(asset.path)
              ? '!border-[var(--ctl-selected-border)] shadow-[0_0_0_1px_var(--ctl-selected-border)]'
              : 'border-border'
          }${index < 12 && !isReduceMotion() ? ' animate-[list-item-in_220ms_ease-out] [animation-fill-mode:backwards]' : ''}`}
        >
          {selectionMode ? (
            <span
              className={`absolute left-2 top-2 z-[2] flex h-5 w-5 items-center justify-center rounded-full border text-xs text-accent-text ${
                selectedPaths.has(asset.path)
                  ? 'border-accent bg-accent'
                  : 'border-border-strong bg-surface'
              }`}
            >
              {selectedPaths.has(asset.path) ? '✓' : ''}
            </span>
          ) : null}
          <Button
            type="button"
            variant="ghost"
            size="none"
            className="aspect-[4/3] w-full cursor-pointer overflow-hidden rounded-md bg-surface-hover p-0 hover:!bg-surface-hover"
            onClick={() =>
              selectionMode ? onToggleSelect(asset) : onAddToCanvas(asset)
            }
            title={selectionMode ? t('assets.select') : t('assets.addToCanvas')}
          >
            {asset.thumbnail ? (
              <img
                className="block h-full w-full object-cover"
                src={assetUrl(asset.thumbnail, 'global')}
                alt=""
                loading="lazy"
                decoding="async"
              />
            ) : asset.kind === 'image' ? (
              <img
                className="block h-full w-full object-cover"
                src={assetUrl(asset.path, 'global')}
                alt=""
                loading="lazy"
                decoding="async"
              />
            ) : (
              <span className="flex flex-col items-center gap-1.5 text-[11px] text-fg-subtle">
                <Icon
                  name={
                    asset.kind === 'video'
                      ? 'video'
                      : asset.kind === 'audio'
                        ? 'audio'
                        : 'image'
                  }
                  size={30}
                />
                <span>
                  {asset.kind === 'video' ? t('assets.video') : t('assets.audio')}
                </span>
              </span>
            )}
          </Button>

          <div className="px-1.5 pb-0.5 pt-2">
            <div
              className="truncate text-[12.5px] font-medium text-fg"
              title={asset.fileName}
            >
              {asset.name}
            </div>
            <div className="mt-[3px] text-[10.5px] text-fg-subtle">
              {formatSize(asset.size)}
            </div>
            {(asset.tags ?? []).length > 0 ? (
              <div className="mt-1 flex flex-wrap gap-1">
                {(asset.tags ?? []).slice(0, 3).map((tag) => (
                  <span
                    key={tag}
                    className="rounded-md bg-[var(--ctl-ghost-hover)] px-1.5 py-0.5 text-[10px] text-fg-muted"
                  >
                    {tag}
                  </span>
                ))}
              </div>
            ) : null}
            {!selectionMode ? (
              <div className="cm-mobile-asset-actions mt-2 flex flex-col gap-1.5">
                <Button
                  size="sm"
                  variant="secondary"
                  className="w-full text-xs"
                  onClick={() => onAddToCanvas(asset)}
                >
                  <Icon name="plus" size={13} />
                  {t('assets.addToCanvas')}
                </Button>
                <div className="flex items-center gap-px rounded-md bg-[color-mix(in_srgb,var(--surface-hover)_82%,transparent)] p-0.5">
                  <IconButton
                    label={t('assets.export')}
                    size="sm"
                    className="!w-auto min-w-0 flex-1"
                    onClick={() => onExport(asset)}
                  >
                    <Icon name="download" size={13} />
                  </IconButton>
                  <IconButton
                    label={t('assets.move')}
                    size="sm"
                    className="!w-auto min-w-0 flex-1"
                    onClick={() => onMove(asset)}
                  >
                    <Icon name="move" size={13} />
                  </IconButton>
                  <IconButton
                    label={t('common.rename')}
                    size="sm"
                    className="!w-auto min-w-0 flex-1"
                    onClick={() => onRename(asset)}
                  >
                    <Icon name="edit" size={13} />
                  </IconButton>
                  <IconButton
                    label={t('assets.editTags')}
                    size="sm"
                    className="!w-auto min-w-0 flex-1"
                    onClick={() => onEditTags(asset)}
                  >
                    <Icon name="pin" size={13} />
                  </IconButton>
                  <IconButton
                    label={t('assets.reveal')}
                    size="sm"
                    className="cm-desktop-only !w-auto min-w-0 flex-1"
                    onClick={() => onReveal(asset)}
                  >
                    <Icon name="folder" size={13} />
                  </IconButton>
                  <IconButton
                    label={t('common.delete')}
                    size="sm"
                    className="!w-auto min-w-0 flex-1 hover:!text-danger"
                    onClick={() => onDelete(asset)}
                  >
                    <Icon name="trash" size={13} />
                  </IconButton>
                </div>
              </div>
            ) : null}
          </div>
        </div>
      ))}
    </div>
  )
}
