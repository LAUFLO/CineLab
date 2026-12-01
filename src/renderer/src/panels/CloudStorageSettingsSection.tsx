import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  DEFAULT_CLOUD_STORAGE,
  type CloudStorageInput,
  type CloudUploadStats
} from '@shared/cloud-storage'
import { Button, Field, Input, SettingRow, Switch } from '../components/ui'

interface Message {
  ok: boolean
  text: string
}

const EMPTY_FORM: CloudStorageInput = {
  ...DEFAULT_CLOUD_STORAGE,
  secretAccessKey: ''
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

export function CloudStorageSettingsSection() {
  const { t } = useTranslation('settings')
  const [form, setForm] = useState<CloudStorageInput>(EMPTY_FORM)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<Message | null>(null)
  const [uploads, setUploads] = useState<CloudUploadStats | null>(null)
  const [confirmClear, setConfirmClear] = useState(false)
  const [clearing, setClearing] = useState(false)

  useEffect(() => {
    let cancelled = false
    void window.api.storage
      .getCloud()
      .then((status) => {
        if (cancelled) return
        setForm({
          enabled: status.enabled,
          endpoint: status.endpoint ?? '',
          region: status.region ?? DEFAULT_CLOUD_STORAGE.region,
          bucket: status.bucket ?? '',
          accessKeyId: status.accessKeyId ?? '',
          secretAccessKey: '',
          publicBaseUrl: status.publicBaseUrl ?? '',
          pathPrefix: status.pathPrefix ?? DEFAULT_CLOUD_STORAGE.pathPrefix,
          presignExpiry:
            status.presignExpiry ?? DEFAULT_CLOUD_STORAGE.presignExpiry,
          forcePathStyle:
            status.forcePathStyle ?? DEFAULT_CLOUD_STORAGE.forcePathStyle
        })
      })
      .catch(() => undefined)
    void window.api.storage
      .getUploads()
      .then((stats) => {
        if (!cancelled) setUploads(stats)
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [])

  const update = <K extends keyof CloudStorageInput>(
    key: K,
    value: CloudStorageInput[K]
  ): void => {
    setForm((current) => ({ ...current, [key]: value }))
  }

  const save = async (): Promise<boolean> => {
    setBusy(true)
    setMessage(null)
    try {
      const status = await window.api.storage.saveCloud(form)
      setForm((current) => ({
        ...current,
        enabled: status.enabled,
        secretAccessKey: ''
      }))
      setMessage({ ok: true, text: t('cloud.saved') })
      void window.api.storage
        .getUploads()
        .then(setUploads)
        .catch(() => undefined)
      return true
    } catch (error) {
      setMessage({
        ok: false,
        text: error instanceof Error ? error.message : String(error)
      })
      return false
    } finally {
      setBusy(false)
    }
  }

  const test = async (): Promise<void> => {
    if (!(await save())) return
    setBusy(true)
    setMessage(null)
    try {
      const result = await window.api.storage.testCloud()
      setMessage({ ok: result.ok, text: result.message })
    } catch (error) {
      setMessage({
        ok: false,
        text: error instanceof Error ? error.message : String(error)
      })
    } finally {
      setBusy(false)
    }
  }

  const clear = async (): Promise<void> => {
    setBusy(true)
    setMessage(null)
    try {
      await window.api.storage.clearCloud()
      setForm(EMPTY_FORM)
      setMessage({ ok: true, text: t('cloud.clearedToast') })
    } catch (error) {
      setMessage({
        ok: false,
        text: error instanceof Error ? error.message : String(error)
      })
    } finally {
      setBusy(false)
    }
  }

  const clearUploads = async (): Promise<void> => {
    setClearing(true)
    setMessage(null)
    try {
      const result = await window.api.storage.clearUploads()
      const stats = await window.api.storage.getUploads().catch(() => null)
      if (stats) setUploads(stats)
      setConfirmClear(false)
      const parts = [t('cloud.cleared', { count: result.deleted })]
      if (result.skipped > 0) {
        parts.push(t('cloud.clearedSkipped', { count: result.skipped }))
      }
      if (result.failed > 0) parts.push(t('cloud.clearedFailed', { count: result.failed }))
      setMessage({ ok: result.failed === 0, text: parts.join('，') })
    } catch (error) {
      setMessage({
        ok: false,
        text: error instanceof Error ? error.message : String(error)
      })
    } finally {
      setClearing(false)
    }
  }

  return (
    <section className="space-y-4">
      <div>
        <div className="text-[13px] font-semibold">{t('cloud.section')}</div>
        <p className="mt-1 text-xs leading-relaxed text-fg-subtle">
          {t('cloud.description')}
        </p>
      </div>

      <div className="overflow-hidden rounded-card border border-border bg-surface">
        <SettingRow
          title={t('cloud.enable')}
          hint={t('cloud.enableHint')}
        >
          <Switch
            checked={form.enabled}
            onChange={(value) => update('enabled', value)}
            label={t('cloud.enable')}
          />
        </SettingRow>
        <SettingRow
          title="Path Style"
          hint={t('cloud.bucketHint')}
        >
          <Switch
            checked={form.forcePathStyle}
            onChange={(value) => update('forcePathStyle', value)}
            label="Path Style"
          />
        </SettingRow>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <Field label="Endpoint" hint={t('cloud.endpointHint')}>
          <Input
            value={form.endpoint}
            placeholder="https://..."
            onChange={(event) => update('endpoint', event.target.value)}
          />
        </Field>
        <Field label="Region">
          <Input
            value={form.region}
            placeholder="us-east-1"
            onChange={(event) => update('region', event.target.value)}
          />
        </Field>
        <Field label="Bucket">
          <Input
            value={form.bucket}
            placeholder="cinelab-assets"
            onChange={(event) => update('bucket', event.target.value)}
          />
        </Field>
        <Field label={t('cloud.pathPrefix')}>
          <Input
            value={form.pathPrefix ?? ''}
            placeholder="cinelab"
            onChange={(event) => update('pathPrefix', event.target.value)}
          />
        </Field>
        <Field label="Access Key ID">
          <Input
            value={form.accessKeyId}
            onChange={(event) => update('accessKeyId', event.target.value)}
          />
        </Field>
        <Field label="Secret Access Key" hint={t('cloud.secretHint')}>
          <Input
            type="password"
            value={form.secretAccessKey ?? ''}
            onChange={(event) => update('secretAccessKey', event.target.value)}
          />
        </Field>
        <Field
          label={t('cloud.publicUrl')}
          hint={t('cloud.publicUrlHint')}
        >
          <Input
            value={form.publicBaseUrl ?? ''}
            placeholder="https://cdn.example.com"
            onChange={(event) => update('publicBaseUrl', event.target.value)}
          />
        </Field>
        <Field label={t('cloud.expires')}>
          <Input
            type="number"
            min={60}
            max={86400}
            value={form.presignExpiry}
            onChange={(event) =>
              update('presignExpiry', Number(event.target.value) || 3600)
            }
          />
        </Field>
      </div>

      <div className="flex items-center justify-between gap-2 rounded-card border border-border bg-surface px-3 py-2">
        <div className="text-xs text-fg-muted">
          {t('cloud.uploadedCount', { count: uploads?.count ?? 0 })} ·{' '}
          {formatBytes(uploads?.bytes ?? 0)}
        </div>
        <Button
          type="button"
          size="sm"
          variant={confirmClear ? 'primary' : 'ghost'}
          disabled={clearing || (uploads?.count ?? 0) === 0}
          onClick={() => {
            if (!confirmClear) {
              setConfirmClear(true)
              return
            }
            void clearUploads()
          }}
        >
          {clearing
            ? t('cloud.clearing')
            : confirmClear
              ? t('cloud.clearConfirm')
              : t('cloud.clearUploads')}
        </Button>
      </div>
      {confirmClear ? (
        <div className="text-[11px] leading-relaxed text-danger">
          {t('cloud.clearHint')}
        </div>
      ) : null}

      {message ? (
        <div
          className={`rounded-card border px-3 py-2 text-xs ${
            message.ok
              ? 'border-border text-fg-muted'
              : 'border-danger/40 text-danger'
          }`}
        >
          {message.text}
        </div>
      ) : null}

      <div className="flex items-center gap-2">
        <Button size="sm" disabled={busy} onClick={() => void save()}>
          {t('cloud.save')}
        </Button>
        <Button
          size="sm"
          variant="secondary"
          disabled={busy}
          onClick={() => void test()}
        >
          {t('cloud.test')}
        </Button>
        <Button
          size="sm"
          variant="ghost"
          disabled={busy}
          onClick={() => void clear()}
        >
          {t('cloud.clear')}
        </Button>
      </div>
    </section>
  )
}
