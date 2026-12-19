import { useMemo, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import type { TFunction } from 'i18next'
import type {
  WorkflowPackage,
  WorkflowSummary
} from '@shared/workflow-schema'
import { Icon } from '../../components/Icon'
import { Button, Dialog, Input } from '../../components/ui'
import { assetUrl } from '../../lib/asset-url'

interface WorkflowGridProps {
  workflows: WorkflowSummary[]
  query: string
  mode?: 'library' | 'project'
  leading?: ReactNode
  onAddToCanvas: (workflow: WorkflowSummary) => void
  onRename: (slug: string, name: string) => void
  onDelete: (workflow: WorkflowSummary) => void
  onExport: (workflow: WorkflowSummary) => void
  onCreateProject: (workflow: WorkflowSummary) => void
  /** 预览读取（团队条目走 downloadTeamWorkflowPackage）；缺省读本地库 */
  onPreview?: (slug: string) => Promise<WorkflowPackage>
}

function statsOf(
  workflow: WorkflowSummary,
  t: TFunction<'canvas'>
): string {
  const parts = [
    t('workflowGrid.nodeCount', { count: workflow.meta.nodeCount }),
    t('workflowGrid.generationCount', { count: workflow.meta.generationCount })
  ]
  if (workflow.meta.uploadSlotCount > 0) {
    parts.push(
      t('workflowGrid.uploadSlotCount', { count: workflow.meta.uploadSlotCount })
    )
  }
  return parts.join(' · ')
}

export function WorkflowGrid({
  workflows,
  query,
  mode = 'library',
  leading,
  onAddToCanvas,
  onRename,
  onDelete,
  onExport,
  onCreateProject,
  onPreview
}: WorkflowGridProps) {
  const { t } = useTranslation('canvas')
  const [renaming, setRenaming] = useState<WorkflowSummary | null>(null)
  const [draft, setDraft] = useState('')
  const [preview, setPreview] = useState<WorkflowPackage | null>(null)

  const filtered = useMemo(() => {
    const keyword = query.trim().toLowerCase()
    if (!keyword) return workflows
    return workflows.filter((workflow) =>
      workflow.name.toLowerCase().includes(keyword)
    )
  }, [workflows, query])

  if (filtered.length === 0 && !leading) {
    return (
      <div className="flex flex-col items-center gap-2 py-16 text-center text-xs leading-[1.8] text-fg-subtle">
        <Icon name="folder" size={28} className="text-fg-subtle" />
        <div>{t('workflowGrid.empty')}</div>
        <div>{t('workflowGrid.emptyHint')}</div>
      </div>
    )
  }

  return (
    <>
      <div
        className={`grid grid-cols-[repeat(auto-fill,minmax(250px,1fr))] gap-3 ${
          mode === 'project'
            ? 'max-[720px]:grid-cols-2 max-[720px]:gap-2.5'
            : ''
        }`}
      >
        {leading}
        {filtered.map((workflow) => (
          <div
            key={workflow.slug}
            className="flex flex-col overflow-hidden rounded-card border border-border bg-surface-hover transition-[border-color,background] duration-[120ms] hover:border-border-selected hover:bg-surface-raised"
          >
            <div className="flex h-8 shrink-0 items-center gap-2 px-2.5">
              <span className="min-w-0 flex-1 truncate text-[12.5px] text-fg">
                {workflow.name}
              </span>
              <span
                className={`shrink-0 text-[10.5px] text-fg-subtle ${
                  mode === 'project' ? 'max-[720px]:hidden' : ''
                }`}
              >
                {statsOf(workflow, t)}
              </span>
              {workflow.meta.missingGlobalAssets > 0 ? (
                <span className="shrink-0 text-[10.5px] text-danger">
                  {t('workflowGrid.missing', { count: workflow.meta.missingGlobalAssets })}
                </span>
              ) : null}
            </div>

            <Button
              variant="ghost"
              size="none"
              className={`relative block aspect-video w-full overflow-hidden !rounded-none bg-surface !p-0 ${
                mode === 'project'
                  ? ''
                  : 'max-[720px]:aspect-auto max-[720px]:h-[120px]'
              }`}
              onClick={() =>
                mode === 'project'
                  ? onCreateProject(workflow)
                  : onAddToCanvas(workflow)
              }
            >
              {workflow.thumbnail ? (
                <img
                  src={
                    workflow.thumbnail.startsWith('data:')
                      ? workflow.thumbnail
                      : `${assetUrl(workflow.thumbnail, 'global')}?v=${encodeURIComponent(workflow.updatedAt)}`
                  }
                  alt=""
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex h-full w-full items-center justify-center">
                  <Icon name="folder" size={28} className="text-fg-subtle" />
                </div>
              )}
            </Button>

            <div className="flex items-center gap-0.5 px-1.5 py-1">
              {mode === 'library' ? (
                <Button
                  variant="ghost"
                  size="none"
                  className="!h-6 !px-1.5 !text-[10.5px] !font-normal"
                  onClick={() => onAddToCanvas(workflow)}
                >
                  {t('workflowGrid.addToCanvas')}
                </Button>
              ) : null}
              <Button
                variant="ghost"
                size="none"
                className="!h-6 !px-1.5 !text-[10.5px] !font-normal"
                onClick={() => onCreateProject(workflow)}
              >
                {t('workflowGrid.newProject')}
              </Button>
              <div className="ml-auto flex items-center gap-0.5">
                <Button
                  variant="ghost"
                  size="none"
                  className="!h-6 !w-6"
                  title={t('workflowGrid.preview')}
                  onClick={() => {
                    void (onPreview
                      ? onPreview(workflow.slug)
                      : window.api.workflow.read(workflow.slug)
                    ).then(setPreview)
                  }}
                >
                  <Icon name="search" size={12} />
                </Button>
                <Button
                  variant="ghost"
                  size="none"
                  className="!h-6 !w-6"
                  title={t('workflowGrid.rename')}
                  onClick={() => {
                    setRenaming(workflow)
                    setDraft(workflow.name)
                  }}
                >
                  <Icon name="text" size={12} />
                </Button>
                <Button
                  variant="ghost"
                  size="none"
                  className="!h-6 !w-6 cm-desktop-only"
                  title={t('workflowGrid.export')}
                  onClick={() => onExport(workflow)}
                >
                  <Icon name="download" size={12} />
                </Button>
                <Button
                  variant="ghost"
                  size="none"
                  className="!h-6 !w-6"
                  title={t('workflowGrid.delete')}
                  onClick={() => onDelete(workflow)}
                >
                  <Icon name="close" size={12} />
                </Button>
              </div>
            </div>
          </div>
        ))}
      </div>

      {filtered.length === 0 ? (
        <div className="mt-3 text-center text-[11px] leading-[1.7] text-fg-subtle">
          {t('workflowGrid.noMatch')}
        </div>
      ) : null}

      {renaming ? (
        <Dialog
          open
          onClose={() => setRenaming(null)}
          title={t('workflowGrid.renameTitle')}
          ariaLabel={t('workflowGrid.renameTitle')}
          panelClassName="w-[min(380px,100%)] p-5"
        >
          <Input
            size="md"
            value={draft}
            autoFocus
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== 'Enter') return
              const name = draft.trim()
              if (!name) return
              onRename(renaming.slug, name)
              setRenaming(null)
            }}
          />
          <div className="mt-4 flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setRenaming(null)}>
              {t('workflowGrid.cancel')}
            </Button>
            <Button
              variant="primary"
              onClick={() => {
                const name = draft.trim()
                if (!name) return
                onRename(renaming.slug, name)
                setRenaming(null)
              }}
            >
              {t('workflowGrid.save')}
            </Button>
          </div>
        </Dialog>
      ) : null}

      {preview ? (
        <Dialog
          open
          onClose={() => setPreview(null)}
          title={preview.name}
          ariaLabel={t('workflowGrid.previewAria')}
          mobilePresentation="framed"
          panelClassName="w-[min(560px,100%)] p-5"
        >
          <div className="mb-3 flex aspect-video items-center justify-center overflow-hidden rounded-md border border-border bg-surface">
            {(() => {
              const thumbnail = workflows.find(
                (item) => item.id === preview.id
              )?.thumbnail
              return thumbnail ? (
                <img
                  src={`${assetUrl(thumbnail, 'global')}?v=${encodeURIComponent(preview.updatedAt)}`}
                  alt=""
                  className="h-full w-full object-cover"
                />
              ) : (
                <Icon name="folder" size={28} className="text-fg-subtle" />
              )
            })()}
          </div>

          <div className="mb-2 text-[11px] leading-[1.7] text-fg-subtle">
            {t('workflowGrid.detail', {
              nodes: preview.meta.nodeCount,
              generations: preview.meta.generationCount,
              uploads: preview.meta.uploadSlotCount
            })}
          </div>

          <div className="mb-4 flex max-h-[170px] flex-col gap-0.5 overflow-y-auto rounded-md border border-border p-1">
            {preview.canvas.nodes.slice(0, 100).map((node) => (
              <div
                key={node.id}
                className="flex items-center justify-between gap-2 rounded-md px-2 py-1 text-[11px] transition-colors hover:bg-surface-hover/45"
              >
                <span className="min-w-0 truncate text-fg-muted">
                  {String(
                    (node.data as { title?: string }).title ?? node.id
                  )}
                </span>
                <span className="shrink-0 text-fg-subtle">{node.type}</span>
              </div>
            ))}
          </div>

          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setPreview(null)}>
              {t('workflowGrid.close')}
            </Button>
            <Button
              variant="primary"
              onClick={() => {
                const summary = workflows.find(
                  (item) => item.id === preview.id
                )
                setPreview(null)
                if (summary) onAddToCanvas(summary)
              }}
            >
              {t('workflowGrid.addToCanvas')}
            </Button>
          </div>
        </Dialog>
      ) : null}
    </>
  )
}
