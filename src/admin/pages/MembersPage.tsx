import { useState } from 'react'
import type { AdminUserRow } from '@shared/admin-schema'
import {
  AdminApiError,
  getInvite,
  getUsers,
  resetUserPassword,
  rotateInvite,
  setUserRole,
  setUserStatus
} from '../api'
import { useAdminResource } from '../useAdminResource'
import { useI18n } from '../i18n'
import { useToast } from '../components/Toast'
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Field,
  Input,
  LoadingState,
  PageHeader,
  Pagination,
  SearchInput
} from '../components/ui'
import { ConfirmDialog, Dialog } from '../components/Dialog'
import {
  clampPage,
  filterUsers,
  formatDate,
  paginate
} from '../model'

interface MembersData {
  users: AdminUserRow[]
  inviteCode: string
}

export function MembersPage({ currentUserId }: { currentUserId: string }) {
  const { t, locale } = useI18n()
  const { showToast } = useToast()
  const resource = useAdminResource<MembersData>(async () => {
    const [users, invite] = await Promise.all([getUsers(), getInvite()])
    return { users: users.users, inviteCode: invite.inviteCode }
  })
  const { data, loading, error, reload, setData } = resource
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(1)
  const pageSize = 10
  const [statusTarget, setStatusTarget] = useState<{
    user: AdminUserRow
    status: 'active' | 'disabled'
  } | null>(null)
  const [resetTarget, setResetTarget] = useState<AdminUserRow | null>(null)
  const [roleTarget, setRoleTarget] = useState<{
    user: AdminUserRow
    role: 'admin' | 'member'
  } | null>(null)
  const [password, setPassword] = useState('')
  const [passwordError, setPasswordError] = useState('')
  const [rotateOpen, setRotateOpen] = useState(false)
  const [busy, setBusy] = useState(false)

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

  const filtered = filterUsers(data.users, query)
  const safePage = clampPage(page, filtered.length, pageSize)
  const rows = paginate(filtered, safePage, pageSize)
  const activeAdminCount = data.users.filter(
    (user) => user.role === 'admin' && user.status === 'active'
  ).length

  const changeStatus = async (): Promise<void> => {
    if (!statusTarget) return
    setBusy(true)
    try {
      await setUserStatus(statusTarget.user.id, statusTarget.status)
      showToast(t('members.statusDone'), 'success')
      setStatusTarget(null)
      reload()
    } catch (reason) {
      showToast(
        reason instanceof AdminApiError ? reason.message : String(reason),
        'error'
      )
    } finally {
      setBusy(false)
    }
  }

  const changeRole = async (): Promise<void> => {
    if (!roleTarget) return
    setBusy(true)
    try {
      await setUserRole(roleTarget.user.id, roleTarget.role)
      showToast(t('members.roleDone'), 'success')
      setRoleTarget(null)
      reload()
    } catch (reason) {
      showToast(
        reason instanceof AdminApiError ? reason.message : String(reason),
        'error'
      )
    } finally {
      setBusy(false)
    }
  }

  const submitReset = async (): Promise<void> => {
    if (!resetTarget) return
    if (password.length < 8) {
      setPasswordError(t('members.passwordTooShort'))
      return
    }
    setBusy(true)
    try {
      await resetUserPassword(resetTarget.id, password)
      showToast(t('members.resetDone'), 'success')
      setResetTarget(null)
      setPassword('')
      setPasswordError('')
    } catch (reason) {
      setPasswordError(
        reason instanceof AdminApiError ? reason.message : String(reason)
      )
    } finally {
      setBusy(false)
    }
  }

  const rotate = async (): Promise<void> => {
    setBusy(true)
    try {
      const result = await rotateInvite()
      setData({ ...data, inviteCode: result.inviteCode })
      setRotateOpen(false)
      showToast(t('members.rotated'), 'success')
    } catch (reason) {
      showToast(
        reason instanceof AdminApiError ? reason.message : String(reason),
        'error'
      )
    } finally {
      setBusy(false)
    }
  }

  const copyInvite = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(data.inviteCode)
    } catch {
      const area = document.createElement('textarea')
      area.value = data.inviteCode
      document.body.appendChild(area)
      area.select()
      document.execCommand('copy')
      area.remove()
    }
    showToast(t('common.copied'), 'success')
  }

  return (
    <div data-testid="admin-page-members">
      <PageHeader
        title={t('members.title')}
        description={t('members.description')}
      />

      <Card className="adm-invite-card">
        <div>
          <span className="adm-card-kicker">{t('members.invite')}</span>
          <code className="adm-invite-code" data-testid="admin-invite-code">
            {data.inviteCode}
          </code>
          <p className="adm-muted">{t('members.inviteHint')}</p>
        </div>
        <div className="adm-row-actions">
          <Button size="sm" variant="secondary" onClick={() => void copyInvite()}>
            {t('common.copy')}
          </Button>
          <Button
            size="sm"
            variant="secondary"
            data-testid="admin-rotate-invite"
            onClick={() => setRotateOpen(true)}
          >
            {t('members.rotate')}
          </Button>
        </div>
      </Card>

      <Card>
        <div className="adm-toolbar">
          <SearchInput
            value={query}
            onChange={(value) => {
              setQuery(value)
              setPage(1)
            }}
            placeholder={t('members.search')}
          />
        </div>

        {rows.length === 0 ? (
          <EmptyState message={t('members.empty')} />
        ) : (
          <div className="adm-table-wrap">
            <table className="adm-table">
              <thead>
                <tr>
                  <th>{t('members.name')}</th>
                  <th>{t('members.role')}</th>
                  <th>{t('common.status')}</th>
                  <th>{t('members.created')}</th>
                  <th>{t('common.actions')}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((user) => {
                  const active = user.status === 'active'
                  return (
                    <tr key={user.id} data-testid="admin-member-row">
                      <td>
                        <div className="adm-identity">
                          <strong>{user.name}</strong>
                          {user.id === currentUserId ? (
                            <Badge tone="accent">{t('members.self')}</Badge>
                          ) : null}
                        </div>
                        <code>{user.id}</code>
                      </td>
                      <td>
                        <Badge tone={user.role === 'admin' ? 'accent' : 'neutral'}>
                          {user.role === 'admin'
                            ? t('members.admin')
                            : t('members.member')}
                        </Badge>
                      </td>
                      <td>
                        <Badge tone={active ? 'success' : 'neutral'}>
                          {active ? t('members.active') : t('members.disabled')}
                        </Badge>
                      </td>
                      <td>{formatDate(user.createdAt, locale)}</td>
                      <td>
                        <div className="adm-row-actions">
                          <Button
                            size="xs"
                            variant={active ? 'danger' : 'secondary'}
                            disabled={user.id === currentUserId}
                            data-testid="admin-member-status"
                            onClick={() =>
                              setStatusTarget({
                                user,
                                status: active ? 'disabled' : 'active'
                              })
                            }
                          >
                            {active ? t('members.disable') : t('members.enable')}
                          </Button>
                          <Button
                            size="xs"
                            variant="ghost"
                            disabled={
                              user.id === currentUserId ||
                              (user.role === 'admin' && activeAdminCount <= 1)
                            }
                            title={
                              user.role === 'admin' && activeAdminCount <= 1
                                ? t('members.lastAdmin')
                                : undefined
                            }
                            onClick={() =>
                              setRoleTarget({
                                user,
                                role:
                                  user.role === 'admin' ? 'member' : 'admin'
                              })
                            }
                          >
                            {user.role === 'admin'
                              ? t('members.removeAdmin')
                              : t('members.makeAdmin')}
                          </Button>
                          <Button
                            size="xs"
                            variant="ghost"
                            data-testid="admin-member-reset"
                            onClick={() => {
                              setResetTarget(user)
                              setPassword('')
                              setPasswordError('')
                            }}
                          >
                            {t('members.resetPassword')}
                          </Button>
                        </div>
                      </td>
                    </tr>
                  )
                })}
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

      <ConfirmDialog
        open={Boolean(statusTarget)}
        title={
          statusTarget
            ? t('members.statusTitle', {
                action:
                  statusTarget.status === 'disabled'
                    ? t('members.disable')
                    : t('members.enable')
              })
            : ''
        }
        message={
          statusTarget
            ? t('members.statusMessage', {
                action:
                  statusTarget.status === 'disabled'
                    ? t('members.disable')
                    : t('members.enable'),
                name: statusTarget.user.name
              })
            : ''
        }
        confirmLabel={
          statusTarget?.status === 'disabled'
            ? t('members.disable')
            : t('members.enable')
        }
        danger={statusTarget?.status === 'disabled'}
        busy={busy}
        onConfirm={() => void changeStatus()}
        onClose={() => setStatusTarget(null)}
      />

      <ConfirmDialog
        open={Boolean(roleTarget)}
        title={
          roleTarget
            ? t('members.roleTitle', {
                action:
                  roleTarget.role === 'admin'
                    ? t('members.makeAdmin')
                    : t('members.removeAdmin')
              })
            : ''
        }
        message={
          roleTarget
            ? t('members.roleMessage', {
                action:
                  roleTarget.role === 'admin'
                    ? t('members.makeAdmin')
                    : t('members.removeAdmin'),
                name: roleTarget.user.name
              })
            : ''
        }
        confirmLabel={
          roleTarget?.role === 'admin'
            ? t('members.makeAdmin')
            : t('members.removeAdmin')
        }
        danger={roleTarget?.role === 'member'}
        busy={busy}
        onConfirm={() => void changeRole()}
        onClose={() => setRoleTarget(null)}
      />

      <Dialog
        open={Boolean(resetTarget)}
        title={t('members.resetTitle')}
        description={
          resetTarget
            ? t('members.resetMessage', { name: resetTarget.name })
            : ''
        }
        onClose={() => setResetTarget(null)}
        footer={
          <>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => setResetTarget(null)}
            >
              {t('common.cancel')}
            </Button>
            <Button
              size="sm"
              variant="primary"
              disabled={busy}
              onClick={() => void submitReset()}
            >
              {busy ? t('common.saving') : t('common.save')}
            </Button>
          </>
        }
      >
        <Field
          label={t('members.newPassword')}
          error={passwordError || undefined}
        >
          <Input
            type="password"
            autoComplete="new-password"
            value={password}
            data-testid="admin-reset-password"
            onChange={(event) => {
              setPassword(event.target.value)
              setPasswordError('')
            }}
          />
        </Field>
      </Dialog>

      <ConfirmDialog
        open={rotateOpen}
        title={t('members.rotateTitle')}
        message={t('members.rotateMessage')}
        confirmLabel={t('members.rotate')}
        busy={busy}
        onConfirm={() => void rotate()}
        onClose={() => setRotateOpen(false)}
      />
    </div>
  )
}
