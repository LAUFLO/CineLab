import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { PoseCategoryEntry } from '@shared/pose-schema'
import {
  Button,
  DIALOG_PANEL,
  Dialog,
  IconButton,
  Input
} from '../../components/ui'
import { Icon } from '../../components/Icon'
import { useLibraryStore } from '../../stores/library'
import { useUIStore } from '../../stores/ui'

/** 分类数据源注入：缺省本地；团队宿主注入服务器分类实现（官方常量条目仍只读）。 */
export interface PoseCategoryDataSource {
  categories: PoseCategoryEntry[]
  loadCategories: () => void | Promise<void>
  saveCategory: (name: string) => Promise<boolean>
  renameCategory: (name: string, newName: string) => Promise<boolean>
  deleteCategory: (name: string) => Promise<void>
  error: string | null
}

interface PoseCategoryDialogProps {
  open: boolean
  onClose: () => void
  dataSource?: PoseCategoryDataSource
  /** 团队分类数据源；传入时弹窗内出现来源切换（本地分类/团队分类分别管理） */
  teamDataSource?: PoseCategoryDataSource
}

export function PoseCategoryDialog({
  open,
  onClose,
  dataSource,
  teamDataSource
}: PoseCategoryDialogProps) {
  const { t } = useTranslation('library')
  const localCategories = useLibraryStore((state) => state.poseCategories)
  const loadPoseCategories = useLibraryStore((state) => state.loadPoseCategories)
  const localSaveCategory = useLibraryStore((state) => state.savePoseCategory)
  const localRenameCategory = useLibraryStore(
    (state) => state.renamePoseCategory
  )
  const localDeleteCategory = useLibraryStore(
    (state) => state.deletePoseCategory
  )
  const localError = useLibraryStore((state) => state.error)
  const [source, setSource] = useState<'local' | 'team'>('local')
  const activeSource =
    source === 'team' && teamDataSource ? teamDataSource : dataSource
  const categories = activeSource?.categories ?? localCategories
  const savePoseCategory = activeSource?.saveCategory ?? localSaveCategory
  const renamePoseCategory = activeSource?.renameCategory ?? localRenameCategory
  const deletePoseCategory = activeSource?.deleteCategory ?? localDeleteCategory
  const error = activeSource ? activeSource.error : localError
  const requestConfirm = useUIStore((state) => state.requestConfirm)
  const [draft, setDraft] = useState('')
  const [editing, setEditing] = useState<PoseCategoryEntry | null>(null)

  useEffect(() => {
    if (!open) return
    setDraft('')
    setEditing(null)
    setSource('local')
  }, [open])

  useEffect(() => {
    if (!open) return
    if (activeSource) {
      void activeSource.loadCategories()
      return
    }
    void loadPoseCategories()
  }, [open, activeSource, loadPoseCategories])

  if (!open) return null

  const submit = async (): Promise<void> => {
    const name = draft.trim()
    if (!name) return
    const ok = editing
      ? await renamePoseCategory(editing.name, name)
      : await savePoseCategory(name)
    if (ok) {
      setDraft('')
      setEditing(null)
    }
  }

  const remove = (category: PoseCategoryEntry): void => {
    requestConfirm({
      title: t('pose.categoryDeleteTitle'),
      message: t('pose.categoryDeleteMessage', { name: category.name }),
      confirmLabel: t('common.delete'),
      danger: true,
      onConfirm: () => void deletePoseCategory(category.name)
    })
  }

  const official = categories.filter((item) => item.source === 'official')
  const user = categories.filter((item) => item.source === 'user')

  return (
    <Dialog mobilePresentation="framed"
      open
      onClose={onClose}
      bare
      ariaLabel={t('pose.categoryTitle')}
      overlayClassName="fixed inset-0 z-[1100] flex items-center justify-center bg-overlay"
      panelClassName={`w-[520px] max-w-[calc(100vw-24px)] max-h-[calc(100dvh-24px)] ${DIALOG_PANEL}`}
    >
      <div className="mb-1 text-sm text-fg">{t('pose.categoryTitle')}</div>
      <div className="mb-[14px] text-xs leading-[1.6] text-fg-subtle">
        {t('pose.categoryHint')}
      </div>
      {teamDataSource ? (
        <div className="mb-3 flex items-center gap-1">
          <Button
            size="sm"
            variant={source === 'local' ? 'primary' : 'secondary'}
            onClick={() => setSource('local')}
          >
            {t('window.sourceLocal')}
          </Button>
          <Button
            size="sm"
            variant={source === 'team' ? 'primary' : 'secondary'}
            onClick={() => setSource('team')}
          >
            {t('window.sourceTeam')}
          </Button>
        </div>
      ) : null}

      <div className="mb-2 text-xs text-fg-muted">{t('pose.officialCategories')}</div>
      <div className="mb-4 flex flex-wrap gap-1.5">
        {official.map((item) => (
          <span
            key={item.name}
            className="inline-flex h-6 items-center gap-1 rounded-full border border-border bg-surface px-2 text-xs text-fg"
          >
            {item.name}
            <span className="text-[9px] text-fg-subtle">
              {t('common.official')}
            </span>
          </span>
        ))}
      </div>

      <div className="mb-2 text-xs text-fg-muted">{t('pose.userCategories')}</div>
      <div className="mb-4 flex flex-wrap items-center gap-1.5">
        {user.length === 0 ? (
          <div className="rounded-full border border-dashed border-border px-3 py-1 text-xs text-fg-subtle">
            {t('pose.categoryEmpty')}
          </div>
        ) : (
          user.map((item) => (
            <div
              key={item.name}
              className="inline-flex h-7 items-center gap-0.5 rounded-full border border-border bg-surface pl-2.5 pr-0.5"
            >
              <span className="max-w-[160px] truncate text-xs text-fg">
                {item.name}
              </span>
              <IconButton
                label={t('pose.categoryRename')}
                size="xs"
                className="rounded-full"
                onClick={() => {
                  setEditing(item)
                  setDraft(item.name)
                }}
              >
                <Icon name="edit" size={11} />
              </IconButton>
              <IconButton
                label={t('pose.categoryDelete')}
                size="xs"
                className="rounded-full"
                onClick={() => remove(item)}
              >
                <Icon name="trash" size={11} />
              </IconButton>
            </div>
          ))
        )}
      </div>

      <div className="flex items-center gap-2">
        <Input
          size="sm"
          className="min-w-0 flex-1"
          value={draft}
          maxLength={30}
          placeholder={
            editing
              ? t('pose.categoryRenamePlaceholder')
              : t('pose.categoryAddPlaceholder')
          }
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') void submit()
          }}
        />
        {editing ? (
          <Button
            variant="ghost"
            size="sm"
            className="shrink-0 whitespace-nowrap"
            onClick={() => {
              setEditing(null)
              setDraft('')
            }}
          >
            {t('common.cancel')}
          </Button>
        ) : null}
        <Button
          variant="primary"
          size="sm"
          className="shrink-0 whitespace-nowrap"
          disabled={!draft.trim()}
          onClick={() => void submit()}
        >
          {editing ? t('common.save') : t('pose.categoryAdd')}
        </Button>
        <Button
          variant="secondary"
          size="sm"
          className="shrink-0 whitespace-nowrap"
          onClick={onClose}
        >
          {t('common.close')}
        </Button>
      </div>

      {error ? (
        <div className="mt-3 rounded-card border border-danger/40 px-3 py-2 text-xs text-danger">
          {error}
        </div>
      ) : null}
    </Dialog>
  )
}
