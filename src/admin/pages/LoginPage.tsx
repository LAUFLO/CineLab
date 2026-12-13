import { useState, type FormEvent } from 'react'
import { AdminApiError, clearToken, login, logout, setToken } from '../api'
import { useI18n } from '../i18n'
import { Button, Field, Input } from '../components/ui'
import { AdminWordmark } from '../components/Brand'
import type { ServerUser } from '@shared/team-schema'

export function LoginPage({
  onSuccess,
  theme,
  onToggleTheme
}: {
  onSuccess: (user: ServerUser) => void
  theme: 'dark' | 'light'
  onToggleTheme: () => void
}) {
  const { t, toggleLocale } = useI18n()
  const [name, setName] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async (event: FormEvent): Promise<void> => {
    event.preventDefault()
    if (!name.trim() || !password) {
      setError(t('login.invalid'))
      return
    }
    setBusy(true)
    setError('')
    try {
      const result = await login(name.trim(), password)
      setToken(result.token)
      if (result.user.role !== 'admin') {
        await logout()
        clearToken()
        throw new Error(t('login.adminRequired'))
      }
      onSuccess(result.user)
    } catch (reason) {
      if (reason instanceof AdminApiError) {
        setError(
          reason.status === 0
            ? t('error.network')
            : reason.status === 401
              ? t('login.invalid')
              : reason.status === 403
                ? t('error.forbidden')
                : reason.message
        )
      } else {
        setError(reason instanceof Error ? reason.message : String(reason))
      }
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="adm-login" data-testid="admin-login">
      <div className="adm-login-actions">
        <Button size="xs" variant="ghost" onClick={toggleLocale}>
          {t('app.language')}
        </Button>
        <Button size="xs" variant="ghost" onClick={onToggleTheme}>
          {theme === 'dark' ? t('app.themeLight') : t('app.themeDark')}
        </Button>
      </div>
      <form className="adm-login-card" onSubmit={(event) => void submit(event)}>
        <div className="adm-brand adm-login-brand">
          <AdminWordmark height={28} />
        </div>
        <div className="adm-login-heading">
          <h1>{t('login.title')}</h1>
          <p>{t('login.subtitle')}</p>
        </div>
        {error ? (
          <div className="adm-alert adm-alert-danger" role="alert">
            {error}
          </div>
        ) : null}
        <Field label={t('login.username')} htmlFor="admin-name">
          <Input
            id="admin-name"
            name="username"
            autoComplete="username"
            autoFocus
            value={name}
            data-testid="admin-login-name"
            onChange={(event) => setName(event.target.value)}
          />
        </Field>
        <Field label={t('login.password')} htmlFor="admin-password">
          <Input
            id="admin-password"
            name="password"
            type="password"
            autoComplete="current-password"
            value={password}
            data-testid="admin-login-password"
            onChange={(event) => setPassword(event.target.value)}
          />
        </Field>
        <Button
          type="submit"
          variant="primary"
          disabled={busy}
          data-testid="admin-login-submit"
        >
          {busy ? t('login.signingIn') : t('login.submit')}
        </Button>
        <p className="adm-login-hint">{t('login.hint')}</p>
      </form>
    </main>
  )
}
