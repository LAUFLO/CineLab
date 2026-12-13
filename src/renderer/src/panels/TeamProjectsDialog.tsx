import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { ServerProject, TeamAsset } from '@shared/team-schema'
import { Button, Dialog, Input } from '../components/ui'
import { useTeamStore } from '../stores/team'
import { useUIStore } from '../stores/ui'
import { ProjectTeamDialog } from './ProjectTeamDialog'
import { TeamMediaDialog } from './TeamMediaDialog'

export function TeamProjectsDialog({
  open,
  onClose
}: {
  open: boolean
  onClose: () => void
}) {
  const { t } = useTranslation()
  const servers = useTeamStore((state) => state.servers)
  const activeServerId = useTeamStore((state) => state.activeServerId)
  const user = useTeamStore((state) => state.user)
  const projects = useTeamStore((state) => state.projects)
  const loading = useTeamStore((state) => state.loading)
  const error = useTeamStore((state) => state.error)
  const loadServers = useTeamStore((state) => state.loadServers)
  const setActive = useTeamStore((state) => state.setActive)
  const refreshProjects = useTeamStore((state) => state.refreshProjects)
  const openProject = useTeamStore((state) => state.openProject)
  const createProject = useTeamStore((state) => state.createProject)
  const importProject = useTeamStore((state) => state.importProject)
  const [newName, setNewName] = useState('')
  const [teamProject, setTeamProject] = useState<ServerProject | null>(null)
  const [mediaProject, setMediaProject] = useState<ServerProject | null>(null)
  const [templates, setTemplates] = useState<TeamAsset[]>([])
  const [templatesOpen, setTemplatesOpen] = useState(false)
  const [busyId, setBusyId] = useState('')
  const showToast = useUIStore((state) => state.showToast)

  const loadTemplates = async (): Promise<void> => {
    if (!activeServerId) return
    try {
      setTemplates(
        await window.api.team.listLibrary(activeServerId, { category: 'project' })
      )
    } catch (error) {
      showToast(String((error as Error).message), 'error')
    }
  }

  const createFromTemplate = async (asset: TeamAsset): Promise<void> => {
    if (!activeServerId || busyId) return
    setBusyId(asset.id)
    try {
      const project = await window.api.team.createProjectFromTemplate(
        activeServerId,
        asset.id
      )
      await refreshProjects()
      showToast(t('teamProjects.templateCreated', { name: project.name }))
      setTemplatesOpen(false)
    } catch (error) {
      showToast(String((error as Error).message), 'error')
    } finally {
      setBusyId('')
    }
  }

  const shareTemplate = async (project: ServerProject): Promise<void> => {
    if (!activeServerId || busyId) return
    setBusyId(project.id)
    try {
      const asset = await window.api.team.shareProjectTemplate(
        activeServerId,
        project.id
      )
      showToast(t('teamProjects.templateShared', { name: asset.name }))
      await loadTemplates()
    } catch (error) {
      showToast(String((error as Error).message), 'error')
    } finally {
      setBusyId('')
    }
  }

  const exportProject = async (project: ServerProject): Promise<void> => {
    if (!activeServerId) return
    try {
      const result = await window.api.team.exportProject(
        activeServerId,
        project.id,
        project.name
      )
      if (result.ok) {
        showToast(t('teamProjects.exported', { path: result.path ?? '' }))
      } else if (!result.canceled) {
        showToast(result.error ?? t('teamProjects.exportFailed'), 'error')
      }
    } catch (error) {
      showToast(String((error as Error).message), 'error')
    }
  }

  useEffect(() => {
    if (!open) setTeamProject(null)
  }, [open])

  useEffect(() => {
    if (open) void loadServers()
  }, [open, loadServers])

  return (
    <>
      <Dialog
      open={open}
      onClose={onClose}
      title={t('teamProjects.title')}
      description={t('teamProjects.description')}
      size="lg"
    >
      {servers.length === 0 ? (
        <div className="rounded-card border border-border bg-surface px-3 py-4 text-xs leading-[1.7] text-fg-subtle">
          {t('teamProjects.noServer')}
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            {servers.map((server) => (
              <Button
                key={server.id}
                size="sm"
                variant={server.id === activeServerId ? 'primary' : 'secondary'}
                onClick={() => void setActive(server.id)}
              >
                {server.name}
              </Button>
            ))}
          </div>

          {!user ? (
            <div className="mt-5 rounded-card border border-border bg-surface px-3 py-4 text-xs leading-[1.7] text-fg-subtle">
              {t('teamProjects.signInHint')}
            </div>
          ) : (
            <div className="mt-4">
              <div className="flex items-center gap-2 text-xs text-fg-muted">
                <span>{user.name}</span>
                <span className="text-fg-subtle">
                  {user.role === 'admin'
                    ? t('teamProjects.roleAdmin')
                    : t('teamProjects.roleMember')}
                </span>
                <Button
                  size="sm"
                  variant="ghost"
                  className="ml-auto"
                  onClick={() => void refreshProjects()}
                >
                  {t('teamProjects.refresh')}
                </Button>
                {loading ? (
                  <span className="text-fg-subtle">
                    {t('teamProjects.loading')}
                  </span>
                ) : null}
              </div>

              <div className="mt-3 flex items-center gap-2">
                <Input
                  value={newName}
                  placeholder={t('teamProjects.newName')}
                  className="!w-[220px]"
                  onChange={(event) => setNewName(event.target.value)}
                />
                <Button
                  size="sm"
                  disabled={!newName.trim() || loading}
                  onClick={() => {
                    void createProject(newName.trim()).then((ok) => {
                      if (ok) setNewName('')
                    })
                  }}
                >
                  {t('teamProjects.create')}
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={loading}
                  onClick={() => void importProject()}
                >
                  {t('teamProjects.import')}
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={loading}
                  onClick={() => {
                    setTemplatesOpen((value) => !value)
                    void loadTemplates()
                  }}
                >
                  {t('teamProjects.fromTemplate')}
                </Button>
              </div>

              {templatesOpen ? (
                <div className="mt-2 rounded-card border border-border bg-surface p-2">
                  {templates.length === 0 ? (
                    <div className="px-1 py-2 text-[11px] text-fg-subtle">
                      {t('teamProjects.templatesEmpty')}
                    </div>
                  ) : (
                    <div className="flex max-h-[160px] flex-col gap-1 overflow-y-auto">
                      {templates.map((asset) => (
                        <div
                          key={asset.id}
                          className="flex items-center gap-2 rounded-md px-1 py-1"
                        >
                          <span className="min-w-0 flex-1 truncate text-[11.5px] text-fg">
                            {asset.name}
                          </span>
                          <Button
                            size="sm"
                            variant="secondary"
                            disabled={Boolean(busyId)}
                            onClick={() => void createFromTemplate(asset)}
                          >
                            {busyId === asset.id
                              ? t('teamProjects.templateCreating')
                              : t('teamProjects.templateCreate')}
                          </Button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ) : null}

              {projects.length === 0 ? (
                <div className="mt-3 text-xs text-fg-subtle">
                  {t('teamProjects.empty')}
                </div>
              ) : (
                <div className="mt-3 grid max-h-[420px] grid-cols-2 gap-2 overflow-y-auto pr-1 max-[640px]:grid-cols-1">
                  {projects.map((project) => (
                    <div
                      key={project.id}
                      className="flex flex-col rounded-card border border-border bg-surface p-3"
                    >
                      <Button
                        variant="ghost"
                        size="none"
                        className="!h-auto !flex-col !items-start !justify-start !gap-1 !border-0 !bg-transparent !p-0 !text-left !font-normal"
                        onClick={() => {
                          void openProject(project.id).then(onClose)
                        }}
                      >
                        <span className="w-full truncate text-[12.5px] text-fg">
                          {project.name}
                        </span>
                        <span className="text-[10.5px] text-fg-subtle">
                          {project.role === 'viewer'
                            ? t('teamProjects.readOnly')
                            : project.role === 'editor'
                              ? t('teamProjects.editor')
                              : t('teamProjects.owner')}
                          {' · '}
                          {project.canvasCount}
                          {t('teamProjects.canvasCount')}
                        </span>
                      </Button>
                      {project.role === 'owner' ? (
                        <Button
                          size="sm"
                          variant="ghost"
                          className="mt-2 self-start !px-0"
                          onClick={() => setTeamProject(project)}
                        >
                          {t('teamProjects.members')}
                        </Button>
                      ) : null}
                      <Button
                        size="sm"
                        variant="ghost"
                        className="mt-2 self-start !px-0"
                        onClick={() => void exportProject(project)}
                      >
                        {t('teamProjects.export')}
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="mt-2 self-start !px-0"
                        onClick={() => setMediaProject(project)}
                      >
                        {t('teamProjects.media')}
                      </Button>
                      {project.role !== 'viewer' ? (
                        <Button
                          size="sm"
                          variant="ghost"
                          className="mt-2 self-start !px-0"
                          disabled={Boolean(busyId)}
                          onClick={() => void shareTemplate(project)}
                        >
                          {busyId === project.id
                            ? t('teamProjects.templateSharing')
                            : t('teamProjects.shareTemplate')}
                        </Button>
                      ) : null}
                    </div>
                  ))}
                </div>
              )}
              {error ? (
                <div className="mt-2 text-[11px] text-danger">{error}</div>
              ) : null}
            </div>
          )}
        </>
      )}
      </Dialog>
      <ProjectTeamDialog
        project={teamProject}
        open={!!teamProject}
        onClose={() => setTeamProject(null)}
      />
      {mediaProject && activeServerId ? (
        <TeamMediaDialog
          open
          serverId={activeServerId}
          projectId={mediaProject.id}
          projectName={mediaProject.name}
          onClose={() => setMediaProject(null)}
        />
      ) : null}
    </>
  )
}
