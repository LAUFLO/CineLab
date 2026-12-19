import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type {
  ServerConnectionResult,
  ServerUser
} from '@shared/team-schema'
import { Button, Field, Input, SettingRow } from '../components/ui'
import { SettingGroup } from './SectionShell'
import { useTeamStore } from '../stores/team'
import { DeploymentGuideDialog } from './DeploymentGuideDialog'
import { TeamAuditDialog } from './TeamAuditDialog'

export function TeamSettingsSection() {
  const { t } = useTranslation('settings')
  const servers = useTeamStore((state) => state.servers)
  const activeServerId = useTeamStore((state) => state.activeServerId)
  const user = useTeamStore((state) => state.user)
  const loading = useTeamStore((state) => state.loading)
  const error = useTeamStore((state) => state.error)
  const loadServers = useTeamStore((state) => state.loadServers)
  const addServer = useTeamStore((state) => state.addServer)
  const removeServer = useTeamStore((state) => state.removeServer)
  const setActive = useTeamStore((state) => state.setActive)
  const login = useTeamStore((state) => state.login)
  const register = useTeamStore((state) => state.register)
  const logout = useTeamStore((state) => state.logout)

  const [name, setName] = useState('')
  const [url, setUrl] = useState('')
  const [loginName, setLoginName] = useState('')
  const [password, setPassword] = useState('')
  const [inviteCode, setInviteCode] = useState('')
  const [message, setMessage] = useState<ServerConnectionResult | null>(null)
  const [busy, setBusy] = useState(false)
  const [auditOpen, setAuditOpen] = useState(false)
  const [deploymentBusy, setDeploymentBusy] = useState(false)
  const [deploymentError, setDeploymentError] = useState<string | null>(null)
  const [deploymentGuidePath, setDeploymentGuidePath] = useState<string | null>(
    null
  )
  const [serverUsers, setServerUsers] = useState<
    Record<string, ServerUser | null>
  >({})
  const [selectedServerId, setSelectedServerId] = useState<string | null>(null)

  useEffect(() => {
    void loadServers()
  }, [loadServers])

  useEffect(() => {
    setSelectedServerId((prev) =>
      prev && servers.some((server) => server.id === prev)
        ? prev
        : activeServerId
    )
  }, [servers, activeServerId])

  useEffect(() => {
    let alive = true
    for (const server of servers) {
      void window.api.team
        .session(server.id)
        .then((session) => {
          if (alive) {
            setServerUsers((prev) => ({
              ...prev,
              [server.id]: session?.user ?? null
            }))
          }
        })
        .catch(() => {
          if (alive) {
            setServerUsers((prev) => ({ ...prev, [server.id]: null }))
          }
        })
    }
    return () => {
      alive = false
    }
  }, [servers, user, activeServerId])

  const activeServer = servers.find((server) => server.id === activeServerId)
  const viewedServer =
    servers.find((server) => server.id === selectedServerId) ?? activeServer
  const viewedUser: ServerUser | null = viewedServer
    ? viewedServer.id === activeServerId
      ? user
      : (serverUsers[viewedServer.id] ?? null)
    : null

  const test = async (): Promise<void> => {
    setBusy(true)
    setMessage(null)
    try {
      const result = await window.api.team.testConnection(url)
      setMessage(result)
    } catch (error) {
      setMessage({
        ok: false,
        message: error instanceof Error ? error.message : String(error)
      })
    } finally {
      setBusy(false)
    }
  }

  const save = async (): Promise<void> => {
    if (!name.trim() || !url.trim()) return
    setBusy(true)
    setMessage(null)
    try {
      await addServer({ name: name.trim(), url: url.trim() })
      setName('')
      setUrl('')
      setMessage({ ok: true, message: t('team.added') })
    } finally {
      setBusy(false)
    }
  }

  const downloadDeploymentSop = async (): Promise<void> => {
    setDeploymentBusy(true)
    setDeploymentError(null)
    try {
      const result = await window.api.team.downloadDeploymentSop()
      if (result.canceled || !result.path) return
      setDeploymentGuidePath(result.path)
    } catch (error) {
      setDeploymentError(error instanceof Error ? error.message : String(error))
    } finally {
      setDeploymentBusy(false)
    }
  }

  const submitLogin = async (): Promise<void> => {
    if (!activeServerId) return
    const ok = await login(activeServerId, {
      name: loginName.trim(),
      password
    })
    if (ok) {
      setPassword('')
      setMessage({ ok: true, message: t('team.signedIn') })
    }
  }

  const submitRegister = async (): Promise<void> => {
    if (!activeServerId) return
    const ok = await register(activeServerId, {
      name: loginName.trim(),
      password,
      inviteCode: inviteCode.trim()
    })
    if (ok) {
      setPassword('')
      setInviteCode('')
      setMessage({ ok: true, message: t('team.registered') })
    }
  }

  return (
    <section className="space-y-4">
      <div>
        <div className="text-[13px] font-semibold">{t('team.section')}</div>
        <p className="mt-1 text-xs leading-relaxed text-fg-subtle">
          {t('team.description')}
        </p>
      </div>

      <SettingGroup>
        {servers.length === 0 ? (
          <div className="rounded-md bg-surface-raised px-3 py-3 text-xs text-fg-subtle">
            {t('team.empty')}
          </div>
        ) : (
          servers.map((server) => (
            <SettingRow
              key={server.id}
              className={
                server.id === selectedServerId
                  ? '!border-border-selected !bg-[var(--ctl-selected-bg)] hover:!bg-[var(--ctl-selected-bg)]'
                  : undefined
              }
              title={
                <Button
                  type="button"
                  variant="ghost"
                  size="none"
                  className="h-auto !justify-start p-0 text-[12.5px] text-fg hover:text-fg"
                  onClick={() => setSelectedServerId(server.id)}
                >
                  {server.name}
                </Button>
              }
              hint={server.url}
            >
              <div className="flex items-center gap-1.5">
                {server.id === activeServerId ? (
                  <span className="text-[11px] text-success">
                    {t('team.active')}
                  </span>
                ) : serverUsers[server.id] ? (
                  <>
                    <span className="text-[11px] text-fg-subtle">
                      {t('team.signedIn')} ·{' '}
                      {serverUsers[server.id]?.role === 'admin'
                        ? t('team.roleAdmin')
                        : t('team.roleMember')}
                    </span>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => void setActive(server.id)}
                    >
                      {t('team.connect')}
                    </Button>
                  </>
                ) : (
                  <>
                    <span className="text-[11px] text-fg-subtle">
                      {t('team.notSignedIn')}
                    </span>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => void setActive(server.id)}
                    >
                      {t('team.connect')}
                    </Button>
                  </>
                )}
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => void removeServer(server.id)}
                >
                  {t('team.remove')}
                </Button>
              </div>
            </SettingRow>
          ))
        )}
      </SettingGroup>

      <div className="rounded-card border border-border bg-surface p-3">
        <div className="mb-2 text-[12.5px] font-medium">{t('team.addTitle')}</div>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t('team.name')}>
            <Input
              value={name}
              placeholder={t('team.namePlaceholder')}
              onChange={(event) => setName(event.target.value)}
            />
          </Field>
          <Field label={t('team.url')}>
            <Input
              value={url}
              placeholder="http://192.168.1.10:8788"
              onChange={(event) => setUrl(event.target.value)}
            />
          </Field>
        </div>
        <div className="mt-3 flex items-center gap-2">
          <Button
            size="sm"
            disabled={busy || !url.trim()}
            onClick={() => void test()}
          >
            {t('team.test')}
          </Button>
          <Button
            size="sm"
            variant="secondary"
            disabled={busy || !name.trim() || !url.trim()}
            onClick={() => void save()}
          >
            {t('team.add')}
          </Button>
          {message ? (
            <span
              className={`text-[11px] ${message.ok ? 'text-fg-muted' : 'text-danger'}`}
            >
              {message.message ??
                (message.ok
                  ? t('team.connected', { version: message.version ?? '' })
                  : t('team.failed'))}
            </span>
          ) : null}
        </div>
      </div>

      {viewedServer ? (
        <div className="rounded-card border border-border bg-surface p-3">
          <div className="mb-2 text-[12.5px] font-medium">
            {t('team.accountTitle', { name: viewedServer.name })}
          </div>
          {viewedUser ? (
            <div className="flex items-center gap-3 text-xs">
              <span className="text-fg">{viewedUser.name}</span>
              <span className="text-fg-subtle">
                {viewedUser.role === 'admin'
                  ? t('team.roleAdmin')
                  : t('team.roleMember')}
              </span>
              {viewedUser.role === 'admin' ? (
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() =>
                    void window.api.app.openExternal(
                      `${viewedServer.url.replace(/\/+$/, '')}/admin`
                    )
                  }
                >
                  {t('team.openAdmin')}
                </Button>
              ) : null}
              <Button
                size="sm"
                variant="ghost"
                className="ml-auto"
                onClick={() => void logout(viewedServer.id)}
              >
                {t('team.signOut')}
              </Button>
            </div>
          ) : viewedServer.id === activeServerId ? (
            <>
              <div className="grid grid-cols-2 gap-3">
                <Field label={t('team.username')}>
                  <Input
                    value={loginName}
                    onChange={(event) => setLoginName(event.target.value)}
                  />
                </Field>
                <Field label={t('team.password')}>
                  <Input
                    type="password"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                  />
                </Field>
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <Button
                  size="md"
                  disabled={loading || !loginName.trim() || !password}
                  onClick={() => void submitLogin()}
                >
                  {t('team.signIn')}
                </Button>
                <Input
                  value={inviteCode}
                  placeholder={t('team.inviteCode')}
                  className="!w-64"
                  onChange={(event) => setInviteCode(event.target.value)}
                />
                <Button
                  size="md"
                  variant="secondary"
                  disabled={
                    loading ||
                    !loginName.trim() ||
                    !password ||
                    !inviteCode.trim()
                  }
                  onClick={() => void submitRegister()}
                >
                  {t('team.register')}
                </Button>
              </div>
            </>
          ) : (
            <div className="flex items-center gap-2 text-xs text-fg-subtle">
              <span>{t('team.notSignedIn')}</span>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => void setActive(viewedServer.id)}
              >
                {t('team.connect')}
              </Button>
            </div>
          )}
          {error ? (
            <div className="mt-2 text-[11px] text-danger">{error}</div>
          ) : null}
        </div>
      ) : null}
      <div className="rounded-card border border-border bg-surface p-3">
        <div className="text-[12.5px] font-medium">{t('team.deployTitle')}</div>
        <p className="mt-1 text-[11px] leading-[1.6] text-fg-subtle">
          {t('team.deployHint')}
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            disabled={deploymentBusy}
            onClick={() => void downloadDeploymentSop()}
          >
            {deploymentBusy
              ? t('team.downloadDeploymentBusy')
              : t('team.downloadDeployment')}
          </Button>
          {deploymentError ? (
            <span className="text-[11px] text-danger">{deploymentError}</span>
          ) : null}
        </div>
      </div>

      {activeServer ? (
        <div className="flex justify-end gap-2">
          {user?.role === 'admin' ? (
            <Button
              size="sm"
              variant="secondary"
              onClick={() => setAuditOpen(true)}
            >
              {t('team.audit')}
            </Button>
          ) : null}
        </div>
      ) : null}
      <DeploymentGuideDialog
        open={Boolean(deploymentGuidePath)}
        path={deploymentGuidePath ?? ''}
        onClose={() => setDeploymentGuidePath(null)}
      />
      <TeamAuditDialog open={auditOpen} onClose={() => setAuditOpen(false)} />
    </section>
  )
}
