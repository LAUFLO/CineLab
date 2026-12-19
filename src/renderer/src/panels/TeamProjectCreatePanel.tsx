import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { ProjectAcl, ServerConfig, TeamAsset } from '@shared/team-schema'
import { Button, Field, Input, Select } from '../components/ui'
import { Icon } from '../components/Icon'
import { isMobileWeb } from '../lib/mobile-web'
import { useUIStore } from '../stores/ui'

type ProjectVisibility = Extract<ProjectAcl['visibility'], 'team' | 'private'>

/** 团队新建项目面板：空白项目卡片内嵌名称/可见范围表单，模板卡片整卡可点，客户端导入本地为底部按钮。 */
export function TeamProjectCreatePanel({
  servers,
  initialServerId,
  onCreated,
  onCancel,
  onConnectServer
}: {
  servers: ServerConfig[]
  initialServerId?: string
  onCreated: (serverId: string) => void
  onCancel?: () => void
  onConnectServer?: () => void
}) {
  const { t } = useTranslation()
  const showToast = useUIStore((state) => state.showToast)
  const [serverId, setServerId] = useState('')
  const [name, setName] = useState('')
  const [visibility, setVisibility] = useState<ProjectVisibility>('team')
  const [templates, setTemplates] = useState<TeamAsset[]>([])
  const [loadingTemplates, setLoadingTemplates] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const nameInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    setName('')
    setVisibility('team')
    setError('')
    // 仅在初始服务器变化时重置已填内容；服务器列表刷新不清空
  }, [initialServerId])

  useEffect(() => {
    setServerId((current) =>
      current && servers.some((server) => server.id === current)
        ? current
        : (initialServerId || servers[0]?.id || '')
    )
  }, [initialServerId, servers])

  useEffect(() => {
    if (!serverId) {
      setTemplates([])
      return
    }
    let cancelled = false
    setLoadingTemplates(true)
    void window.api.team
      .listLibrary(serverId, { category: 'project' })
      .then((assets) => {
        if (cancelled) return
        setTemplates(assets)
      })
      .catch(() => {
        if (!cancelled) setTemplates([])
      })
      .finally(() => {
        if (!cancelled) setLoadingTemplates(false)
      })
    return () => {
      cancelled = true
    }
  }, [serverId])

  const selectedServer = servers.find((server) => server.id === serverId)

  const created = (message: string): void => {
    showToast(message)
    onCreated(serverId)
  }

  const run = async (action: () => Promise<void>): Promise<void> => {
    if (!serverId || busy) return
    setBusy(true)
    setError('')
    try {
      await action()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason))
    } finally {
      setBusy(false)
    }
  }

  const createBlank = (): void => {
    if (!serverId || busy) return
    if (!name.trim()) {
      setError(t('teamProjects.nameRequired'))
      requestAnimationFrame(() => {
        const input = nameInputRef.current
        if (!input) return
        input.focus()
        input.scrollIntoView({ block: 'center', behavior: 'smooth' })
      })
      return
    }
    void run(async () => {
      await window.api.team.createProject(serverId, name.trim(), visibility)
      created(t('teamProjects.created'))
    })
  }

  const createFromTemplate = (template: TeamAsset): void => {
    if (!serverId || busy) return
    void run(async () => {
      await window.api.team.createProjectFromTemplate(
        serverId,
        template.id,
        name.trim() || undefined
      )
      created(t('teamProjects.created'))
    })
  }

  const importLocal = (): void => {
    void run(async () => {
      const project = await window.api.team.importProject(serverId)
      if (project) created(t('teamProjects.imported'))
    })
  }

  // 无活跃服务器时给出原因行，避免只剩置灰按钮让用户猜测
  const submitDisabledReason = !busy && !error && !serverId ? t('teamProjects.noServer') : ''
  const mobile = isMobileWeb()

  return (
    <div className="space-y-4">
      {servers.length === 0 ? (
        <div className="flex items-center gap-2 rounded-card border border-border bg-surface px-3 py-2.5 text-xs text-fg-subtle">
          <span className="flex-1">{t('teamProjects.noServer')}</span>
          {onConnectServer ? (
            <Button
              size="sm"
              variant="secondary"
              disabled={busy}
              onClick={onConnectServer}
            >
              {t('projectCenter.connectTeamServer')}
            </Button>
          ) : null}
        </div>
      ) : null}

      {servers.length > 1 ? (
        <Field label={t('teamProjects.server')}>
          <Select
            value={serverId}
            options={servers.map((server) => ({
              value: server.id,
              label: server.name
            }))}
            onChange={setServerId}
          />
        </Field>
      ) : selectedServer ? (
        <div className="text-[11px] text-fg-subtle">
          {t('teamProjects.server')}: {selectedServer.name}
        </div>
      ) : null}

      <div className="max-h-[430px] overflow-y-auto pr-1">
        <div className="grid grid-cols-[repeat(auto-fill,minmax(250px,1fr))] gap-3">
          <div className="flex flex-col overflow-hidden rounded-card border border-border bg-surface-hover transition-[border-color,background] duration-[120ms] hover:border-border-selected hover:bg-surface-raised">
            <div className="flex h-8 shrink-0 items-center gap-2 px-2.5">
              <span className="min-w-0 flex-1 truncate text-[12.5px] text-fg">
                {t('projectCenter.blank')}
              </span>
              <span className="shrink-0 text-[10.5px] text-fg-subtle">
                {t('projectCenter.blankHint')}
              </span>
            </div>
            <div className="flex flex-1 flex-col gap-2.5 bg-surface p-2.5">
              <Field label={t('teamProjects.projectName')}>
                <Input
                  ref={nameInputRef}
                  autoFocus
                  value={name}
                  placeholder={t('teamProjects.projectNamePlaceholder')}
                  onChange={(event) => {
                    setName(event.target.value)
                    if (error) setError('')
                  }}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') createBlank()
                  }}
                />
              </Field>
              <Field label={t('teamProjects.visibility')}>
                <Select
                  value={visibility}
                  options={[
                    {
                      value: 'team',
                      label: t('teamProjects.visibilityTeam')
                    },
                    {
                      value: 'private',
                      label: t('teamProjects.visibilityPrivate')
                    }
                  ]}
                  onChange={(value) => {
                    setVisibility(value as ProjectVisibility)
                    if (error) setError('')
                  }}
                />
              </Field>
            </div>
            <div className="flex items-center px-1.5 py-1">
              <Button
                variant="primary"
                size="xs"
                disabled={busy || !serverId}
                onClick={createBlank}
              >
                {t('projectCenter.createProject')}
              </Button>
            </div>
          </div>

          {loadingTemplates ? (
            <div className="flex items-center justify-center text-[11px] text-fg-subtle">
              {t('teamProjects.loadingTemplates')}
            </div>
          ) : (
            templates.map((template) => (
              <div
                key={template.id}
                onClick={() => createFromTemplate(template)}
                className="flex cursor-pointer flex-col overflow-hidden rounded-card border border-border bg-surface-hover transition-[border-color,background] duration-[120ms] hover:border-border-selected hover:bg-surface-raised"
              >
                <div className="flex h-8 shrink-0 items-center gap-2 px-2.5">
                  <span className="min-w-0 flex-1 truncate text-[12.5px] text-fg">
                    {template.name}
                  </span>
                </div>
                <div className="flex aspect-video w-full items-center justify-center bg-surface">
                  <Icon name="image" size={24} className="text-fg-subtle" />
                </div>
                <div className="flex items-center px-1.5 py-1">
                  <Button
                    variant="ghost"
                    size="xs"
                    disabled={busy || !serverId}
                    onClick={(event) => {
                      event.stopPropagation()
                      createFromTemplate(template)
                    }}
                  >
                    {t('projectCenter.createProject')}
                  </Button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {!loadingTemplates && templates.length === 0 && servers.length > 0 ? (
        <div className="text-[11px] text-fg-subtle">
          {t('teamProjects.templatesEmpty')}
        </div>
      ) : null}

      {error ? (
        <div className="text-[11px] text-danger" role="alert">
          {error}
        </div>
      ) : submitDisabledReason ? (
        <div className="text-[11px] text-fg-subtle">{submitDisabledReason}</div>
      ) : null}

      <div className="flex flex-wrap items-center gap-2">
        {!mobile ? (
          <Button
            variant="secondary"
            size="sm"
            disabled={busy || !serverId}
            onClick={importLocal}
          >
            {t('teamProjects.importTab')}
          </Button>
        ) : null}
        <div className="ml-auto flex items-center gap-2">
          {onCancel ? (
            <Button variant="secondary" size="sm" disabled={busy} onClick={onCancel}>
              {t('actions.cancel')}
            </Button>
          ) : null}
        </div>
      </div>
    </div>
  )
}
