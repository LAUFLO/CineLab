import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent,
  type RefObject
} from 'react'
import { useTranslation } from 'react-i18next'
import {
  type PoseAngle,
  type PoseGroup,
  type PoseView
} from '@shared/pose-schema'
import { Button, IconButton, Input, Popover } from '../components/ui'
import { Icon } from '../components/Icon'
import { poseCoverUrl } from '../lib/pose-url'
import { useLibraryStore } from '../stores/library'
import { useUIStore } from '../stores/ui'
import { PoseCategoryDialog } from '../panels/library/PoseCategoryDialog'
import { PoseForm } from './PoseForm'

interface PoseLibraryDialogProps {
  open: boolean
  anchorRef: RefObject<HTMLElement | null>
  avoidRef?: RefObject<HTMLElement | null>
  selectedIds?: string[]
  onClose: () => void
  onSelect: (group: PoseGroup, view: PoseView) => void
}

export function PoseLibraryDialog({
  open,
  anchorRef,
  avoidRef,
  selectedIds,
  onClose,
  onSelect
}: PoseLibraryDialogProps) {
  const { t } = useTranslation('library')
  const poses = useLibraryStore((state) => state.poses)
  const loadPoses = useLibraryStore((state) => state.loadPoses)
  const poseCategories = useLibraryStore((state) => state.poseCategories)
  const loadPoseCategories = useLibraryStore((state) => state.loadPoseCategories)
  const deletePose = useLibraryStore((state) => state.deletePose)
  const error = useLibraryStore((state) => state.error)
  const requestConfirm = useUIStore((state) => state.requestConfirm)

  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('全部')
  const [activeAngles, setActiveAngles] = useState<Record<string, PoseAngle>>({})
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<PoseGroup | null>(null)
  const [categoryDialogOpen, setCategoryDialogOpen] = useState(false)
  const selectedKey = (selectedIds ?? []).join('\n')
  const wasOpen = useRef(false)

  useEffect(() => {
    if (!open) {
      wasOpen.current = false
      return
    }
    if (wasOpen.current) return
    wasOpen.current = true
    setFormOpen(false)
    setEditing(null)
    setCategoryDialogOpen(false)
    setSelected(new Set(selectedKey ? selectedKey.split('\n') : []))
    void loadPoses()
    void loadPoseCategories()
  }, [open, loadPoses, loadPoseCategories, selectedKey])

  useEffect(() => {
    if (category === '全部') return
    if (!poseCategories.some((item) => item.name === category)) {
      setCategory('全部')
    }
  }, [poseCategories, category])

  const activeView = (group: PoseGroup): PoseView => {
    const angle = activeAngles[group.id]
    return (
      group.views.find((view) => view.angle === angle) ??
      group.views.find((view) => view.angle === '正面') ??
      group.views[0]
    )
  }

  const filtered = useMemo(() => {
    const keyword = query.trim().toLowerCase()
    return poses.filter((group) => {
      if (category !== '全部' && group.category !== category) return false
      if (!keyword) return true
      if (group.name.toLowerCase().includes(keyword)) return true
      if (group.nameEn.toLowerCase().includes(keyword)) return true
      if (group.category.toLowerCase().includes(keyword)) return true
      return group.views.some((view) => view.angle.includes(keyword))
    })
  }, [poses, category, query])

  const startCreate = (): void => {
    setEditing(null)
    setFormOpen(true)
  }

  const startEdit = (group: PoseGroup): void => {
    setEditing(group)
    setFormOpen(true)
  }

  const remove = (group: PoseGroup): void => {
    requestConfirm({
      title: t('pose.deleteTitle'),
      message: t('pose.deleteMessage', { name: group.name }),
      confirmLabel: t('common.delete'),
      danger: true,
      onConfirm: () => void deletePose(group.id)
    })
  }

  const choose = (group: PoseGroup, view: PoseView): void => {
    onSelect(group, view)
    setSelected((current) => new Set(current).add(view.id))
    onClose()
  }

  const selectAngle = (
    event: MouseEvent<HTMLButtonElement>,
    group: PoseGroup,
    view: PoseView
  ): void => {
    event.stopPropagation()
    setActiveAngles((current) => ({ ...current, [group.id]: view.angle }))
  }

  return (
    <>
      <Popover
        open={open}
      onClose={onClose}
      anchorRef={anchorRef}
      avoidRef={avoidRef}
      placement="top"
      align="center"
      width={620}
      height={480}
      maxHeight={520}
      gap={14}
      follow
      bare
      ariaLabel={t('pose.title')}
      className="overflow-hidden"
    >
      <div className="flex h-full flex-col">
        {formOpen ? (
          <PoseForm
            initial={editing}
            onCancel={() => {
              setFormOpen(false)
              setEditing(null)
            }}
            onSaved={() => {
              setFormOpen(false)
              setEditing(null)
            }}
          />
        ) : (
          <>
            <div className="flex shrink-0 items-center gap-2 px-3 py-2">
              <div className="shrink-0 whitespace-nowrap text-sm font-medium text-fg">
                {t('pose.title')}
              </div>
              <div className="flex-1" />
              <div className="w-[180px] shrink-0">
                <Input
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder={t('pose.searchPlaceholder')}
                  className="!h-7"
                  aria-label={t('pose.search')}
                />
              </div>
              <Button
                size="sm"
                variant="secondary"
                className="shrink-0 whitespace-nowrap"
                onClick={startCreate}
              >
                <Icon name="plus" size={12} />
                {t('pose.create')}
              </Button>
              <IconButton
                label={t('common.close')}
                size="sm"
                className="shrink-0"
                onClick={onClose}
              >
                <Icon name="close" size={15} />
              </IconButton>
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-1.5 px-3 pb-1 pt-0.5">
              <Button
                size="xs"
                variant={category === '全部' ? 'primary' : 'ghost'}
                onClick={() => setCategory('全部')}
              >
                {t('common.all')}
              </Button>
              {poseCategories.map((item) => (
                <Button
                  key={item.name}
                  size="xs"
                  variant={category === item.name ? 'primary' : 'ghost'}
                  onClick={() => setCategory(item.name)}
                >
                  {item.name}
                </Button>
              ))}
              <Button
                size="xs"
                variant="ghost"
                className="ml-auto shrink-0"
                onClick={() => setCategoryDialogOpen(true)}
              >
                <Icon name="settings" size={12} />
                {t('pose.categoryManage')}
              </Button>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto p-3">
              {filtered.length === 0 ? (
                <div className="flex h-full items-center justify-center text-sm text-fg-muted">
                  {poses.length === 0 ? t('pose.loading') : t('pose.empty')}
                </div>
              ) : (
                <div className="grid grid-cols-5 gap-2.5">
                  {filtered.map((group) => {
                    const view = activeView(group)
                    const isSelected = selected.has(view.id)
                    return (
                      <div
                        key={group.id}
                        className="group relative rounded-card border border-border bg-surface p-1.5 transition-colors hover:border-border-strong"
                      >
                        <Button
                          unstyled
                          onClick={() => choose(group, view)}
                          className="block w-full text-left"
                          title={`${group.name} · ${view.angle}`}
                        >
                          <div className="relative overflow-hidden rounded-md bg-white">
                            <img
                              src={poseCoverUrl(group, view)}
                              alt={group.name}
                              className="aspect-[3/4] w-full object-contain transition-opacity hover:opacity-90"
                              loading="lazy"
                            />
                            <span className="absolute left-0.5 top-0.5 rounded-full bg-surface/85 px-1 py-px text-[8px] text-fg-muted">
                              {group.source === 'official'
                                ? t('common.official')
                                : t('common.custom')}
                            </span>
                            {isSelected ? (
                              <span className="absolute right-0.5 top-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-pose text-media-text">
                                <Icon name="check" size={9} />
                              </span>
                            ) : null}
                          </div>
                          <div className="px-0.5 pt-1">
                            <span className="block truncate text-center text-[10px] text-fg">
                              {group.name}
                            </span>
                            <span className="block truncate text-center text-[9px] text-fg-subtle">
                              {group.category} · {view.angle}
                            </span>
                          </div>
                        </Button>

                        <div className="mt-1.5 flex justify-center gap-1.5 px-1.5 pb-0.5">
                          {group.views.map((item) => (
                            <Button
                              key={item.id}
                              type="button"
                              variant="ghost"
                              size="none"
                              className={`h-2 w-2 rounded-full p-0 ${
                                item.angle === view.angle
                                  ? 'bg-pose'
                                  : 'bg-border hover:bg-fg-subtle'
                              }`}
                              title={item.angle}
                              onClick={(event) => selectAngle(event, group, item)}
                            />
                          ))}
                        </div>

                        {group.source === 'user' ? (
                          <div className="absolute right-1 top-1 flex gap-0.5 opacity-0 transition-opacity group-hover:opacity-100">
                            <IconButton
                              label={t('pose.edit')}
                              unstyled
                              className="flex h-5 w-5 items-center justify-center rounded-md border border-border bg-surface/95 text-fg-muted hover:bg-surface-hover hover:text-fg"
                              onClick={(event) => {
                                event.stopPropagation()
                                startEdit(group)
                              }}
                            >
                              <Icon name="edit" size={11} />
                            </IconButton>
                            <IconButton
                              label={t('pose.deleteLabel')}
                              unstyled
                              className="flex h-5 w-5 items-center justify-center rounded-md border border-border bg-surface/95 text-fg-muted hover:bg-surface-hover hover:text-fg"
                              onClick={(event) => {
                                event.stopPropagation()
                                remove(group)
                              }}
                            >
                              <Icon name="trash" size={11} />
                            </IconButton>
                          </div>
                        ) : null}
                      </div>
                    )
                  })}
                </div>
              )}
            </div>

            {error ? (
              <div className="shrink-0 border-t border-border px-3 py-2 text-xs text-danger">
                {error}
              </div>
            ) : null}
          </>
        )}
      </div>
      </Popover>

      <PoseCategoryDialog
        open={categoryDialogOpen}
        onClose={() => setCategoryDialogOpen(false)}
      />
    </>
  )
}
