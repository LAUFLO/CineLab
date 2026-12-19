import { useCallback, useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type {
  McpConfigInfo,
  McpServerStatus,
  McpToolInfo
} from '@shared/ipc-contract'
import { Icon } from '../components/Icon'
import { Button, Input, Switch } from '../components/ui'
import { SettingsTabs } from './SettingsTabs'
import { usePreferencesStore } from '../stores/preferences'
import { useUIStore } from '../stores/ui'

function toolTone(tool: McpToolInfo): string {
  if (tool.destructive) return 'border-danger/40 text-danger'
  if (tool.readOnly) return 'border-border text-fg-subtle'
  return 'border-accent/40 text-accent'
}

function InfoRow({
  label,
  value,
  children
}: {
  label: string
  value: string
  children?: React.ReactNode
}): React.JSX.Element {
  return (
    <div className="flex items-start gap-3">
      <div className="w-16 shrink-0 pt-0.5 text-[11px] text-fg-subtle">
        {label}
      </div>
      <div className="min-w-0 flex-1 break-all font-mono text-[11px] leading-[1.6] text-fg-muted">
        {value}
      </div>
      {children ? (
        <div className="flex shrink-0 gap-1">{children}</div>
      ) : null}
    </div>
  )
}

export function McpSettingsSection(): React.JSX.Element {
  const { t } = useTranslation('settings')
  const preferences = usePreferencesStore((state) => state.preferences)
  const updateMcp = usePreferencesStore((state) => state.updateMcp)
  const showToast = useUIStore((state) => state.showToast)
  const requestConfirm = useUIStore((state) => state.requestConfirm)

  const [status, setStatus] = useState<McpServerStatus | null>(null)
  const [config, setConfig] = useState<McpConfigInfo | null>(null)
  const [tokenVisible, setTokenVisible] = useState(false)
  const [toolQuery, setToolQuery] = useState('')
  const [toolFilter, setToolFilter] = useState<
    'all' | 'readonly' | 'write' | 'danger'
  >('all')
  const [mcpTab, setMcpTab] = useState<'connection' | 'tools'>('connection')

  const refresh = useCallback(async (): Promise<void> => {
    try {
      const [nextStatus, nextConfig] = await Promise.all([
        window.api.mcp.status(),
        window.api.mcp.config()
      ])
      setStatus(nextStatus)
      setConfig(nextConfig)
    } catch {
      setStatus(null)
      setConfig(null)
    }
  }, [])

  useEffect(() => {
    void refresh()
  }, [refresh])

  const copy = async (text: string, label: string): Promise<void> => {
    if (!text) return
    await window.api.mcp.copy(text)
    showToast(t('mcp.copied', { label }))
  }

  const resetToken = (): void => {
    requestConfirm({
      title: t('mcp.resetToken'),
      message:
        t('mcp.resetTokenHint'),
      confirmLabel: t('mcp.reset'),
      danger: true,
      onConfirm: async () => {
        await window.api.mcp.resetToken()
        await refresh()
        showToast(t('mcp.resetTokenToast'))
      }
    })
  }

  const httpConfig = useMemo(() => {
    if (!config) return ''
    return JSON.stringify(
      {
        mcpServers: {
          cinelab: {
            url: config.url,
            headers: { Authorization: `Bearer ${config.token}` }
          }
        }
      },
      null,
      2
    )
  }, [config])

  const stdioConfig = useMemo(() => {
    if (!config) return ''
    return JSON.stringify(
      {
        mcpServers: {
          cinelab: {
            command: config.stdio.command,
            args: config.stdio.args,
            ...(config.stdio.env ? { env: config.stdio.env } : {})
          }
        }
      },
      null,
      2
    )
  }, [config])

  const groups = useMemo(() => {
    const keyword = toolQuery.trim().toLowerCase()
    const map = new Map<string, McpToolInfo[]>()
    for (const tool of status?.tools ?? []) {
      if (toolFilter === 'readonly' && !tool.readOnly) continue
      if (toolFilter === 'write' && tool.readOnly) continue
      if (toolFilter === 'danger' && !tool.destructive) continue
      if (
        keyword &&
        !tool.name.toLowerCase().includes(keyword) &&
        !tool.title.toLowerCase().includes(keyword)
      ) {
        continue
      }
      const list = map.get(tool.category) ?? []
      list.push(tool)
      map.set(tool.category, list)
    }
    return [...map.entries()]
  }, [status, toolQuery, toolFilter])

  const filteredCount = groups.reduce(
    (total, [, tools]) => total + tools.length,
    0
  )

  return (
    <div className="flex flex-col gap-4">
      <div>
        <div className="text-sm font-medium text-fg">MCP server</div>
        <p className="mt-1 text-xs leading-[1.6] text-fg-muted">
          {t('mcp.description')}
          {t('mcp.description2')}
        </p>
      </div>

      <SettingsTabs
        tabs={[
          { id: 'connection', label: t('tabs.connection') },
          { id: 'tools', label: t('tabs.tools') }
        ]}
        value={mcpTab}
        onChange={setMcpTab}
      />

      {mcpTab === 'connection' ? (
        <>
      <div className="flex flex-col gap-3 rounded-card border border-border bg-surface-raised p-4">
        <div className="flex items-center justify-between gap-4">
          <div>
            <div className="text-[12.5px] text-fg">{t('mcp.enable')}</div>
            <div className="mt-0.5 text-[11px] text-fg-subtle">
              {t('mcp.enableHint')}
            </div>
          </div>
          <Switch
            checked={preferences.mcp.enabled}
            label={t('mcp.enable')}
            onChange={(checked) => {
              void updateMcp({ enabled: checked }).then(refresh)
            }}
          />
        </div>
        <div className="flex items-center justify-between gap-4">
          <div>
            <div className="text-[12.5px] text-fg">{t('mcp.readonlyMode')}</div>
            <div className="mt-0.5 text-[11px] text-fg-subtle">
              {t('mcp.readonlyHint')}
            </div>
          </div>
          <Switch
            checked={preferences.mcp.readOnly}
            label={t('mcp.readonlyMode')}
            onChange={(checked) => {
              void updateMcp({ readOnly: checked }).then(refresh)
            }}
          />
        </div>
        <div className="flex items-center justify-between gap-4">
          <div>
            <div className="text-[12.5px] text-fg">{t('mcp.confirmWrites')}</div>
            <div className="mt-0.5 text-[11px] text-fg-subtle">
              {t('mcp.confirmWritesHint')}
            </div>
          </div>
          <Switch
            checked={preferences.mcp.requireConfirm}
            label={t('mcp.confirmWrites')}
            onChange={(checked) => {
              void updateMcp({ requireConfirm: checked }).then(refresh)
            }}
          />
        </div>
        <div className="flex items-center justify-between gap-4">
          <div>
            <div className="text-[12.5px] text-fg">
              {t('mcp.allowGeneration')}
            </div>
            <div className="mt-0.5 text-[11px] text-fg-subtle">
              {t('mcp.allowGenerationHint')}
            </div>
          </div>
          <Switch
            checked={preferences.mcp.allowGeneration}
            label={t('mcp.allowGeneration')}
            onChange={(checked) => {
              void updateMcp({ allowGeneration: checked }).then(refresh)
            }}
          />
        </div>
      </div>

      <div className="flex flex-col gap-3 rounded-card border border-border bg-surface-raised p-4">
        <div className="flex items-center gap-2">
          <span
            className={`h-2 w-2 rounded-full ${
              status?.running ? 'bg-success' : 'bg-fg-subtle'
            }`}
          />
          <span className="text-[13px] text-fg">
            {status?.running ? t('mcp.running') : t('mcp.stopped')}
          </span>
          {status ? (
            <span className="text-[11px] text-fg-subtle">
              v{status.serverVersion}
            </span>
          ) : null}
        </div>

        <div className="flex flex-col gap-2.5">
          <InfoRow label={t('mcp.address')} value={config?.url ?? t('mcp.notStarted')}>
            <Button
              size="xs"
              variant="secondary"
              onClick={() => void copy(config?.url ?? '', t('mcp.address'))}
            >
              {t('mcp.copy')}
            </Button>
          </InfoRow>
          <InfoRow label={t('mcp.config')} value={status?.configPath ?? '—'}>
            <Button
              size="xs"
              variant="secondary"
              onClick={() => void window.api.mcp.revealConfig()}
            >
              {t('mcp.openDir')}
            </Button>
          </InfoRow>
          <InfoRow
            label="Token"
            value={
              tokenVisible
                ? (config?.token ?? '—')
                : config
                  ? '••••••••••••••••'
                  : '—'
            }
          >
            <Button
              size="xs"
              variant="secondary"
              onClick={() => setTokenVisible((visible) => !visible)}
            >
              {tokenVisible ? t('mcp.hide') : t('mcp.show')}
            </Button>
            <Button
              size="xs"
              variant="secondary"
              onClick={() => void copy(config?.token ?? '', 'Token')}
            >
              {t('mcp.copy')}
            </Button>
            <Button
              size="xs"
              variant="secondary"
              disabled={!status?.running}
              onClick={resetToken}
            >
              {t('mcp.reset')}
            </Button>
          </InfoRow>
        </div>
      </div>

      <div className="flex flex-col gap-2 rounded-card border border-border bg-surface-raised p-4">
        <div className="flex items-center justify-between gap-3">
          <div className="text-[12.5px] text-fg">{t('mcp.clientConfig')}</div>
          <div className="flex gap-1.5">
            <Button
              size="xs"
              variant="secondary"
              disabled={!httpConfig}
              onClick={() => void copy(httpConfig, t('mcp.copyHttp'))}
            >
              {t('mcp.copyHttp')}
            </Button>
            <Button
              size="xs"
              variant="secondary"
              disabled={!stdioConfig}
              onClick={() => void copy(stdioConfig, t('mcp.copyStdio'))}
            >
              {t('mcp.copyStdio')}
            </Button>
          </div>
        </div>
        <div className="flex flex-col gap-1.5 rounded-md bg-surface p-2.5 text-[11px] leading-[1.7] text-fg-subtle">
          <div>
            <span className="text-fg-muted">HTTP</span>
            {t('mcp.httpHint')}
            <span className="font-mono">url</span>
            {t('mcp.httpHintTail')}
          </div>
          <div>
            <span className="text-fg-muted">stdio</span>
            {t('mcp.stdioHint')}
            <span className="font-mono">command</span>
            /
            <span className="font-mono">args</span>
            {t('mcp.stdioHintTail')}
          </div>
          <div>
            {t('mcp.uncertain')}
            <span className="font-mono">url</span>
            {t('mcp.uncertainHttp')}
            <span className="font-mono">command</span>
            {t('mcp.uncertainTail')}
          </div>
        </div>
        <p className="text-[11px] leading-[1.6] text-fg-subtle">
          {t('mcp.clients')}
          {t('mcp.clientsTail')}
        </p>
        <pre className="max-h-[180px] overflow-auto whitespace-pre-wrap break-all rounded-md bg-surface p-3 font-mono text-[10.5px] leading-[1.6] text-fg-muted">
          {httpConfig || t('mcp.configPlaceholder')}
        </pre>
      </div>
        </>
      ) : null}

      {mcpTab === 'tools' ? (
        <>
      <div className="flex flex-col gap-3 rounded-card border border-border bg-surface-raised p-4">
        <div className="flex items-center justify-between gap-3">
          <div className="text-[12.5px] text-fg">{t('mcp.tools')}</div>
          <span className="text-[11px] text-fg-subtle">
            {t('mcp.toolsCount', {
              filtered: filteredCount,
              total: status?.tools.length ?? 0,
              readonly: status?.tools.filter((tool) => tool.readOnly).length ?? 0
            })}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <Input
            value={toolQuery}
            onChange={(event) => setToolQuery(event.target.value)}
            placeholder={t('mcp.toolSearch')}
            className="h-7 w-48 text-[11px]"
          />
          <Button
            size="xs"
            variant={toolFilter === 'all' ? 'secondary' : 'ghost'}
            onClick={() => setToolFilter('all')}
          >
            {t('mcp.all')}
          </Button>
          <Button
            size="xs"
            variant={toolFilter === 'readonly' ? 'secondary' : 'ghost'}
            onClick={() => setToolFilter('readonly')}
          >
            {t('mcp.readonly')}
          </Button>
          <Button
            size="xs"
            variant={toolFilter === 'write' ? 'secondary' : 'ghost'}
            onClick={() => setToolFilter('write')}
          >
            {t('mcp.write')}
          </Button>
          <Button
            size="xs"
            variant={toolFilter === 'danger' ? 'secondary' : 'ghost'}
            onClick={() => setToolFilter('danger')}
          >
            {t('mcp.danger')}
          </Button>
        </div>
        {groups.length === 0 ? (
          <div className="py-3 text-center text-xs text-fg-subtle">
            {t('mcp.empty')}
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {groups.map(([category, tools]) => (
              <div key={category}>
                <div className="text-[10.5px] text-fg-subtle">
                  {category} · {tools.length}
                </div>
                <div className="mt-1.5 flex flex-wrap gap-1">
                  {tools.map((tool) => (
                    <span
                      key={tool.name}
                      title={tool.name}
                      className={`inline-flex items-center rounded-md border px-1.5 py-0.5 text-[10.5px] ${toolTone(tool)}`}
                    >
                      {tool.title}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
        <div className="flex items-center gap-1.5 text-[11px] text-fg-subtle">
          <Icon name="help" size={12} />
          {t('mcp.toolLegend')}
        </div>
      </div>
        </>
      ) : null}
    </div>
  )
}
