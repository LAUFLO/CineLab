import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { useTranslation } from 'react-i18next'
import type { ProjectCoverCandidate } from '@shared/ipc-contract'
import { Button, Popover, cn } from '../components/ui'
import { BrandIcon } from '../components/Brand'
import { useUIStore } from '../stores/ui'
import { ProjectCoverPickerDialog } from './ProjectCoverPickerDialog'
import type { ProjectListItem } from './project-center-model'

export interface ProjectListCardProps {
  item: ProjectListItem
  busy: boolean
  style?: CSSProperties
  className?: string
  onOpen: (item: ProjectListItem) => void
  onReveal?: (item: ProjectListItem) => void
  onMembers?: (item: ProjectListItem) => void
  onMedia?: (item: ProjectListItem) => void
  onExport?: (item: ProjectListItem) => void
  onShareTemplate?: (item: ProjectListItem) => void
}

function formatTime(value: string): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return date.toLocaleString()
}

export function ProjectListCard({
  item,
  busy,
  style,
  className,
  onOpen,
  onReveal,
  onMembers,
  onMedia,
  onExport,
  onShareTemplate
}: ProjectListCardProps) {
  const { t } = useTranslation()
  const showToast = useUIStore((state) => state.showToast)
  const [cover, setCover] = useState<string | null>(null)
  const [menuOpen, setMenuOpen] = useState(false)
  const [coverBusy, setCoverBusy] = useState(false)
  const [coverPickerOpen, setCoverPickerOpen] = useState(false)
  const [coverCandidates, setCoverCandidates] = useState<
    ProjectCoverCandidate[]
  >([])
  const [candidatesLoading, setCandidatesLoading] = useState(false)
  const [candidatesError, setCandidatesError] = useState('')
  const menuTriggerRef = useRef<HTMLButtonElement>(null)

  const loadCoverCandidates = async (): Promise<void> => {
    setCandidatesLoading(true)
    setCandidatesError('')
    try {
      if (isTeam) {
        if (!item.serverId || !item.projectId) {
          setCoverCandidates([])
          return
        }
        setCoverCandidates(
          await window.api.team.coverCandidates(item.serverId, item.projectId)
        )
      } else {
        if (!item.path) {
          setCoverCandidates([])
          return
        }
        setCoverCandidates(
          await window.api.project.coverCandidates(item.path)
        )
      }
    } catch (reason) {
      setCoverCandidates([])
      setCandidatesError(
        reason instanceof Error ? reason.message : String(reason)
      )
    } finally {
      setCandidatesLoading(false)
    }
  }

  const openCoverPicker = (): void => {
    setMenuOpen(false)
    setCoverPickerOpen(true)
    void loadCoverCandidates()
  }

  const refreshCover = async (): Promise<void> => {
    try {
      if (isTeam) {
        if (!item.serverId || !item.projectId) {
          setCover(null)
          return
        }
        const url = await window.api.team.readProjectCover(
          item.serverId,
          item.projectId,
          item.coverVersion
        )
        setCover(url)
        return
      }
      if (!item.path) {
        setCover(null)
        return
      }
      const url = await window.api.project.readCover(item.path)
      setCover(url)
    } catch {
      setCover(null)
    }
  }

  useEffect(() => {
    void refreshCover()
  }, [
    item.source,
    item.path,
    item.serverId,
    item.projectId,
    item.coverVersion
  ])

  const setCoverFromLocal = async (): Promise<void> => {
    if (coverBusy) return
    setMenuOpen(false)
    setCoverBusy(true)
    try {
      if (isTeam) {
        if (!item.serverId || !item.projectId) return
        const result = await window.api.team.setProjectCoverFromLocal(
          item.serverId,
          item.projectId
        )
        if (result.ok) await refreshCover()
      } else if (item.path) {
        const result = await window.api.project.setCoverFromLocal(item.path)
        if (result.ok) await refreshCover()
      }
    } catch (reason) {
      showToast(reason instanceof Error ? reason.message : String(reason), 'error')
    } finally {
      setCoverBusy(false)
    }
  }

  const setCoverFromCanvas = async (
    candidate: ProjectCoverCandidate
  ): Promise<void> => {
    if (coverBusy) return
    setCoverPickerOpen(false)
    setCoverBusy(true)
    try {
      if (isTeam) {
        if (!item.serverId || !item.projectId) return
        const result = await window.api.team.setProjectCoverFromAsset(
          item.serverId,
          item.projectId,
          candidate.path
        )
        if (result.ok) await refreshCover()
      } else if (item.path) {
        const result = await window.api.project.setCoverFromAsset(
          item.path,
          candidate.path
        )
        if (result.ok) await refreshCover()
      }
    } catch (reason) {
      showToast(reason instanceof Error ? reason.message : String(reason), 'error')
    } finally {
      setCoverBusy(false)
    }
  }

  const removeCover = async (): Promise<void> => {
    if (coverBusy) return
    setMenuOpen(false)
    setCoverBusy(true)
    try {
      if (isTeam) {
        if (!item.serverId || !item.projectId) return
        await window.api.team.removeProjectCover(item.serverId, item.projectId)
        setCover(null)
      } else if (item.path) {
        await window.api.project.removeCover(item.path)
        await refreshCover()
      }
    } catch (reason) {
      showToast(reason instanceof Error ? reason.message : String(reason), 'error')
    } finally {
      setCoverBusy(false)
    }
  }

  const isTeam = item.source === 'team'
  const isCurrent = Boolean(item.current)
  const canEditCover =
    !isTeam ||
    item.role === 'owner' ||
    item.role === 'manager' ||
    item.role === 'editor'
  const roleLabel =
    item.role === 'owner'
      ? t('projectCenter.roleOwner')
      : item.role === 'manager'
        ? t('projectCenter.roleManager')
        : item.role === 'editor'
          ? t('projectCenter.roleEditor')
          : item.role === 'viewer'
            ? t('projectCenter.roleViewer')
            : null
  const openLabel = busy
    ? t('projectCenter.switching')
    : isCurrent
      ? t('projectCenter.continue')
      : t('projectCenter.open')
  const sourceLabel = isTeam
    ? t('projectCenter.teamBadge', { server: item.serverName ?? '' })
    : t('projectCenter.localBadge')

  const coverContent = cover ? (
    <img src={cover} alt="" className="h-full w-full object-cover" />
  ) : (
    <BrandIcon size={48} className="opacity-45" />
  )

  const badges = (
    <>
      <span className="rounded-full bg-surface/90 px-2 py-0.5 text-[9.5px] text-fg-subtle backdrop-blur">
        {sourceLabel}
      </span>
      {isCurrent ? (
        <span className="rounded-full bg-accent px-2 py-0.5 text-[9.5px] text-accent-text">
          {t('projectCenter.currentBadge')}
        </span>
      ) : null}
      {item.readOnlyReason ? (
        <span className="rounded-full bg-surface/90 px-2 py-0.5 text-[9.5px] text-fg-subtle backdrop-blur">
          {t('projectCenter.readOnlyBadge')}
        </span>
      ) : null}
      {item.offline ? (
        <span className="rounded-full bg-surface/90 px-2 py-0.5 text-[9.5px] text-danger backdrop-blur">
          {t('projectCenter.offlineBadge')}
        </span>
      ) : null}
    </>
  )

  const moreMenu = (
    <div className="relative">
      <Button
        ref={menuTriggerRef}
        size="xs"
        variant="ghost"
        disabled={busy || coverBusy}
        onClick={() => setMenuOpen((open) => !open)}
      >
        {t('projectCenter.more')}
      </Button>
      {menuOpen ? (
        <Popover
          open={menuOpen}
          onClose={() => setMenuOpen(false)}
          anchorRef={menuTriggerRef}
          align="end"
          width={172}
          className="!p-1"
        >
          {canEditCover ? (
            <>
              <Button
                size="xs"
                variant="ghost"
                className="w-full !justify-start"
                disabled={coverBusy}
                onClick={() => void setCoverFromLocal()}
              >
                {t('projectCard.changeCover')}
              </Button>
              <Button
                size="xs"
                variant="ghost"
                className="w-full !justify-start"
                disabled={coverBusy}
                onClick={openCoverPicker}
              >
                {t('projectCard.chooseFromCanvas')}
              </Button>
              <Button
                size="xs"
                variant="ghost"
                className="w-full !justify-start text-danger"
                disabled={coverBusy || (!cover && !item.coverVersion)}
                onClick={() => void removeCover()}
              >
                {t('projectCard.removeCover')}
              </Button>
            </>
          ) : null}
          {!isTeam && onReveal ? (
            <Button
              size="xs"
              variant="ghost"
              className="w-full !justify-start cm-desktop-only"
              onClick={() => {
                setMenuOpen(false)
                onReveal(item)
              }}
            >
              {t('projectCard.reveal')}
            </Button>
          ) : null}
          {isTeam ? (
            <>
              {item.role === 'owner' || item.role === 'manager' ? (
                onMembers ? (
                  <Button
                    size="xs"
                    variant="ghost"
                    className="w-full !justify-start cm-desktop-only"
                    onClick={() => {
                      setMenuOpen(false)
                      onMembers(item)
                    }}
                  >
                    {t('teamProjects.members')}
                  </Button>
                ) : null
              ) : null}
              {onMedia ? (
                <Button
                  size="xs"
                  variant="ghost"
                  className="w-full !justify-start"
                  onClick={() => {
                    setMenuOpen(false)
                    onMedia(item)
                  }}
                >
                  {t('teamProjects.media')}
                </Button>
              ) : null}
              {onExport ? (
                <Button
                  size="xs"
                  variant="ghost"
                  className="w-full !justify-start cm-desktop-only"
                  onClick={() => {
                    setMenuOpen(false)
                    onExport(item)
                  }}
                >
                  {t('teamProjects.export')}
                </Button>
              ) : null}
              {item.role !== 'viewer' && onShareTemplate ? (
                <Button
                  size="xs"
                  variant="ghost"
                  className="w-full !justify-start cm-desktop-only"
                  onClick={() => {
                    setMenuOpen(false)
                    onShareTemplate(item)
                  }}
                >
                  {t('teamProjects.shareTemplate')}
                </Button>
              ) : null}
            </>
          ) : null}
        </Popover>
      ) : null}
    </div>
  )

  return (
    <div
      data-testid="unified-project-card"
      style={style}
      className={cn('group flex min-w-0 flex-col', className)}
    >
      <Button
        type="button"
        variant="ghost"
        size="none"
        className="relative aspect-square w-full overflow-hidden rounded-card border border-border bg-surface-hover p-0 hover:border-border-strong"
        aria-label={openLabel}
        onClick={() => onOpen(item)}
        disabled={busy}
        title={t('projectCenter.open')}
      >
        {coverContent}
        <span className="cm-desktop-only absolute inset-0 flex items-center justify-center bg-overlay/0 opacity-0 transition group-hover:bg-overlay/50 group-hover:opacity-100 group-focus-within:bg-overlay/50 group-focus-within:opacity-100">
          <span className="rounded-full bg-surface/95 px-3 py-1 text-xs font-medium text-fg shadow-float">
            {openLabel}
          </span>
        </span>
        <span className="absolute left-2 top-2 flex max-w-[calc(100%-16px)] flex-wrap gap-1">
          {badges}
        </span>
      </Button>

      <div className="mt-2.5 flex min-w-0 items-start gap-2">
        <Button
          type="button"
          variant="ghost"
          size="none"
          className="min-w-0 flex-1 !justify-start truncate text-left text-[13px] font-medium text-fg"
          onClick={() => onOpen(item)}
        >
          {item.name}
        </Button>
        {moreMenu}
      </div>
      <div className="mt-1 text-[10.5px] text-fg-subtle">
        {isTeam ? item.serverName : sourceLabel}
        {roleLabel ? ` · ${roleLabel}` : ''}
      </div>
      <div className="mt-0.5 text-[10.5px] text-fg-subtle">
        {item.canvasCount}
        {t('teamProjects.canvasCount')} · {formatTime(item.updatedAt)}
      </div>

      <ProjectCoverPickerDialog
        open={coverPickerOpen}
        candidates={coverCandidates}
        loading={candidatesLoading}
        error={candidatesError}
        onSelect={(candidate) => void setCoverFromCanvas(candidate)}
        onRetry={() => void loadCoverCandidates()}
        onClose={() => setCoverPickerOpen(false)}
      />
    </div>
  )
}
