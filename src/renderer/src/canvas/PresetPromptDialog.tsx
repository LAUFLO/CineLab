import { useEffect, useState, type RefObject } from 'react'
import { useTranslation } from 'react-i18next'
import { NODE_META, type NodeKind } from '@shared/canvas-schema'
import type { PromptTemplate, TemplateInput } from '@shared/library-schema'
import { Icon } from '../components/Icon'
import {
  Button,
  Dialog,
  DIALOG_PANEL,
  IconButton,
  Input,
  Popover
} from '../components/ui'
import { TemplateDialog } from '../panels/library/TemplateDialog'
import { useLibraryStore } from '../stores/library'
import { useTeamStore } from '../stores/team'
import { useUIStore } from '../stores/ui'

interface PresetPromptDialogProps {
  open: boolean
  kind: NodeKind
  anchorRef: RefObject<HTMLElement | null>
  avoidRef?: RefObject<HTMLElement | null>
  onClose: () => void
  onInsert: (template: PromptTemplate) => void
}

export function PresetPromptDialog({
  open,
  kind,
  anchorRef,
  avoidRef,
  onClose,
  onInsert
}: PresetPromptDialogProps) {
  const { t } = useTranslation('library')
  const localTemplates = useLibraryStore((state) => state.templates)
  const loadTemplates = useLibraryStore((state) => state.loadTemplates)
  const saveTemplate = useLibraryStore((state) => state.saveTemplate)
  const deleteTemplate = useLibraryStore((state) => state.deleteTemplate)
  // 团队模板合并展示（tpl_ 前缀 id 区分来源，与本地模板同版式）
  const teamTemplates = useTeamStore((state) => state.teamTemplates)
  const teamActiveServerId = useTeamStore((state) => state.activeServerId)
  const teamUser = useTeamStore((state) => state.user)
  const loadTeamTemplates = useTeamStore((state) => state.loadTeamTemplates)
  const saveTeamTemplate = useTeamStore((state) => state.saveTeamTemplate)
  const deleteTeamTemplate = useTeamStore((state) => state.deleteTeamTemplate)
  const requestConfirm = useUIStore((state) => state.requestConfirm)
  const showToast = useUIStore((state) => state.showToast)

  // 混排：本地自定义与团队在前、官方在后（卡片徽标区分来源）
  const templates: PromptTemplate[] = [
    ...localTemplates.filter((template) => template.source !== 'official'),
    ...(teamActiveServerId ? teamTemplates : []),
    ...localTemplates.filter((template) => template.source === 'official')
  ]
  const isTeamTemplate = (template: PromptTemplate): boolean =>
    template.id.startsWith('tpl_')
  const canManageTeam = (template: PromptTemplate): boolean => {
    const team = teamTemplates.find((item) => item.id === template.id)
    if (!team) return false
    return teamUser?.role === 'admin' || team.ownerId === teamUser?.id
  }

  const [query, setQuery] = useState('')
  const [editing, setEditing] = useState<TemplateInput | null>(null)
  const [previewing, setPreviewing] = useState<PromptTemplate | null>(null)
  const [saveTarget, setSaveTarget] = useState<'local' | 'team'>('local')

  useEffect(() => {
    if (!open) return
    void loadTemplates()
    if (teamActiveServerId) void loadTeamTemplates()
  }, [open, loadTemplates, teamActiveServerId, loadTeamTemplates])

  useEffect(() => {
    if (open) return
    setQuery('')
    setEditing(null)
    setPreviewing(null)
    setSaveTarget('local')
  }, [open])

  const keyword = query.trim().toLowerCase()
  const filtered = keyword
    ? templates.filter(
        (template) =>
          template.name.toLowerCase().includes(keyword) ||
          template.prompt.toLowerCase().includes(keyword)
      )
    : templates
  const ordered = [...filtered].sort((a, b) => {
    const aCurrent = a.kind === kind ? 0 : 1
    const bCurrent = b.kind === kind ? 0 : 1
    // kind 优先后自定义（本地/团队）在前、官方在后
    const aOfficial = a.source === 'official' ? 1 : 0
    const bOfficial = b.source === 'official' ? 1 : 0
    return (
      aCurrent - bCurrent ||
      aOfficial - bOfficial ||
      a.name.localeCompare(b.name, 'zh-CN')
    )
  })

  const handleSave = (input: TemplateInput): void => {
    const toTeam =
      (input.id ? input.id.startsWith('tpl_') : saveTarget === 'team') &&
      Boolean(teamActiveServerId)
    const action = toTeam
      ? saveTeamTemplate(input).then((saved) => saved !== null)
      : saveTemplate(input)
    void action.then((ok) => {
      if (!ok) {
        showToast(t('preset.saveFailed'), 'error')
        return
      }
      setEditing(null)
    })
  }

  const handleDelete = (template: PromptTemplate): void => {
    if (template.source === 'official') {
      showToast(t('preset.officialDeleteBlocked'), 'error')
      return
    }
    const team = isTeamTemplate(template)
    requestConfirm({
      title: t('preset.deleteTitle'),
      message: t('preset.deleteMessage', { name: template.name }),
      confirmLabel: t('common.delete'),
      danger: true,
      onConfirm: () =>
        void (team
          ? deleteTeamTemplate(template.id)
          : deleteTemplate(template.id))
    })
  }

  // 新建/预览弹窗走 portal，点击它们内部也会被 Popover 当成外部点击；
  // 子弹窗打开时先保住预设浮窗，等子弹窗关闭后再恢复外部点击关闭。
  const handlePopoverClose = (): void => {
    if (editing || previewing) return
    onClose()
  }

  return (
    <>
      <Popover
        open={open}
        mobilePresentation="framed"
        onClose={handlePopoverClose}
        anchorRef={anchorRef}
        avoidRef={avoidRef}
        placement="top"
        align="center"
        width={620}
        height={480}
        maxHeight={520}
        gap={14}
        follow
        bare
        ariaLabel={t('preset.title')}
        className="overflow-hidden"
      >
        <div className="flex h-full flex-col">
          <div className="flex shrink-0 items-center gap-2 px-3 py-2">
            <div className="shrink-0 whitespace-nowrap text-sm font-medium text-fg">
              {t('preset.title')}
            </div>
            <div className="flex-1 max-[720px]:hidden" />
            <div className="w-[180px] shrink-0 max-[720px]:min-w-0 max-[720px]:w-auto max-[720px]:flex-1">
              <Input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder={t('preset.searchPlaceholder')}
                aria-label={t('preset.search')}
              />
            </div>
            <Button
              size="sm"
              variant="secondary"
              className="shrink-0 whitespace-nowrap"
              onClick={() => setEditing({ name: '', kind, prompt: '' })}
            >
              <Icon name="plus" size={12} />
              {t('preset.new')}
            </Button>
            <IconButton
              label={t('common.close')}
              size="sm"
              className="shrink-0"
              onClick={onClose}
            >
              <Icon name="close" size={15} />
            </IconButton>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-3">
            {ordered.length === 0 ? (
              <div className="flex h-full items-center justify-center px-4 text-center text-xs text-fg-muted">
                {templates.length === 0
                  ? t('preset.empty')
                  : t('preset.emptySearch')}
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-2 max-[720px]:grid-cols-1">
                {ordered.map((template) => (
                  <div
                    key={template.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => onInsert(template)}
                    onKeyDown={(event) => {
                      if (event.key !== 'Enter' && event.key !== ' ') return
                      event.preventDefault()
                      onInsert(template)
                    }}
                    className="group flex cursor-pointer flex-col gap-1.5 rounded-card border border-border bg-surface-raised p-2.5 text-left transition-colors hover:border-border-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
                  >
                    <div className="flex items-center gap-1">
                      <div
                        className="min-w-0 flex-1 truncate text-[13px] font-medium text-fg"
                        title={template.name}
                      >
                        {template.name}
                      </div>
                      {template.source === 'official' ? (
                        <span className="shrink-0 rounded-md border border-border bg-surface px-1 py-px text-[9px] text-fg-subtle">
                          {t('common.official')}
                        </span>
                      ) : isTeamTemplate(template) ? (
                        <span className="shrink-0 rounded-md border border-border bg-surface px-1 py-px text-[9px] text-fg-subtle">
                          {t('window.sourceTeam')}
                        </span>
                      ) : (
                        <span className="shrink-0 rounded-md border border-border bg-surface px-1 py-px text-[9px] text-fg-subtle">
                          {t('window.sourceLocal')}
                        </span>
                      )}
                      <div className="cm-mobile-always-visible flex shrink-0 gap-0.5 opacity-60 transition-opacity group-hover:opacity-100">
                        <IconButton
                          label={t('preset.previewLabel')}
                          unstyled
                          className="flex h-6 w-6 items-center justify-center rounded-md text-fg-muted transition-colors hover:bg-surface-hover hover:text-fg"
                          onClick={(event) => {
                            event.stopPropagation()
                            setPreviewing(template)
                          }}
                        >
                          <Icon name="eye" size={13} />
                        </IconButton>
                        {template.source !== 'official' &&
                        (!isTeamTemplate(template) || canManageTeam(template)) ? (
                          <>
                            <IconButton
                              label={t('preset.editLabel')}
                              unstyled
                              className="flex h-6 w-6 items-center justify-center rounded-md text-fg-muted transition-colors hover:bg-surface-hover hover:text-fg"
                              onClick={(event) => {
                                event.stopPropagation()
                                setEditing({
                                  id: template.id,
                                  name: template.name,
                                  kind: template.kind,
                                  prompt: template.prompt
                                })
                              }}
                            >
                              <Icon name="edit" size={13} />
                            </IconButton>
                            <IconButton
                              label={t('preset.deleteLabel')}
                              unstyled
                              className="flex h-6 w-6 items-center justify-center rounded-md text-fg-muted transition-colors hover:bg-surface-hover hover:text-fg"
                              onClick={(event) => {
                                event.stopPropagation()
                                handleDelete(template)
                              }}
                            >
                              <Icon name="trash" size={13} />
                            </IconButton>
                          </>
                        ) : null}
                      </div>
                    </div>
                    <div className="line-clamp-3 min-h-[50px] text-[11px] leading-[1.5] text-fg-muted">
                      {template.prompt || t('preset.emptyPrompt')}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </Popover>

      {previewing ? (
        <Dialog
          open
          onClose={() => setPreviewing(null)}
          bare
          ariaLabel={t('preset.previewTitle')}
          overlayClassName="fixed inset-0 z-[1100] flex items-center justify-center bg-overlay p-4"
          panelClassName={`w-[min(560px,100%)] ${DIALOG_PANEL}`}
        >
          <div className="mb-2 flex items-start justify-between gap-4">
            <div className="min-w-0 text-[15px] font-medium text-fg">
              {previewing.name}
            </div>
            <IconButton
              label={t('common.close')}
              size="sm"
              onClick={() => setPreviewing(null)}
            >
              <Icon name="close" size={15} />
            </IconButton>
          </div>
          <p className="max-h-[55vh] overflow-y-auto whitespace-pre-wrap text-[13px] leading-6 text-fg-muted">
            {previewing.prompt || t('preset.emptyPrompt')}
          </p>
          <div className="mt-3 text-[11px] text-fg-subtle">
            {t('preset.nodeLabel', { name: NODE_META[previewing.kind].label })}
          </div>
        </Dialog>
      ) : null}

      {editing ? (
        <TemplateDialog
          initial={editing}
          targetSwitch={
            teamActiveServerId && !editing.id
              ? { value: saveTarget, onChange: setSaveTarget }
              : undefined
          }
          onCancel={() => setEditing(null)}
          onSave={handleSave}
          overlayClassName="fixed inset-0 z-[1100] flex items-center justify-center bg-overlay"
        />
      ) : null}
    </>
  )
}
