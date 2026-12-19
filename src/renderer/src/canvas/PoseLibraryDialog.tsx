import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent,
  type PointerEvent as ReactPointerEvent,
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
import { isMobileWeb } from '../lib/mobile-web'
import { poseCoverUrl } from '../lib/pose-url'
import {
  isTeamPoseGroup,
  officialPoseCategoryEntries,
  teamPoseCategoryEntries,
  teamPoseToGroup,
  teamPosesToGroups
} from '../lib/team-library-map'
import { teamRefIds } from '../lib/team-asset-url'
import { useLibraryStore } from '../stores/library'
import { useTeamStore } from '../stores/team'
import { useUIStore } from '../stores/ui'
import {
  PoseCategoryDialog,
  type PoseCategoryDataSource
} from '../panels/library/PoseCategoryDialog'
import { PoseForm, type PoseFormDataSource } from './PoseForm'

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
  const mobile = isMobileWeb()
  const localPoses = useLibraryStore((state) => state.poses)
  const loadPoses = useLibraryStore((state) => state.loadPoses)
  const localPoseCategories = useLibraryStore((state) => state.poseCategories)
  const loadPoseCategories = useLibraryStore((state) => state.loadPoseCategories)
  const deletePose = useLibraryStore((state) => state.deletePose)
  const pickPoseImage = useLibraryStore((state) => state.pickPoseImage)
  const localError = useLibraryStore((state) => state.error)
  // 团队姿势合并展示（官方/本地在前、团队在后；管理按条目来源分流）
  const teamPosesRaw = useTeamStore((state) => state.teamPoses)
  const teamPoseCategoriesRaw = useTeamStore(
    (state) => state.teamPoseCategories
  )
  const teamActiveServerId = useTeamStore((state) => state.activeServerId)
  const teamUser = useTeamStore((state) => state.user)
  const loadTeamPoses = useTeamStore((state) => state.loadTeamPoses)
  const loadTeamPoseCategories = useTeamStore(
    (state) => state.loadTeamPoseCategories
  )
  const saveTeamPose = useTeamStore((state) => state.saveTeamPose)
  const deleteTeamPose = useTeamStore((state) => state.deleteTeamPose)
  const saveTeamPoseCategory = useTeamStore(
    (state) => state.saveTeamPoseCategory
  )
  const renameTeamPoseCategory = useTeamStore(
    (state) => state.renameTeamPoseCategory
  )
  const deleteTeamPoseCategory = useTeamStore(
    (state) => state.deleteTeamPoseCategory
  )
  const teamError = useTeamStore((state) => state.error)
  const ensureFileUrls = useTeamStore((state) => state.ensureFileUrls)
  const requestConfirm = useUIStore((state) => state.requestConfirm)

  // 混排：本地自定义与团队在前、官方在后（卡片徽标区分来源）
  const poses: PoseGroup[] = [
    ...localPoses.filter((group) => group.source !== 'official'),
    ...(teamActiveServerId ? teamPosesToGroups(teamPosesRaw) : []),
    ...localPoses.filter((group) => group.source === 'official')
  ]
  const poseCategories = useMemo(() => {
    if (!teamActiveServerId) return localPoseCategories
    const extra = teamPoseCategoryEntries(teamPoseCategoriesRaw).filter(
      (entry) =>
        !localPoseCategories.some((item) => item.name === entry.name)
    )
    return [...localPoseCategories, ...extra]
  }, [teamActiveServerId, localPoseCategories, teamPoseCategoriesRaw])
  const error = localError ?? teamError
  const canManageTeamPoseGroup = (group: PoseGroup): boolean => {
    const team = teamPosesRaw.find((item) => item.id === group.id)
    if (!team) return false
    return teamUser?.role === 'admin' || team.ownerId === teamUser?.id
  }

  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('全部')
  const [activeAngles, setActiveAngles] = useState<Record<string, PoseAngle>>({})
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<PoseGroup | null>(null)
  const [categoryDialogOpen, setCategoryDialogOpen] = useState(false)
  const [saveTarget, setSaveTarget] = useState<'local' | 'team'>('local')
  const selectedKey = (selectedIds ?? []).join('\n')
  const wasOpen = useRef(false)
  const swipeRef = useRef<{
    groupId: string
    startX: number
    startY: number
  } | null>(null)
  const suppressClickRef = useRef(false)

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
    setSaveTarget('local')
    setSelected(new Set(selectedKey ? selectedKey.split('\n') : []))
    void loadPoses()
    void loadPoseCategories()
    if (teamActiveServerId) {
      void loadTeamPoses()
      void loadTeamPoseCategories()
    }
  }, [
    open,
    loadPoses,
    loadPoseCategories,
    loadTeamPoses,
    loadTeamPoseCategories,
    teamActiveServerId,
    selectedKey
  ])

  // 团队视角图直链预热
  useEffect(() => {
    if (!open || !teamActiveServerId) return
    void ensureFileUrls(
      teamRefIds(
        teamPosesRaw.flatMap((group) =>
          group.views.map((view) => view.image)
        )
      )
    )
  }, [open, teamActiveServerId, teamPosesRaw, ensureFileUrls])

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
    const team = isTeamPoseGroup(group)
    requestConfirm({
      title: t('pose.deleteTitle'),
      message: t('pose.deleteMessage', { name: group.name }),
      confirmLabel: t('common.delete'),
      danger: true,
      onConfirm: () =>
        void (team ? deleteTeamPose(group.id) : deletePose(group.id))
    })
  }

  // 表单数据源按目标来源选择：编辑已有条目跟随条目来源，新建跟随来源切换
  const formDataSource: PoseFormDataSource | undefined = (() => {
    const toTeam =
      Boolean(teamActiveServerId) &&
      (editing ? isTeamPoseGroup(editing) : saveTarget === 'team')
    if (!toTeam) return undefined
    return {
      categories: [
        ...officialPoseCategoryEntries(),
        ...teamPoseCategoryEntries(teamPoseCategoriesRaw)
      ],
      loadCategories: loadTeamPoseCategories,
      pickImage: pickPoseImage,
      save: async (input) => {
        const saved = await saveTeamPose(input)
        return saved ? teamPoseToGroup(saved) : null
      },
      error: teamError
    }
  })()

  const teamCategoryDataSource: PoseCategoryDataSource | undefined =
    teamActiveServerId
      ? {
          categories: [
            ...officialPoseCategoryEntries(),
            ...teamPoseCategoryEntries(teamPoseCategoriesRaw)
          ],
          loadCategories: loadTeamPoseCategories,
          saveCategory: saveTeamPoseCategory,
          renameCategory: renameTeamPoseCategory,
          deleteCategory: deleteTeamPoseCategory,
          error: teamError
        }
      : undefined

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

  // 移动端：在卡片图片上左右滑动切换角度视图；点击仍按原逻辑选中
  const switchAngleByStep = (group: PoseGroup, direction: 1 | -1): void => {
    if (group.views.length < 2) return
    setActiveAngles((angles) => {
      const current =
        group.views.find((item) => item.angle === angles[group.id]) ??
        group.views.find((item) => item.angle === '正面') ??
        group.views[0]
      const index = group.views.findIndex(
        (item) => item.angle === current?.angle
      )
      if (index < 0) return angles
      const next =
        group.views[
          (index + direction + group.views.length) % group.views.length
        ]
      return next ? { ...angles, [group.id]: next.angle } : angles
    })
  }

  const onSwipeStart = (
    event: ReactPointerEvent<HTMLDivElement>,
    group: PoseGroup
  ): void => {
    if (group.views.length < 2) return
    if (event.pointerType === 'mouse' && event.button !== 0) return
    swipeRef.current = {
      groupId: group.id,
      startX: event.clientX,
      startY: event.clientY
    }
    try {
      event.currentTarget.setPointerCapture?.(event.pointerId)
    } catch {
      // 某些合成/无指针设备环境不支持捕获，不影响滑动判定
    }
  }

  const onSwipeMove = (
    event: ReactPointerEvent<HTMLDivElement>,
    group: PoseGroup
  ): void => {
    const swipe = swipeRef.current
    if (!swipe || swipe.groupId !== group.id) return
    const dx = event.clientX - swipe.startX
    const dy = event.clientY - swipe.startY
    if (Math.abs(dx) < 36 || Math.abs(dx) < Math.abs(dy) * 1.2) return
    switchAngleByStep(group, dx < 0 ? 1 : -1)
    swipeRef.current = null
    suppressClickRef.current = true
    window.setTimeout(() => {
      suppressClickRef.current = false
    }, 320)
  }

  const clearSwipe = (): void => {
    swipeRef.current = null
  }

  return (
    <>
      <Popover
        open={open}
      mobilePresentation="framed"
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
            dataSource={formDataSource}
            targetSwitch={
              teamActiveServerId && !editing
                ? { value: saveTarget, onChange: setSaveTarget }
                : undefined
            }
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
              <div className="flex-1 max-[720px]:hidden" />
              <div className="w-[180px] shrink-0 max-[720px]:min-w-0 max-[720px]:w-auto max-[720px]:flex-1">
                <Input
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder={t('pose.searchPlaceholder')}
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

            <div className="flex shrink-0 items-center gap-1.5 px-3 pb-1 pt-0.5">
              <div className="flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto overflow-y-hidden whitespace-nowrap [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                <Button
                  size="xs"
                  variant={category === '全部' ? 'primary' : 'ghost'}
                  className="shrink-0"
                  onClick={() => setCategory('全部')}
                >
                  {t('common.all')}
                </Button>
                {poseCategories.map((item) => (
                  <Button
                    key={item.name}
                    size="xs"
                    variant={category === item.name ? 'primary' : 'ghost'}
                    className="shrink-0"
                    onClick={() => setCategory(item.name)}
                  >
                    {item.name}
                  </Button>
                ))}
              </div>
              <Button
                size="xs"
                variant="ghost"
                className="shrink-0"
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
                <div className="grid grid-cols-5 gap-2.5 max-[720px]:grid-cols-3 max-[720px]:gap-2">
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
                          onClick={() => {
                            if (suppressClickRef.current) {
                              suppressClickRef.current = false
                              return
                            }
                            choose(group, view)
                          }}
                          className="block w-full text-left"
                          title={`${group.name} · ${view.angle}`}
                        >
                          <div
                            className="relative overflow-hidden rounded-md bg-[var(--capture-bg-white)]"
                            style={mobile ? { touchAction: 'pan-y' } : undefined}
                            onPointerDown={
                              mobile
                                ? (
                                    event: ReactPointerEvent<HTMLDivElement>
                                  ) => onSwipeStart(event, group)
                                : undefined
                            }
                            onPointerMove={
                              mobile
                                ? (
                                    event: ReactPointerEvent<HTMLDivElement>
                                  ) => onSwipeMove(event, group)
                                : undefined
                            }
                            onPointerUp={mobile ? clearSwipe : undefined}
                            onPointerCancel={mobile ? clearSwipe : undefined}
                          >
                            <img
                              src={poseCoverUrl(group, view)}
                              alt={group.name}
                              className="aspect-[3/4] w-full object-contain transition-opacity hover:opacity-90"
                              loading="lazy"
                            />
                            <span className="absolute left-0.5 top-0.5 rounded-full bg-surface/85 px-1 py-px text-[8px] text-fg-muted">
                              {group.source === 'official'
                                ? t('common.official')
                                : isTeamPoseGroup(group)
                                  ? t('window.sourceTeam')
                                  : t('window.sourceLocal')}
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
                            <span className="block truncate text-center text-[10px] text-fg-subtle">
                              {group.category} · {view.angle}
                            </span>
                          </div>
                        </Button>

                        <div
                          className={`cm-mobile-pose-dots mt-1.5 flex w-full flex-nowrap justify-center pb-0.5 ${
                            mobile ? 'gap-0 px-0' : 'gap-1.5 px-1.5'
                          }`}
                        >
                          {group.views.map((item) => {
                            const active = item.angle === view.angle
                            return mobile ? (
                              <Button
                                unstyled
                                key={item.id}
                                type="button"
                                className="cm-mobile-pose-dot flex h-[18px] w-full min-w-0 flex-1 items-center justify-center rounded-full p-0"
                                title={item.angle}
                                aria-label={item.angle}
                                aria-pressed={active}
                                onClick={(event) =>
                                  selectAngle(event, group, item)
                                }
                              >
                                <span
                                  className={`block h-2 w-2 rounded-full ${
                                    active ? 'bg-accent' : 'bg-border'
                                  }`}
                                />
                              </Button>
                            ) : (
                              <Button
                                key={item.id}
                                type="button"
                                variant="ghost"
                                size="none"
                                className={`h-2 w-2 rounded-full p-0 ${
                                  active
                                    ? 'bg-accent'
                                    : 'bg-border hover:bg-fg-subtle'
                                }`}
                                title={item.angle}
                                onClick={(event) =>
                                  selectAngle(event, group, item)
                                }
                              />
                            )
                          })}
                        </div>

                        {group.source === 'user' &&
                        (!isTeamPoseGroup(group) ||
                          canManageTeamPoseGroup(group)) ? (
                          <div className="cm-mobile-always-visible absolute right-1 top-1 flex gap-0.5 opacity-0 transition-opacity group-hover:opacity-100">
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
              <div className="mx-2 mb-2 shrink-0 rounded-md bg-surface-hover/45 px-2.5 py-1.5 text-xs text-danger">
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
        teamDataSource={teamCategoryDataSource}
      />
    </>
  )
}
