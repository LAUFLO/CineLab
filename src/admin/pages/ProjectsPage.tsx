import { useEffect, useState } from 'react'
import type {
  AdminProjectDetail,
  AdminProjectRow,
  AdminTrashEntry
} from '@shared/admin-schema'
import type { ProjectAcl } from '@shared/team-schema'
import {
  deleteProject,
  downloadProjectExport,
  forceReleaseLease,
  getProjectDetail,
  getProjects,
  getTrash,
  getUsers,
  purgeTrash,
  renameProject,
  restoreTrash,
  updateProjectTeam,
  AdminApiError
} from '../api'
import { useAdminResource } from '../useAdminResource'
import { useI18n } from '../i18n'
import { useToast } from '../components/Toast'
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  Field,
  Input,
  LoadingState,
  PageHeader,
  Pagination,
  SearchInput,
  Select,
  Switch
} from '../components/ui'
import { ConfirmDialog, Dialog } from '../components/Dialog'
import {
  clampPage,
  filterProjects,
  formatBytes,
  formatDate,
  paginate
} from '../model'

type MemberRole = 'editor' | 'viewer'

export function ProjectsPage() {
  const { t, locale } = useI18n()
  const { showToast } = useToast()
  const resource = useAdminResource(getProjects)
  const { data, loading, error, reload } = resource
  const usersRes = useAdminResource(getUsers)
  const trashRes = useAdminResource(getTrash)
  const [view, setView] = useState<'projects' | 'trash'>('projects')
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(10)
  const [detailId, setDetailId] = useState<string | null>(null)
  const [dialogMode, setDialogMode] = useState<'detail' | 'edit'>('detail')
  const [detail, setDetail] = useState<AdminProjectDetail | null>(null)
  const [detailError, setDetailError] = useState('')
  const [deleteTarget, setDeleteTarget] = useState<AdminProjectRow | null>(null)
  const [restoreTarget, setRestoreTarget] = useState<AdminTrashEntry | null>(
    null
  )
  const [purgeTarget, setPurgeTarget] = useState<AdminTrashEntry | null>(null)
  const [forceReleaseOpen, setForceReleaseOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [nameDraft, setNameDraft] = useState('')
  const [teamDraft, setTeamDraft] = useState<ProjectAcl | null>(null)
  const [newMemberId, setNewMemberId] = useState('')
  const [newMemberRole, setNewMemberRole] = useState<MemberRole>('editor')

  const applyDetail = (next: AdminProjectDetail): void => {
    setDetail(next)
    setNameDraft(next.project.name)
    setTeamDraft(
      next.team
        ? (JSON.parse(JSON.stringify(next.team)) as ProjectAcl)
        : null
    )
    setNewMemberId('')
  }

  useEffect(() => {
    if (!detailId) return
    let active = true
    setDetail(null)
    setDetailError('')
    getProjectDetail(detailId)
      .then((result) => {
        if (active) applyDetail(result)
      })
      .catch((reason: unknown) => {
        if (active) {
          setDetailError(
            reason instanceof AdminApiError ? reason.message : String(reason)
          )
        }
      })
    return () => {
      active = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [detailId])

  const refreshDetail = async (): Promise<void> => {
    if (!detailId) return
    try {
      applyDetail(await getProjectDetail(detailId))
    } catch (reason) {
      showToast(reason instanceof AdminApiError ? reason.message : String(reason), 'error')
    }
  }

  const errorText = (reason: unknown): string =>
    reason instanceof AdminApiError ? reason.message : String(reason)

  const confirmDelete = async (): Promise<void> => {
    if (!deleteTarget) return
    setBusy(true)
    try {
      await deleteProject(deleteTarget.id)
      showToast(t('projects.deleted'), 'success')
      setDeleteTarget(null)
      reload()
      trashRes.reload()
    } catch (reason) {
      showToast(errorText(reason), 'error')
    } finally {
      setBusy(false)
    }
  }

  const confirmRestore = async (): Promise<void> => {
    if (!restoreTarget) return
    setBusy(true)
    try {
      await restoreTrash(restoreTarget.entry)
      showToast(t('projects.restored'), 'success')
      setRestoreTarget(null)
      trashRes.reload()
      reload()
    } catch (reason) {
      showToast(errorText(reason), 'error')
    } finally {
      setBusy(false)
    }
  }

  const confirmPurge = async (): Promise<void> => {
    if (!purgeTarget) return
    setBusy(true)
    try {
      await purgeTrash(purgeTarget.entry)
      showToast(t('projects.purged'), 'success')
      setPurgeTarget(null)
      trashRes.reload()
    } catch (reason) {
      showToast(errorText(reason), 'error')
    } finally {
      setBusy(false)
    }
  }

  const saveName = async (): Promise<void> => {
    if (!detail) return
    const name = nameDraft.trim()
    if (!name) {
      showToast(t('projects.nameRequired'), 'error')
      return
    }
    if (name === detail.project.name) return
    setBusy(true)
    try {
      await renameProject(detail.project.id, name)
      showToast(t('projects.renamed'), 'success')
      reload()
      await refreshDetail()
    } catch (reason) {
      showToast(errorText(reason), 'error')
    } finally {
      setBusy(false)
    }
  }

  const saveTeam = async (): Promise<void> => {
    if (!detail || !teamDraft) return
    setBusy(true)
    try {
      const saved = await updateProjectTeam(detail.project.id, teamDraft)
      setTeamDraft(saved)
      setDetail({ ...detail, team: saved })
      showToast(t('projects.teamSaved'), 'success')
    } catch (reason) {
      showToast(errorText(reason), 'error')
    } finally {
      setBusy(false)
    }
  }

  const confirmForceRelease = async (): Promise<void> => {
    if (!detail) return
    setBusy(true)
    try {
      await forceReleaseLease(detail.project.id)
      showToast(t('projects.leaseReleased'), 'success')
      setForceReleaseOpen(false)
      await refreshDetail()
    } catch (reason) {
      showToast(errorText(reason), 'error')
    } finally {
      setBusy(false)
    }
  }

  const exportZip = async (): Promise<void> => {
    if (!detail) return
    setBusy(true)
    try {
      await downloadProjectExport(detail.project.id, detail.project.name)
    } catch (reason) {
      showToast(errorText(reason), 'error')
    } finally {
      setBusy(false)
    }
  }

  const users = usersRes.data?.users ?? []
  const userName = (userId: string): string =>
    users.find((user) => user.id === userId)?.name ?? userId
  const addCandidates = teamDraft
    ? users.filter(
        (user) =>
          user.id !== teamDraft.ownerId &&
          !teamDraft.members.some((member) => member.userId === user.id)
      )
    : []

  if (loading && !data) return <LoadingState />
  if (error && !data) {
    return (
      <ErrorState
        message={error.status === 0 ? t('error.network') : error.message}
        onRetry={reload}
      />
    )
  }
  if (!data) return null

  const filtered = filterProjects(data.projects, query)
  const safePage = clampPage(page, filtered.length, pageSize)
  const rows = paginate(filtered, safePage, pageSize)
  const trashItems = trashRes.data?.items ?? []

  return (
    <div data-testid="admin-page-projects">
      <PageHeader
        title={t('projects.title')}
        description={t('projects.description')}
      />

      <div className="adm-toolbar" style={{ marginBottom: 12 }}>
        <Button
          size="sm"
          variant={view === 'projects' ? 'primary' : 'secondary'}
          onClick={() => setView('projects')}
        >
          {t('projects.title')}
        </Button>
        <Button
          size="sm"
          variant={view === 'trash' ? 'primary' : 'secondary'}
          onClick={() => setView('trash')}
        >
          {t('projects.trash')}
          {trashItems.length > 0 ? ` (${trashItems.length})` : ''}
        </Button>
      </div>

      {view === 'trash' ? (
        <Card>
          {trashRes.loading && !trashRes.data ? (
            <LoadingState />
          ) : trashRes.error && !trashRes.data ? (
            <ErrorState
              message={
                trashRes.error.status === 0
                  ? t('error.network')
                  : trashRes.error.message
              }
              onRetry={trashRes.reload}
            />
          ) : trashItems.length === 0 ? (
            <EmptyState message={t('projects.trashEmpty')} />
          ) : (
            <div className="adm-table-wrap">
              <table className="adm-table">
                <thead>
                  <tr>
                    <th>{t('projects.name')}</th>
                    <th>{t('projects.deletedAt')}</th>
                    <th>{t('common.actions')}</th>
                  </tr>
                </thead>
                <tbody>
                  {trashItems.map((item) => (
                    <tr key={item.entry} data-testid="admin-trash-row">
                      <td>
                        {item.name}
                        <div>
                          <code>{item.projectId}</code>
                        </div>
                      </td>
                      <td>{formatDate(new Date(item.deletedAt).toISOString(), locale)}</td>
                      <td>
                        <div className="adm-row-actions">
                          <Button
                            size="xs"
                            variant="secondary"
                            onClick={() => setRestoreTarget(item)}
                          >
                            {t('projects.restore')}
                          </Button>
                          <Button
                            size="xs"
                            variant="danger"
                            data-testid="admin-trash-purge"
                            onClick={() => setPurgeTarget(item)}
                          >
                            {t('projects.purge')}
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      ) : (
        <Card>
          <div className="adm-toolbar">
            <SearchInput
              value={query}
              onChange={(value) => {
                setQuery(value)
                setPage(1)
              }}
              placeholder={t('projects.search')}
            />
            <Select
              value={String(pageSize)}
              options={[
                { value: '10', label: t('common.pageSize', { size: 10 }) },
                { value: '20', label: t('common.pageSize', { size: 20 }) },
                { value: '50', label: t('common.pageSize', { size: 50 }) }
              ]}
              onChange={(event) => {
                setPageSize(Number(event.target.value))
                setPage(1)
              }}
            />
          </div>

          {rows.length === 0 ? (
            <EmptyState message={t('projects.empty')} />
          ) : (
            <div className="adm-table-wrap">
              <table className="adm-table">
                <thead>
                  <tr>
                    <th>{t('projects.name')}</th>
                    <th>{t('common.id')}</th>
                    <th>{t('projects.canvases')}</th>
                    <th>{t('projects.size')}</th>
                    <th>{t('projects.updated')}</th>
                    <th>{t('common.actions')}</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((project) => (
                    <tr key={project.id} data-testid="admin-project-row">
                      <td>{project.name}</td>
                      <td>
                        <code>{project.id}</code>
                      </td>
                      <td>{project.canvasCount}</td>
                      <td>{formatBytes(project.bytes)}</td>
                      <td>{formatDate(project.updatedAt, locale)}</td>
                      <td>
                        <div className="adm-row-actions">
                          <Button
                            size="xs"
                            variant="ghost"
                            onClick={() => {
                              setDialogMode('detail')
                              setDetailId(project.id)
                            }}
                          >
                            {t('projects.detail')}
                          </Button>
                          <Button
                            size="xs"
                            variant="secondary"
                            data-testid="admin-project-edit"
                            onClick={() => {
                              setDialogMode('edit')
                              setDetailId(project.id)
                            }}
                          >
                            {t('projects.edit')}
                          </Button>
                          <Button
                            size="xs"
                            variant="danger"
                            data-testid="admin-project-delete"
                            onClick={() => setDeleteTarget(project)}
                          >
                            {t('projects.delete')}
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <Pagination
            page={safePage}
            pageSize={pageSize}
            total={filtered.length}
            onPageChange={setPage}
          />
        </Card>
      )}

      <Dialog
        open={detailId !== null}
        title={
          dialogMode === 'detail'
            ? t('projects.detailTitle')
            : t('projects.editTitle')
        }
        onClose={() => setDetailId(null)}
      >
        {detailError ? (
          <div className="adm-alert adm-alert-danger">{detailError}</div>
        ) : !detail ? (
          <LoadingState />
        ) : (
          <div className="adm-detail">
            {dialogMode === 'detail' ? (
              <div className="adm-detail-row">
                <span>{t('projects.name')}</span>
                <strong>{detail.project.name}</strong>
              </div>
            ) : (
              <Field label={t('projects.name')}>
                <div className="adm-row-actions">
                  <Input
                    style={{ flex: '1 1 auto', minWidth: 0 }}
                    value={nameDraft}
                    onChange={(event) => setNameDraft(event.target.value)}
                  />
                  <Button
                    size="sm"
                    variant="secondary"
                    style={{ flexShrink: 0 }}
                    disabled={
                      busy ||
                      !nameDraft.trim() ||
                      nameDraft.trim() === detail.project.name
                    }
                    onClick={() => void saveName()}
                  >
                    {t('projects.rename')}
                  </Button>
                </div>
              </Field>
            )}

            <div className="adm-detail-row">
              <span>{t('common.id')}</span>
              <code>{detail.project.id}</code>
            </div>
            <div className="adm-detail-row">
              <span>{t('projects.canvases')}</span>
              <span>{detail.project.canvasCount}</span>
            </div>
            <div className="adm-detail-row">
              <span>{t('projects.size')}</span>
              <span>{formatBytes(detail.project.bytes)}</span>
            </div>
            <div className="adm-detail-row">
              <span>{t('projects.updated')}</span>
              <span>{formatDate(detail.project.updatedAt, locale)}</span>
            </div>

            {dialogMode === 'detail' ? (
              <>
                <h3>{t('projects.team')}</h3>
                {!teamDraft ? (
                  <div className="adm-alert">
                    {t('projects.teamEmpty')}
                  </div>
                ) : (
                  <>
                    <div className="adm-detail-row">
                      <span>{t('projects.visibility')}</span>
                      <span>
                        {t(
                          teamDraft.visibility === 'private'
                            ? 'projects.visibilityPrivate'
                            : teamDraft.visibility === 'members'
                              ? 'projects.visibilityMembers'
                              : 'projects.visibilityTeam'
                        )}
                      </span>
                    </div>
                    <div className="adm-detail-row">
                      <span>{t('projects.editPolicy')}</span>
                      <span>
                        {t(
                          teamDraft.editPolicy === 'owner'
                            ? 'projects.editOwner'
                            : teamDraft.editPolicy === 'members'
                              ? 'projects.editMembers'
                              : 'projects.editTeam'
                        )}
                      </span>
                    </div>
                    <div className="adm-detail-row">
                      <span>{t('projects.concurrentEdit')}</span>
                      <span>
                        {teamDraft.concurrentEdit
                          ? t('common.yes')
                          : t('common.no')}
                      </span>
                    </div>
                    <div className="adm-detail-row">
                      <span>{t('projects.owner')}</span>
                      <strong>{userName(teamDraft.ownerId)}</strong>
                    </div>
                    {teamDraft.members.map((member) => (
                      <div className="adm-detail-row" key={member.userId}>
                        <span style={{ flex: '1 1 auto', minWidth: 0 }}>
                          {userName(member.userId)}
                        </span>
                        <span>
                          {member.role === 'editor'
                            ? t('projects.editor')
                            : t('projects.viewer')}
                        </span>
                      </div>
                    ))}
                  </>
                )}

                <h3>{t('projects.leaseTitle')}</h3>
                {detail.lease ? (
                  <>
                    <div className="adm-detail-row">
                      <span>{t('projects.leaseHolder')}</span>
                      <span>
                        {detail.lease.userName ??
                          userName(detail.lease.userId)}
                      </span>
                    </div>
                    <div className="adm-detail-row">
                      <span>{t('projects.leaseExpires')}</span>
                      <span>
                        {formatDate(
                          new Date(detail.lease.expiresAt).toISOString(),
                          locale
                        )}
                      </span>
                    </div>
                  </>
                ) : (
                  <div className="adm-alert">
                    {t('projects.leaseNone')}
                  </div>
                )}
              </>
            ) : (
              <>
                <h3>{t('projects.team')}</h3>
            {!teamDraft ? (
              <div className="adm-alert">{t('projects.teamEmpty')}</div>
            ) : (
              <>
                <Field label={t('projects.visibility')}>
                  <Select
                    value={teamDraft.visibility}
                    options={[
                      { value: 'private', label: t('projects.visibilityPrivate') },
                      { value: 'members', label: t('projects.visibilityMembers') },
                      { value: 'team', label: t('projects.visibilityTeam') }
                    ]}
                    onChange={(event) =>
                      setTeamDraft({
                        ...teamDraft,
                        visibility: event.target.value as ProjectAcl['visibility']
                      })
                    }
                  />
                </Field>
                <Field label={t('projects.editPolicy')}>
                  <Select
                    value={teamDraft.editPolicy}
                    options={[
                      { value: 'owner', label: t('projects.editOwner') },
                      { value: 'members', label: t('projects.editMembers') },
                      { value: 'team', label: t('projects.editTeam') }
                    ]}
                    onChange={(event) =>
                      setTeamDraft({
                        ...teamDraft,
                        editPolicy: event.target.value as ProjectAcl['editPolicy']
                      })
                    }
                  />
                </Field>
                <Switch
                  checked={teamDraft.concurrentEdit}
                  label={t('projects.concurrentEdit')}
                  onChange={(checked) =>
                    setTeamDraft({ ...teamDraft, concurrentEdit: checked })
                  }
                />

                <div className="adm-detail-row">
                  <span>{t('projects.owner')}</span>
                  <strong>{userName(teamDraft.ownerId)}</strong>
                </div>
                {teamDraft.members.map((member) => (
                  <div
                    className="adm-detail-row"
                    key={member.userId}
                    style={{ alignItems: 'center' }}
                  >
                    <span style={{ flex: '1 1 auto', minWidth: 0 }}>
                      {userName(member.userId)}
                    </span>
                    <span
                      className="adm-row-actions"
                      style={{ flexShrink: 0 }}
                    >
                      <Select
                        style={{ width: 140, flexShrink: 0 }}
                        value={member.role}
                        options={[
                          { value: 'editor', label: t('projects.editor') },
                          { value: 'viewer', label: t('projects.viewer') }
                        ]}
                        onChange={(event) =>
                          setTeamDraft({
                            ...teamDraft,
                            members: teamDraft.members.map((item) =>
                              item.userId === member.userId
                                ? { ...item, role: event.target.value as MemberRole }
                                : item
                            )
                          })
                        }
                      />
                      <Button
                        size="xs"
                        variant="ghost"
                        style={{ flexShrink: 0 }}
                        onClick={() =>
                          setTeamDraft({
                            ...teamDraft,
                            members: teamDraft.members.filter(
                              (item) => item.userId !== member.userId
                            )
                          })
                        }
                      >
                        {t('projects.removeMember')}
                      </Button>
                    </span>
                  </div>
                ))}

                <div
                  className="adm-row-actions"
                  style={{ flexWrap: 'wrap' }}
                >
                  <Select
                    style={{ flex: '1 1 180px', minWidth: 140 }}
                    value={newMemberId}
                    options={[
                      { value: '', label: t('projects.chooseUser') },
                      ...addCandidates.map((user) => ({
                        value: user.id,
                        label: user.name
                      }))
                    ]}
                    onChange={(event) => setNewMemberId(event.target.value)}
                  />
                  <Select
                    style={{ width: 130, flexShrink: 0 }}
                    value={newMemberRole}
                    options={[
                      { value: 'editor', label: t('projects.editor') },
                      { value: 'viewer', label: t('projects.viewer') }
                    ]}
                    onChange={(event) =>
                      setNewMemberRole(event.target.value as MemberRole)
                    }
                  />
                  <Button
                    size="sm"
                    variant="secondary"
                    style={{ flexShrink: 0 }}
                    disabled={!newMemberId}
                    onClick={() => {
                      setTeamDraft({
                        ...teamDraft,
                        members: [
                          ...teamDraft.members,
                          { userId: newMemberId, role: newMemberRole }
                        ]
                      })
                      setNewMemberId('')
                    }}
                  >
                    {t('projects.addMember')}
                  </Button>
                </div>

                <div
                  className="adm-row-actions"
                  style={{ justifyContent: 'flex-end' }}
                >
                  <Button size="sm" disabled={busy} onClick={() => void saveTeam()}>
                    {t('projects.saveTeam')}
                  </Button>
                </div>
              </>
            )}

            <h3>{t('projects.leaseTitle')}</h3>
            {detail.lease ? (
              <>
                <div className="adm-detail-row">
                  <span>{t('projects.leaseHolder')}</span>
                  <span>
                    {detail.lease.userName ?? userName(detail.lease.userId)}
                  </span>
                </div>
                <div className="adm-detail-row">
                  <span>{t('projects.leaseExpires')}</span>
                  <span>
                    {formatDate(new Date(detail.lease.expiresAt).toISOString(), locale)}
                  </span>
                </div>
                <div className="adm-row-actions">
                  <Button
                    size="sm"
                    variant="danger"
                    disabled={busy}
                    onClick={() => setForceReleaseOpen(true)}
                  >
                    {t('projects.forceRelease')}
                  </Button>
                </div>
              </>
            ) : (
              <div className="adm-alert">{t('projects.leaseNone')}</div>
            )}

              </>
            )}

            {dialogMode === 'detail' ? (
              <>
                <h3>{t('projects.rawMeta')}</h3>
                <div className="adm-row-actions">
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={busy}
                    onClick={() => void exportZip()}
                  >
                    {t('projects.export')}
                  </Button>
                </div>
                <pre className="adm-code">
                  {JSON.stringify(detail.meta, null, 2)}
                </pre>
              </>
            ) : null}
          </div>
        )}
      </Dialog>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={t('projects.deleteTitle')}
        message={
          deleteTarget
            ? t('projects.deleteMessage', { name: deleteTarget.name })
            : ''
        }
        confirmLabel={t('projects.delete')}
        danger
        busy={busy}
        onConfirm={() => void confirmDelete()}
        onClose={() => setDeleteTarget(null)}
      />

      <ConfirmDialog
        open={Boolean(restoreTarget)}
        title={t('projects.restoreTitle')}
        message={
          restoreTarget
            ? t('projects.restoreMessage', { name: restoreTarget.name })
            : ''
        }
        confirmLabel={t('projects.restore')}
        busy={busy}
        onConfirm={() => void confirmRestore()}
        onClose={() => setRestoreTarget(null)}
      />

      <ConfirmDialog
        open={Boolean(purgeTarget)}
        title={t('projects.purgeTitle')}
        message={
          purgeTarget
            ? t('projects.purgeMessage', { name: purgeTarget.name })
            : ''
        }
        confirmLabel={t('projects.purge')}
        danger
        busy={busy}
        onConfirm={() => void confirmPurge()}
        onClose={() => setPurgeTarget(null)}
      />

      <ConfirmDialog
        open={forceReleaseOpen}
        title={t('projects.forceReleaseTitle')}
        message={
          detail?.lease
            ? t('projects.forceReleaseMessage', {
                name: detail.lease.userName ?? userName(detail.lease.userId)
              })
            : ''
        }
        confirmLabel={t('projects.forceRelease')}
        danger
        busy={busy}
        onConfirm={() => void confirmForceRelease()}
        onClose={() => setForceReleaseOpen(false)}
      />
    </div>
  )
}
