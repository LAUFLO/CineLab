import { useEffect, useMemo, useState, type MouseEvent } from 'react'
import { useTranslation } from 'react-i18next'
import type { PoseAngle, PoseGroup, PoseView } from '@shared/pose-schema'
import { isMobileWeb } from '../../lib/mobile-web'
import { poseCoverUrl } from '../../lib/pose-url'
import { teamRefIds } from '../../lib/team-asset-url'
import { useTeamStore } from '../../stores/team'
import { Button, IconButton } from '../../components/ui'
import { Icon } from '../../components/Icon'

export function filterPoses(groups: PoseGroup[], query: string): PoseGroup[] {
  const keyword = query.trim().toLowerCase()
  if (!keyword) return groups
  return groups.filter(
    (group) =>
      group.name.toLowerCase().includes(keyword) ||
      group.nameEn.toLowerCase().includes(keyword) ||
      group.category.toLowerCase().includes(keyword) ||
      group.series.toLowerCase().includes(keyword)
  )
}

interface PoseFolderGridProps {
  poses: PoseGroup[]
  query: string
  onEdit: (group: PoseGroup) => void
  onDelete: (group: PoseGroup) => void
  /** 团队条目权限门控（本人/管理员）；缺省非官方（user）均可操作 */
  canEditOf?: (group: PoseGroup) => boolean
}

export function PoseFolderGrid({
  poses,
  query,
  onEdit,
  onDelete,
  canEditOf
}: PoseFolderGridProps) {
  const { t } = useTranslation('library')
  const mobile = isMobileWeb()
  const filtered = useMemo(() => filterPoses(poses, query), [poses, query])
  const [angles, setAngles] = useState<Record<string, PoseAngle>>({})
  const ensureFileUrls = useTeamStore((state) => state.ensureFileUrls)

  // 团队视角图直链预热（无团队条目时为空操作）
  useEffect(() => {
    void ensureFileUrls(
      teamRefIds(poses.flatMap((group) => group.views.map((view) => view.image)))
    )
  }, [poses, ensureFileUrls])

  if (poses.length === 0) {
    return (
      <div className="flex h-48 items-center justify-center text-sm text-fg-muted">
        {t('pose.loading')}
      </div>
    )
  }

  if (filtered.length === 0) {
    return (
      <div className="flex h-48 items-center justify-center text-sm text-fg-muted">
        {t('pose.empty')}
      </div>
    )
  }

  const activeView = (group: PoseGroup): PoseView => {
    const angle = angles[group.id]
    return (
      group.views.find((view) => view.angle === angle) ??
      group.views.find((view) => view.angle === '正面') ??
      group.views[0]
    )
  }

  const selectAngle = (
    event: MouseEvent<HTMLButtonElement>,
    group: PoseGroup,
    view: PoseView
  ): void => {
    event.stopPropagation()
    setAngles((current) => ({ ...current, [group.id]: view.angle }))
  }

  return (
    <div className="grid grid-cols-4 gap-2.5 sm:grid-cols-6 lg:grid-cols-8">
      {filtered.map((group) => {
        const view = activeView(group)
        return (
          <div
            key={group.id}
            className="group relative flex flex-col rounded-card border border-border bg-surface p-1.5 transition-colors hover:border-border-strong"
          >
            <div className="relative overflow-hidden rounded-md bg-[var(--capture-bg-white)]">
              <img
                src={poseCoverUrl(group, view)}
                alt={group.name}
                className="aspect-[3/4] w-full object-contain"
                loading="lazy"
              />
              <span className="absolute left-1 top-1 rounded-full bg-surface/85 px-1.5 py-0.5 text-[10px] text-fg-muted">
                {group.source === 'official'
                  ? t('common.official')
                  : group.id.startsWith('pose_')
                    ? t('window.sourceTeam')
                    : t('window.sourceLocal')}
              </span>
            </div>
            <div className="flex flex-col items-center px-0.5 py-1">
              <span className="w-full truncate text-center text-[11px] text-fg">
                {group.name}
              </span>
              <span className="w-full truncate text-center text-[10px] text-fg-subtle">
                {group.category} · {view.angle}
              </span>
            </div>
            <div
              className={`cm-mobile-pose-dots mt-auto flex w-full flex-nowrap justify-center pb-0.5 pt-1.5 ${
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
                    onClick={(event) => selectAngle(event, group, item)}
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
                      active ? 'bg-accent' : 'bg-border hover:bg-fg-subtle'
                    }`}
                    title={item.angle}
                    onClick={(event) => selectAngle(event, group, item)}
                  />
                )
              })}
            </div>
            {group.source === 'user' &&
            (canEditOf ? canEditOf(group) : true) ? (
              <div className="cm-mobile-always-visible absolute right-1 top-1 flex gap-0.5 opacity-0 transition-opacity group-hover:opacity-100">
                <IconButton
                  label={t('pose.edit')}
                  unstyled
                  className="flex h-5 w-5 items-center justify-center rounded-md border border-border bg-surface/95 text-fg-muted hover:bg-surface-hover hover:text-fg"
                  onClick={(event) => {
                    event.stopPropagation()
                    onEdit(group)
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
                    onDelete(group)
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
  )
}
