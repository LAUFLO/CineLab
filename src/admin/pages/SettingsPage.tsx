import type { ServerUser } from '@shared/team-schema'
import { getSecurity } from '../api'
import { useAdminResource } from '../useAdminResource'
import { useI18n } from '../i18n'
import {
  Badge,
  Button,
  Card,
  ErrorState,
  LoadingState,
  PageHeader
} from '../components/ui'

export function SettingsPage({
  user,
  onSignOut
}: {
  user: ServerUser
  onSignOut: () => void
}) {
  const { t } = useI18n()
  const resource = useAdminResource(getSecurity)
  const { data, loading, error, reload } = resource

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

  return (
    <div data-testid="admin-page-settings">
      <PageHeader
        title={t('settings.title')}
        description={t('settings.description')}
        actions={
          <Badge tone={data.https ? 'success' : 'warning'}>
            {data.https ? t('overview.https') : t('overview.http')}
          </Badge>
        }
      />

      <div className="adm-grid-2">
        <Card>
          <div className="adm-card-head">
            <h2>{t('settings.security')}</h2>
          </div>
          <div className="adm-detail">
            <Row label={t('settings.version')} value={data.version} />
            <Row
              label={t('settings.apiVersion')}
              value={`${data.apiVersion} (min ${data.minClientApiVersion})`}
            />
            <Row
              label={t('settings.https')}
              value={data.https ? t('overview.https') : t('overview.http')}
            />
            <Row
              label={t('settings.sessions')}
              value={String(data.sessions)}
            />
            <Row
              label={t('members.name')}
              value={`${user.name} (${user.role})`}
            />
          </div>
        </Card>

        <Card>
          <div className="adm-card-head">
            <h2>{t('settings.loginLimit')}</h2>
            <Badge tone={data.loginLimit.blocked ? 'danger' : 'success'}>
              {data.loginLimit.blocked
                ? t('settings.blocked')
                : t('settings.normal')}
            </Badge>
          </div>
          <div className="adm-detail">
            <Row
              label={t('settings.window', {
                minutes: data.loginLimit.windowMinutes
              })}
              value={t('settings.maxFailures', {
                count: data.loginLimit.maxFailures
              })}
            />
            <Row
              label={t('settings.version')}
              value={t('settings.minClient', {
                version: data.minClientVersion
              })}
            />
          </div>
        </Card>
      </div>

      <Card>
        <div className="adm-card-head">
          <h2>{t('settings.features')}</h2>
        </div>
        <div className="adm-feature-list">
          {Object.entries(data.features).map(([name, enabled]) => (
            <div key={name} className="adm-feature-row">
              <code>{name}</code>
              <Badge tone={enabled ? 'success' : 'neutral'}>
                {enabled ? t('settings.on') : t('settings.off')}
              </Badge>
            </div>
          ))}
        </div>
      </Card>

      <Card>
        <div className="adm-card-head">
          <h2>{t('settings.audit')}</h2>
        </div>
        <p className="adm-muted">{t('settings.auditHint')}</p>
      </Card>

      <div className="adm-form-actions">
        <Button size="sm" variant="danger" onClick={onSignOut}>
          {t('settings.signOut')}
        </Button>
      </div>
    </div>
  )
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="adm-detail-row">
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  )
}
