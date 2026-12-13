import { useCallback, useEffect, useRef, useState } from 'react'
import type { ServerUser } from '@shared/team-schema'
import {
  clearToken,
  getHealth,
  getToken,
  logout,
  me,
  setUnauthorizedHandler,
  type AdminHealth
} from './api'
import { useI18n, type MessageKey } from './i18n'
import { DirtyProvider } from './dirty'
import { useToast } from './components/Toast'
import { Badge, Button } from './components/ui'
import { AdminWordmark } from './components/Brand'
import { ConfirmDialog } from './components/Dialog'
import { LoginPage } from './pages/LoginPage'
import { OverviewPage } from './pages/OverviewPage'
import { ProjectsPage } from './pages/ProjectsPage'
import { MembersPage } from './pages/MembersPage'
import { BackupsPage } from './pages/BackupsPage'
import { StoragePage } from './pages/StoragePage'
import { BrandingPage } from './pages/BrandingPage'
import { SettingsPage } from './pages/SettingsPage'
import {
  parseAdminRoute,
  routeHash,
  type AdminRoute
} from './model'

type Theme = 'dark' | 'light'

const THEME_KEY = 'cinelab-admin-theme'
const NAV_ITEMS: Array<{ route: AdminRoute; label: MessageKey }> = [
  { route: 'overview', label: 'nav.overview' },
  { route: 'projects', label: 'nav.projects' },
  { route: 'members', label: 'nav.members' },
  { route: 'backups', label: 'nav.backups' },
  { route: 'storage', label: 'nav.storage' },
  { route: 'branding', label: 'nav.branding' },
  { route: 'settings', label: 'nav.settings' }
]

type PendingAction =
  | { kind: 'route'; route: AdminRoute }
  | { kind: 'refresh' }

function initialTheme(): Theme {
  const stored = localStorage.getItem(THEME_KEY)
  if (stored === 'dark' || stored === 'light') return stored
  return window.matchMedia('(prefers-color-scheme: light)').matches
    ? 'light'
    : 'dark'
}

export function App() {
  const { t, toggleLocale } = useI18n()
  const { showToast } = useToast()
  const [theme, setTheme] = useState<Theme>(initialTheme)
  const [tokenState, setTokenState] = useState(getToken())
  const [user, setUser] = useState<ServerUser | null>(null)
  const [booting, setBooting] = useState(Boolean(getToken()))
  const [route, setRoute] = useState<AdminRoute>(() =>
    parseAdminRoute(location.hash)
  )
  const [refreshKey, setRefreshKey] = useState(0)
  const [dirty, setDirty] = useState(false)
  const [pending, setPending] = useState<PendingAction | null>(null)
  const [userMenuOpen, setUserMenuOpen] = useState(false)
  const [health, setHealth] = useState<AdminHealth | null>(null)
  const userMenuRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    localStorage.setItem(THEME_KEY, theme)
  }, [theme])

  useEffect(() => {
    if (!location.hash) {
      history.replaceState(null, '', routeHash('overview'))
    }
    const onHashChange = (): void => {
      setRoute(parseAdminRoute(location.hash))
    }
    window.addEventListener('hashchange', onHashChange)
    return () => window.removeEventListener('hashchange', onHashChange)
  }, [])

  useEffect(() => {
    setUnauthorizedHandler(() => {
      clearToken()
      setTokenState('')
      setUser(null)
      setUserMenuOpen(false)
      showToast(t('error.unauthorized'), 'error')
    })
    return () => setUnauthorizedHandler(null)
  }, [showToast, t])

  useEffect(() => {
    if (!tokenState) {
      setBooting(false)
      return
    }
    let active = true
    me()
      .then((current) => {
        if (!active) return
        if (current.role !== 'admin') {
          clearToken()
          setTokenState('')
          setUser(null)
          return
        }
        setUser(current)
      })
      .catch(() => {
        if (!active) return
        clearToken()
        setTokenState('')
        setUser(null)
      })
      .finally(() => {
        if (active) setBooting(false)
      })
    return () => {
      active = false
    }
    // 只在首次挂载时恢复会话；登录成功后由 onSuccess 直接写入用户。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (!user) return
    void getHealth()
      .then(setHealth)
      .catch(() => setHealth(null))
  }, [user, refreshKey])

  useEffect(() => {
    if (!dirty) return
    const onBeforeUnload = (event: BeforeUnloadEvent): void => {
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => window.removeEventListener('beforeunload', onBeforeUnload)
  }, [dirty])

  useEffect(() => {
    if (!userMenuOpen) return
    const onPointerDown = (event: PointerEvent): void => {
      if (userMenuRef.current?.contains(event.target as Node)) return
      setUserMenuOpen(false)
    }
    document.addEventListener('pointerdown', onPointerDown)
    return () => document.removeEventListener('pointerdown', onPointerDown)
  }, [userMenuOpen])

  const go = useCallback((next: AdminRoute) => {
    if (location.hash !== routeHash(next)) {
      location.hash = routeHash(next)
    }
    setRoute(next)
  }, [])

  const navigate = useCallback(
    (next: AdminRoute) => {
      if (next === route) return
      if (dirty) {
        setPending({ kind: 'route', route: next })
        return
      }
      go(next)
    },
    [dirty, go, route]
  )

  const refresh = useCallback(() => {
    if (dirty) {
      setPending({ kind: 'refresh' })
      return
    }
    setRefreshKey((value) => value + 1)
  }, [dirty])

  const confirmDiscard = useCallback(() => {
    if (!pending) return
    setDirty(false)
    if (pending.kind === 'route') go(pending.route)
    else setRefreshKey((value) => value + 1)
    setPending(null)
  }, [go, pending])

  const signOut = useCallback(async () => {
    await logout()
    clearToken()
    setTokenState('')
    setUser(null)
    setUserMenuOpen(false)
  }, [])

  const loginSuccess = useCallback((current: ServerUser) => {
    setTokenState(getToken())
    setUser(current)
    setBooting(false)
  }, [])

  if (booting) {
    return (
      <div className="adm-boot">
        <span className="adm-spinner" aria-hidden="true" />
        {t('common.loading')}
      </div>
    )
  }

  if (!tokenState || !user) {
    return (
      <LoginPage
        onSuccess={loginSuccess}
        theme={theme}
        onToggleTheme={() =>
          setTheme((current) => (current === 'dark' ? 'light' : 'dark'))
        }
      />
    )
  }

  const content = (() => {
    switch (route) {
      case 'overview':
        return <OverviewPage onNavigate={navigate} />
      case 'projects':
        return <ProjectsPage />
      case 'members':
        return <MembersPage currentUserId={user.id} />
      case 'backups':
        return <BackupsPage onNavigate={navigate} />
      case 'storage':
        return <StoragePage />
      case 'branding':
        return <BrandingPage />
      case 'settings':
        return (
          <SettingsPage user={user} onSignOut={() => void signOut()} />
        )
      default:
        return <OverviewPage onNavigate={navigate} />
    }
  })()

  return (
    <div className="adm-shell" data-testid="admin-shell">
      <header className="adm-topbar" data-testid="admin-topbar">
        <div className="adm-topbar-left">
          <div className="adm-brand">
            <AdminWordmark height={20} />
            <span className="adm-brand-subtitle">{t('app.subtitle')}</span>
          </div>
          {health ? (
            <div className="adm-topbar-meta">
              <Badge tone="neutral">
                {t('app.version', { version: health.version })}
              </Badge>
              <Badge tone={health.https ? 'success' : 'neutral'}>
                {health.https ? 'HTTPS' : 'HTTP'}
              </Badge>
            </div>
          ) : null}
        </div>
        <div className="adm-topbar-right">
          <Button
            size="xs"
            variant="ghost"
            data-testid="admin-refresh"
            onClick={refresh}
          >
            {t('app.refresh')}
          </Button>
          <Button
            size="xs"
            variant="ghost"
            data-testid="admin-theme"
            onClick={() =>
              setTheme((current) => (current === 'dark' ? 'light' : 'dark'))
            }
            title={
              theme === 'dark' ? t('app.themeLight') : t('app.themeDark')
            }
          >
            {theme === 'dark' ? '☀' : '☾'}
          </Button>
          <Button
            size="xs"
            variant="ghost"
            data-testid="admin-locale"
            onClick={toggleLocale}
          >
            {t('app.language')}
          </Button>
          <div className="adm-user-menu" ref={userMenuRef}>
            <Button
              size="xs"
              variant="secondary"
              data-testid="admin-user-menu"
              onClick={() => setUserMenuOpen((open) => !open)}
            >
              {user.name} ▾
            </Button>
            {userMenuOpen ? (
              <div className="adm-user-popover" role="menu">
                <div className="adm-user-meta">
                  <strong>{user.name}</strong>
                  <span>{user.role}</span>
                </div>
                <Button
                  size="xs"
                  variant="ghost"
                  data-testid="admin-sign-out"
                  onClick={() => void signOut()}
                >
                  {t('app.signOut')}
                </Button>
              </div>
            ) : null}
          </div>
        </div>
      </header>

      <div className="adm-body">
        <aside className="adm-sidebar">
          <nav>
            {NAV_ITEMS.map((item) => (
              <button
                key={item.route}
                type="button"
                data-route={item.route}
                className={`adm-nav-item ${
                  route === item.route ? 'adm-nav-active' : ''
                }`}
                onClick={() => navigate(item.route)}
              >
                {t(item.label)}
              </button>
            ))}
          </nav>
          <div className="adm-sidebar-footer">
            <span>{t('nav.footer')}</span>
            {health ? <span>v{health.version}</span> : null}
          </div>
        </aside>

        <main className="adm-main">
          <div className="adm-content" data-testid={`admin-view-${route}`}>
            <DirtyProvider value={setDirty}>
              <div key={`${route}-${refreshKey}`}>{content}</div>
            </DirtyProvider>
          </div>
        </main>
      </div>

      <ConfirmDialog
        open={pending !== null}
        title={t('unsaved.title')}
        message={t('unsaved.message')}
        confirmLabel={t('unsaved.discard')}
        danger
        onConfirm={confirmDiscard}
        onClose={() => setPending(null)}
      />
    </div>
  )
}
