import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type {
  AccessRequestRecord,
  ProjectAcl,
  ServerUser
} from '@shared/team-schema'
import { Button, Dialog, Field, Select, Switch } from '../components/ui'
import { useProjectStore } from '../stores/project'
import { useTeamStore } from '../stores/team'

type MemberRole = 'editor' | 'viewer'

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
  const refreshAccess = useTeamStore((state) => state.refreshAccess)
  const activeServerId = useTeamStore((state) => state.activeServerId)
  const effectiveServerId = serverId ?? activeServerId ?? ''
  const [team, setTeamState] = useState<ProjectAcl | null>(null)
  const [requests, setRequests] = useState<AccessRequestRecord[]>([])
  const [newUser, setNewUser] = useState('')
  const [newRole, setNewRole] = useState<MemberRole>('editor')
  const [busy, setBusy] = useState(false)
  const [concurrentPromptUserId, setConcurrentPromptUserId] = useState<string | null>(null)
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
    { value: 'members', label: t('projectAcl.visibilityMembers') },
    { value: 'team', label: t('projectAcl.visibilityTeam') }
  ]
  const editOptions = [
    { value: 'owner', label: t('projectAcl.editOwner') },
    { value: 'members', label: t('projectAcl.editMembers') },
    { value: 'team', label: t('projectAcl.editTeam') }
  ]
  const roleOptions = [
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

  const changeRole = (userId: string, role: MemberRole): void => {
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
    const ok = await saveTeam(projectId, team, serverId)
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
      <div className="grid grid-cols-2 gap-3">
        <Field label={t('projectAcl.visibility')}>
          <Select
            value={team.visibility}
            options={visibilityOptions}
            disabled={!canManage}
            onChange={(value) =>
              update({ visibility: value as ProjectAcl['visibility'] })
            }
          />
        </Field>
        <Field label={t('projectAcl.editPolicy')}>
          <Select
            value={team.editPolicy}
            options={editOptions}
            disabled={!canManage}
            onChange={(value) =>
              update({ editPolicy: value as ProjectAcl['editPolicy'] })
            }
          />
        </Field>
      </div>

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
          disabled={!canManage}
          label={t('projectAcl.concurrentTitle')}
          onChange={(checked) => update({ concurrentEdit: checked })}
        />
      </div>

      <div>
        <div className="mb-2 text-[12px] font-medium">
          {t('projectAcl.members')}
        </div>
        <div className="overflow-hidden rounded-card border border-border bg-surface">
          <div className="flex items-center gap-2 border-b border-border px-3 py-2 text-xs">
            <span className="min-w-0 flex-1 truncate">
              {memberName(users, team.ownerId)}
            </span>
            <span className="text-[10.5px] text-fg-subtle">
              {t('projectAcl.owner')}
            </span>
          </div>
          {team.members.length === 0 ? (
            <div className="px-3 py-3 text-xs text-fg-subtle">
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
                  className={`flex items-center gap-2 border-b border-border px-3 py-2 text-xs last:border-b-0 ${
                    highlighted ? 'bg-surface-hover' : ''
                  }`}
                >
                  <span className="min-w-0 flex-1 truncate">
                    {memberName(users, member.userId)}
                  </span>
                  {pending ? (
                    <span className="shrink-0 rounded-full border border-border bg-surface-raised px-1.5 py-px text-[10px] text-fg-subtle">
                      {t('collab.accessPending')}
                    </span>
                  ) : null}
                  <Select
                    size="sm"
                    value={member.role}
                    options={roleOptions}
                    disabled={!canManage}
                    onChange={(value) =>
                      changeRole(member.userId, value as MemberRole)
                    }
                  />
                  {pending && canManage ? (
                    <>
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={busy}
                        onClick={() => handleApprove(member.userId)}
                      >
                        {t('collab.accessApprove')}
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={busy}
                        onClick={() => void resolveRequest(member.userId, 'deny')}
                      >
                        {t('collab.accessDeny')}
                      </Button>
                    </>
                  ) : null}
                  {canManage ? (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => removeMember(member.userId)}
                    >
                      {t('projectAcl.remove')}
                    </Button>
                  ) : null}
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
                className={`flex items-center gap-2 border-t border-border px-3 py-2 text-xs ${
                  highlightUserId === record.userId ? 'bg-surface-hover' : ''
                }`}
              >
                <span className="min-w-0 flex-1 truncate">
                  {memberName(users, record.userId)}
                </span>
                <span className="shrink-0 rounded-full border border-border bg-surface-raised px-1.5 py-px text-[10px] text-fg-subtle">
                  {t('collab.accessPending')}
                </span>
                {canManage ? (
                  <>
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={busy}
                      onClick={() => handleApprove(record.userId)}
                    >
                      {t('collab.accessApprove')}
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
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
      </div>

      {canManage ? (
        <div className="flex flex-wrap items-end gap-2">
          <Field label={t('projectAcl.addMember')} className="min-w-[180px] flex-1">
            <Select
              value={newUser}
              options={[
                { value: '', label: t('projectAcl.chooseUser') },
                ...candidates.map((user) => ({
                  value: user.id,
                  label: user.name
                }))
              ]}
              onChange={setNewUser}
            />
          </Field>
          <Field label={t('projectAcl.role')}>
            <Select
              value={newRole}
              options={roleOptions}
              onChange={(value) => setNewRole(value as MemberRole)}
            />
          </Field>
          <Button
            size="md"
            variant="secondary"
            disabled={!newUser}
            onClick={addMember}
          >
            {t('projectAcl.add')}
          </Button>
        </div>
      ) : null}

      {error ? <div className="text-[11px] text-danger">{error}</div> : null}

      <div className="flex justify-end gap-2">
        <Button
          variant="secondary"
          size="sm"
          disabled={busy}
          onClick={() => void refresh()}
        >
          {t('projectAcl.refresh')}
        </Button>
        {canManage ? (
          <Button size="sm" disabled={busy || !team} onClick={() => void save()}>
            {t('projectAcl.save')}
          </Button>
        ) : null}
      </div>
    </div>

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
