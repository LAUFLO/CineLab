import { useEffect, useRef, useState } from 'react'
import type { AdminBranding, AdminBrandingResponse } from '@shared/admin-schema'
import {
  AdminApiError,
  getBranding,
  removeIntro,
  saveBranding,
  uploadIntro
} from '../api'
import { useAdminResource } from '../useAdminResource'
import { useDirtyGuard } from '../dirty'
import { useI18n } from '../i18n'
import { useToast } from '../components/Toast'
import {
  Button,
  Card,
  ErrorState,
  Field,
  Input,
  LoadingState,
  PageHeader,
  Select,
  Switch
} from '../components/ui'
import { ConfirmDialog } from '../components/Dialog'
import { formatBytes, isDirty } from '../model'

export function BrandingPage() {
  const { t } = useI18n()
  const { showToast } = useToast()
  const resource = useAdminResource<AdminBrandingResponse>(getBranding)
  const { data, loading, error, reload } = resource
  const [form, setForm] = useState<AdminBranding | null>(null)
  const [baseline, setBaseline] = useState('')
  const [saving, setSaving] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [file, setFile] = useState<File | null>(null)
  const [removeOpen, setRemoveOpen] = useState(false)
  const [formError, setFormError] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!data) return
    setForm({ ...data.branding })
    setBaseline(JSON.stringify(data.branding))
    setFormError('')
  }, [data])

  const dirty = Boolean(
    form && baseline && isDirty(form, JSON.parse(baseline) as AdminBranding)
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

  const save = async (): Promise<void> => {
    setSaving(true)
    setFormError('')
    try {
      await saveBranding({
        ...form,
        watermarkText: form.watermarkText.trim(),
        watermarkOpacity: Math.max(
          0,
          Math.min(1, Number(form.watermarkOpacity))
        )
      })
      showToast(t('branding.saved'), 'success')
      reload()
    } catch (reason) {
      setFormError(
        reason instanceof AdminApiError ? reason.message : String(reason)
      )
    } finally {
      setSaving(false)
    }
  }

  const upload = async (): Promise<void> => {
    if (!file) return
    setUploading(true)
    setFormError('')
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(String(reader.result ?? ''))
        reader.onerror = () =>
          reject(reader.error ?? new Error('read failed'))
        reader.readAsDataURL(file)
      })
      const base64 = dataUrl.slice(dataUrl.indexOf(',') + 1)
      await uploadIntro(base64)
      setFile(null)
      if (fileRef.current) fileRef.current.value = ''
      showToast(t('branding.uploaded', { size: formatBytes(file.size) }), 'success')
      reload()
    } catch (reason) {
      setFormError(
        reason instanceof AdminApiError ? reason.message : String(reason)
      )
    } finally {
      setUploading(false)
    }
  }

  const remove = async (): Promise<void> => {
    setRemoveOpen(false)
    try {
      await removeIntro()
      showToast(t('branding.removed'), 'success')
      reload()
    } catch (reason) {
      showToast(
        reason instanceof AdminApiError ? reason.message : String(reason),
        'error'
      )
    }
  }

  return (
    <div data-testid="admin-page-branding">
      <PageHeader
        title={t('branding.title')}
        description={t('branding.description')}
      />

      <Card>
        <div className="adm-form-grid">
          <Field label={t('branding.watermark')}>
            <Input
              value={form.watermarkText}
              maxLength={80}
              placeholder="CineLab Team"
              onChange={(event) =>
                setForm({ ...form, watermarkText: event.target.value })
              }
            />
          </Field>
          <Field label={t('branding.position')}>
            <Select
              value={form.watermarkPosition}
              options={[
                {
                  value: 'bottom-right',
                  label: t('branding.positionBottomRight')
                },
                {
                  value: 'bottom-left',
                  label: t('branding.positionBottomLeft')
                },
                {
                  value: 'top-right',
                  label: t('branding.positionTopRight')
                },
                {
                  value: 'top-left',
                  label: t('branding.positionTopLeft')
                }
              ]}
              onChange={(event) =>
                setForm({
                  ...form,
                  watermarkPosition: event.target.value as AdminBranding['watermarkPosition']
                })
              }
            />
          </Field>
          <Field label={t('branding.opacity')}>
            <Input
              type="number"
              min="0"
              max="1"
              step="0.05"
              value={form.watermarkOpacity}
              onChange={(event) =>
                setForm({
                  ...form,
                  watermarkOpacity: Number(event.target.value)
                })
              }
            />
          </Field>
        </div>
        <div className="adm-inline-row">
          <Switch
            checked={form.introEnabled}
            onChange={(checked) => setForm({ ...form, introEnabled: checked })}
            label={t('branding.introEnabled')}
          />
        </div>
      </Card>

      <Card>
        <div className="adm-card-head">
          <h2>{t('branding.current')}</h2>
          <span className="adm-muted">
            {data.intro.exists
              ? t('branding.uploaded', { size: formatBytes(data.intro.bytes) })
              : t('branding.notUploaded')}
          </span>
        </div>
        <Field label={t('branding.introFile')}>
          <div className="adm-intro-controls">
            <input
              ref={fileRef}
              type="file"
              accept="video/mp4"
              hidden
              onChange={(event) => setFile(event.target.files?.[0] ?? null)}
            />
            <Button
              size="sm"
              variant="secondary"
              disabled={uploading}
              onClick={() => fileRef.current?.click()}
            >
              {t('branding.chooseFile')}
            </Button>
            <span className="adm-file-name" title={file?.name}>
              {file ? file.name : t('branding.noFile')}
            </span>
            <Button
              size="sm"
              variant="primary"
              disabled={!file || uploading}
              onClick={() => void upload()}
            >
              {uploading ? t('branding.uploading') : t('branding.upload')}
            </Button>
            <Button
              size="sm"
              variant="danger"
              disabled={!data.intro.exists}
              onClick={() => setRemoveOpen(true)}
            >
              {t('branding.remove')}
            </Button>
          </div>
        </Field>
        <p className="adm-field-hint adm-intro-hint">
          {t('branding.introHint')}
        </p>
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
          onClick={() => void save()}
        >
          {saving ? t('common.saving') : t('branding.save')}
        </Button>
      </div>

      <ConfirmDialog
        open={removeOpen}
        title={t('branding.removeTitle')}
        message={t('branding.removeMessage')}
        confirmLabel={t('branding.remove')}
        danger
        onConfirm={() => void remove()}
        onClose={() => setRemoveOpen(false)}
      />
    </div>
  )
}
