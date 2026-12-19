import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { RecentProject } from '@shared/project-schema'
import type { ServerProject } from '@shared/team-schema'
import type { WorkflowSummary } from '@shared/workflow-schema'
import { BrandWordmark } from '../components/Brand'
import { isMobileWeb } from '../lib/mobile-web'
import { Icon } from '../components/Icon'
import { MobileWebActions } from '../components/MobileWebActions'
import {
  Button,
  IconButton,
  Input,
  LAYER,
  WindowDragStrip,
  useLayerStackZ
} from '../components/ui'
import { useProjectStore } from '../stores/project'
import { useSettingsStore } from '../stores/settings'
import { useTeamStore } from '../stores/team'
import { useUIStore } from '../stores/ui'
import { switchProject } from '../lib/switch-project'
import { ProjectListCard } from './ProjectListCard'
import {
  localProjectItem,
  sortProjectItems,
  teamProjectItem,
  type ProjectListItem
} from './project-center-model'
import { ProjectTeamDialog } from './ProjectTeamDialog'
import { TeamMediaDialog } from './TeamMediaDialog'
import { TeamProjectCreatePanel } from './TeamProjectCreatePanel'
import { WorkflowManageDialog } from './WorkflowManageDialog'
import { WorkflowGrid } from './library/WorkflowGrid'

interface TeamProjectEntry {
  projects: ServerProject[]
  authenticated: boolean
  error?: string
  offline?: boolean
}

export function ProjectCenter({
  overlay = false,
  onClose
}: {
  overlay?: boolean
  onClose?: () => void
}) {
  const { t } = useTranslation()
  const mobile = isMobileWeb()
  const overlayZ = useLayerStackZ(Boolean(overlay))
  const startNew = useProjectStore((state) => state.startNew)
  const openExisting = useProjectStore((state) => state.openExisting)
  const closeProject = useProjectStore((state) => state.closeProject)
  const projectError = useProjectStore((state) => state.error)
  const projectPath = useProjectStore((state) => state.path)
  const projectPhase = useProjectStore((state) => state.phase)
  const remote = useProjectStore((state) => state.remote)
  const settingsLoaded = useSettingsStore((state) => state.loaded)
  const loadSettings = useSettingsStore((state) => state.load)
  const openSettings = useSettingsStore((state) => state.openPanel)
  const servers = useTeamStore((state) => state.servers)
  const loadServers = useTeamStore((state) => state.loadServers)
  const access = useTeamStore((state) => state.access)
  const authRevision = useTeamStore((state) => state.authRevision)
  const activeServerId = useTeamStore((state) => state.activeServerId)

  const [recent, setRecent] = useState<RecentProject[]>([])
  const [teamEntries, setTeamEntries] = useState<
    Record<string, TeamProjectEntry>
  >({})
  const [loading, setLoading] = useState(true)
  const [busyKey, setBusyKey] = useState('')
  const [templateOpen, setTemplateOpen] = useState(false)
  const [templateQuery, setTemplateQuery] = useState('')
  const [workflows, setWorkflows] = useState<WorkflowSummary[]>([])
  const [importing, setImporting] = useState(false)
  const [manageOpen, setManageOpen] = useState(false)
  const [teamProject, setTeamProject] = useState<ServerProject | null>(null)
  const [teamProjectServer, setTeamProjectServer] = useState<string | null>(
    null
  )
  const [mediaTarget, setMediaTarget] = useState<{
    serverId: string
    projectId: string
    name: string
  } | null>(null)
  const [createSource, setCreateSource] = useState<'local' | 'team'>('local')
  const [teamCreateServerId, setTeamCreateServerId] = useState('')
  const showToast = useUIStore((state) => state.showToast)
  const requestConfirm = useUIStore((state) => state.requestConfirm)

  const loadWorkflows = (): void => {
    void window.api.workflow.list().then(setWorkflows)
  }

  const loadTeamEntries = async (): Promise<void> => {
    const serverList = useTeamStore.getState().servers
    const entries = await Promise.all(
      serverList.map(async (server) => {
        try {
          const session = await window.api.team.session(server.id)
          if (!session) {
            return [
              server.id,
              { projects: [], authenticated: false }
            ] as const
          }
          const projects = await window.api.team.listProjects(server.id)
          return [server.id, { projects, authenticated: true }] as const
        } catch (error) {
          return [
            server.id,
            {
              projects: [],
              authenticated: false,
              error: error instanceof Error ? error.message : String(error),
              offline: true
            }
          ] as const
        }
      })
    )
    setTeamEntries(Object.fromEntries(entries))
  }

  const loadRecentOnly = async (): Promise<void> => {
    setLoading(true)
    try {
      setRecent(await window.api.project.recent())
    } catch (error) {
      showToast(error instanceof Error ? error.message : String(error), 'error')
    } finally {
      setLoading(false)
    }
  }

  const loadAll = async (): Promise<void> => {
    setLoading(true)
    const teamTask = loadTeamEntries()
    try {
      setRecent(await window.api.project.recent())
    } catch (error) {
      showToast(error instanceof Error ? error.message : String(error), 'error')
    } finally {
      setLoading(false)
    }
    void teamTask
  }

  useEffect(() => {
    if (!settingsLoaded) void loadSettings().catch(() => undefined)
    // 本地最近项目先渲染；服务器列表和团队项目在后台加载，避免服务器不可达时骨架屏阻塞十余秒
    void loadRecentOnly()
    void (async () => {
      const previousActive = useTeamStore.getState().activeServerId
      await loadServers({ refreshProjects: false })
      // activeServerId 变化时由下方 authKey effect 刷新；未变化时这里补充加载一次
      if (useTeamStore.getState().activeServerId === previousActive) {
        void loadTeamEntries()
      }
    })()
    loadWorkflows()
  }, [])

  // 登录/注册/登出/切换服务器后自动刷新团队项目列表（同账号重新登录也会触发）
  const teamAuthKey = `${authRevision}:${activeServerId ?? ''}`
  const prevTeamAuthKey = useRef(teamAuthKey)
  useEffect(() => {
    if (prevTeamAuthKey.current === teamAuthKey) return
    prevTeamAuthKey.current = teamAuthKey
    void loadTeamEntries()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [teamAuthKey])

  useEffect(() => {
    return window.api.team.onRealtime((event) => {
      if (event.type === 'project_renamed') {
        setTeamEntries((current) => {
          const next = { ...current }
          for (const [serverId, entry] of Object.entries(next)) {
            next[serverId] = {
              ...entry,
              projects: entry.projects.map((project) =>
                project.id === event.projectId
                  ? { ...project, name: event.name }
                  : project
              )
            }
          }
          return next
        })
      } else if (event.type === 'project_deleted') {
        setTeamEntries((current) => {
          const next = { ...current }
          for (const [serverId, entry] of Object.entries(next)) {
            next[serverId] = {
              ...entry,
              projects: entry.projects.filter(
                (project) => project.id !== event.projectId
              )
            }
          }
          return next
        })
      } else if (event.type === 'project_cover_updated') {
        setTeamEntries((current) => {
          const next = { ...current }
          for (const [serverId, entry] of Object.entries(next)) {
            next[serverId] = {
              ...entry,
              projects: entry.projects.map((project) =>
                project.id === event.projectId
                  ? { ...project, cover: event.cover ?? undefined }
                  : project
              )
            }
          }
          return next
        })
      } else if (
        event.type === 'team_updated' ||
        event.type === 'member_removed'
      ) {
        void loadTeamEntries()
      }
    })
  }, [])

  useEffect(() => {
    if (!overlay) return
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        if (useSettingsStore.getState().panelOpen) return
        onClose?.()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [overlay, onClose])

  const items = useMemo(() => {
    const currentLocal =
      projectPhase === 'ready' && !remote ? projectPath : null
    const currentRemote = remote
      ? { serverId: remote.serverId, projectId: remote.projectId }
      : null
    const localItems = recent.map((project) =>
      localProjectItem(project, currentLocal)
    )
    const teamItems = servers.flatMap((server) => {
      const entry = teamEntries[server.id]
      return (entry?.projects ?? []).map((project) =>
        teamProjectItem(
          server,
          project,
          currentRemote,
          entry?.offline === true
        )
      )
    })
    return sortProjectItems([...localItems, ...teamItems]).map((item) =>
      item.current && item.source === 'team' && access?.readOnly
        ? { ...item, readOnlyReason: access.readOnlyReason }
        : item
    )
  }, [
    recent,
    servers,
    teamEntries,
    projectPath,
    projectPhase,
    remote,
    access
  ])

  const teamStatus = servers
    .map((server) => ({ server, entry: teamEntries[server.id] }))
    .filter(({ entry }) =>
      entry
        ? entry.offline ||
          !entry.authenticated ||
          entry.projects.length === 0
        : false
    )

  const handleOpen = async (item: ProjectListItem): Promise<void> => {
    if (busyKey) return
    if (item.current) {
      if (overlay) onClose?.()
      return
    }
    setBusyKey(item.key)
    const ok =
      item.source === 'local' && item.path
        ? await switchProject({ kind: 'local', path: item.path })
        : item.serverId && item.projectId
          ? await switchProject({
              kind: 'team',
              serverId: item.serverId,
              projectId: item.projectId
            })
          : false
    setBusyKey('')
    if (ok && overlay) onClose?.()
  }

  const handleReveal = (item: ProjectListItem): void => {
    if (item.path) void window.api.project.reveal(item.path)
  }

  const handleMembers = (item: ProjectListItem): void => {
    if (!item.serverId || !item.projectId) return
    setTeamProjectServer(item.serverId)
    setTeamProject({
      id: item.projectId,
      name: item.name,
      updatedAt: item.updatedAt,
      role: item.role ?? 'viewer',
      canvasCount: item.canvasCount
    })
  }

  const handleMedia = (item: ProjectListItem): void => {
    if (!item.serverId || !item.projectId) return
    setMediaTarget({
      serverId: item.serverId,
      projectId: item.projectId,
      name: item.name
    })
  }

  const handleExport = async (item: ProjectListItem): Promise<void> => {
    if (!item.serverId || !item.projectId || busyKey) return
    setBusyKey(item.key)
    try {
      const result = await window.api.team.exportProject(
        item.serverId,
        item.projectId,
        item.name
      )
      if (result.ok) {
        showToast(t('teamProjects.exported', { path: result.path ?? '' }))
      } else if (!result.canceled) {
        showToast(result.error ?? t('teamProjects.exportFailed'), 'error')
      }
    } catch (error) {
      showToast(error instanceof Error ? error.message : String(error), 'error')
    } finally {
      setBusyKey('')
    }
  }

  const handleShareTemplate = async (item: ProjectListItem): Promise<void> => {
    if (!item.serverId || !item.projectId || busyKey) return
    setBusyKey(item.key)
    try {
      const asset = await window.api.team.shareProjectTemplate(
        item.serverId,
        item.projectId
      )
      showToast(t('teamProjects.templateShared', { name: asset.name }))
    } catch (error) {
      showToast(error instanceof Error ? error.message : String(error), 'error')
    } finally {
      setBusyKey('')
    }
  }

  const preparePick = async (): Promise<boolean> => {
    if (useProjectStore.getState().phase !== 'ready') return true
    await closeProject()
    if (useProjectStore.getState().phase !== 'welcome') return false
    if (overlay) onClose?.()
    return true
  }

  /** 模板/工作流选择弹窗：点卡片预览或「新建项目」都直接按该模板建项目 */
  const createFromTemplate = (templateId: string): void => {
    setTemplateOpen(false)
    void preparePick().then((ok) => {
      if (ok) void startNew(templateId)
    })
  }

  const importWorkflow = async (): Promise<void> => {
    setImporting(true)
    try {
      const result = await window.api.workflow.import()
      if (result) {
        showToast(t('projectCenter.workflowImported', { name: result.summary.name }))
        loadWorkflows()
      }
    } catch (error) {
      showToast(error instanceof Error ? error.message : String(error), 'error')
    } finally {
      setImporting(false)
    }
  }

  const openTeamCreate = (serverId?: string): void => {
    setTeamCreateServerId(serverId ?? servers[0]?.id ?? '')
    setCreateSource('team')
    setTemplateOpen(true)
  }

  const cardHandlers = {
    onOpen: (item: ProjectListItem) => void handleOpen(item),
    onReveal: handleReveal,
    onMembers: handleMembers,
    onMedia: handleMedia,
    onExport: (item: ProjectListItem) => void handleExport(item),
    onShareTemplate: (item: ProjectListItem) => void handleShareTemplate(item)
  }

  const skeleton = (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(190px,1fr))] gap-4">
      {[0, 1, 2].map((index) => (
        <div key={index} className="animate-pulse">
          <div className="aspect-[16/9] rounded-card bg-surface-hover" />
          <div className="mt-2.5 h-3 w-2/3 rounded bg-surface-hover" />
          <div className="mt-2 h-2.5 w-1/3 rounded bg-surface-hover" />
        </div>
      ))}
    </div>
  )

  return (
    <div
      data-testid="project-center"
      data-slot="project-center-page"
      className={
        overlay
          ? 'fixed inset-0 flex items-start justify-center overflow-y-auto bg-overlay p-8 [-webkit-app-region:no-drag]'
          : 'absolute inset-0 flex items-start justify-center overflow-y-auto bg-canvas bg-[radial-gradient(var(--border)_1px,transparent_1px)] p-8 [background-size:20px_20px]'
      }
      style={overlay ? { zIndex: overlayZ } : undefined}
    >
      <WindowDragStrip />
      <div
        data-slot="project-center"
        className={`my-auto rounded-panel border border-border bg-surface p-[34px_38px] text-left shadow-float animate-[welcome-in_220ms_ease-out] max-[720px]:flex max-[720px]:flex-col max-[720px]:p-[20px_16px] ${
          overlay
            ? 'h-[min(840px,100%)] w-[min(1320px,100%)] overflow-y-auto'
            : 'h-[min(840px,100%)] w-[min(1180px,100%)] overflow-y-auto'
        }`}
      >
        <header className="flex flex-wrap items-center justify-between gap-3 max-[720px]:shrink-0 max-[720px]:flex-nowrap max-[720px]:gap-2 max-[720px]:pb-2">
          <BrandWordmark height={20} className="shrink-0" />
          <div className="flex flex-wrap items-center gap-2 max-[720px]:ml-auto max-[720px]:flex-nowrap max-[720px]:justify-end max-[720px]:gap-1">
            <Button
              size="sm"
              variant="primary"
              className="shrink-0 whitespace-nowrap max-[720px]:!px-1 max-[720px]:!text-[11px]"
              onClick={() => {
                setCreateSource('local')
                setTemplateOpen(true)
              }}
            >
              <Icon name="plus" size={14} />
              {t('projectCenter.createProject')}
            </Button>
            {!mobile ? (
              <Button
                size="sm"
                variant="secondary"
                className="shrink-0 whitespace-nowrap max-[720px]:!px-1 max-[720px]:!text-[11px]"
                onClick={() => {
                  void preparePick().then((ok) => {
                    if (ok) void openExisting()
                  })
                }}
              >
                {t('projectCenter.openProject')}
              </Button>
            ) : null}
            <Button
              size="sm"
              variant="secondary"
              className="shrink-0 whitespace-nowrap max-[720px]:!px-1 max-[720px]:!text-[11px]"
              disabled={loading}
              onClick={() => void loadAll()}
            >
              <Icon name="refresh" size={14} />
              {t('projectCenter.refresh')}
            </Button>
            <MobileWebActions />
            {overlay ? (
              <IconButton
                label={t('projectCenter.close')}
                size="sm"
                className="ml-auto"
                onClick={() => onClose?.()}
              >
                <Icon name="close" size={14} />
              </IconButton>
            ) : null}
          </div>
        </header>

        <div
          data-slot="project-center-scroll"
          className="max-[720px]:min-h-0 max-[720px]:flex-1 max-[720px]:overflow-y-auto"
        >
          {projectError ? (
            <div className="mt-4 break-all rounded-md border border-border px-2.5 py-2 text-xs leading-[1.6] text-danger">
              {projectError}
            </div>
          ) : null}

          <div className="mt-8 space-y-8">
            <section>
              <div className="mb-3 flex items-center justify-between gap-3">
                <h2 className="text-[12px] font-medium text-fg-subtle">
                  {t('projectCenter.recentProjects')}
                </h2>
              </div>
              {loading ? (
                skeleton
              ) : items.length > 0 ? (
                <div className="grid grid-cols-[repeat(auto-fill,minmax(190px,1fr))] gap-4 max-[720px]:grid-cols-2 max-[720px]:gap-3">
                  {items.map((item, index) => (
                    <ProjectListCard
                      key={item.key}
                      item={item}
                      busy={busyKey === item.key}
                      {...cardHandlers}
                      {...(index < 8 &&
                      document.documentElement.dataset.reduceMotion !== 'true'
                        ? {
                            className:
                              'animate-[list-item-in_220ms_ease-out] [animation-fill-mode:backwards]',
                            style: { animationDelay: `${index * 40}ms` }
                          }
                        : {})}
                    />
                  ))}
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-2 rounded-card border border-dashed border-border px-3 py-2.5 text-xs">
                  <Icon name="folder" size={15} className="text-fg-subtle" />
                  <span className="min-w-0 flex-1 text-fg-muted">
                    {t('projectCenter.empty')}
                  </span>
                  <Button
                    size="xs"
                    variant="secondary"
                    onClick={() => {
                      setCreateSource('local')
                      setTemplateOpen(true)
                    }}
                  >
                    {t('projectCenter.createProject')}
                  </Button>
                </div>
              )}
            </section>
  
            {!mobile && teamStatus.length > 0 ? (
              <div className="space-y-1.5">
                {teamStatus.map(({ server, entry }) => (
                  <div
                    key={server.id}
                    className="flex flex-wrap items-center gap-2 text-[10.5px] text-fg-subtle"
                  >
                    {entry?.offline ? (
                      <>
                        <span className="text-danger">
                          {server.name} · {t('projectCenter.serverOffline')}
                        </span>
                        {entry.error ? (
                          <span className="min-w-0 max-w-[420px] truncate text-fg-subtle">
                            {entry.error}
                          </span>
                        ) : null}
                        <Button
                          size="xs"
                          variant="ghost"
                          onClick={() => void loadAll()}
                        >
                          {t('projectCenter.retry')}
                        </Button>
                      </>
                    ) : !entry?.authenticated ? (
                      <>
                        <span>
                          {server.name} · {t('projectCenter.teamLoginRequired')}
                        </span>
                        <Button
                          size="xs"
                          variant="ghost"
                          onClick={() => openSettings('team')}
                        >
                          {t('projectCenter.goTeamSettings')}
                        </Button>
                      </>
                    ) : (
                      <>
                        <span>
                          {server.name} · {t('projectCenter.teamNoAccessLine')}
                        </span>
                        <Button
                          size="xs"
                          variant="ghost"
                          onClick={() => openTeamCreate(server.id)}
                        >
                          {t('projectCenter.newTeamProject')}
                        </Button>
                      </>
                    )}
                  </div>
                ))}
              </div>
            ) : null}
          </div>
        </div>
      </div>

      {templateOpen ? (
        <div
          className="fixed inset-0 flex items-center justify-center bg-overlay p-4 backdrop-blur-[6px] [-webkit-app-region:no-drag]"
          style={{ zIndex: LAYER.projectCenterInnerModal }}
          onPointerDown={() => setTemplateOpen(false)}
        >
          <WindowDragStrip />
          <div
            className={`w-[840px] max-w-[calc(100vw-48px)] rounded-panel border border-border bg-surface-raised p-5 shadow-float max-[720px]:max-h-[calc(100dvh-24px)] max-[720px]:max-w-full max-[720px]:overflow-y-auto max-[720px]:p-4 ${
              mobile ? 'cm-mobile-template-panel' : ''
            }`}
            onPointerDown={(event) => event.stopPropagation()}
          >
            <header className="mb-4 grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-4 gap-y-3">
              <div className="min-w-0">
                <div className="text-[15px] font-semibold text-fg">
                  {createSource === 'team'
                    ? t('teamProjects.title')
                    : t('projectCenter.selectWorkflow')}
                </div>
                <div className="mt-1 text-[11px] text-fg-subtle">
                  {createSource === 'team'
                    ? t('teamProjects.createDescription')
                    : t('projectCenter.selectWorkflowHint')}
                </div>
              </div>
              <div className="flex items-center gap-2 max-[720px]:contents">
                {createSource === 'local' ? (
                  <Input
                    size="sm"
                    value={templateQuery}
                    onChange={(event) => setTemplateQuery(event.target.value)}
                    placeholder={t('projectCenter.searchWorkflow')}
                    className="!w-[180px] max-[720px]:col-span-2 max-[720px]:row-start-2 max-[720px]:!w-full"
                  />
                ) : null}
                <IconButton
                  label={t('projectCenter.close')}
                  size="sm"
                  className="shrink-0 max-[720px]:col-start-2 max-[720px]:row-start-1 max-[720px]:justify-self-end"
                  onClick={() => setTemplateOpen(false)}
                >
                  <Icon name="close" size={14} />
                </IconButton>
              </div>
            </header>

            <div className="mb-4 flex flex-wrap items-center gap-1.5">
              <Button
                size="sm"
                variant={createSource === 'local' ? 'primary' : 'secondary'}
                className="shrink-0 whitespace-nowrap"
                onClick={() => setCreateSource('local')}
              >
                {t('projectCenter.createLocalSource')}
              </Button>
              <Button
                size="sm"
                variant={createSource === 'team' ? 'primary' : 'secondary'}
                className="shrink-0 whitespace-nowrap"
                disabled={servers.length === 0}
                onClick={() => {
                  setTeamCreateServerId(servers[0]?.id ?? '')
                  setCreateSource('team')
                }}
              >
                {t('projectCenter.createTeamSource')}
              </Button>
              {!mobile && servers.length === 0 ? (
                <>
                  <span className="text-[11px] text-fg-subtle max-[720px]:basis-full max-[720px]:leading-relaxed">
                    {t('teamProjects.noServer')}
                  </span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="xs"
                    className="shrink-0 whitespace-nowrap text-[11px] text-fg-subtle"
                    onClick={() => openSettings('team')}
                  >
                    {t('projectCenter.connectTeamServer')}
                  </Button>
                </>
              ) : null}
            </div>

            {createSource === 'local' ? (
              <>
            <div className="max-h-[430px] overflow-y-auto pr-1">
              <WorkflowGrid
                workflows={workflows}
                query={templateQuery}
                mode="project"
                leading={
                  <div className="flex flex-col overflow-hidden rounded-card border border-border bg-surface-hover transition-[border-color,background] duration-[120ms] hover:border-border-selected hover:bg-surface-raised">
                    <div className="flex h-8 shrink-0 items-center gap-2 px-2.5">
                      <span className="min-w-0 flex-1 truncate text-[12.5px] text-fg">
                        {t('projectCenter.blank')}
                      </span>
                      <span className="shrink-0 text-[10.5px] text-fg-subtle max-[720px]:hidden">
                        {t('projectCenter.blankHint')}
                      </span>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="none"
                      className="flex aspect-video w-full items-center justify-center !rounded-none bg-surface p-0 hover:!bg-surface-hover"
                      aria-label={t('projectCenter.createProject')}
                      title={t('projectCenter.createProject')}
                      onClick={() => createFromTemplate('blank')}
                    >
                      <Icon name="plus" size={28} className="text-fg-subtle" />
                    </Button>
                    <div className="flex items-center px-1.5 py-1">
                      <Button
                        variant="ghost"
                        size="xs"
                        className="max-[720px]:!h-6 max-[720px]:!px-1.5 max-[720px]:!text-[10.5px] max-[720px]:!font-normal"
                        onClick={() => createFromTemplate('blank')}
                      >
                        {t('projectCenter.createProject')}
                      </Button>
                    </div>
                  </div>
                }
                onAddToCanvas={(workflow) => createFromTemplate(workflow.slug)}
                onRename={(slug, name) => {
                  void window.api.workflow.rename(slug, name).then(loadWorkflows)
                }}
                onDelete={(workflow) => {
                  requestConfirm({
                    title: t('projectCenter.deleteWorkflowTitle'),
                    message: t('projectCenter.deleteWorkflowMessage', {
                      name: workflow.name
                    }),
                    confirmLabel: t('projectCenter.delete'),
                    danger: true,
                    onConfirm: () =>
                      void window.api.workflow
                        .delete(workflow.slug)
                        .then(loadWorkflows)
                  })
                }}
                onExport={(workflow) => {
                  void window.api.workflow
                    .export(workflow.slug)
                    .then((result) => {
                      if (result.ok) showToast(t('projectCenter.exported'))
                      else if (!result.canceled)
                        showToast(
                          result.error ?? t('projectCenter.exportFailed'),
                          'error'
                        )
                    })
                }}
                onCreateProject={(workflow) => createFromTemplate(workflow.slug)}
              />
            </div>

            {workflows.length === 0 ? (
              <div className="mt-3 text-center text-[11px] leading-[1.7] text-fg-subtle">
                {t('projectCenter.noWorkflows')}
              </div>
            ) : null}

            <div className="mt-4 flex flex-wrap justify-end gap-2">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setManageOpen(true)}
              >
                {t('projectCenter.manageWorkflows')}
              </Button>
              <Button
                variant="secondary"
                size="sm"
                className="cm-desktop-only"
                disabled={importing}
                onClick={() => void importWorkflow()}
              >
                {importing
                  ? t('projectCenter.importing')
                  : t('projectCenter.importWorkflow')}
              </Button>
            </div>
              </>
            ) : (
              <TeamProjectCreatePanel
                servers={servers}
                initialServerId={teamCreateServerId}
                onCreated={() => {
                  setTemplateOpen(false)
                  void loadAll()
                }}
                onCancel={() => setTemplateOpen(false)}
                onConnectServer={
                  mobile
                    ? undefined
                    : () => {
                        setTemplateOpen(false)
                        openSettings('team')
                      }
                }
              />
            )}
          </div>
        </div>
      ) : null}
      <WorkflowManageDialog
        workflows={workflows}
        open={manageOpen}
        onClose={() => setManageOpen(false)}
        onChanged={loadWorkflows}
      />
      <ProjectTeamDialog
        project={teamProject}
        serverId={teamProjectServer ?? undefined}
        open={Boolean(teamProject)}
        onClose={() => {
          setTeamProject(null)
          setTeamProjectServer(null)
          void loadAll()
        }}
      />
      {mediaTarget ? (
        <TeamMediaDialog
          open
          serverId={mediaTarget.serverId}
          projectId={mediaTarget.projectId}
          projectName={mediaTarget.name}
          onClose={() => setMediaTarget(null)}
        />
      ) : null}
    </div>
  )
}
