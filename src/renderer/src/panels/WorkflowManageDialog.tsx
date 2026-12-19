import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { WorkflowSummary } from '@shared/workflow-schema'
import { Icon } from '../components/Icon'
import { Dialog, IconButton, Input } from '../components/ui'
import { useLibraryStore } from '../stores/library'
import { useUIStore } from '../stores/ui'

interface WorkflowManageDialogProps {
  workflows: WorkflowSummary[]
  open: boolean
  onClose: () => void
  onChanged: () => void
}

export function WorkflowManageDialog({
  workflows,
  open,
  onClose,
  onChanged
}: WorkflowManageDialogProps) {
  const { t } = useTranslation()
  const renameWorkflow = useLibraryStore((state) => state.renameWorkflow)
  const deleteWorkflow = useLibraryStore((state) => state.deleteWorkflow)
  const showToast = useUIStore((state) => state.showToast)
  const requestConfirm = useUIStore((state) => state.requestConfirm)
  const [editing, setEditing] = useState<string | null>(null)
  const [draft, setDraft] = useState('')

  if (!open) return null

  const submitRename = (workflow: WorkflowSummary): void => {
    const name = draft.trim()
    if (!name || name === workflow.name) {
      setEditing(null)
      return
    }
    void renameWorkflow(workflow.slug, name).then(onChanged)
    setEditing(null)
  }

  return (
    <Dialog mobilePresentation="framed"
      open
      onClose={onClose}
      title={t('workflowManage.title')}
      ariaLabel={t('workflowManage.title')}
      panelClassName="w-[min(560px,100%)] p-5"
    >
      {workflows.length === 0 ? (
        <div className="py-8 text-center text-xs text-fg-subtle">
          {t('workflowManage.empty')}
        </div>
      ) : (
        <div className="flex max-h-[380px] flex-col gap-1.5 overflow-y-auto pr-1">
          {workflows.map((workflow) => (
            <div
              key={workflow.slug}
              className="flex items-center gap-2 rounded-md border border-border bg-surface-hover px-2.5 py-2"
            >
              {editing === workflow.slug ? (
                <Input
                  size="sm"
                  className="min-w-0 flex-1 !rounded-md border-border-strong bg-surface !px-2"
                  value={draft}
                  autoFocus
                  onChange={(event) => setDraft(event.target.value)}
                  onBlur={() => submitRename(workflow)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') submitRename(workflow)
                    if (event.key === 'Escape') setEditing(null)
                  }}
                />
              ) : (
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[12px] text-fg">
                    {workflow.name}
                  </div>
                  <div className="text-[10.5px] text-fg-subtle">
                    {t('workflowManage.nodeCount', { count: workflow.meta.nodeCount })} ·{' '}
                    {t('workflowManage.generationCount', { count: workflow.meta.generationCount })}
                  </div>
                </div>
              )}

              <IconButton
                label={t('workflowManage.rename')}
                size="sm"
                variant="ghost"
                onClick={() => {
                  setEditing(workflow.slug)
                  setDraft(workflow.name)
                }}
              >
                <Icon name="text" size={14} />
              </IconButton>
              <IconButton
                label={t('workflowManage.export')}
                size="sm"
                variant="ghost"
                className="cm-desktop-only"
                onClick={() => {
                  void window.api.workflow
                    .export(workflow.slug)
                    .then((result) => {
                      if (result.ok) showToast(t('workflowManage.exported'))
                      else if (!result.canceled)
                        showToast(result.error ?? t('workflowManage.exportFailed'), 'error')
                    })
                }}
              >
                <Icon name="download" size={14} />
              </IconButton>
              <IconButton
                label={t('workflowManage.delete')}
                size="sm"
                variant="ghost"
                onClick={() =>
                  requestConfirm({
                    title: t('workflowManage.deleteTitle'),
                    message: t('workflowManage.deleteMessage', { name: workflow.name }),
                    confirmLabel: t('workflowManage.delete'),
                    danger: true,
                    onConfirm: () =>
                      void deleteWorkflow(workflow.slug).then(onChanged)
                  })
                }
              >
                <Icon name="close" size={14} />
              </IconButton>
            </div>
          ))}
        </div>
      )}
    </Dialog>
  )
}
