import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type {
  WorkflowSaveInput,
  WorkflowSummary
} from '@shared/workflow-schema'
import { Button, Dialog, Input, Select, Textarea } from '../components/ui'
import { useCanvasStore } from '../stores/canvas'
import { useProjectStore } from '../stores/project'
import { useTeamStore } from '../stores/team'
import { useUIStore } from '../stores/ui'

export function WorkflowSaveDialog() {
  const { t } = useTranslation('canvas')
  const request = useUIStore((state) => state.workflowSaveRequest)
  const close = useUIStore((state) => state.closeWorkflowSave)
  const showToast = useUIStore((state) => state.showToast)
  const nodes = useCanvasStore((state) => state.nodes)
  const edges = useCanvasStore((state) => state.edges)

  const teamActiveServerId = useTeamStore((state) => state.activeServerId)
  const teamWorkflows = useTeamStore((state) => state.teamWorkflows)
  const loadTeamWorkflows = useTeamStore((state) => state.loadTeamWorkflows)

  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [includeText, setIncludeText] = useState(true)
  const [saving, setSaving] = useState(false)
  const [workflows, setWorkflows] = useState<WorkflowSummary[]>([])
  const [overwriteSlug, setOverwriteSlug] = useState('')
  const [saved, setSaved] = useState<WorkflowSummary | null>(null)
  const [saveTarget, setSaveTarget] = useState<'local' | 'team'>('local')

  useEffect(() => {
    if (!request) return
    setSaved(null)
    setSaveTarget('local')
    setOverwriteSlug(request.overwriteSlug ?? '')
    void window.api.workflow.list().then(setWorkflows)
    if (teamActiveServerId) void loadTeamWorkflows()
  }, [request, teamActiveServerId, loadTeamWorkflows])

  if (!request) return null

  if (saved) {
    return (
      <Dialog
        open
        onClose={() => {
          setSaved(null)
          close()
        }}
        title={t('workflowSave.savedTitle')}
        description={t('workflowSave.savedDescription', {
        name: saved.name,
        nodes: saved.meta.nodeCount,
        generations: saved.meta.generationCount
      })}
        ariaLabel={t('workflowSave.savedTitle')}
        panelClassName="w-[min(440px,100%)] p-5"
      >
        <div className="flex justify-end gap-2">
          <Button
            variant="secondary"
            onClick={() => {
              setSaved(null)
              close()
            }}
          >
            {t('workflowSave.complete')}
          </Button>
          <Button
            variant="primary"
            onClick={() => {
              const slug = saved.slug
              setSaved(null)
              close()
              void useProjectStore.getState().startNew(slug)
            }}
          >
            {t('workflowSave.createFromWorkflow')}
          </Button>
        </div>
      </Dialog>
    )
  }

  const selectedIds = request.selectedIds
  const nodeCount = selectedIds?.length ?? nodes.length
  const selectedSet = new Set(selectedIds ?? nodes.map((node) => node.id))
  const edgeCount = selectedIds
    ? edges.filter(
        (edge) =>
          selectedIds.includes(edge.source) && selectedIds.includes(edge.target)
      ).length
    : edges.length
  const droppedEdges = edges.filter((edge) => {
    const sourceInside = selectedSet.has(edge.source)
    const targetInside = selectedSet.has(edge.target)
    return sourceInside !== targetInside
  }).length

  const submit = async (): Promise<void> => {
    const trimmed = name.trim()
    if (!trimmed) {
      showToast(t('workflowSave.nameRequired'), 'error')
      return
    }

    setSaving(true)
    try {
      // 保存到团队：同一构建路径，全局素材上传重绑后存为结构化实体
      if (saveTarget === 'team' && teamActiveServerId) {
        await window.api.team.saveTeamWorkflow(
          teamActiveServerId,
          {
            name: trimmed,
            description: description.trim() || undefined,
            nodes: nodes as unknown as WorkflowSaveInput['nodes'],
            edges: edges as unknown as WorkflowSaveInput['edges'],
            selectedIds,
            projectPath: '',
            includeLinkedText: includeText
          },
          overwriteSlug || undefined
        )
        showToast(t('workflowSave.saved', { name: trimmed }))
        setName('')
        setDescription('')
        setIncludeText(true)
        setOverwriteSlug('')
        close()
        return
      }
      const targetSlug = request.overwriteSlug ?? (overwriteSlug || undefined)
      const summary = await window.api.workflow.save({
        name: trimmed,
        description: description.trim() || undefined,
        nodes: nodes as unknown as WorkflowSaveInput['nodes'],
        edges: edges as unknown as WorkflowSaveInput['edges'],
        selectedIds,
        projectPath: '',
        includeLinkedText: includeText,
        overwriteSlug: targetSlug
      })
      showToast(
        targetSlug
          ? t('workflowSave.updated', { name: summary.name })
          : t('workflowSave.saved', { name: summary.name })
      )
      setName('')
      setDescription('')
      setIncludeText(true)
      setOverwriteSlug('')
      setSaved(summary)
    } catch (error) {
      showToast(
        error instanceof Error ? error.message : String(error),
        'error'
      )
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog
      open
      onClose={close}
      title={
        request.overwriteSlug
          ? t('workflowSave.updateWorkflow')
          : t('workflowSave.saveWorkflow')
      }
      description={t('workflowSave.dropHint')}
      ariaLabel={t('workflowSave.saveWorkflow')}
      panelClassName="w-[min(460px,100%)] p-5"
    >
      {teamActiveServerId && !request.overwriteSlug ? (
        <div className="mb-3 flex items-center gap-1">
          <Button
            size="sm"
            variant={saveTarget === 'local' ? 'primary' : 'secondary'}
            onClick={() => {
              setSaveTarget('local')
              setOverwriteSlug('')
            }}
          >
            {t('workflowSave.saveToLocal')}
          </Button>
          <Button
            size="sm"
            variant={saveTarget === 'team' ? 'primary' : 'secondary'}
            onClick={() => {
              setSaveTarget('team')
              setOverwriteSlug('')
            }}
          >
            {t('workflowSave.saveToTeam')}
          </Button>
        </div>
      ) : null}

      <label className="mb-3 flex flex-col gap-1.5 text-[11px] text-fg-subtle">
        <span>{t('workflowSave.nameLabel')}</span>
        <Input
          className="!rounded-md border-border-strong bg-surface !px-2.5 !text-[13px] focus:!border-border-selected"
          value={name}
          placeholder={t('workflowSave.namePlaceholder')}
          autoFocus
          onChange={(event) => setName(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') void submit()
          }}
        />
      </label>

      <label className="mb-3 flex flex-col gap-1.5 text-[11px] text-fg-subtle">
        <span>{t('workflowSave.descriptionLabel')}</span>
        <Textarea
          className="!min-h-[72px] !rounded-md border-border-strong bg-surface !px-2.5 !py-2 !text-[12px] focus:!border-border-selected"
          value={description}
          placeholder={t('workflowSave.descriptionPlaceholder')}
          onChange={(event) => setDescription(event.target.value)}
        />
      </label>

      <label className="mb-3 flex flex-col gap-1.5 text-[11px] text-fg-subtle">
        <span>{t('workflowSave.saveMode')}</span>
        <Select
          value={overwriteSlug}
          options={[
            { value: '', label: t('workflowSave.newWorkflow') },
            ...(saveTarget === 'team' && teamActiveServerId
              ? teamWorkflows.map((entry) => ({
                  value: entry.id,
                  label: t('workflowSave.overwrite', { name: entry.name })
                }))
              : workflows.map((workflow) => ({
                  value: workflow.slug,
                  label: t('workflowSave.overwrite', { name: workflow.name })
                })))
          ]}
          onChange={setOverwriteSlug}
          className="!w-full !text-[13px]"
        />
      </label>

      <label className="mb-4 flex cursor-pointer items-center gap-2 text-[11px] text-fg-muted">
        <Input
          type="checkbox"
          className="!h-auto !w-auto !rounded-none !border-0 !bg-transparent !p-0 accent-fg"
          checked={includeText}
          onChange={(event) => setIncludeText(event.target.checked)}
        />
        <span>{t('workflowSave.includeTextNodes')}</span>
      </label>

      <div className="mb-4 rounded-md bg-surface-hover px-2.5 py-2 text-[11px] leading-[1.6] text-fg-subtle">
        {t('workflowSave.edgesCount', {
              nodes: nodeCount,
              edges: edgeCount
            })}
        {selectedIds
            ? t('workflowSave.scopeSelection')
            : t('workflowSave.scopeCanvas')}。
        {droppedEdges > 0
          ? t('workflowSave.discardEdges', { count: droppedEdges })
          : t('workflowSave.externalEdgesNone')}
      </div>

      <div className="flex justify-end gap-2">
        <Button variant="secondary" onClick={close} disabled={saving}>
          {t('workflowSave.cancel')}
        </Button>
        <Button variant="primary" onClick={() => void submit()} disabled={saving}>
          {saving
              ? t('workflowSave.saving')
              : request.overwriteSlug
                ? t('workflowSave.update')
                : t('workflowSave.submit')}
        </Button>
      </div>
    </Dialog>
  )
}
