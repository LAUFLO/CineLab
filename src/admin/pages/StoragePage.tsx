import { useEffect, useState } from 'react'
import type {
  AdminOffsite,
  AdminSettings,
  AdminStorageResponse
} from '@shared/admin-schema'
import { AdminApiError, getStorage, saveSettings } from '../api'
import { useAdminResource } from '../useAdminResource'
import { useDirtyGuard } from '../dirty'
import { useI18n } from '../i18n'
import { useToast } from '../components/Toast'
import {
  Badge,
  Button,
  Card,
  ErrorState,
  Field,
  Input,
  LoadingState,
  PageHeader,
  Progress,
  Switch
} from '../components/ui'
import { formatBytes, fromQuotaGb, isDirty, toQuotaGb } from '../model'

interface StorageForm {
  quotaGb: string
  quotaAlertPercent: string
  backupEnabled: boolean
  backupIntervalHours: string
  backupRetention: string
  offsite: AdminOffsite
}

function formFromSettings(settings: AdminSettings): StorageForm {
  return {
    quotaGb: toQuotaGb(settings.storageQuotaBytes),
    quotaAlertPercent: String(settings.quotaAlertPercent),
    backupEnabled: settings.backupEnabled,
    backupIntervalHours: String(settings.backupIntervalHours),
    backupRetention: String(settings.backupRetention),
    offsite: { ...settings.offsite }
  }
}

export function StoragePage() {
  const { t } = useI18n()
  const { showToast } = useToast()
  const resource = useAdminResource<AdminStorageResponse>(getStorage)
  const { data, loading, error, reload } = resource
  const [form, setForm] = useState<StorageForm | null>(null)
  const [baseline, setBaseline] = useState('')
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState('')

  useEffect(() => {
    if (!data) return
    const next = formFromSettings(data.settings)
    setForm(next)
    setBaseline(JSON.stringify(next))
    setFormError('')
  }, [data])

  const dirty = Boolean(
    form && baseline && isDirty(form, JSON.parse(baseline) as StorageForm)
  )
  useDirtyGuard(dirty)

  if (loading && !data) return <LoadingState />
  if (error && !data) {
    return (
      <ErrorState
        message={error.status === 0 ? t('error.network') : error.message}
        onRetry={reload}
      />
    )
  }
  if (!data || !form) return null

  const update = (patch: Partial<StorageForm>): void =>
    setForm((current) => (current ? { ...current, ...patch } : current))

  const updateOffsite = (patch: Partial<AdminOffsite>): void =>
    setForm((current) =>
      current
        ? { ...current, offsite: { ...current.offsite, ...patch } }
        : current
    )

  const save = async (): Promise<void> => {
    if (!form) return
    const quotaAlert = Number(form.quotaAlertPercent)
    const interval = Number(form.backupIntervalHours)
    const retention = Number(form.backupRetention)
    if (
      !Number.isFinite(quotaAlert) ||
      quotaAlert < 0 ||
      quotaAlert > 100 ||
      !Number.isFinite(interval) ||
      interval < 1 ||
      interval > 720 ||
      !Number.isFinite(retention) ||
      retention < 1 ||
      retention > 90
    ) {
      setFormError(t('storage.invalid'))
      return
    }
    setSaving(true)
    setFormError('')
    try {
      await saveSettings({
        storageQuotaBytes: fromQuotaGb(form.quotaGb),
        quotaAlertPercent: quotaAlert,
        backupEnabled: form.backupEnabled,
        backupIntervalHours: interval,
        backupRetention: retention,
        offsite: {
          ...form.offsite,
          endpoint: form.offsite.endpoint.trim(),
          region: form.offsite.region.trim() || 'us-east-1',
          bucket: form.offsite.bucket.trim(),
          prefix: form.offsite.prefix.trim()
        }
      })
      showToast(t('storage.saved'), 'success')
      reload()
    } catch (reason) {
      setFormError(
        reason instanceof AdminApiError ? reason.message : String(reason)
      )
    } finally {
      setSaving(false)
    }
  }

  const usage = data.storage
  const quota =
    usage.quotaBytes > 0 ? formatBytes(usage.quotaBytes) : t('storage.quotaUnlimited')

  return (
    <div data-testid="admin-page-storage">
      <PageHeader
        title={t('storage.title')}
        description={t('storage.description')}
        actions={
          <Badge tone={data.offsite.ready ? 'success' : 'warning'}>
            {data.offsite.ready
              ? t('backups.offsiteReady')
              : t('backups.offsiteNotReady', {
                  reason: data.offsite.reason ?? t('common.unknown')
                })}
          </Badge>
        }
      />

      <Card>
        <div className="adm-card-head">
          <h2>{t('storage.current')}</h2>
          <span className="adm-muted">
            {quota} · {usage.usagePercent.toFixed(1)}%
          </span>
        </div>
        <div className="adm-storage-bars">
          <div className="adm-usage-row">
            <span>{t('storage.library')}</span>
            <span className="adm-muted">{formatBytes(usage.libraryBytes)}</span>
            <Progress
              percent={
                usage.quotaBytes > 0 ? usage.usagePercent : 0
              }
              tone={
                usage.quotaBytes > 0 &&
                usage.usagePercent >= usage.quotaAlertPercent
                  ? usage.usagePercent >= 100
                    ? 'danger'
                    : 'warning'
                  : 'accent'
              }
            />
          </div>
          <div className="adm-usage-row">
            <span>{t('storage.projects')}</span>
            <span className="adm-muted">{formatBytes(usage.projectBytes)}</span>
          </div>
          <div className="adm-usage-row">
            <span>{t('storage.backups')}</span>
            <span className="adm-muted">{formatBytes(usage.backupBytes)}</span>
          </div>
        </div>
      </Card>

      <Card>
        <div className="adm-form-grid">
          <Field label={t('storage.quotaGb')} hint={t('storage.quotaHint')}>
            <Input
              type="number"
              min="0"
              step="0.1"
              value={form.quotaGb}
              data-testid="admin-quota"
              onChange={(event) => update({ quotaGb: event.target.value })}
            />
          </Field>
          <Field label={t('storage.alert')} hint={t('storage.alertHint')}>
            <Input
              type="number"
              min="0"
              max="100"
              step="1"
              value={form.quotaAlertPercent}
              onChange={(event) =>
                update({ quotaAlertPercent: event.target.value })
              }
            />
          </Field>
          <Field label={t('storage.interval')}>
            <Input
              type="number"
              min="1"
              max="720"
              step="1"
              value={form.backupIntervalHours}
              onChange={(event) =>
                update({ backupIntervalHours: event.target.value })
              }
            />
          </Field>
          <Field label={t('storage.retention')}>
            <Input
              type="number"
              min="1"
              max="90"
              step="1"
              value={form.backupRetention}
              onChange={(event) =>
                update({ backupRetention: event.target.value })
              }
            />
          </Field>
        </div>
        <div className="adm-inline-row">
          <Switch
            checked={form.backupEnabled}
            onChange={(checked) => update({ backupEnabled: checked })}
            label={t('storage.backupEnabled')}
          />
        </div>
      </Card>

      <Card>
        <div className="adm-card-head">
          <h2>{t('storage.offsite')}</h2>
          <Switch
            checked={form.offsite.enabled}
            onChange={(checked) => updateOffsite({ enabled: checked })}
            label={t('storage.offsiteEnabled')}
          />
        </div>
        <div className="adm-form-grid">
          <Field label={t('storage.endpoint')}>
            <Input
              value={form.offsite.endpoint}
              placeholder="https://s3.example.com"
              onChange={(event) =>
                updateOffsite({ endpoint: event.target.value })
              }
            />
          </Field>
          <Field label={t('storage.region')}>
            <Input
              value={form.offsite.region}
              placeholder="us-east-1"
              onChange={(event) =>
                updateOffsite({ region: event.target.value })
              }
            />
          </Field>
          <Field label={t('storage.bucket')}>
            <Input
              value={form.offsite.bucket}
              placeholder="cinelab-backups"
              onChange={(event) =>
                updateOffsite({ bucket: event.target.value })
              }
            />
          </Field>
          <Field label={t('storage.prefix')}>
            <Input
              value={form.offsite.prefix}
              placeholder="cinelab-backups"
              onChange={(event) =>
                updateOffsite({ prefix: event.target.value })
              }
            />
          </Field>
          <Field label={t('storage.accessEnv')}>
            <Input
              value={form.offsite.accessKeyEnv}
              placeholder="CINELAB_S3_ACCESS_KEY"
              onChange={(event) =>
                updateOffsite({ accessKeyEnv: event.target.value })
              }
            />
          </Field>
          <Field label={t('storage.secretEnv')}>
            <Input
              value={form.offsite.secretKeyEnv}
              placeholder="CINELAB_S3_SECRET_KEY"
              onChange={(event) =>
                updateOffsite({ secretKeyEnv: event.target.value })
              }
            />
          </Field>
        </div>
        <div className="adm-inline-row">
          <Switch
            checked={form.offsite.pathStyle}
            onChange={(checked) => updateOffsite({ pathStyle: checked })}
            label={t('storage.pathStyle')}
          />
        </div>
      </Card>

      {formError ? (
        <div className="adm-alert adm-alert-danger" role="alert">
          {formError}
        </div>
      ) : null}
      <div className="adm-form-actions">
        <Button
          variant="primary"
          disabled={!dirty || saving}
          data-testid="admin-storage-save"
          onClick={() => void save()}
        >
          {saving ? t('common.saving') : t('storage.save')}
        </Button>
      </div>
    </div>
  )
}
