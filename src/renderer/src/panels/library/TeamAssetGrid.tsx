import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { LibraryFolderNode } from '@shared/library-schema'
import type { TeamAsset } from '@shared/team-schema'
import { Button, DIALOG_PANEL, Dialog, IconButton, Input, Popover } from '../../components/ui'
import { Icon } from '../../components/Icon'
import { useTeamStore } from '../../stores/team'
import { useUIStore } from '../../stores/ui'
import { isMobileWeb } from '../../lib/mobile-web'
import { FolderTree } from './FolderTree'
import { NameDialog } from './NameDialog'

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

function iconFor(asset: TeamAsset): 'image' | 'video' | 'audio' | 'text' | 'folder' {
  if (asset.kind === 'image') return 'image'
  if (asset.kind === 'video') return 'video'
  if (asset.kind === 'audio') return 'audio'
  if (asset.kind === 'text') return 'text'
  return 'folder'
}

const ADDABLE = new Set(['image', 'video', 'audio'])

function matchesCategoryPath(asset: TeamAsset, categoryPath: string): boolean {
  if (!categoryPath) return true
  const folder = asset.folder ?? ''
  return folder === categoryPath || folder.startsWith(`${categoryPath}/`)
}

interface MobileTeamAssetCardProps {
  asset: TeamAsset
  selected: boolean
  selectionMode: boolean
  thumbUrl?: string
  editable: boolean
  importing: boolean
  onToggleSelect: () => void
  onAddToCanvas: () => void
  onImportConfig: () => void
  onExport: () => void
  onMove: () => void
  onRename: () => void
  onEditTags: () => void
  onDelete: () => void
  onRestore: () => void
}

/** 移动端团队资产卡：4:3 缩略图 + 主操作 + 锚定「更多」菜单 */
function MobileTeamAssetCard({
  asset,
  selected,
  selectionMode,
  thumbUrl,
  editable,
  importing,
  onToggleSelect,
  onAddToCanvas,
  onImportConfig,
  onExport,
  onMove,
  onRename,
  onEditTags,
  onDelete,
  onRestore
}: MobileTeamAssetCardProps) {
  const { t } = useTranslation('library')
  const menuRef = useRef<HTMLButtonElement>(null)
  const [menuOpen, setMenuOpen] = useState(false)
  const addable = ADDABLE.has(asset.kind)
  const hasPrimary = !asset.deletedAt && (Boolean(asset.category) || addable)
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
          onClick={onToggleSelect}
          title={t('assets.select')}
          aria-label={t('assets.select')}
        >
          <span className="block aspect-[4/3] w-full p-1.5">
            <span className="relative block h-full w-full overflow-hidden rounded-md bg-canvas">
              {asset.kind === 'image' && thumbUrl ? (
                <img
                  className="block h-full w-full object-cover"
                  src={thumbUrl}
                  alt=""
                  loading="lazy"
                />
              ) : (
                <span className="flex h-full w-full flex-col items-center justify-center gap-1.5 text-[11px] text-fg-subtle">
                  <Icon name={iconFor(asset)} size={28} />
                  <span>
                    {asset.kind === 'video'
                      ? t('assets.video')
                      : asset.kind === 'audio'
                        ? t('assets.audio')
                        : asset.name.split('.').pop()?.toUpperCase() ?? ''}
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
              {asset.kind === 'image' && thumbUrl ? (
                <img
                  className="block h-full w-full object-cover"
                  src={thumbUrl}
                  alt={asset.name}
                  loading="lazy"
                />
              ) : (
                <span className="flex h-full w-full flex-col items-center justify-center gap-1.5 text-[11px] text-fg-subtle">
                  <Icon name={iconFor(asset)} size={28} />
                  <span>
                    {asset.kind === 'video'
                      ? t('assets.video')
                      : asset.kind === 'audio'
                        ? t('assets.audio')
                        : asset.name.split('.').pop()?.toUpperCase() ?? ''}
                  </span>
                </span>
              )}
            </span>
          </span>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col px-2.5 pb-2 pt-1.5">
        <div className="truncate text-xs font-medium text-fg" title={asset.name}>
          {asset.name.replace(/\.[^.]+$/, '')}
        </div>
        <div className="mt-0.5 flex items-center gap-1 overflow-hidden whitespace-nowrap text-[10.5px] text-fg-subtle">
          <span>{formatBytes(asset.size)}</span>
          {asset.category ? (
            <>
              <span>·</span>
              <span>{t(`window.teamConfig_${asset.category}`)}</span>
            </>
          ) : null}
          {asset.refCount ? (
            <>
              <span>·</span>
              <span>{t('window.teamRefs', { count: asset.refCount })}</span>
            </>
          ) : null}
          {asset.deletedAt ? (
            <>
              <span>·</span>
              <span>{t('window.teamDeletedView')}</span>
            </>
          ) : null}
        </div>
        {asset.deletedAt ? (
          <Button
            size="sm"
            variant="secondary"
            className="mt-2 w-full !justify-center whitespace-nowrap"
            onClick={onRestore}
          >
            {t('window.teamRestore')}
          </Button>
        ) : (
          <div
            className={`mt-2 flex items-center gap-1.5 ${
              hasPrimary ? '' : 'justify-end'
            }`}
          >
            {asset.category ? (
              <Button
                size="sm"
                variant="secondary"
                className="min-w-0 flex-1 !justify-center !px-1.5 whitespace-nowrap"
                disabled={importing}
                onClick={onImportConfig}
              >
                {importing
                  ? t('window.teamImporting')
                  : asset.category === 'project'
                    ? t('window.teamCreateProject')
                    : t('window.teamImport')}
              </Button>
            ) : addable ? (
              <Button
                size="sm"
                variant="secondary"
                className="min-w-0 flex-1 !justify-center !px-1.5 whitespace-nowrap"
                onClick={onAddToCanvas}
              >
                {t('window.teamAdd')}
              </Button>
            ) : null}
            <IconButton
              ref={menuRef}
              label={t('window.moreActions')}
              size="sm"
              onClick={() => setMenuOpen((open) => !open)}
            >
              <Icon name="more" size={15} />
            </IconButton>
          </div>
        )}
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
              onClick={run(onExport)}
            >
              <Icon name="download" size={13} />
              {t('assets.export')}
            </Button>
            {editable && !asset.deletedAt ? (
              <>
                <Button
                  variant="ghost"
                  size="sm"
                  className="w-full !justify-start gap-2"
                  onClick={run(onMove)}
                >
                  <Icon name="move" size={13} />
                  {t('assets.move')}
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  className="w-full !justify-start gap-2"
                  onClick={run(onRename)}
                >
                  <Icon name="edit" size={13} />
                  {t('common.rename')}
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  className="w-full !justify-start gap-2"
                  onClick={run(onEditTags)}
                >
                  <Icon name="pin" size={13} />
                  {t('assets.editTags')}
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  className="w-full !justify-start gap-2 !text-danger hover:!text-danger"
                  onClick={run(onDelete)}
                >
                  <Icon name="trash" size={13} />
                  {t('common.delete')}
                </Button>
              </>
            ) : null}
          </div>
        </Popover>
      ) : null}
    </div>
  )
}

/**
 * 团队普通资产网格：与本地 AssetGrid 同版式、同操作面
 *（加入画布/导入/导出/移动/重命名/标签/打开目录/删除 + 批量选择），
 * 仅数据源为服务器；不可编辑条目隐藏改动类按钮。
 */
export function TeamAssetGrid({
  query,
  categoryPath,
  tree,
  onAddToCanvas,
  onConfigImported
}: {
  query: string
  categoryPath: string
  tree: LibraryFolderNode[]
  onAddToCanvas: (asset: TeamAsset) => void
  onConfigImported?: () => void
}) {
  const { t } = useTranslation('library')
  const assets = useTeamStore((state) => state.libraryAssets)
  const loading = useTeamStore((state) => state.libraryLoading)
  const error = useTeamStore((state) => state.error)
  const user = useTeamStore((state) => state.user)
  const activeServerId = useTeamStore((state) => state.activeServerId)
  const fileUrls = useTeamStore((state) => state.fileUrls)
  const ensureFileUrls = useTeamStore((state) => state.ensureFileUrls)
  const loadLibrary = useTeamStore((state) => state.loadLibrary)
  const requestConfirm = useUIStore((state) => state.requestConfirm)
  const showToast = useUIStore((state) => state.showToast)
  const uploadLibrary = useTeamStore((state) => state.uploadLibrary)
  const deleteLibrary = useTeamStore((state) => state.deleteLibrary)
  const restoreLibrary = useTeamStore((state) => state.restoreLibrary)
  const updateLibraryAsset = useTeamStore(
    (state) => state.updateLibraryAsset
  )

  const [busy, setBusy] = useState(false)
  const [importing, setImporting] = useState('')
  const [showDeleted, setShowDeleted] = useState(false)
  const [selectionMode, setSelectionMode] = useState(false)
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [renaming, setRenaming] = useState<TeamAsset | null>(null)
  const [moveTargets, setMoveTargets] = useState<TeamAsset[]>([])
  const [moveFolder, setMoveFolder] = useState('')
  const [tagTarget, setTagTarget] = useState<TeamAsset | null>(null)
  const [tagDraft, setTagDraft] = useState('')
  const mobile = isMobileWeb()

  useEffect(() => {
    void loadLibrary()
  }, [loadLibrary])

  useEffect(() => {
    if (!activeServerId) return
    void ensureFileUrls(
      assets.filter((asset) => asset.kind === 'image').map((asset) => asset.id)
    )
  }, [activeServerId, assets, ensureFileUrls])

  // 切换已删除视图时重新拉取（含软删条目的全量在 store 中）
  useEffect(() => {
    void loadLibrary({ includeDeleted: showDeleted })
  }, [showDeleted, loadLibrary])

  const needle = query.trim().toLowerCase()
  const filtered = assets.filter(
    (asset) =>
      (showDeleted ? Boolean(asset.deletedAt) : !asset.deletedAt) &&
      matchesCategoryPath(asset, categoryPath) &&
      (!needle ||
        asset.name.toLowerCase().includes(needle) ||
        asset.tags.some((tag) => tag.toLowerCase().includes(needle)))
  )

  const canEdit = (asset: TeamAsset): boolean =>
    user?.role === 'admin' ||
    (asset.section !== 'official' && asset.ownerId === user?.id)

  const upload = async (): Promise<void> => {
    setBusy(true)
    const uploaded = await uploadLibrary(categoryPath || undefined)
    if (uploaded > 0) {
      showToast(t('window.teamUploaded', { count: uploaded }))
    }
    setBusy(false)
  }

  const importConfig = async (asset: TeamAsset): Promise<void> => {
    if (!activeServerId || importing) return
    setImporting(asset.id)
    try {
      const result = await window.api.team.importLibraryConfig(
        activeServerId,
        asset.id
      )
      const warnings = result.warnings?.length ?? 0
      showToast(
        warnings > 0
          ? t('window.teamImportedWarnings', {
              name: result.name,
              count: warnings
            })
          : t('window.teamImported', { name: result.name })
      )
      onConfigImported?.()
    } catch (importError) {
      showToast(
        String((importError as Error).message),
        'error'
      )
    } finally {
      setImporting('')
    }
  }

  const handleExport = async (asset: TeamAsset): Promise<void> => {
    if (!activeServerId) return
    try {
      const result = await window.api.team.exportLibraryAsset(
        activeServerId,
        asset.id
      )
      if (result.ok) {
        showToast(t('window.exported', { path: result.path ?? '' }))
      } else if (!result.canceled) {
        showToast(result.error ?? t('common.exportFailed'), 'error')
      }
    } catch (exportError) {
      showToast(String((exportError as Error).message), 'error')
    }
  }

  const handleReveal = async (asset: TeamAsset): Promise<void> => {
    if (!activeServerId) return
    try {
      const local = await window.api.team.downloadLibraryAsset(
        activeServerId,
        asset.id
      )
      await window.api.library.reveal(local.path)
    } catch (revealError) {
      showToast(String((revealError as Error).message), 'error')
    }
  }

  const handleRename = async (name: string): Promise<void> => {
    if (!renaming) return
    const ok = await updateLibraryAsset(renaming.id, { name })
    if (ok) setRenaming(null)
  }

  const handleConfirmMove = async (): Promise<void> => {
    if (moveTargets.length === 0 || !moveFolder) return
    for (const asset of moveTargets) {
      await updateLibraryAsset(asset.id, { folder: moveFolder })
    }
    const count = moveTargets.length
    setMoveTargets([])
    setMoveFolder('')
    setSelectedIds(new Set())
    showToast(t('window.moveToast', { count, folder: moveFolder }))
  }

  const handleSaveTags = async (): Promise<void> => {
    if (!tagTarget) return
    const tags = tagDraft
      .split(/[,，\s]+/)
      .map((tag) => tag.trim())
      .filter(Boolean)
    const ok = await updateLibraryAsset(tagTarget.id, { tags })
    if (!ok) return
    setTagTarget(null)
    setTagDraft('')
    showToast(
      tags.length > 0
        ? t('window.tagSaved', { count: tags.length })
        : t('window.tagCleared')
    )
  }

  const selectedAssets = useMemo(
    () => filtered.filter((asset) => selectedIds.has(asset.id)),
    [filtered, selectedIds]
  )

  const toggleSelect = (asset: TeamAsset): void => {
    setSelectedIds((current) => {
      const next = new Set(current)
      if (next.has(asset.id)) next.delete(asset.id)
      else next.add(asset.id)
      return next
    })
  }

  const handleBatchDelete = (): void => {
    if (selectedAssets.length === 0) return
    requestConfirm({
      title: t('window.batchDeleteTitle'),
      message: t('window.batchDeleteMessage', {
        count: selectedAssets.length
      }),
      confirmLabel: t('common.delete'),
      danger: true,
      onConfirm: async () => {
        await Promise.all(
          selectedAssets.map((asset) => deleteLibrary(asset.id))
        )
        setSelectedIds(new Set())
        setSelectionMode(false)
      }
    })
  }

  const iconButtonClass =
    '!h-6 !w-6 !rounded-md cursor-pointer hover:!bg-surface-hover hover:!text-fg'

  return (
    <div className="flex h-full flex-col">
      <div className="mb-3 flex items-center gap-2 max-[720px]:flex-wrap">
        <div className="text-[13px] font-medium text-fg">
          {t('window.teamAssets')}
        </div>
        <span className="text-[11px] text-fg-subtle">
          {t('window.teamAssetCount', { count: filtered.length })}
        </span>
        <div className="ml-auto flex items-center gap-1 max-[720px]:ml-0 max-[720px]:flex-wrap">
          <Button
            size="sm"
            variant={showDeleted ? 'primary' : 'secondary'}
            className="shrink-0 whitespace-nowrap"
            onClick={() => setShowDeleted((current) => !current)}
          >
            {t('window.teamDeletedView')}
          </Button>
          <Button
            size="sm"
            variant="secondary"
            className="shrink-0 whitespace-nowrap"
            onClick={() => {
              setSelectionMode((current) => !current)
              setSelectedIds(new Set())
            }}
          >
            {selectionMode ? t('window.selectExit') : t('window.select')}
          </Button>
          <Button
            size="sm"
            className="shrink-0 whitespace-nowrap"
            disabled={busy}
            onClick={() => void upload()}
          >
            {busy ? t('window.teamUploading') : t('window.teamUpload')}
          </Button>
        </div>
      </div>

      {selectionMode ? (
        <div className="mb-3 flex items-center gap-2 max-[720px]:flex-wrap">
          <Button
            variant="secondary"
            size="xs"
            className="shrink-0 whitespace-nowrap"
            onClick={() =>
              setSelectedIds(new Set(filtered.map((asset) => asset.id)))
            }
          >
            {t('window.selectAll')}
          </Button>
          <Button
            variant="secondary"
            size="xs"
            className="shrink-0 whitespace-nowrap"
            onClick={() => setSelectedIds(new Set())}
          >
            {t('window.clear')}
          </Button>
          <span className="ml-1 min-w-0 truncate text-[11px] text-fg-subtle">
            {t('window.selectedCount', { count: selectedAssets.length })}
          </span>
          <div className="ml-auto flex items-center gap-2 max-[720px]:ml-0 max-[720px]:flex-wrap">
            <Button
              variant="secondary"
              size="xs"
              className="shrink-0 whitespace-nowrap"
              disabled={selectedAssets.length === 0}
              onClick={() => {
                setMoveTargets(selectedAssets)
                setMoveFolder('')
              }}
            >
              {t('window.moveTo')}
            </Button>
            <Button
              variant="secondary"
              size="xs"
              className="shrink-0 whitespace-nowrap !px-3.5 !text-danger hover:!text-danger"
              disabled={selectedAssets.length === 0}
              onClick={handleBatchDelete}
            >
              {t('common.delete')}
            </Button>
            <Button
              variant="primary"
              size="xs"
              className="shrink-0 whitespace-nowrap"
              onClick={() => {
                setSelectionMode(false)
                setSelectedIds(new Set())
              }}
            >
              {t('window.done')}
            </Button>
          </div>
        </div>
      ) : null}

      {error ? (
        <div className="mb-2 rounded-card border border-danger/40 px-3 py-2 text-[11px] text-danger">
          {error}
        </div>
      ) : null}

      {loading ? (
        <div className="text-xs text-fg-subtle">{t('window.teamLoading')}</div>
      ) : filtered.length === 0 ? (
        <div className="rounded-card border border-border bg-surface px-3 py-4 text-xs text-fg-subtle">
          <div>{t('window.teamEmpty')}</div>
          <div className="mt-1 text-[11px]">{t('window.teamOfficialHint')}</div>
        </div>
      ) : (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(148px,1fr))] gap-3 max-[720px]:grid-cols-2 max-[720px]:gap-2.5">
          {filtered.map((asset) => {
            const editable = canEdit(asset)
            const selected = selectedIds.has(asset.id)
            const thumbUrl = fileUrls[asset.id]
            if (mobile) {
              return (
                <MobileTeamAssetCard
                  key={asset.id}
                  asset={asset}
                  selected={selected}
                  selectionMode={selectionMode}
                  thumbUrl={thumbUrl}
                  editable={editable}
                  importing={importing === asset.id}
                  onToggleSelect={() => toggleSelect(asset)}
                  onAddToCanvas={() => onAddToCanvas(asset)}
                  onImportConfig={() => void importConfig(asset)}
                  onExport={() => void handleExport(asset)}
                  onMove={() => {
                    setMoveTargets([asset])
                    setMoveFolder('')
                  }}
                  onRename={() => setRenaming(asset)}
                  onEditTags={() => {
                    setTagTarget(asset)
                    setTagDraft(asset.tags.join(', '))
                  }}
                  onDelete={() =>
                    requestConfirm({
                      title: t('window.deleteAssetTitle'),
                      message: t('window.deleteAssetMessage', {
                        name: asset.name
                      }),
                      confirmLabel: t('common.delete'),
                      danger: true,
                      onConfirm: () => void deleteLibrary(asset.id)
                    })
                  }
                  onRestore={() => void restoreLibrary(asset.id)}
                />
              )
            }
            return (
              <div
                key={asset.id}
                className={`group relative flex flex-col overflow-hidden rounded-card border bg-surface-raised [content-visibility:auto] hover:border-border-strong ${
                  selected
                    ? '!border-border-selected shadow-[0_0_0_1px_var(--border-selected)]'
                    : 'border-border'
                }`}
              >
                {selectionMode ? (
                  <span
                    className={`absolute left-2 top-2 z-[2] flex h-5 w-5 items-center justify-center rounded-full border text-xs text-accent-text ${
                      selected
                        ? 'border-accent bg-accent'
                        : 'border-border-strong bg-surface'
                    }`}
                  >
                    {selected ? '✓' : ''}
                  </span>
                ) : null}
                <Button
                  type="button"
                  variant="ghost"
                  size="none"
                  className="aspect-square w-full cursor-pointer overflow-hidden bg-canvas p-0 hover:!bg-canvas"
                  onClick={() =>
                    selectionMode
                      ? toggleSelect(asset)
                      : asset.category
                        ? void importConfig(asset)
                        : ADDABLE.has(asset.kind)
                          ? onAddToCanvas(asset)
                          : undefined
                  }
                  title={
                    selectionMode
                      ? t('assets.select')
                      : t('assets.addToCanvas')
                  }
                >
                  {asset.kind === 'image' && thumbUrl ? (
                    <img
                      className="block h-full w-full object-cover"
                      src={thumbUrl}
                      alt=""
                      loading="lazy"
                    />
                  ) : (
                    <span className="flex flex-col items-center gap-1.5 text-[11px] text-fg-subtle">
                      <Icon name={iconFor(asset)} size={30} />
                      <span>
                        {asset.kind === 'video'
                          ? t('assets.video')
                          : asset.kind === 'audio'
                            ? t('assets.audio')
                            : asset.name
                              .split('.')
                              .pop()
                              ?.toUpperCase() ?? ''}
                      </span>
                    </span>
                  )}
                </Button>

                <div className="px-2.5 py-2">
                  <div
                    className="truncate text-xs text-fg"
                    title={asset.name}
                  >
                    {asset.name.replace(/\.[^.]+$/, '')}
                  </div>
                  <div className="mt-[3px] flex items-center gap-1 text-[10.5px] text-fg-subtle">
                    <span>{formatBytes(asset.size)}</span>
                    {asset.category ? (
                      <>
                        <span>·</span>
                        <span>{t(`window.teamConfig_${asset.category}`)}</span>
                      </>
                    ) : null}
                    {asset.refCount ? (
                      <>
                        <span>·</span>
                        <span>
                          {t('window.teamRefs', { count: asset.refCount })}
                        </span>
                      </>
                    ) : null}
                    {asset.deletedAt ? (
                      <>
                        <span>·</span>
                        <span>{t('window.teamDeletedView')}</span>
                      </>
                    ) : null}
                  </div>
                  {asset.tags.length > 0 ? (
                    <div className="mt-1 flex flex-wrap gap-1">
                      {asset.tags.slice(0, 3).map((tag) => (
                        <span
                          key={tag}
                          className="rounded-full bg-surface-hover px-1.5 py-px text-[10px] text-fg-subtle"
                        >
                          {tag}
                        </span>
                      ))}
                    </div>
                  ) : null}
                  {asset.deletedAt ? (
                    <div className="mt-1.5 flex flex-wrap items-center gap-1">
                      <Button
                        size="sm"
                        variant="secondary"
                        className="!px-1.5"
                        onClick={() => void restoreLibrary(asset.id)}
                      >
                        {t('window.teamRestore')}
                      </Button>
                    </div>
                  ) : !selectionMode ? (
                    <div className="mt-1.5 flex flex-wrap items-center gap-1">
                      {asset.category ? (
                        <Button
                          size="sm"
                          variant="secondary"
                          className="!px-1.5"
                          disabled={importing === asset.id}
                          onClick={() => void importConfig(asset)}
                        >
                          {importing === asset.id
                            ? t('window.teamImporting')
                            : asset.category === 'project'
                              ? t('window.teamCreateProject')
                              : t('window.teamImport')}
                        </Button>
                      ) : null}
                      {ADDABLE.has(asset.kind) ? (
                        <Button
                          size="sm"
                          variant="secondary"
                          className="!px-1.5"
                          onClick={() => onAddToCanvas(asset)}
                        >
                          {t('window.teamAdd')}
                        </Button>
                      ) : null}
                      <IconButton
                        label={t('assets.export')}
                        size="xs"
                        className={iconButtonClass}
                        onClick={() => void handleExport(asset)}
                      >
                        <Icon name="download" size={13} />
                      </IconButton>
                      {editable ? (
                        <>
                          <IconButton
                            label={t('assets.move')}
                            size="xs"
                            className={iconButtonClass}
                            onClick={() => {
                              setMoveTargets([asset])
                              setMoveFolder('')
                            }}
                          >
                            <Icon name="move" size={13} />
                          </IconButton>
                          <IconButton
                            label={t('common.rename')}
                            size="xs"
                            className={iconButtonClass}
                            onClick={() => setRenaming(asset)}
                          >
                            <Icon name="edit" size={13} />
                          </IconButton>
                          <IconButton
                            label={t('assets.editTags')}
                            size="xs"
                            className={iconButtonClass}
                            onClick={() => {
                              setTagTarget(asset)
                              setTagDraft(asset.tags.join(', '))
                            }}
                          >
                            <Icon name="pin" size={13} />
                          </IconButton>
                        </>
                      ) : null}
                      <IconButton
                        label={t('assets.reveal')}
                        size="xs"
                        className={iconButtonClass}
                        onClick={() => void handleReveal(asset)}
                      >
                        <Icon name="folder" size={13} />
                      </IconButton>
                      {editable ? (
                        <IconButton
                          label={t('common.delete')}
                          size="xs"
                          className="!h-6 !w-6 !rounded-md cursor-pointer hover:!bg-surface-hover hover:!text-danger"
                          onClick={() =>
                            requestConfirm({
                              title: t('window.deleteAssetTitle'),
                              message: t('window.deleteAssetMessage', {
                                name: asset.name
                              }),
                              confirmLabel: t('common.delete'),
                              danger: true,
                              onConfirm: () => void deleteLibrary(asset.id)
                            })
                          }
                        >
                          <Icon name="trash" size={13} />
                        </IconButton>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              </div>
            )
          })}
        </div>
      )}

      {renaming ? (
        <NameDialog
          title={t('window.renameAsset')}
          label={t('window.nameLabel')}
          initial={renaming.name}
          confirmLabel={t('common.save')}
          onCancel={() => setRenaming(null)}
          onConfirm={(value) => void handleRename(value)}
        />
      ) : null}

      {moveTargets.length > 0 ? (
        <Dialog
          open
          onClose={() => setMoveTargets([])}
          bare
          ariaLabel={t('window.moveTitle')}
          mobilePresentation="framed"
          overlayClassName="fixed inset-0 flex items-center justify-center bg-overlay"
          panelClassName={`w-[420px] max-w-[calc(100vw-24px)] max-h-[calc(100dvh-24px)] ${DIALOG_PANEL}`}
        >
          <div className="mb-[14px] text-sm text-fg">
            {moveTargets.length === 1
              ? t('window.moveOne', { name: moveTargets[0].name })
              : t('window.moveAssets', { count: moveTargets.length })}
          </div>
          <div className="mt-3 max-h-[340px] overflow-y-auto rounded-card border border-border bg-surface-raised p-1.5">
            <FolderTree
              tree={tree}
              current={moveFolder}
              onSelect={(path) => setMoveFolder(path)}
              readOnly
            />
          </div>
          <div className="mt-4 flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setMoveTargets([])}>
              {t('common.cancel')}
            </Button>
            <Button
              variant="primary"
              onClick={() => void handleConfirmMove()}
              disabled={!moveFolder}
            >
              {t('window.moveConfirm')}
            </Button>
          </div>
        </Dialog>
      ) : null}

      {tagTarget ? (
        <Dialog
          open
          onClose={() => setTagTarget(null)}
          bare
          ariaLabel={t('window.tagDialogTitle', { name: tagTarget.name })}
          overlayClassName="fixed inset-0 flex items-center justify-center bg-overlay"
          panelClassName={`w-[420px] max-w-[calc(100vw-24px)] max-h-[calc(100dvh-24px)] ${DIALOG_PANEL}`}
        >
          <div className="mb-[14px] text-sm text-fg">
            {t('window.tagDialogTitle', { name: tagTarget.name })}
          </div>
          <Input
            className="!mt-[14px] !h-[38px] !rounded-card !border-border-strong !bg-surface-hover !px-2.5 !text-[13px] focus:!border-border-selected"
            value={tagDraft}
            placeholder={t('window.tagPlaceholder')}
            autoFocus
            onChange={(event) => setTagDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') void handleSaveTags()
            }}
          />
          <div className="mt-2 text-[11px] leading-[1.6] text-fg-subtle">
            {t('window.tagHint')}
          </div>
          <div className="mt-4 flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setTagTarget(null)}>
              {t('common.cancel')}
            </Button>
            <Button variant="primary" onClick={() => void handleSaveTags()}>
              {t('window.tagsSave')}
            </Button>
          </div>
        </Dialog>
      ) : null}
    </div>
  )
}
