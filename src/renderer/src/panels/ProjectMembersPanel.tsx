import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type {
  AccessRequestRecord,
  ProjectAcl,
  ProjectRole,
  ServerUser
} from '@shared/team-schema'
import {
  Button,
  Dialog,
  Field,
  Menu,
  MenuItem,
  MenuSeparator,
  Select,
  Switch
} from '../components/ui'
import { useProjectStore } from '../stores/project'
import { useTeamStore } from '../stores/team'
import { roleFromTeam } from '../stores/team/access'

type AssignableRole = 'manager' | 'editor' | 'viewer'

function memberName(users: ServerUser[], userId: string): string {
  return users.find((user) => user.id === userId)?.name ?? userId
}

/**
 * 项目成员与权限面板：项目中心弹窗与协作弹窗「成员」页签共用。
 * 含待处理的编辑权限申请（徽标 + 批准/拒绝），仅 Owner/admin 可操作。
 */
export function ProjectMembersPanel({
  projectId,
  serverId,
  canManage,
  highlightUserId,
  onSaved
}: {
  projectId: string
  serverId?: string
  canManage: boolean
  highlightUserId?: string | null
  onSaved?: () => void
}) {
  const { t } = useTranslation()
  const users = useTeamStore((state) => state.users)
  const loadUsers = useTeamStore((state) => state.loadUsers)
  const getTeam = useTeamStore((state) => state.getTeam)
  const saveTeam = useTeamStore((state) => state.setTeam)
  const transferProject = useTeamStore((state) => state.transferProject)
  const user = useTeamStore((state) => state.user)
  const refreshAccess = useTeamStore((state) => state.refreshAccess)
  const activeServerId = useTeamStore((state) => state.activeServerId)
  const effectiveServerId = serverId ?? activeServerId ?? ''
  const [team, setTeamState] = useState<ProjectAcl | null>(null)
  const [requests, setRequests] = useState<AccessRequestRecord[]>([])
  const [newUser, setNewUser] = useState('')
  const [newRole, setNewRole] = useState<AssignableRole>('editor')
  const [busy, setBusy] = useState(false)
  const [concurrentPromptUserId, setConcurrentPromptUserId] = useState<string | null>(null)
  const [transferTarget, setTransferTarget] = useState<string | null>(null)
  const [transferRole, setTransferRole] = useState<'editor' | 'manager'>('editor')
  const [menuTarget, setMenuTarget] = useState<{
    userId: string
    x: number
    y: number
  } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loadFailed, setLoadFailed] = useState(false)
  const rowRefs = useRef<Map<string, HTMLDivElement | null>>(new Map())

  const loadAll = async (): Promise<ProjectAcl | null> => {
    await loadUsers(serverId)
    const nextTeam = await getTeam(projectId, serverId)
    if (!nextTeam) {
      setLoadFailed(true)
      return null
    }
    setLoadFailed(false)
    setTeamState(nextTeam)
    // 申请列表独立加载：旧 preload 缺方法或请求失败时不拖死权限主体
    try {
      const nextRequests =
        (await window.api.team.listAccessRequests?.(
          effectiveServerId,
          projectId
        )) ?? []
      setRequests(nextRequests)
    } catch {
      setRequests([])
    }
    return nextTeam
  }

  useEffect(() => {
    setError(null)
    void loadAll()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId, serverId])

  useEffect(() => {
    if (!highlightUserId) return
    rowRefs.current.get(highlightUserId)?.scrollIntoView({
      block: 'center',
      behavior: 'smooth'
    })
  }, [highlightUserId, team])

  if (!team) {
    if (loadFailed) {
      return (
        <div className="flex items-center gap-2 text-xs text-fg-subtle">
          <span>{t('projectAcl.failed')}</span>
          <Button
            size="xs"
            variant="secondary"
            onClick={() => void loadAll()}
          >
            {t('projectAcl.refresh')}
          </Button>
        </div>
      )
    }
    return <div className="text-xs text-fg-subtle">{t('projectAcl.loading')}</div>
  }

  const visibilityOptions = [
    { value: 'private', label: t('projectAcl.visibilityPrivate') },
    { value: 'team', label: t('projectAcl.visibilityTeam') }
  ]
  const visibilityValue =
    team.visibility === 'team' ? 'team' : 'private'
  const isServerAdmin = user?.role === 'admin'
  const currentRole: ProjectRole = user
    ? roleFromTeam(team, user.id, isServerAdmin)
    : 'viewer'
  const canManageMembers =
    canManage &&
    (currentRole === 'owner' ||
      currentRole === 'manager' ||
      isServerAdmin)
  const canAssignManager = currentRole === 'owner' || isServerAdmin
  const canTransfer = canAssignManager
  const roleOptions = canAssignManager
    ? [
        { value: 'manager', label: t('projectAcl.manager') },
        { value: 'editor', label: t('projectAcl.editor') },
        { value: 'viewer', label: t('projectAcl.viewer') }
      ]
    : [
        { value: 'editor', label: t('projectAcl.editor') },
        { value: 'viewer', label: t('projectAcl.viewer') }
      ]

  const pendingByUser = new Map(
    requests
      .filter((record) => record.status === 'pending')
      .map((record) => [record.userId, record])
  )

  const update = (patch: Partial<ProjectAcl>): void => {
    setTeamState((current) => (current ? { ...current, ...patch } : current))
  }

  const candidates = users.filter((user) => user.id !== team.ownerId)

  const addMember = (): void => {
    if (!team || !newUser) return
    if (team.members.some((member) => member.userId === newUser)) return
    update({
      members: [...team.members, { userId: newUser, role: newRole }]
    })
    setNewUser('')
  }

  const removeMember = (userId: string): void => {
    if (!team) return
    update({ members: team.members.filter((m) => m.userId !== userId) })
  }

  const changeRole = (userId: string, role: AssignableRole): void => {
    if (!team) return
    update({
      members: team.members.map((member) =>
        member.userId === userId ? { ...member, role } : member
      )
    })
  }

  const save = async (): Promise<void> => {
    setBusy(true)
    setError(null)
    const ok = await saveTeam(
      projectId,
      {
        ...team,
        visibility: team.visibility === 'team' ? 'team' : 'private',
        editPolicy: 'members'
      },
      serverId
    )
    setBusy(false)
    if (ok) {
      onSaved?.()
    } else {
      setError(t('projectAcl.failed'))
    }
  }

  const refresh = async (): Promise<void> => {
    setBusy(true)
    setError(null)
    const next = await loadAll()
    if (!next) setError(t('projectAcl.failed'))
    const remote = useProjectStore.getState().remote
    if (remote?.projectId === projectId) {
      await refreshAccess(remote.serverId, remote.projectId)
    }
    setBusy(false)
  }

  const confirmTransfer = async (): Promise<void> => {
    if (!transferTarget) return
    setBusy(true)
    setError(null)
    const ok = await transferProject(
      projectId,
      {
        targetUserId: transferTarget,
        previousOwnerRole: transferRole
      },
      serverId
    )
    setBusy(false)
    if (ok) {
      setTransferTarget(null)
      await loadAll()
      onSaved?.()
    } else {
      setError(t('projectAcl.failed'))
    }
  }

  // 批准入口：未开启同时编辑时先确认（避免「批了但对方仍需等关项目」的隐形落差）
  const handleApprove = (userId: string): void => {
    if (!team.concurrentEdit) {
      setConcurrentPromptUserId(userId)
      return
    }
    void resolveRequest(userId, 'approve')
  }

  const approveWithConcurrent = async (): Promise<void> => {
    const userId = concurrentPromptUserId
    setConcurrentPromptUserId(null)
    if (!userId || !team) return
    setBusy(true)
    setError(null)
    const members = team.members.some((member) => member.userId === userId)
      ? team.members.map((member) =>
          member.userId === userId ? { ...member, role: 'editor' as const } : member
        )
      : [...team.members, { userId, role: 'editor' as const }]
    const ok = await saveTeam(
      projectId,
      { ...team, concurrentEdit: true, members },
      serverId
    )
    if (!ok) {
      setBusy(false)
      setError(t('projectAcl.failed'))
      return
    }
    await resolveRequest(userId, 'approve')
  }

  const resolveRequest = async (
    userId: string,
    decision: 'approve' | 'deny'
  ): Promise<void> => {
    setBusy(true)
    setError(null)
    try {
      await window.api.team.resolveAccessRequest(
        effectiveServerId,
        projectId,
        userId,
        decision
      )
      await loadAll()
      const remote = useProjectStore.getState().remote
      if (remote?.projectId === projectId) {
        await refreshAccess(remote.serverId, remote.projectId)
      }
    } catch (resolveError) {
      setError(
        resolveError instanceof Error
          ? resolveError.message
          : String(resolveError)
      )
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
    <div className="space-y-4">
      <section className="space-y-2">
        <div className="text-[12px] font-medium text-fg-muted">
          {t('projectAcl.accessSection')}
        </div>
        <Field
          label={t('projectAcl.visibility')}
          hint={t('projectAcl.visibilityHint')}
        >
          <Select
            value={visibilityValue}
            options={visibilityOptions}
            disabled={!canManageMembers}
            className="w-full"
            onChange={(value) =>
              update({ visibility: value as ProjectAcl['visibility'] })
            }
          />
        </Field>

        <div className="flex items-center justify-between gap-3 rounded-card border border-border bg-surface px-3 py-2.5">
          <div className="min-w-0">
            <div className="text-[12px] font-medium text-fg">
              {t('projectAcl.concurrentTitle')}
            </div>
            <div className="mt-0.5 text-[11px] leading-[1.5] text-fg-subtle">
              {t('projectAcl.concurrentDescription')}
            </div>
          </div>
          <Switch
            checked={team.concurrentEdit}
            size="md"
            disabled={!canManageMembers}
            label={t('projectAcl.concurrentTitle')}
            onChange={(checked) => update({ concurrentEdit: checked })}
          />
        </div>
      </section>

      <section className="space-y-2">
        <div className="text-[12px] font-medium text-fg-muted">
          {t('projectAcl.members')}
        </div>
        <div className="flex flex-col gap-0.5 rounded-card border border-border bg-surface p-1">
          <div className="grid h-9 grid-cols-[minmax(0,1fr)_120px_64px] items-center gap-2 rounded-md bg-surface-hover/45 px-3 text-xs">
            <span className="min-w-0 truncate">
              {memberName(users, team.ownerId)}
            </span>
            <span className="col-span-2 text-right text-[10.5px] text-fg-subtle">
              {t('projectAcl.owner')}
            </span>
          </div>
          {team.members.length === 0 ? (
            <div className="flex h-9 items-center px-3 text-xs text-fg-subtle">
              {t('projectAcl.emptyMembers')}
            </div>
          ) : (
            team.members.map((member) => {
              const pending = pendingByUser.get(member.userId)
              const highlighted = highlightUserId === member.userId
              return (
                <div
                  key={member.userId}
                  ref={(element) => {
                    rowRefs.current.set(member.userId, element)
                  }}
                  className={`grid min-h-9 grid-cols-[minmax(0,1fr)_120px_64px] items-center gap-2 rounded-md px-3 py-1 text-xs transition-colors hover:bg-surface-hover/45 ${
                    highlighted ? 'bg-surface-hover' : ''
                  }`}
                >
                  <span className="min-w-0 truncate">
                    {memberName(users, member.userId)}
                  </span>
                  {pending ? (
                    <div className="col-span-2 flex items-center justify-end gap-1">
                      <span className="shrink-0 rounded-full border border-border bg-surface-raised px-1.5 py-px text-[10px] text-fg-subtle">
                        {t('collab.accessPending')}
                      </span>
                      {canAssignManager ? (
                        <>
                          <Button
                            variant="secondary"
                            size="xs"
                            disabled={busy}
                            onClick={() => handleApprove(member.userId)}
                          >
                            {t('collab.accessApprove')}
                          </Button>
                          <Button
                            variant="ghost"
                            size="xs"
                            disabled={busy}
                            onClick={() =>
                              void resolveRequest(member.userId, 'deny')
                            }
                          >
                            {t('collab.accessDeny')}
                          </Button>
                        </>
                      ) : null}
                    </div>
                  ) : (
                    <>
                      {member.role === 'manager' && !canAssignManager ? (
                        <span className="text-[11px] text-fg-muted">
                          {t('projectAcl.manager')}
                        </span>
                      ) : (
                        <Select
                          size="sm"
                          value={member.role}
                          options={roleOptions}
                          disabled={!canManageMembers}
                          className="w-full"
                          onChange={(value) =>
                            changeRole(member.userId, value as AssignableRole)
                          }
                        />
                      )}
                      <div className="flex justify-end">
                        {canManageMembers &&
                        member.userId !== user?.id &&
                        (canAssignManager || member.role !== 'manager') ? (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={(event) => {
                              const rect =
                                event.currentTarget.getBoundingClientRect()
                              setMenuTarget({
                                userId: member.userId,
                                x: Math.max(8, rect.right - 180),
                                y: rect.bottom + 4
                              })
                            }}
                          >
                            {t('projectAcl.more')}
                          </Button>
                        ) : null}
                      </div>
                    </>
                  )}
                </div>
              )
            })
          )}
          {[...pendingByUser.values()]
            .filter(
              (record) =>
                record.userId !== team.ownerId &&
                !team.members.some((member) => member.userId === record.userId)
            )
            .map((record) => (
              <div
                key={record.id}
                ref={(element) => {
                  rowRefs.current.set(record.userId, element)
                }}
                className={`flex min-h-9 items-center gap-2 rounded-md px-3 py-1 text-xs transition-colors hover:bg-surface-hover/45 ${
                  highlightUserId === record.userId ? 'bg-surface-hover' : ''
                }`}
              >
                <span className="min-w-0 flex-1 truncate">
                  {memberName(users, record.userId)}
                </span>
                <span className="shrink-0 rounded-full border border-border bg-surface-raised px-1.5 py-px text-[10px] text-fg-subtle">
                  {t('collab.accessPending')}
                </span>
                {canAssignManager ? (
                  <>
                    <Button
                      variant="secondary"
                      size="xs"
                      disabled={busy}
                      onClick={() => handleApprove(record.userId)}
                    >
                      {t('collab.accessApprove')}
                    </Button>
                    <Button
                      variant="ghost"
                      size="xs"
                      disabled={busy}
                      onClick={() => void resolveRequest(record.userId, 'deny')}
                    >
                      {t('collab.accessDeny')}
                    </Button>
                  </>
                ) : null}
              </div>
            ))}
        </div>

      {menuTarget ? (
        <Menu
          open
          onClose={() => setMenuTarget(null)}
          x={menuTarget.x}
          y={menuTarget.y}
          width={180}
          placement="auto"
        >
          {(() => {
            const target = team.members.find(
              (member) => member.userId === menuTarget.userId
            )
            if (!target) return null
            const canRemove =
              canManageMembers &&
              target.userId !== user?.id &&
              (canAssignManager || target.role !== 'manager')
            return (
              <>
                {canTransfer ? (
                  <MenuItem
                    onSelect={() => {
                      setTransferTarget(target.userId)
                      setMenuTarget(null)
                    }}
                  >
                    {t('projectAcl.transferTitle')}
                  </MenuItem>
                ) : null}
                {canTransfer && canRemove ? <MenuSeparator /> : null}
                {canRemove ? (
                  <MenuItem
                    danger
                    onSelect={() => {
                      removeMember(target.userId)
                      setMenuTarget(null)
                    }}
                  >
                    {t('projectAcl.remove')}
                  </MenuItem>
                ) : null}
              </>
            )
          })()}
        </Menu>
      ) : null}

      {canManageMembers ? (
        <div className="grid grid-cols-[minmax(0,1fr)_120px_64px] items-end gap-2">
          <Field label={t('projectAcl.addMember')} className="min-w-0">
            <Select
              value={newUser}
              options={[
                { value: '', label: t('projectAcl.chooseUser') },
                ...candidates.map((user) => ({
                  value: user.id,
                  label: user.name
                }))
              ]}
              className="w-full"
              onChange={setNewUser}
            />
          </Field>
          <Field label={t('projectAcl.role')} className="min-w-0">
            <Select
              value={newRole}
              options={roleOptions}
              className="w-full"
              onChange={(value) => setNewRole(value as AssignableRole)}
            />
          </Field>
          <Button
            size="md"
            variant="secondary"
            className="w-full !px-0"
            disabled={!newUser}
            onClick={addMember}
          >
            {t('projectAcl.add')}
          </Button>
        </div>
      ) : null}
      </section>

      {error ? <div className="text-[11px] text-danger">{error}</div> : null}

      <div className="flex justify-end gap-2 pt-1">
        <Button
          variant="secondary"
          size="sm"
          disabled={busy}
          onClick={() => void refresh()}
        >
          {t('projectAcl.refresh')}
        </Button>
        {canManageMembers ? (
          <Button size="sm" disabled={busy || !team} onClick={() => void save()}>
            {t('projectAcl.save')}
          </Button>
        ) : null}
      </div>
    </div>

    <Dialog
      open={transferTarget !== null}
      onClose={() => setTransferTarget(null)}
      title={t('projectAcl.transferTitle')}
      size="sm"
      closeOnOverlayClick={false}
      footer={
        <>
          <Button
            variant="ghost"
            size="sm"
            disabled={busy}
            onClick={() => setTransferTarget(null)}
          >
            {t('actions.cancel')}
          </Button>
          <Button
            variant="danger"
            size="sm"
            disabled={busy}
            onClick={() => void confirmTransfer()}
          >
            {t('projectAcl.transfer')}
          </Button>
        </>
      }
    >
      <div className="space-y-3 text-xs leading-relaxed text-fg-subtle">
        <p className="m-0">
          {t('projectAcl.transferMessage', {
            name: transferTarget ? memberName(users, transferTarget) : ''
          })}
        </p>
        <Field label={t('projectAcl.previousOwnerRole')}>
          <Select
            value={transferRole}
            options={[
              { value: 'editor', label: t('projectAcl.editor') },
              { value: 'manager', label: t('projectAcl.manager') }
            ]}
            onChange={(value) =>
              setTransferRole(value as 'editor' | 'manager')
            }
          />
        </Field>
      </div>
    </Dialog>

    <Dialog
      open={concurrentPromptUserId !== null}
      onClose={() => setConcurrentPromptUserId(null)}
      title={t('collab.concurrentPromptTitle')}
      size="sm"
      closeOnOverlayClick={false}
      footer={
        <>
          <Button
            variant="ghost"
            size="sm"
            disabled={busy}
            onClick={() => setConcurrentPromptUserId(null)}
          >
            {t('actions.cancel')}
          </Button>
          <Button
            variant="secondary"
            size="sm"
            disabled={busy}
            onClick={() => {
              const userId = concurrentPromptUserId
              setConcurrentPromptUserId(null)
              if (userId) void resolveRequest(userId, 'approve')
            }}
          >
            {t('collab.accessApproveOnly')}
          </Button>
          <Button
            size="sm"
            disabled={busy}
            onClick={() => void approveWithConcurrent()}
          >
            {t('collab.accessApproveWithConcurrent')}
          </Button>
        </>
      }
    >
      <div className="text-xs leading-relaxed text-fg-subtle">
        {t('collab.concurrentPromptBody')}
      </div>
    </Dialog>
    </>
  )
}
