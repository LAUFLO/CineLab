import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { RecentProject } from '@shared/project-schema'
import { BrandWordmark } from '../components/Brand'
import { Icon } from '../components/Icon'
import { ProjectCard } from '../components/ProjectCard'
import type { WorkflowSummary } from '@shared/workflow-schema'
import { useProjectStore } from '../stores/project'
import { useSettingsStore } from '../stores/settings'
import { useUIStore } from '../stores/ui'
import { Button, IconButton, Input, WindowDragStrip } from '../components/ui'
import { WorkflowManageDialog } from './WorkflowManageDialog'
import { WorkflowGrid } from './library/WorkflowGrid'

export function ProjectCenter() {
  const { t } = useTranslation()
  const startNew = useProjectStore((state) => state.startNew)
  const openExisting = useProjectStore((state) => state.openExisting)
  const openPath = useProjectStore((state) => state.openPath)
  const error = useProjectStore((state) => state.error)
  const providers = useSettingsStore((state) => state.providers)
  const settingsLoaded = useSettingsStore((state) => state.loaded)
  const loadSettings = useSettingsStore((state) => state.load)
  const openSettings = useSettingsStore((state) => state.openPanel)

  const hasUsableModel = providers.some(
    (provider) => provider.models.length > 0 && provider.hasKey
  )

  useEffect(() => {
    if (!settingsLoaded) {
      void loadSettings().catch(() => undefined)
    }
  }, [settingsLoaded, loadSettings])

  const [recent, setRecent] = useState<RecentProject[]>([])
  const [loading, setLoading] = useState(true)
  const [templateOpen, setTemplateOpen] = useState(false)
  const [workflows, setWorkflows] = useState<WorkflowSummary[]>([])
  const [importing, setImporting] = useState(false)
  const [manageOpen, setManageOpen] = useState(false)
  const [templateQuery, setTemplateQuery] = useState('')
  const showToast = useUIStore((state) => state.showToast)
  const requestConfirm = useUIStore((state) => state.requestConfirm)

  const loadWorkflows = (): void => {
    void window.api.workflow.list().then(setWorkflows)
  }

  useEffect(() => {
    loadWorkflows()
  }, [])

  const importWorkflow = async (): Promise<void> => {
    setImporting(true)
    try {
      const result = await window.api.workflow.import()
      if (result) {
        showToast(t('projectCenter.workflowImported', { name: result.summary.name }))
        loadWorkflows()
      }
    } catch (error) {
      showToast(
        error instanceof Error ? error.message : String(error),
        'error'
      )
    } finally {
      setImporting(false)
    }
  }

  const refreshRecent = (): void => {
    void window.api.project.recent().then(setRecent)
  }

  useEffect(() => {
    let cancelled = false

    void window.api.project
      .recent()
      .then((list) => {
        if (cancelled) return
        setRecent(list)
        setLoading(false)
      })
      .catch(() => {
        if (!cancelled) setLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [])

  return (
    <div
      data-testid="project-center"
      className="absolute inset-0 flex items-start justify-center overflow-y-auto bg-canvas bg-[radial-gradient(var(--border)_1px,transparent_1px)] p-8 [background-size:20px_20px]"
    >
      <WindowDragStrip />
      <div
        className={`my-auto rounded-panel border border-border bg-surface p-[44px_48px] text-center shadow-float animate-[welcome-in_220ms_ease-out] max-[720px]:p-[36px_28px] ${
          recent.length > 0 ? 'w-[min(960px,100%)]' : 'w-[min(560px,100%)]'
        }`}
      >
        <div className="flex items-center justify-center text-fg">
          <BrandWordmark height={64} />
        </div>
        <p className="mb-[26px] mt-2.5 text-[14px] text-fg-subtle">
          {t('projectCenter.tagline')}
        </p>

        <div className="flex items-center justify-center gap-2.5">
          <Button
            type="button"
            variant="primary"
            size="none"
            className="inline-flex h-12 items-center gap-2 rounded-card px-[22px] text-[14px] hover:opacity-90"
            onClick={() => setTemplateOpen(true)}
          >
            <Icon name="plus" size={20} />
            {t('projectCenter.createProject')}
          </Button>
          <Button
            type="button"
            variant="secondary"
            size="none"
            className="h-12 rounded-card px-5 text-[13px]"
            onClick={() => void openExisting()}
          >
            {t('projectCenter.openProject')}
          </Button>
        </div>

        {settingsLoaded && !hasUsableModel ? (
          <Button
            type="button"
            variant="ghost"
            size="none"
            className="mt-[22px] flex w-full max-w-[468px] items-center gap-3 rounded-card border border-border bg-surface-hover px-3.5 py-3 !text-left text-fg transition-[border-color,background] duration-[120ms] hover:border-border-strong hover:bg-surface-raised"
            onClick={() => openSettings('models')}
          >
            <Icon name="settings" size={16} className="shrink-0 text-fg-muted" />
            <span className="flex min-w-0 flex-col gap-[3px]">
              <strong className="text-[13px] font-medium">
                {t('projectCenter.noModel')}
              </strong>
              <small className="text-[11px] text-fg-subtle">
                {t('projectCenter.noModelHint')}
              </small>
            </span>
            <span className="ml-auto shrink-0 text-xs text-fg-muted">
              {t('projectCenter.configModel')}
            </span>
          </Button>
        ) : null}

        {error ? (
          <div className="break-all rounded-md bg-[rgba(239,68,68,0.08)] px-2.5 py-2 text-xs leading-[1.6] text-danger">
            {error}
          </div>
        ) : null}

        {recent.length > 0 ? (
          <div className="mt-8">
            <div className="grid grid-cols-4 gap-3 max-[720px]:grid-cols-2 max-[520px]:grid-cols-1">
              {recent.map((project) => (
                <ProjectCard
                  key={project.path}
                  project={project}
                  onOpen={(path) => void openPath(path)}
                  onChanged={refreshRecent}
                />
              ))}
            </div>
          </div>
        ) : loading ? (
          <div className="mt-7 text-xs leading-[1.7] text-fg-subtle">
            {t('projectCenter.readingRecent')}
          </div>
        ) : (
          <div className="mt-7 text-xs leading-[1.7] text-fg-subtle">
            {t('projectCenter.empty')}
          </div>
        )}
      </div>

      {templateOpen ? (
        <div
          className="fixed inset-0 z-[90] flex items-center justify-center bg-overlay p-4 backdrop-blur-[2px] [-webkit-app-region:no-drag]"
          onPointerDown={() => setTemplateOpen(false)}
        >
          <WindowDragStrip />
          <div
            className="w-[840px] max-w-[calc(100vw-48px)] rounded-panel border border-border bg-surface-raised p-5 shadow-float"
            onPointerDown={(event) => event.stopPropagation()}
          >
            <header className="mb-4 flex items-start justify-between gap-4">
              <div>
                <div className="text-[15px] font-semibold text-fg">
                  {t('projectCenter.selectWorkflow')}
                </div>
                <div className="mt-1 text-[11px] text-fg-subtle">
                  {t('projectCenter.selectWorkflowHint')}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Input
                  size="sm"
                  value={templateQuery}
                  onChange={(event) => setTemplateQuery(event.target.value)}
                  placeholder={t('projectCenter.searchWorkflow')}
                  className="!w-[180px]"
                />
                <IconButton
                  label={t('projectCenter.close')}
                  size="sm"
                  onClick={() => setTemplateOpen(false)}
                >
                  <Icon name="close" size={14} />
                </IconButton>
              </div>
            </header>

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
                      <span className="shrink-0 text-[10.5px] text-fg-subtle">
                        {t('projectCenter.blankHint')}
                      </span>
                    </div>
                    <div className="flex aspect-video w-full items-center justify-center bg-surface">
                      <Icon name="plus" size={28} className="text-fg-subtle" />
                    </div>
                    <div className="flex items-center px-1.5 py-1">
                      <Button
                        variant="ghost"
                        size="none"
                        className="!h-6 !px-1.5 !text-[10.5px] !font-normal"
                        onClick={() => {
                          setTemplateOpen(false)
                          void startNew('blank')
                        }}
                      >
                        {t('projectCenter.createProject')}
                      </Button>
                    </div>
                  </div>
                }
                onAddToCanvas={() => undefined}
                onRename={(slug, name) => {
                  void window.api.workflow.rename(slug, name).then(loadWorkflows)
                }}
                onDelete={(workflow) => {
                  requestConfirm({
                    title: t('projectCenter.deleteWorkflowTitle'),
                    message: t('projectCenter.deleteWorkflowMessage', { name: workflow.name }),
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
                        showToast(result.error ?? t('projectCenter.exportFailed'), 'error')
                    })
                }}
                onCreateProject={(workflow) => {
                  setTemplateOpen(false)
                  void startNew(workflow.slug)
                }}
              />
            </div>

            {workflows.length === 0 ? (
              <div className="mt-3 text-center text-[11px] leading-[1.7] text-fg-subtle">
                {t('projectCenter.noWorkflows')}
              </div>
            ) : null}

            <div className="mt-4 flex justify-end gap-2">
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
                disabled={importing}
                onClick={() => void importWorkflow()}
              >
                {importing ? t('projectCenter.importing') : t('projectCenter.importWorkflow')}
              </Button>
            </div>
          </div>
        </div>
      ) : null}

      <WorkflowManageDialog
        workflows={workflows}
        open={manageOpen}
        onClose={() => setManageOpen(false)}
        onChanged={loadWorkflows}
      />
    </div>
  )
}
