import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { NODE_KINDS, NODE_META, type NodeKind } from '@shared/canvas-schema'
import type { TemplateInput } from '@shared/library-schema'
import {
  Button,
  DIALOG_PANEL,
  Dialog,
  Input,
  Select,
  Textarea
} from '../../components/ui'

interface TemplateDialogProps {
  initial: TemplateInput | null
  onCancel: () => void
  onSave: (input: TemplateInput) => void
  overlayClassName?: string
}

export function TemplateDialog({
  initial,
  onCancel,
  onSave,
  overlayClassName
}: TemplateDialogProps) {
  const { t } = useTranslation('library')
  const [name, setName] = useState(initial?.name ?? '')
  const [kind, setKind] = useState<NodeKind>(initial?.kind ?? 'image')
  const [prompt, setPrompt] = useState(initial?.prompt ?? '')
  const isEdit = Boolean(initial?.id)

  const submit = (): void => {
    if (!name.trim() || !prompt.trim()) return
    onSave({
      id: initial?.id,
      name: name.trim(),
      kind,
      prompt: prompt.trim()
    })
  }

  return (
    <Dialog
      open
      onClose={onCancel}
      bare
      closeOnOverlayClick={false}
      ariaLabel={
        isEdit ? t('templateDialog.titleEdit') : t('templateDialog.titleCreate')
      }
      overlayClassName={
        overlayClassName ??
        'fixed inset-0 z-[260] flex items-center justify-center bg-overlay'
      }
      panelClassName={`w-[560px] ${DIALOG_PANEL}`}
    >
      <div className="mb-[14px] text-sm text-fg">
        {isEdit ? t('templateDialog.titleEdit') : t('templateDialog.titleCreate')}
      </div>

      <label className="mb-[14px] flex flex-col gap-1.5">
        <span className="text-xs text-fg-muted">{t('templateDialog.name')}</span>
        <Input
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder={t('templateDialog.namePlaceholder')}
          autoFocus
          className="!h-[34px] !rounded-md !bg-surface-hover !px-2.5 !text-[13px]"
        />
      </label>

      <label className="mb-[14px] flex flex-col gap-1.5">
        <span className="text-xs text-fg-muted">{t('templateDialog.node')}</span>
        <Select
          value={kind}
          options={NODE_KINDS.map((item) => ({
            value: item,
            label: NODE_META[item].label
          }))}
          onChange={(next) => setKind(next)}
        />
      </label>

      <label className="mb-[14px] flex flex-col gap-1.5">
        <span className="text-xs text-fg-muted">
          {t('templateDialog.prompt')}
        </span>
        <Textarea
          className="!min-h-[76px] resize-none !rounded-card !bg-surface-hover !px-2.5 !py-2 !text-[13px]"
          rows={6}
          value={prompt}
          onChange={(event) => setPrompt(event.target.value)}
          placeholder={t('templateDialog.promptPlaceholder')}
        />
      </label>

      <div className="mt-4 flex justify-end gap-2">
        <Button variant="secondary" onClick={onCancel}>
          {t('common.cancel')}
        </Button>
        <Button
          variant="primary"
          onClick={submit}
          disabled={!name.trim() || !prompt.trim()}
        >
          {t('common.save')}
        </Button>
      </div>
    </Dialog>
  )
}
