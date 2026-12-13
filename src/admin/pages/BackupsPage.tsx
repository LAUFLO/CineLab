import { useState } from 'react'
import type {
  AdminBackupInfo,
  AdminOffsiteBackupsResponse
} from '@shared/admin-schema'
import {
  AdminApiError,
  createBackup,
  getBackups,
  getOffsiteBackups,
  restoreBackup,
  restoreOffsite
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
  LoadingState,
  PageHeader,
  Pagination,
  SearchInput
} from '../components/ui'
import { ConfirmDialog } from '../components/Dialog'
import {
  clampPage,
  filterBackups,
  filterOffsite,
  formatBytes,
  formatDate,
  paginate
} from '../model'
import type { AdminRoute } from '../model'

interface BackupsData {
  local: AdminBackupInfo[]
  offsite: AdminOffsiteBackupsResponse
}

type RestoreTarget =
  | { type: 'local'; id: string }
  | { type: 'offsite'; key: string }

export function BackupsPage({
  onNavigate
}: {
  onNavigate: (route: AdminRoute) => void
}) {
  const { t, locale } = useI18n()
  const { showToast } = useToast()
  const resource = useAdminResource<BackupsData>(async () => {
    const [local, offsite] = await Promise.all([
      getBackups(),
      getOffsiteBackups()
    ])
    return { local: local.backups, offsite }
  })
  const { data, loading, error, reload } = resource
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(1)
  const pageSize = 8
  const [offsiteQuery, setOffsiteQuery] = useState('')
  const [offsitePage, setOffsitePage] = useState(1)
  const [creating, setCreating] = useState(false)
  const [restoreTarget, setRestoreTarget] = useState<RestoreTarget | null>(null)
  const [restoring, setRestoring] = useState(false)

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

  const filtered = filterBackups(data.local, query)
  const safePage = clampPage(page, filtered.length, pageSize)
  const rows = paginate(filtered, safePage, pageSize)
  const filteredOffsite = filterOffsite(data.offsite.objects, offsiteQuery)
  const safeOffsitePage = clampPage(
    offsitePage,
    filteredOffsite.length,
    pageSize
  )
  const offsiteRows = paginate(filteredOffsite, safeOffsitePage, pageSize)

  const create = async (): Promise<void> => {
    setCreating(true)
    try {
      await createBackup()
      showToast(t('backups.created'), 'success')
      reload()
    } catch (reason) {
      showToast(
        reason instanceof AdminApiError ? reason.message : String(reason),
        'error'
      )
    } finally {
      setCreating(false)
    }
  }

  const restore = async (): Promise<void> => {
    if (!restoreTarget) return
    setRestoring(true)
    try {
      if (restoreTarget.type === 'local') {
        await restoreBackup(restoreTarget.id)
        showToast(t('backups.restored'), 'success')
      } else {
        await restoreOffsite(restoreTarget.key)
        showToast(t('backups.offsiteRestored'), 'success')
      }
      setRestoreTarget(null)
      reload()
    } catch (reason) {
      showToast(
        reason instanceof AdminApiError ? reason.message : String(reason),
        'error'
      )
    } finally {
      setRestoring(false)
    }
  }

  return (
    <div data-testid="admin-page-backups">
      <PageHeader
        title={t('backups.title')}
        description={t('backups.description')}
        actions={
          <Button
            size="sm"
            variant="primary"
            disabled={creating}
            data-testid="admin-create-backup"
            onClick={() => void create()}
          >
            {creating ? t('backups.creating') : t('backups.create')}
          </Button>
        }
      />

      <Card>
        <div className="adm-card-head">
          <h2>{t('backups.local')}</h2>
          <span className="adm-muted">{t('backups.restartHint')}</span>
        </div>
        <div className="adm-toolbar">
          <SearchInput
            value={query}
            onChange={(value) => {
              setQuery(value)
              setPage(1)
            }}
            placeholder={t('backups.search')}
          />
        </div>
        {rows.length === 0 ? (
          <EmptyState message={t('backups.empty')} />
        ) : (
          <div className="adm-table-wrap">
            <table className="adm-table">
              <thead>
                <tr>
                  <th>{t('common.id')}</th>
                  <th>{t('common.createdAt')}</th>
                  <th>{t('backups.reason')}</th>
                  <th>{t('common.size')}</th>
                  <th>{t('common.actions')}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((backup) => (
                  <tr key={backup.id} data-testid="admin-backup-row">
                    <td>
                      <code>{backup.id}</code>
                    </td>
                    <td>{formatDate(backup.createdAt, locale)}</td>
                    <td>{backup.reason}</td>
                    <td>{formatBytes(backup.bytes)}</td>
                    <td>
                      <Button
                        size="xs"
                        variant="danger"
                        data-testid="admin-backup-restore"
                        onClick={() =>
                          setRestoreTarget({ type: 'local', id: backup.id })
                        }
                      >
                        {t('backups.restore')}
                      </Button>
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

      <Card>
        <div className="adm-card-head">
          <div className="adm-identity">
            <h2>{t('backups.offsite')}</h2>
            <Badge tone={data.offsite.status.ready ? 'success' : 'warning'}>
              {data.offsite.status.ready
                ? t('backups.offsiteReady')
                : t('backups.offsiteNotReady', {
                    reason: data.offsite.status.reason ?? t('common.unknown')
                  })}
            </Badge>
          </div>
          <Button
            size="xs"
            variant="ghost"
            onClick={() => onNavigate('storage')}
          >
            {t('backups.s3Settings')}
          </Button>
        </div>
        <div className="adm-toolbar">
          <SearchInput
            value={offsiteQuery}
            onChange={(value) => {
              setOffsiteQuery(value)
              setOffsitePage(1)
            }}
            placeholder={t('backups.offsiteSearch')}
          />
        </div>
        {offsiteRows.length === 0 ? (
          <EmptyState message={t('backups.offsiteEmpty')} />
        ) : (
          <div className="adm-table-wrap">
            <table className="adm-table">
              <thead>
                <tr>
                  <th>{t('backups.key')}</th>
                  <th>{t('common.createdAt')}</th>
                  <th>{t('common.size')}</th>
                  <th>{t('common.actions')}</th>
                </tr>
              </thead>
              <tbody>
                {offsiteRows.map((item) => (
                  <tr key={item.key} data-testid="admin-offsite-row">
                    <td>
                      <code>{item.key}</code>
                    </td>
                    <td>{formatDate(item.lastModified, locale)}</td>
                    <td>{formatBytes(item.bytes)}</td>
                    <td>
                      <Button
                        size="xs"
                        variant="danger"
                        onClick={() =>
                          setRestoreTarget({ type: 'offsite', key: item.key })
                        }
                      >
                        {t('backups.restore')}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Pagination
          page={safeOffsitePage}
          pageSize={pageSize}
          total={filteredOffsite.length}
          onPageChange={setOffsitePage}
        />
      </Card>

      <ConfirmDialog
        open={Boolean(restoreTarget)}
        title={
          restoreTarget?.type === 'offsite'
            ? t('backups.offsiteRestoreTitle')
            : t('backups.restoreTitle')
        }
        message={
          restoreTarget?.type === 'offsite'
            ? t('backups.offsiteRestoreMessage', { key: restoreTarget.key })
            : t('backups.restoreMessage')
        }
        confirmLabel={t('backups.restore')}
        danger
        busy={restoring}
        onConfirm={() => void restore()}
        onClose={() => setRestoreTarget(null)}
      />
    </div>
  )
}
