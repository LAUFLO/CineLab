import { useEffect, useMemo, useState } from 'react'
import type {
  SkillAdminEntry,
  SkillFileContent,
  SkillFileEntry,
  SkillScope
} from '@shared/skills'
import { Icon } from '../components/Icon'
import { useProjectStore } from '../stores/project'
import { useUIStore } from '../stores/ui'
import {
  Button,
  Dialog,
  Input,
  Switch,
  Textarea
} from '../components/ui'
import { MARKDOWN_CLASS, renderMarkdown } from '../canvas/nodes/text-markdown'
import { useTranslation } from 'react-i18next'
import type { TFunction } from 'i18next'
import { SkillImportDialog } from './skills/SkillImportDialog'

function scopeLabel(scope: SkillScope, t: TFunction<'panels'>): string {
  return t(
    scope === 'builtin'
      ? 'skills.scope.builtin'
      : scope === 'global'
        ? 'skills.scope.global'
        : 'skills.scope.project'
  )
}

const SCOPES: SkillScope[] = ['builtin', 'global', 'project']

function entryKey(entry: Pick<SkillAdminEntry, 'scope' | 'name'>): string {
  return `${entry.scope}:${entry.name}`
}

function formatSize(size: number): string {
  if (size < 1024) return `${size} B`
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`
  return `${(size / (1024 * 1024)).toFixed(1)} MB`
}

function fileIcon(path: string): 'image' | 'video' | 'audio' | 'text' {
  const ext = path.split('.').pop()?.toLowerCase() ?? ''
  if (['png', 'jpg', 'jpeg', 'webp', 'gif'].includes(ext)) return 'image'
  if (['mp4', 'webm', 'mov'].includes(ext)) return 'video'
  if (['mp3', 'wav', 'm4a'].includes(ext)) return 'audio'
  return 'text'
}

interface SkillPreviewDialogProps {
  entry: SkillAdminEntry | null
  onClose: () => void
  onEdit: (entry: SkillAdminEntry) => void
}

function SkillPreviewDialog({
  entry,
  onClose,
  onEdit
}: SkillPreviewDialogProps) {
  const [body, setBody] = useState('')
  const [loading, setLoading] = useState(false)
  const { t } = useTranslation('panels')
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!entry) return
    let cancelled = false
    setLoading(true)
    setError(null)
    setBody('')
    void window.api.skills
      .readFile(entry.scope, entry.name, 'SKILL.md')
      .then((file) => {
        if (!cancelled) setBody(file.content ?? '')
      })
      .catch((readError: unknown) => {
        if (!cancelled) {
          setError(
            readError instanceof Error ? readError.message : t('skills.readFailed')
          )
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [entry])

  if (!entry) return null

  return (
    <Dialog
      open
      onClose={onClose}
      title={entry.name}
      description={t('skills.previewDescription', {
        scope: scopeLabel(entry.scope, t),
        version: entry.version ? ` · v${entry.version}` : ''
      })}
      size="lg"
      footer={
        <>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() =>
              void window.api.skills.openDirectory(entry.scope, entry.name)
            }
          >
            {t('skills.openDir')}
          </Button>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={onClose}
          >
            {t('skills.close')}
          </Button>
          {entry.editable ? (
            <Button
              type="button"
              variant="primary"
              size="sm"
              onClick={() => onEdit(entry)}
            >
              {t('skills.editSkill')}
            </Button>
          ) : null}
        </>
      }
    >
      <div className="max-h-[60vh] overflow-y-auto rounded-card border border-border bg-surface-raised p-4">
        {loading ? (
          <div className="text-xs text-fg-subtle">{t('skills.loadingBody')}</div>
        ) : error ? (
          <div className="break-all text-xs leading-[1.6] text-danger">
            {error}
          </div>
        ) : body ? (
          <div
            className={`${MARKDOWN_CLASS} !static !inset-auto !overflow-visible !p-0`}
            dangerouslySetInnerHTML={{ __html: renderMarkdown(body) }}
          />
        ) : (
          <div className="text-xs text-fg-subtle">{t('skills.noBody')}</div>
        )}
      </div>
      <div className="mt-2 text-[11px] leading-[1.6] text-fg-subtle">
        {t('skills.relativeImages')}
      </div>
    </Dialog>
  )
}

export function SkillsSection() {
  const { t } = useTranslation('panels')
  const projectPath = useProjectStore((state) => state.path)
  const requestConfirm = useUIStore((state) => state.requestConfirm)
  const showToast = useUIStore((state) => state.showToast)
  const [skills, setSkills] = useState<SkillAdminEntry[]>([])
  const [selectedKey, setSelectedKey] = useState<string | null>(null)
  const [body, setBody] = useState('')
  const [description, setDescription] = useState('')
  const [version, setVersion] = useState('')
  const [files, setFiles] = useState<SkillFileEntry[]>([])
  const [preview, setPreview] = useState<SkillFileContent | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [cloning, setCloning] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [togglingKey, setTogglingKey] = useState<string | null>(null)
  const [confirmRemove, setConfirmRemove] = useState(false)
  const [view, setView] = useState<'grid' | 'detail'>('grid')
  const [importOpen, setImportOpen] = useState(false)
  const [previewEntry, setPreviewEntry] = useState<SkillAdminEntry | null>(
    null
  )

  const selected = useMemo(
    () => skills.find((entry) => entryKey(entry) === selectedKey) ?? null,
    [skills, selectedKey]
  )
  const grouped = useMemo(
    () =>
      SCOPES.map((scope) => ({
        scope,
        entries: skills.filter((entry) => entry.scope === scope)
      })).filter((group) => group.entries.length > 0),
    [skills]
  )

  const refresh = async (
    select?: { scope: SkillScope; name: string } | null
  ): Promise<void> => {
    try {
      const list = await window.api.skills.list()
      setSkills(list)
      setError(null)
      const target = select
        ? list.find(
            (entry) =>
              entry.scope === select.scope && entry.name === select.name
          )
        : null
      if (target) {
        setSelectedKey(entryKey(target))
      } else if (
        !selectedKey ||
        !list.some((entry) => entryKey(entry) === selectedKey)
      ) {
        const first = list[0]
        setSelectedKey(first ? entryKey(first) : null)
      }
    } catch (refreshError) {
      setError(
        refreshError instanceof Error ? refreshError.message : t('skills.readFailed')
      )
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void refresh()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (!selected) {
      setBody('')
      setFiles([])
      setPreview(null)
      return
    }
    let cancelled = false
    setConfirmRemove(false)
    setError(null)
    setDescription(selected.description)
    setVersion(selected.version ?? '')
    setPreview(null)
    void Promise.all([
      window.api.skills.readFile(selected.scope, selected.name, 'SKILL.md'),
      window.api.skills.files(selected.scope, selected.name)
    ])
      .then(([skillFile, fileList]) => {
        if (cancelled) return
        setBody(skillFile.content ?? '')
        setFiles(fileList)
      })
      .catch((loadError: unknown) => {
        if (cancelled) return
        setError(
          loadError instanceof Error ? loadError.message : t('skills.readFailed')
        )
      })
    return () => {
      cancelled = true
    }
  }, [selected])

  const updateEntry = (entry: SkillAdminEntry): void => {
    setSkills((current) =>
      current.map((item) => (entryKey(item) === entryKey(entry) ? entry : item))
    )
  }

  const save = async (): Promise<void> => {
    if (!selected || !selected.editable) return
    setSaving(true)
    setError(null)
    try {
      const saved = await window.api.skills.save({
        scope: selected.scope as 'global' | 'project',
        name: selected.name,
        description,
        ...(version.trim() ? { version: version.trim() } : {}),
        body
      })
      updateEntry(saved)
      setPreview(null)
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : t('skills.saveFailed'))
    } finally {
      setSaving(false)
    }
  }

  const handleImported = async (entry: SkillAdminEntry): Promise<void> => {
    await refresh({ scope: entry.scope, name: entry.name })
    setPreviewEntry(entry)
    setView('grid')
  }

  const remove = async (): Promise<void> => {
    if (!selected || !selected.editable) return
    if (!confirmRemove) {
      setConfirmRemove(true)
      return
    }
    setSaving(true)
    setError(null)
    try {
      await window.api.skills.remove(selected.scope, selected.name)
      setConfirmRemove(false)
      setSelectedKey(null)
      await refresh()
      setView('grid')
    } catch (removeError) {
      setError(removeError instanceof Error ? removeError.message : t('skills.deleteFailed'))
    } finally {
      setSaving(false)
    }
  }

  const toggle = async (
    entry: SkillAdminEntry,
    patch: { enabled?: boolean; disableModelInvocation?: boolean }
  ): Promise<void> => {
    setError(null)
    setTogglingKey(entryKey(entry))
    try {
      const updated = await window.api.skills.setOverride({
        scope: entry.scope,
        name: entry.name,
        ...patch
      })
      updateEntry(updated)
    } catch (toggleError) {
      setError(
        toggleError instanceof Error ? toggleError.message : t('skills.toggleFailed')
      )
    } finally {
      setTogglingKey(null)
    }
  }

  const upload = async (folder: 'references' | 'assets'): Promise<void> => {
    if (!selected || !selected.editable || uploading) return
    setUploading(true)
    setError(null)
    try {
      const result = await window.api.skills.uploadFiles(
        selected.scope,
        selected.name,
        folder
      )
      if (!result) return
      setFiles(result.files)
      setPreview(null)
      const overwritten = result.overwritten.length
      showToast(
        t('skills.uploaded', {
          count: result.uploaded.length,
          overwritten:
            overwritten > 0
              ? t('skills.overwritten', { count: overwritten })
              : ''
        })
      )
    } catch (uploadError) {
      setError(
        uploadError instanceof Error ? uploadError.message : t('skills.uploadFailed')
      )
    } finally {
      setUploading(false)
    }
  }

  const removeFile = (file: SkillFileEntry): void => {
    if (!selected || !selected.editable) return
    requestConfirm({
      title: t('skills.deleteConfirmTitle'),
      message: t('skills.deleteConfirmMessage', { path: file.path }),
      confirmLabel: t('skills.delete'),
      onConfirm: async () => {
        setError(null)
        try {
          const next = await window.api.skills.removeFile(
            selected.scope,
            selected.name,
            file.path
          )
          setFiles(next)
          if (preview?.path === file.path) setPreview(null)
        } catch (removeError) {
          setError(
            removeError instanceof Error ? removeError.message : t('skills.deleteFileFailed')
          )
        }
      }
    })
  }

  const cloneTo = async (targetScope: 'global' | 'project'): Promise<void> => {
    if (!selected || cloning) return
    if (targetScope === 'project' && !projectPath) {
      setError(t('skills.projectRequired'))
      return
    }
    setCloning(true)
    setError(null)
    try {
      const created = await window.api.skills.clone({
        sourceScope: selected.scope,
        sourceName: selected.name,
        targetScope
      })
      await refresh({ scope: created.scope, name: created.name })
      setView('detail')
      showToast(t('skills.createdOverride', { scope: scopeLabel(targetScope, t), name: created.name }))
    } catch (cloneError) {
      setError(
        cloneError instanceof Error ? cloneError.message : t('skills.cloneFailed')
      )
    } finally {
      setCloning(false)
    }
  }

  const openFile = async (file: SkillFileEntry): Promise<void> => {
    if (!selected) return
    setError(null)
    try {
      const content = await window.api.skills.readFile(
        selected.scope,
        selected.name,
        file.path
      )
      setPreview(content)
      if (content.binary) {
        await window.api.skills.openFile(
          selected.scope,
          selected.name,
          file.path
        )
      }
    } catch (openError) {
      setError(openError instanceof Error ? openError.message : t('skills.readFileFailed'))
    }
  }

  return (
    <div className="flex min-h-0 flex-col gap-3">
      <div className="flex items-start justify-between gap-4">
        <div>
          <div className="text-[15px] font-semibold">{t('skills.title')}</div>
          <div className="mt-1 max-w-[560px] text-[11px] leading-[1.6] text-fg-subtle">
            {t('skills.description')}
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {view === 'detail' ? (
            <Button
              type="button"
              variant="secondary"
              size="xs"
              className="inline-flex items-center gap-1"
              onClick={() => setView('grid')}
            >
              <Icon name="chevron-left" size={13} />
              {t('skills.back')}
            </Button>
          ) : null}
          <Button
            type="button"
            variant="primary"
            size="xs"
            className="inline-flex shrink-0 items-center gap-[5px]"
            onClick={() => {
              setImportOpen(true)
              setError(null)
            }}
          >
            <Icon name="download" size={13} />
            {t('skills.import')}
          </Button>
        </div>
      </div>

      {error ? (
        <div className="break-all rounded-md bg-[rgba(239,68,68,0.08)] px-2.5 py-2 text-xs leading-[1.6] text-danger">
          {error}
        </div>
      ) : null}

      {view === 'grid' ? (
        <div className="min-h-[460px] flex-1 overflow-y-auto rounded-card border border-border bg-surface p-3">
          {loading ? (
            <div className="p-3.5 text-[11px] leading-[1.6] text-fg-subtle">
              {t('skills.loading')}
            </div>
          ) : skills.length === 0 ? (
            <div className="flex min-h-[420px] flex-col items-center justify-center gap-2 text-center">
              <Icon name="sparkles" size={26} className="text-fg-subtle" />
              <div className="text-xs text-fg-muted">{t('skills.empty')}</div>
              <div className="max-w-[360px] text-[11px] leading-[1.6] text-fg-subtle">
                {t('skills.emptyHint')}
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-2.5">
              {skills.map((entry) => {
                const key = entryKey(entry)
                const description = entry.description.trim()
                const descriptionText =
                  description && !/^[|>][+-]?$/.test(description)
                    ? description
                    : t('skills.noDescription')
                return (
                  <div key={key} className="relative">
                    <Button
                      type="button"
                      variant="secondary"
                      size="none"
                      className={`flex h-[124px] w-full flex-col !items-start !justify-start gap-1.5 !rounded-card border-border bg-surface-raised p-3 pb-8 text-left hover:border-border-strong hover:bg-surface-hover ${
                        entry.enabled ? '' : 'opacity-65'
                      }`}
                      onClick={() => setPreviewEntry(entry)}
                    >
                      <div className="flex w-full min-w-0 items-center gap-1.5">
                        <span
                          className="min-w-0 flex-1 overflow-hidden text-ellipsis whitespace-nowrap font-mono text-[12px] font-semibold text-fg"
                          title={entry.name}
                        >
                          {entry.name}
                        </span>
                        <span className="shrink-0 whitespace-nowrap rounded-full bg-surface-hover px-1.5 py-px text-[9px] leading-[14px] text-fg-muted">
                          {scopeLabel(entry.scope, t)}
                        </span>
                      </div>
                      <div className="line-clamp-2 min-h-[33px] text-[11px] leading-[1.5] text-fg-muted">
                        {descriptionText}
                      </div>
                      <div className="mt-auto flex w-full flex-wrap items-center gap-1.5 pr-[68px] text-[10px] text-fg-subtle">
                        {entry.version ? <span>v{entry.version}</span> : null}
                        {!entry.enabled ? (
                          <span className="text-warning">{t('skills.disabled')}</span>
                        ) : null}
                        {entry.shadowedBy ? (
                          <span>
                            {t('skills.shadowed', { scope: scopeLabel(entry.shadowedBy, t) })}
                          </span>
                        ) : null}
                      </div>
                    </Button>
                    <div className="absolute bottom-2.5 right-2.5 z-10 flex items-center gap-1.5">
                      <span className="text-[10px] text-fg-subtle">{t('skills.enable')}</span>
                      <Switch
                        checked={entry.enabled}
                        onChange={(next) =>
                          void toggle(entry, { enabled: next })
                        }
                        disabled={togglingKey === key}
                        size="sm"
                        label={t('skills.enableSkill', { name: entry.name })}
                      />
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      ) : (
        <div className="grid min-h-[460px] flex-1 grid-cols-[260px_minmax(0,1fr)] gap-2.5 max-[900px]:grid-cols-[210px_minmax(0,1fr)]">
          <aside className="min-h-0 min-w-0 overflow-y-auto rounded-card border border-border bg-surface p-2">
          {loading ? (
            <div className="p-3.5 text-[11px] leading-[1.6] text-fg-subtle">
              {t('skills.loading')}
            </div>
          ) : grouped.length === 0 ? (
            <div className="p-3.5 text-[11px] leading-[1.6] text-fg-subtle">
              {t('skills.empty')}
            </div>
          ) : (
            grouped.map((group) => (
              <div
                key={group.scope}
                className="[&:not(:first-child)]:mt-3"
              >
                <div className="flex items-center justify-between gap-2 px-1 pb-1.5 text-[10px] font-semibold text-fg-subtle">
                  <span>
                    {scopeLabel(group.scope, t)} · {group.entries.length}
                  </span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="none"
                    className="p-0 text-[10px] text-fg-subtle underline hover:text-fg"
                    onClick={() =>
                      void window.api.skills.openDirectory(group.scope)
                    }
                  >
                    {t('skills.openDir')}
                  </Button>
                </div>
                {group.entries.map((entry) => {
                  const key = entryKey(entry)
                  const active = key === selectedKey
                  return (
                    <Button
                      key={key}
                      type="button"
                      variant="ghost"
                      size="none"
                      className={`flex w-full flex-col !items-start gap-[3px] rounded-md border px-2 py-[7px] !text-left ${
                        active
                          ? 'border-border-strong bg-surface-hover'
                          : 'border-transparent bg-transparent hover:bg-surface-hover'
                      } ${entry.enabled ? '' : 'opacity-65'}`}
                      onClick={() => setSelectedKey(key)}
                    >
                      <div className="flex min-w-0 items-center gap-[5px]">
                        <span className="overflow-hidden text-ellipsis whitespace-nowrap font-mono text-[11px] text-fg">
                          {entry.name}
                        </span>
                        {!entry.enabled ? (
                          <span className="shrink-0 whitespace-nowrap rounded-full bg-[color-mix(in_srgb,var(--warning)_15%,transparent)] px-1.5 py-px text-[9px] leading-[14px] text-warning">
                            {t('skills.disabled')}
                          </span>
                        ) : null}
                        {entry.shadowedBy ? (
                          <span className="shrink-0 whitespace-nowrap rounded-full bg-[color-mix(in_srgb,var(--text-3)_14%,transparent)] px-1.5 py-px text-[9px] leading-[14px] text-fg-subtle">
                            {t('skills.shadowed', { scope: scopeLabel(entry.shadowedBy, t) })}
                          </span>
                        ) : null}
                      </div>
                      <div className="overflow-hidden text-ellipsis whitespace-nowrap text-[10px] leading-[1.4] text-fg-subtle">
                        {entry.description}
                      </div>
                    </Button>
                  )
                })}
              </div>
            ))
          )}
        </aside>

        <section className="flex min-h-0 min-w-0 flex-col gap-2.5 overflow-y-auto rounded-card border border-border bg-surface p-3">
          {!selected ? (
            <div className="p-3.5 text-[11px] leading-[1.6] text-fg-subtle">
              {t('skills.selectHint')}
            </div>
          ) : (
            <>
              <header className="flex items-start justify-between gap-3 border-b border-border pb-2.5">
                <div className="min-w-0">
                  <div className="overflow-hidden text-ellipsis whitespace-nowrap font-mono text-sm font-semibold">
                    {selected.name}
                  </div>
                  <div className="mt-[5px] flex flex-wrap gap-1">
                    <span className="shrink-0 whitespace-nowrap rounded-full bg-surface-hover px-1.5 py-px text-[9px] leading-[14px] text-fg-muted">
                      {scopeLabel(selected.scope, t)}
                    </span>
                    {selected.editable ? null : (
                      <span className="shrink-0 whitespace-nowrap rounded-full bg-[color-mix(in_srgb,var(--warning)_15%,transparent)] px-1.5 py-px text-[9px] leading-[14px] text-warning">
                        {t('skills.readonly')}
                      </span>
                    )}
                    {selected.shadowedBy ? (
                      <span className="shrink-0 whitespace-nowrap rounded-full bg-[color-mix(in_srgb,var(--text-3)_14%,transparent)] px-1.5 py-px text-[9px] leading-[14px] text-fg-subtle">
                        {t('skills.shadowedSame', { scope: scopeLabel(selected.shadowedBy, t) })}
                      </span>
                    ) : null}
                    {selected.version ? (
                      <span className="shrink-0 whitespace-nowrap rounded-full bg-surface-hover px-1.5 py-px text-[9px] leading-[14px] text-fg-muted">
                        v{selected.version}
                      </span>
                    ) : null}
                  </div>
                </div>
                <div className="flex shrink-0 gap-1.5">
                  {selected.scope !== 'project' &&
                  !skills.some(
                    (entry) =>
                      entry.scope === 'project' && entry.name === selected.name
                  ) ? (
                    <Button
                      type="button"
                      variant="secondary"
                      size="xs"
                      className="inline-flex items-center gap-1"
                      onClick={() => void cloneTo('project')}
                      disabled={!projectPath || cloning}
                    >
                      <Icon name="copy" size={13} />
                      {t('skills.cloneProject')}
                    </Button>
                  ) : null}
                  {selected.scope === 'builtin' &&
                  !skills.some(
                    (entry) =>
                      entry.scope === 'global' && entry.name === selected.name
                  ) ? (
                    <Button
                      type="button"
                      variant="secondary"
                      size="xs"
                      className="inline-flex items-center gap-1"
                      onClick={() => void cloneTo('global')}
                      disabled={cloning}
                    >
                      <Icon name="copy" size={13} />
                      {t('skills.cloneGlobal')}
                    </Button>
                  ) : null}
                  <Button
                    type="button"
                    variant="secondary"
                    size="xs"
                    className="inline-flex items-center gap-1"
                    onClick={() =>
                      void window.api.skills.openDirectory(
                        selected.scope,
                        selected.name
                      )
                    }
                  >
                    <Icon name="folder" size={13} />
                    {t('skills.openDir')}
                  </Button>
                  {selected.editable ? (
                    <Button
                      type="button"
                      variant="secondary"
                      size="xs"
                      className={`inline-flex items-center gap-1 ${
                        confirmRemove
                          ? 'border-[color-mix(in_srgb,var(--danger)_50%,var(--border))] text-danger'
                          : ''
                      }`}
                      onClick={() => void remove()}
                      disabled={saving}
                    >
                      <Icon name="trash" size={13} />
                      {confirmRemove ? t('skills.confirmDelete') : t('skills.delete')}
                    </Button>
                  ) : null}
                </div>
              </header>

              <div className="flex flex-wrap gap-4 rounded-md border border-border bg-surface-raised px-2.5 py-2">
                <label className="flex cursor-pointer items-center gap-1.5 text-[11px] text-fg-muted">
                  <Input
                    type="checkbox"
                    className="!h-auto !w-auto !rounded-none !border-0 !bg-transparent !p-0 accent-[var(--accent)]"
                    checked={selected.enabled}
                    onChange={(event) =>
                      void toggle(selected, {
                        enabled: event.target.checked
                      })
                    }
                  />
                  <span>{t('skills.enableCineBot')}</span>
                </label>
                <label className="flex cursor-pointer items-center gap-1.5 text-[11px] text-fg-muted">
                  <Input
                    type="checkbox"
                    className="!h-auto !w-auto !rounded-none !border-0 !bg-transparent !p-0 accent-[var(--accent)]"
                    checked={Boolean(selected.disableModelInvocation)}
                    onChange={(event) =>
                      void toggle(selected, {
                        disableModelInvocation: event.target.checked
                      })
                    }
                  />
                  <span>{t('skills.disableModelInvocation')}</span>
                </label>
              </div>

              <div className="flex flex-col gap-2">
                <label className="flex flex-col gap-1.5 [&>span]:mb-1 [&>span]:block [&>span]:text-[11px] [&>span]:text-fg-subtle">
                  <span>{t('skills.descriptionLabel')}</span>
                  <Input
                    className="!h-auto w-full !rounded-md border-border bg-surface !px-2 !py-1.5 !text-[11px] text-fg focus:border-border-strong"
                    value={description}
                    disabled={!selected.editable}
                    maxLength={500}
                    onChange={(event) => setDescription(event.target.value)}
                  />
                </label>
                <label className="flex flex-col gap-1.5 [&>span]:mb-1 [&>span]:block [&>span]:text-[11px] [&>span]:text-fg-subtle">
                  <span>{t('skills.version')}</span>
                  <Input
                    className="!h-auto w-full !rounded-md border-border bg-surface !px-2 !py-1.5 !text-[11px] text-fg focus:border-border-strong"
                    value={version}
                    disabled={!selected.editable}
                    onChange={(event) => setVersion(event.target.value)}
                  />
                </label>
                <label className="flex flex-col gap-1.5 [&>span]:mb-1 [&>span]:block [&>span]:text-[11px] [&>span]:text-fg-subtle">
                  <span>{t('skills.body')}</span>
                  <Textarea
                    className="min-h-[120px] w-full resize-none !rounded-md border-border bg-surface !px-2 !py-1.5 !text-[11px] font-mono leading-[1.55] text-fg focus:border-border-strong"
                    value={body}
                    disabled={!selected.editable}
                    rows={14}
                    onChange={(event) => setBody(event.target.value)}
                  />
                </label>
                {selected.editable ? (
                  <div className="flex justify-end">
                    <Button
                      type="button"
                      variant="primary"
                      size="xs"
                      onClick={() => void save()}
                      disabled={saving}
                    >
                      {saving ? t('skills.saving') : t('skills.save')}
                    </Button>
                  </div>
                ) : (
                  <div className="rounded-md border border-dashed border-border px-2.5 py-2 text-[11px] leading-[1.6] text-fg-subtle">
                    {t('skills.builtinReadonly')}
                  </div>
                )}
              </div>

              <div className="flex flex-col gap-1.5 border-t border-border pt-2.5">
                <div className="flex items-center justify-between text-[11px] font-semibold text-fg-muted">
                  <span>{t('skills.files')}</span>
                  <div className="flex items-center gap-2">
                    <small className="font-normal text-fg-subtle">
                      {t('skills.filesCount', { count: files.length })}
                    </small>
                    {selected.editable ? (
                      <>
                        <Button
                          type="button"
                          variant="ghost"
                          size="none"
                          className="inline-flex items-center gap-1 p-0 text-[10px] text-fg-subtle underline hover:text-fg disabled:cursor-default disabled:opacity-45"
                          onClick={() => void upload('references')}
                          disabled={uploading}
                        >
                          <Icon name="plus" size={11} />
                          references
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="none"
                          className="inline-flex items-center gap-1 p-0 text-[10px] text-fg-subtle underline hover:text-fg disabled:cursor-default disabled:opacity-45"
                          onClick={() => void upload('assets')}
                          disabled={uploading}
                        >
                          <Icon name="plus" size={11} />
                          assets
                        </Button>
                      </>
                    ) : null}
                  </div>
                </div>
                <div className="flex flex-col gap-0.5">
                  {files.map((file) => {
                    const active = preview?.path === file.path
                    return (
                      <div
                        key={file.path}
                        className={`group flex w-full items-center gap-0.5 rounded-md border pr-1 text-[10px] ${
                          active
                            ? 'border-border-strong bg-surface-hover text-fg'
                            : 'border-transparent text-fg-muted'
                        }`}
                      >
                        <Button
                          type="button"
                          variant="ghost"
                          size="none"
                          className="flex min-w-0 flex-1 items-center gap-1.5 !justify-start bg-transparent py-[5px] pl-[7px] pr-1 !text-left font-[inherit] text-[10px]"
                          onClick={() => void openFile(file)}
                        >
                          <Icon name={fileIcon(file.path)} size={13} />
                          <span className="flex-1 overflow-hidden text-ellipsis whitespace-nowrap font-mono">
                            {file.path}
                          </span>
                          <small className="text-fg-subtle">
                            {formatSize(file.size)}
                          </small>
                        </Button>
                        {selected.editable && file.path !== 'SKILL.md' ? (
                          <Button
                            type="button"
                            variant="ghost"
                            size="none"
                            className={`!h-[22px] !w-[22px] shrink-0 rounded-md p-0 text-fg-subtle hover:bg-surface-raised hover:text-danger ${
                              active ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
                            }`}
                            title={t('skills.deleteFile')}
                            onClick={() => removeFile(file)}
                          >
                            <Icon name="trash" size={12} />
                          </Button>
                        ) : null}
                      </div>
                    )
                  })}
                </div>
                {preview ? (
                  <div className="overflow-hidden rounded-md border border-border bg-surface-raised">
                    <div className="flex items-center justify-between gap-2 border-b border-border px-2 py-[5px] font-mono text-[10px] text-fg-subtle">
                      <span>{preview.path}</span>
                      <Button
                        type="button"
                        variant="ghost"
                        size="none"
                        className="p-0 text-[10px] text-fg-subtle underline hover:text-fg"
                        onClick={() =>
                          void window.api.skills.openFile(
                            selected.scope,
                            selected.name,
                            preview.path
                          )
                        }
                      >
                        {t('skills.openSystem')}
                      </Button>
                    </div>
                    {preview.binary ? (
                      <div className="p-3.5 text-[11px] leading-[1.6] text-fg-subtle">
                        {t('skills.binaryHint')}
                      </div>
                    ) : (
                      <pre className="m-0 max-h-[240px] overflow-auto whitespace-pre-wrap break-words px-2.5 py-2 font-mono text-[10px] leading-[1.55] text-fg-muted">
                        {preview.content}
                      </pre>
                    )}
                  </div>
                ) : null}
              </div>
            </>
          )}
        </section>
        </div>
      )}

      <SkillPreviewDialog
        entry={previewEntry}
        onClose={() => setPreviewEntry(null)}
        onEdit={(entry) => {
          setSelectedKey(entryKey(entry))
          setView('detail')
          setPreviewEntry(null)
        }}
      />

      <SkillImportDialog
        open={importOpen}
        projectPath={projectPath}
        onClose={() => setImportOpen(false)}
        onImported={(entry) => void handleImported(entry)}
      />
    </div>
  )
}
