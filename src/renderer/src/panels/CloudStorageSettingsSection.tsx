import { useEffect, useState } from 'react'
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
      setMessage({ ok: true, text: '云端存储已保存' })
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
      setMessage({ ok: true, text: '云端存储配置已清除' })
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
      const parts = [`已清理 ${result.deleted} 个云端文件`]
      if (result.skipped > 0) {
        parts.push(`${result.skipped} 个正在使用，已跳过`)
      }
      if (result.failed > 0) parts.push(`${result.failed} 个失败`)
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
        <div className="text-[13px] font-semibold">云端存储</div>
        <p className="mt-1 text-xs leading-relaxed text-fg-subtle">
          视频编辑模型需要公网视频 URL。配置 S3 兼容存储后，CineLab
          会在使用云端主体编辑时上传本次源视频，生成结束后自动删除；异常退出可能残留，可在这里手动清理。不会上传项目中的其他素材。
        </p>
      </div>

      <div className="overflow-hidden rounded-card border border-border bg-surface">
        <SettingRow
          title="启用云端存储"
          hint="关闭后，需要公网视频输入的模型会置灰。"
        >
          <Switch
            checked={form.enabled}
            onChange={(value) => update('enabled', value)}
            label="启用云端存储"
          />
        </SettingRow>
        <SettingRow
          title="Path Style"
          hint="MinIO、阿里云 OSS、火山 TOS 通常需要开启。"
        >
          <Switch
            checked={form.forcePathStyle}
            onChange={(value) => update('forcePathStyle', value)}
            label="Path Style"
          />
        </SettingRow>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <Field label="Endpoint" hint="例如 https://s3.us-east-1.amazonaws.com">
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
        <Field label="路径前缀">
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
        <Field label="Secret Access Key" hint="留空表示沿用已保存的密钥。">
          <Input
            type="password"
            value={form.secretAccessKey ?? ''}
            onChange={(event) => update('secretAccessKey', event.target.value)}
          />
        </Field>
        <Field
          label="公共访问地址"
          hint="公共读 bucket 可填；私有 bucket 留空，使用预签名 URL。"
        >
          <Input
            value={form.publicBaseUrl ?? ''}
            placeholder="https://cdn.example.com"
            onChange={(event) => update('publicBaseUrl', event.target.value)}
          />
        </Field>
        <Field label="预签名有效期（秒）">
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
          已上传 {uploads?.count ?? 0} 个文件 ·{' '}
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
          {clearing ? '清理中…' : confirmClear ? '确认清理' : '清理已上传文件'}
        </Button>
      </div>
      {confirmClear ? (
        <div className="text-[11px] leading-relaxed text-danger">
          清理会删除 CineLab 上传到 bucket 的文件，正在生成的云端任务可能失败。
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
          保存
        </Button>
        <Button
          size="sm"
          variant="secondary"
          disabled={busy}
          onClick={() => void test()}
        >
          测试连接
        </Button>
        <Button
          size="sm"
          variant="ghost"
          disabled={busy}
          onClick={() => void clear()}
        >
          清除
        </Button>
      </div>
    </section>
  )
}
