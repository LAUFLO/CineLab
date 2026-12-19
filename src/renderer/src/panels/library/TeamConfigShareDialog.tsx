import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { PaletteCard } from '@shared/palette-schema'
import type { PromptTemplate } from '@shared/library-schema'
import type { StyleCard } from '@shared/style-schema'
import { Button, DIALOG_PANEL, Dialog } from '../../components/ui'
import { useLibraryStore } from '../../stores/library'
import { useTeamStore } from '../../stores/team'
import { useUIStore } from '../../stores/ui'

export type TeamShareCategory =
  | 'workflow'
  | 'style'
  | 'template'
  | 'pose'
  | 'palette'

export interface TeamConfigShareItem {
  id: string
  name: string
  style?: StyleCard
  template?: PromptTemplate
  palette?: PaletteCard
}

interface TeamConfigShareDialogProps {
  open: boolean
  category: TeamShareCategory
  items: TeamConfigShareItem[]
  onClose: () => void
  onShared?: () => void
}

/**
 * 「分享到团队」：结构化复制（服务端建同构实体），替换旧信封整包链路。
 * workflow/pose 走主进程专用 handler；style/template/palette 渲染层直调结构化保存。
 */
export function TeamConfigShareDialog({
  open,
  category,
  items,
  onClose,
  onShared
}: TeamConfigShareDialogProps) {
  const { t } = useTranslation('library')
  const activeServerId = useTeamStore((state) => state.activeServerId)
  const libraryRoot = useLibraryStore((state) => state.root)
  const [busy, setBusy] = useState('')

  useEffect(() => {
    if (!open) setBusy('')
  }, [open])

  const shareOne = async (item: TeamConfigShareItem): Promise<string> => {
    if (!activeServerId) throw new Error('not connected')
    switch (category) {
      case 'workflow': {
        const entry = await window.api.team.shareTeamWorkflow(
          activeServerId,
          item.id
        )
        return entry.name
      }
      case 'pose': {
        const group = await window.api.team.shareTeamPose(
          activeServerId,
          item.id
        )
        return group.name
      }
      case 'style': {
        const style = item.style
        if (!style) throw new Error('missing style payload')
        const saved = await window.api.team.saveTeamStyle(activeServerId, {
          name: style.name,
          category: style.category,
          prompt: style.prompt,
          coverSourcePath: `${libraryRoot}/${style.cover}`
        })
        return saved.name
      }
      case 'template': {
        const template = item.template
        if (!template) throw new Error('missing template payload')
        const saved = await window.api.team.saveTeamTemplate(activeServerId, {
          name: template.name,
          kind: template.kind,
          prompt: template.prompt
        })
        return saved.name
      }
      case 'palette': {
        const palette = item.palette
        if (!palette) throw new Error('missing palette payload')
        const saved = await window.api.team.saveTeamPalette(activeServerId, {
          name: palette.name,
          nameEn: palette.nameEn,
          colors: palette.colors,
          rule: palette.rule
        })
        return saved.name
      }
    }
  }

  const share = async (item: TeamConfigShareItem): Promise<void> => {
    if (!activeServerId || busy) return
    setBusy(item.id)
    try {
      const name = await shareOne(item)
      useUIStore.getState().showToast(t('window.teamConfigShared', { name }))
      onShared?.()
      onClose()
    } catch (error) {
      useUIStore
        .getState()
        .showToast(String((error as Error).message), 'error')
    } finally {
      setBusy('')
    }
  }

  return (
    <Dialog mobilePresentation="framed"
      open={open}
      onClose={onClose}
      bare
      ariaLabel={t(`window.teamShareTitle_${category}`)}
      overlayClassName="fixed inset-0 flex items-center justify-center bg-overlay"
      panelClassName={`w-[460px] max-w-[calc(100vw-24px)] max-h-[calc(100dvh-24px)] ${DIALOG_PANEL}`}
    >
      <div className="mb-1 text-sm text-fg">
        {t(`window.teamShareTitle_${category}`)}
      </div>
      <div className="mb-3 text-[11px] text-fg-muted">
        {t('window.teamShareHint')}
      </div>
      {items.length === 0 ? (
        <div className="rounded-md border border-border px-3 py-6 text-center text-xs text-fg-subtle">
          {t('window.teamShareEmpty')}
        </div>
      ) : (
        <div className="flex max-h-[320px] flex-col gap-0.5 overflow-y-auto rounded-md border border-border p-1">
          {items.map((item) => (
            <div
              key={item.id}
              className="flex items-center gap-2 rounded-md px-2 py-2 transition-colors hover:bg-surface-hover/50"
            >
              <span className="min-w-0 flex-1 truncate text-xs text-fg">
                {item.name}
              </span>
              <Button
                size="xs"
                variant="secondary"
                disabled={Boolean(busy)}
                onClick={() => void share(item)}
              >
                {busy === item.id
                  ? t('window.teamConfigSharing')
                  : t('window.teamConfigShare')}
              </Button>
            </div>
          ))}
        </div>
      )}
      <div className="mt-3 flex justify-end">
        <Button variant="secondary" onClick={onClose}>
          {t('common.cancel')}
        </Button>
      </div>
    </Dialog>
  )
}
