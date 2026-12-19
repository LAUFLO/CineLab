import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { ReadOnlyReason } from '@shared/team-schema'
import { Button, LAYER } from './ui'
import { Icon } from './Icon'
import { useProjectStore } from '../stores/project'
import { useSettingsStore } from '../stores/settings'
import { useTeamStore } from '../stores/team'
import { useUIStore } from '../stores/ui'

/** 团队服务器项目的只读提示（单行窄条）；联系 Owner 会真实通知项目 Owner。 */
export function ProjectReadOnlyBanner() {
  const { t } = useTranslation()
  const readOnly = useProjectStore((state) => state.readOnly)
  const reason = useProjectStore((state) => state.readOnlyReason)
  const remote = useProjectStore((state) => state.remote)
  const closeProject = useProjectStore((state) => state.closeProject)
  const access = useTeamStore((state) => state.access)
  const refreshAccess = useTeamStore((state) => state.refreshAccess)
  const openProjectCenter = useUIStore((state) => state.openProjectCenter)
  const showToast = useUIStore((state) => state.showToast)
  const openSettings = useSettingsStore((state) => state.openPanel)
  const [requestedAccess, setRequestedAccess] = useState(false)
  const [deniedAccess, setDeniedAccess] = useState(false)
  const [requestingAccess, setRequestingAccess] = useState(false)
  const [refreshing, setRefreshing] = useState(false)

  const projectId = remote?.projectId
  const serverId = remote?.serverId
  useEffect(() => {
    setRequestedAccess(false)
    setDeniedAccess(false)
    setRequestingAccess(false)
    if (!serverId || !projectId || reason !== 'viewer') return
    let alive = true
    void window.api.team
      .listAccessRequests?.(serverId, projectId)
      .then((records) => {
        if (!alive || !records) return
        const latest = records[0]
        if (!latest) return
        if (latest.status === 'pending') {
          setRequestedAccess(true)
        } else if (
          latest.status === 'denied' &&
          Date.now() - Date.parse(latest.updatedAt) < 24 * 60 * 60 * 1000
        ) {
          setDeniedAccess(true)
        }
      })
      .catch(() => undefined)
    return () => {
      alive = false
    }
  }, [serverId, projectId, reason])

  if (!readOnly) return null

  const leaseOwner = access?.leaseOwnerName
  let message: string
  switch (reason as ReadOnlyReason | undefined) {
    case 'lease-held':
      message = leaseOwner
        ? t('readOnly.reasons.leaseHeld', { name: leaseOwner })
        : t('readOnly.reasons.leaseHeldUnknown')
      break
    case 'client-outdated':
      message = t('readOnly.reasons.clientOutdated')
      break
    case 'member-removed':
      message = t('readOnly.reasons.memberRemoved')
      break
    case 'project-deleted':
      message = t('readOnly.reasons.projectDeleted')
      break
    case 'server-offline':
      message = t('readOnly.reasons.serverOffline')
      break
    case 'auth-expired':
      message = t('readOnly.reasons.authExpired')
      break
    default:
      message = t('readOnly.reasons.viewer')
      break
  }

  const backToCenter = (): void => {
    void closeProject().then(() => openProjectCenter())
  }

  const handleRefreshAccess = async (): Promise<void> => {
    if (!remote || refreshing) return
    setRefreshing(true)
    try {
      const next = await refreshAccess(remote.serverId, remote.projectId)
      if (next?.readOnly && next.readOnlyReason === 'lease-held') {
        showToast(
          next.leaseOwnerName
            ? t('readOnly.actions.stillHeld', { name: next.leaseOwnerName })
            : t('readOnly.actions.stillHeldUnknown')
        )
      }
    } finally {
      setRefreshing(false)
    }
  }

  const contactOwner = (): void => {
    if (!remote || requestedAccess || deniedAccess || requestingAccess) return
    setRequestingAccess(true)
    void window.api.team
      .requestProjectAccess?.(remote.serverId, remote.projectId)
      .then(() => {
        setRequestedAccess(true)
      })
      .catch((error: unknown) => {
        showToast(error instanceof Error ? error.message : String(error), 'error')
      })
      .finally(() => {
        setRequestingAccess(false)
      })
  }

  return (
    <div
      role="status"
      className="absolute inset-x-0 top-[46px] mx-auto flex w-fit max-w-[min(560px,calc(100%-32px))] items-center gap-2.5 rounded-card border border-border bg-surface-raised px-3.5 py-2 shadow-float"
      style={{ zIndex: LAYER.projectReadOnlyBanner }}
    >
      <Icon name="lock" size={14} className="shrink-0 text-fg-muted" />
      <div className="flex min-w-0 flex-wrap items-baseline gap-x-2">
        <span className="text-[12.5px] font-medium whitespace-nowrap text-fg">
          {t('readOnly.title')}
        </span>
        <span className="text-[11px] leading-snug text-fg-subtle">
          {message}
        </span>
      </div>
      <div className="flex shrink-0 items-center gap-1.5">
        {reason === 'lease-held' ? (
          <Button
            size="xs"
            variant="secondary"
            disabled={refreshing}
            onClick={() => void handleRefreshAccess()}
          >
            {refreshing
              ? t('readOnly.actions.refreshing')
              : t('readOnly.actions.refresh')}
          </Button>
        ) : null}
        {reason === 'member-removed' || reason === 'project-deleted' ? (
          <Button size="xs" variant="secondary" onClick={backToCenter}>
            {t('readOnly.actions.backToCenter')}
          </Button>
        ) : null}
        {reason === 'server-offline' ? (
          <Button
            size="xs"
            variant="secondary"
            disabled={refreshing}
            onClick={() => void handleRefreshAccess()}
          >
            {refreshing
              ? t('readOnly.actions.refreshing')
              : t('readOnly.actions.reconnect')}
          </Button>
        ) : null}
        {reason === 'auth-expired' ? (
          <Button
            size="xs"
            variant="secondary"
            className="cm-desktop-only"
            onClick={() => openSettings('team')}
          >
            {t('readOnly.actions.signIn')}
          </Button>
        ) : null}
        {reason === 'viewer' ? (
          <Button
            size="xs"
            variant="secondary"
            disabled={requestedAccess || deniedAccess || requestingAccess}
            onClick={(event) => {
              event.stopPropagation()
              contactOwner()
            }}
          >
            {deniedAccess
              ? t('readOnly.actions.denied')
              : requestedAccess
                ? t('readOnly.actions.requested')
                : t('readOnly.actions.contactOwner')}
          </Button>
        ) : null}
        {reason === 'client-outdated' ? (
          <Button
            size="xs"
            variant="secondary"
            className="cm-desktop-only"
            onClick={() => openSettings('about')}
          >
            {t('readOnly.actions.upgrade')}
          </Button>
        ) : null}
      </div>
    </div>
  )
}
