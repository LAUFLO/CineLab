import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type {
  SkillAdminEntry,
  SkillImportKind,
  SkillImportPreview,
  SkillPipelineRole,
  SkillScope
} from '@shared/skills'
import { Icon } from '../../components/Icon'
import { Button, Dialog, NativeSelect, Switch } from '../../components/ui'

const SCOPE_LABEL_KEY = {
  builtin: 'skills.scope.builtin',
  global: 'skills.scope.global',
  project: 'skills.scope.project'
} as const satisfies Record<SkillScope, string>

function formatSize(size: number): string {
  if (size < 1024) return `${size} B`
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`
  return `${(size / (1024 * 1024)).toFixed(1)} MB`
}

interface SkillImportDialogProps {
  open: boolean
  projectPath: string | null
  onClose: () => void
  onImported: (entry: SkillAdminEntry) => void
}

export function SkillImportDialog({
  open,
  projectPath,
  onClose,
  onImported
}: SkillImportDialogProps) {
  const { t } = useTranslation('panels')
  const [scope, setScope] = useState<'global' | 'project'>('global')
  const [pipelineRole, setPipelineRole] = useState<SkillPipelineRole | 'none'>(
    'none'
  )
  const [preview, setPreview] = useState<SkillImportPreview | null>(null)
  const [overwrite, setOverwrite] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    setScope('global')
    setPipelineRole('none')
    setPreview(null)
    setOverwrite(false)
    setBusy(false)
    setError(null)
  }, [open])

  useEffect(() => {
    if (!projectPath && scope === 'project') setScope('global')
  }, [projectPath, scope])

  useEffect(() => {
    setOverwrite(false)
  }, [scope])

  const conflict = Boolean(preview?.existingScopes.includes(scope))

  const discard = async (): Promise<void> => {
    const token = preview?.token
    setPreview(null)
    setOverwrite(false)
    setError(null)
    if (token) {
      await window.api.skills.discardImport(token).catch(() => undefined)
    }
  }

  const close = (): void => {
    if (busy) return
    void discard().finally(onClose)
  }

  const pick = async (kind: SkillImportKind): Promise<void> => {
    setBusy(true)
    setError(null)
    try {
      const result = await window.api.skills.pickImport(kind)
      if (!result) return
      setPreview(result)
      setOverwrite(false)
    } catch (pickError) {
      setError(
        pickError instanceof Error
          ? pickError.message
          : t('skillImport.pickFailed')
      )
    } finally {
      setBusy(false)
    }
  }

  const install = async (): Promise<void> => {
    if (!preview || (conflict && !overwrite)) return
    setBusy(true)
    setError(null)
    try {
      const entry = await window.api.skills.installImport({
        token: preview.token,
        scope,
        ...(conflict ? { overwrite: true } : {}),
        ...(pipelineRole !== 'none' ? { pipelineRole } : {})
      })
      setPreview(null)
      onImported(entry)
      onClose()
    } catch (installError) {
      setError(
        installError instanceof Error
          ? installError.message
          : t('skillImport.installFailed')
      )
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog
      open={open}
      onClose={close}
      title={t('skillImport.title')}
      description={t('skillImport.description')}
      size="lg"
      footer={
        preview ? (
          <>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => void discard()}
              disabled={busy}
            >
              {t('skillImport.reselect')}
            </Button>
            <Button
              type="button"
              variant="primary"
              size="sm"
              onClick={() => void install()}
              disabled={busy || (conflict && !overwrite)}
            >
              {busy ? t('skillImport.importing') : t('skillImport.import')}
            </Button>
          </>
        ) : (
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={close}
            disabled={busy}
          >
            {t('skillImport.cancel')}
          </Button>
        )
      }
    >
      <div className="flex flex-col gap-3 text-xs text-fg">
        <label className="flex flex-col gap-1.5">
          <span className="text-[11px] text-fg-subtle">
            {t('skillImport.target')}
          </span>
          <NativeSelect
            value={scope}
            onChange={(event) =>
              setScope(event.target.value as 'global' | 'project')
            }
            disabled={busy}
          >
            <option value="global">{t('skillImport.globalOption')}</option>
            <option value="project" disabled={!projectPath}>
              {projectPath
                ? t('skillImport.projectOption')
                : t('skillImport.projectOptionNoProject')}
            </option>
          </NativeSelect>
        </label>

        <label className="flex flex-col gap-1.5">
          <span className="text-[11px] text-fg-subtle">
            {t('skillImport.roleLabel')}
          </span>
          <NativeSelect
            value={pipelineRole}
            onChange={(event) =>
              setPipelineRole(
                event.target.value as SkillPipelineRole | 'none'
              )
            }
            disabled={busy}
          >
            <option value="none">{t('skillImport.roleNone')}</option>
            <option value="screenwriting">
              {t('skillImport.roleScreenwriting')}
            </option>
            <option value="director">{t('skillImport.roleDirector')}</option>
            <option value="storyboard-prompt">
              {t('skillImport.rolePrompt')}
            </option>
          </NativeSelect>
        </label>

        {preview ? (
          <>
            <div className="rounded-card border border-border bg-surface-raised p-3">
              <div className="flex min-w-0 items-center gap-2">
                <span className="min-w-0 flex-1 overflow-hidden text-ellipsis whitespace-nowrap font-mono text-[13px] font-semibold text-fg">
                  {preview.name}
                </span>
                <span className="shrink-0 rounded-full bg-surface-hover px-1.5 py-px text-[9px] leading-[14px] text-fg-muted">
                  {t(SCOPE_LABEL_KEY[scope])}
                </span>
              </div>
              <div className="mt-1.5 text-[11px] leading-[1.6] text-fg-muted">
                {preview.description}
              </div>
              <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[10px] text-fg-subtle">
                <span>
                  {t('skillImport.source', { source: preview.sourceLabel })}
                </span>
                {preview.version ? <span>v{preview.version}</span> : null}
                <span>
                  {t('skillImport.fileCount', {
                    count: preview.files.length
                  })}
                </span>
                <span>{formatSize(preview.totalBytes)}</span>
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <div className="text-[11px] font-semibold text-fg-muted">
                {t('skillImport.files')}
              </div>
              <div className="flex max-h-[180px] flex-col gap-0.5 overflow-y-auto rounded-card border border-border bg-surface-raised p-1">
                {preview.files.map((file) => (
                  <div
                    key={file.path}
                    className="flex items-center gap-2 rounded-md px-2 py-1.5 text-[11px] transition-colors hover:bg-surface-hover/45"
                  >
                    <span className="min-w-0 flex-1 overflow-hidden text-ellipsis whitespace-nowrap font-mono text-fg-muted">
                      {file.path}
                    </span>
                    <span className="shrink-0 text-[10px] text-fg-subtle">
                      {formatSize(file.size)}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {preview.existingScopes.length > 0 ? (
              <div className="rounded-md border border-[color-mix(in_srgb,var(--warning)_35%,var(--border))] bg-[color-mix(in_srgb,var(--warning)_8%,transparent)] px-2.5 py-2 text-[11px] leading-[1.6] text-fg-muted">
                {t('skillImport.existing', {
                  scopes: preview.existingScopes
                    .map((entry) => t(SCOPE_LABEL_KEY[entry]))
                    .join(' / '),
                  effect: conflict
                    ? t('skillImport.overwriteEffect', {
                        scope: t(SCOPE_LABEL_KEY[scope])
                      })
                    : t('skillImport.shadowEffect')
                })}
              </div>
            ) : null}

            {conflict ? (
              <label className="flex cursor-pointer items-center gap-2 text-[11px] text-fg-muted">
                <Switch
                  checked={overwrite}
                  onChange={setOverwrite}
                  size="sm"
                  label={t('skillImport.overwrite')}
                />
                <span>{t('skillImport.overwrite')}</span>
              </label>
            ) : null}
          </>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-2 max-[620px]:grid-cols-1">
              <Button
                type="button"
                variant="secondary"
                size="none"
                className="flex h-[112px] flex-col !items-start !justify-start gap-1.5 !rounded-card border-border bg-surface-raised p-3 text-left hover:border-border-strong hover:bg-surface-hover"
                onClick={() => void pick('folder')}
                disabled={busy}
              >
                <Icon name="folder" size={20} className="text-fg-muted" />
                <span className="text-[12px] font-semibold text-fg">
                  {t('skillImport.pickFolder')}
                </span>
                <span className="text-[10px] leading-[1.5] text-fg-subtle">
                  {t('skillImport.pickFolderHint')}
                </span>
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="none"
                className="flex h-[112px] flex-col !items-start !justify-start gap-1.5 !rounded-card border-border bg-surface-raised p-3 text-left hover:border-border-strong hover:bg-surface-hover"
                onClick={() => void pick('zip')}
                disabled={busy}
              >
                <Icon name="download" size={20} className="text-fg-muted" />
                <span className="text-[12px] font-semibold text-fg">
                  {t('skillImport.pickZip')}
                </span>
                <span className="text-[10px] leading-[1.5] text-fg-subtle">
                  {t('skillImport.pickZipHint')}
                </span>
              </Button>
            </div>

            <div className="rounded-md border border-dashed border-border px-2.5 py-2 text-[10px] leading-[1.6] text-fg-subtle">
              {t('skillImport.requirements')}
            </div>
          </>
        )}

        {error ? (
          <div className="break-all rounded-md bg-[rgba(239,68,68,0.08)] px-2.5 py-2 text-[11px] leading-[1.6] text-danger">
            {error}
          </div>
        ) : null}

        {busy && !preview ? (
          <div className="text-[10px] text-fg-subtle">
            {t('skillImport.validating')}
          </div>
        ) : null}
      </div>
    </Dialog>
  )
}
