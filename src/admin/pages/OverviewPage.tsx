import { getOverview } from '../api'
import { useAdminResource } from '../useAdminResource'
import { useI18n } from '../i18n'
import {
  Badge,
  Button,
  Card,
  ErrorState,
  LoadingState,
  PageHeader,
  Progress,
  StatCard
} from '../components/ui'
import { formatBytes, formatDate } from '../model'
import type { AdminRoute } from '../model'

export function OverviewPage({
  onNavigate
}: {
  onNavigate: (route: AdminRoute) => void
}) {
  const { t, locale } = useI18n()
  const resource = useAdminResource(getOverview)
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

  const quota =
    data.storage.quotaBytes > 0
      ? formatBytes(data.storage.quotaBytes)
      : t('overview.quotaUnlimited')
  const percent = data.storage.usagePercent

  return (
    <div data-testid="admin-page-overview">
      <PageHeader
        title={t('overview.title')}
        description={t('overview.description')}
        actions={
          <>
            <Badge tone={data.https ? 'success' : 'neutral'}>
              {data.https ? t('overview.https') : t('overview.http')}
            </Badge>
            <Badge tone="accent">
              {t('overview.version')} {data.version}
            </Badge>
          </>
        }
      />

      <div className="adm-stats">
        <StatCard label={t('overview.projects')} value={String(data.projects)} />
        <StatCard label={t('overview.members')} value={String(data.users)} />
        <StatCard
          label={t('overview.sessions')}
          value={String(data.sessions)}
        />
        <StatCard
          label={t('overview.library')}
          value={formatBytes(data.storage.libraryBytes)}
          hint={t('overview.files', { count: data.library.count })}
        />
        <StatCard
          label={t('overview.quota')}
          value={quota}
          hint={
            data.storage.quotaBytes > 0
              ? t('overview.used', { percent: percent.toFixed(1) })
              : undefined
          }
          percent={data.storage.quotaBytes > 0 ? percent : undefined}
        />
      </div>

      <div className="adm-grid-2">
        <Card>
          <div className="adm-card-head">
            <h2>{t('overview.recentProjects')}</h2>
            <Button
              size="xs"
              variant="ghost"
              onClick={() => onNavigate('projects')}
            >
              {t('overview.openProjects')}
            </Button>
          </div>
          {data.projectList.length === 0 ? (
            <div className="adm-muted">{t('overview.noProjects')}</div>
          ) : (
            <div className="adm-list">
              {data.projectList.slice(0, 6).map((project) => (
                <div key={project.id} className="adm-list-row">
                  <span className="adm-list-main">
                    <strong>{project.name}</strong>
                    <span className="adm-muted">{project.id}</span>
                  </span>
                  <span className="adm-muted">{formatBytes(project.bytes)}</span>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card>
          <div className="adm-card-head">
            <h2>{t('overview.recentBackups')}</h2>
            <Button
              size="xs"
              variant="ghost"
              onClick={() => onNavigate('backups')}
            >
              {t('overview.openBackups')}
            </Button>
          </div>
          {data.backups.length === 0 ? (
            <div className="adm-muted">{t('overview.noBackups')}</div>
          ) : (
            <div className="adm-list">
              {data.backups.slice(0, 6).map((backup) => (
                <div key={backup.id} className="adm-list-row">
                  <span className="adm-list-main">
                    <strong>{formatDate(backup.createdAt, locale)}</strong>
                    <span className="adm-muted">{backup.reason}</span>
                  </span>
                  <span className="adm-muted">{formatBytes(backup.bytes)}</span>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      <Card>
        <div className="adm-card-head">
          <h2>{t('storage.usage')}</h2>
        </div>
        <div className="adm-storage-bars">
          <UsageRow
            label={t('storage.library')}
            value={data.storage.libraryBytes}
            total={data.storage.libraryBytes + data.storage.projectBytes}
          />
          <UsageRow
            label={t('storage.projects')}
            value={data.storage.projectBytes}
            total={data.storage.libraryBytes + data.storage.projectBytes}
          />
          <UsageRow
            label={t('storage.backups')}
            value={data.storage.backupBytes}
            total={
              data.storage.libraryBytes +
              data.storage.projectBytes +
              data.storage.backupBytes
            }
          />
        </div>
        {data.storage.quotaBytes > 0 ? (
          <div className="adm-quota">
            <div className="adm-card-head">
              <span>{t('overview.quota')}</span>
              <span className="adm-muted">
                {formatBytes(data.storage.libraryBytes)} / {quota}
              </span>
            </div>
            <Progress
              percent={percent}
              tone={
                percent >= data.storage.quotaAlertPercent
                  ? percent >= 100
                    ? 'danger'
                    : 'warning'
                  : 'accent'
              }
            />
          </div>
        ) : null}
      </Card>
    </div>
  )
}

function UsageRow({
  label,
  value,
  total
}: {
  label: string
  value: number
  total: number
}) {
  const percent = total > 0 ? (value / total) * 100 : 0
  return (
    <div className="adm-usage-row">
      <span>{label}</span>
      <span className="adm-muted">{formatBytes(value)}</span>
      <Progress percent={percent} />
    </div>
  )
}
