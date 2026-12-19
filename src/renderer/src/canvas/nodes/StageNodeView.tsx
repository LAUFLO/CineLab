import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Handle, Position, type NodeProps } from '@xyflow/react'
import { Icon } from '../../components/Icon'
import { useCanvasStore, type StageNode } from '../../stores/canvas'
import { useStageStore } from '../../stage/stageStore'
import { Input, Button } from '../../components/ui'

const CARD_CLASS =
  'relative flex min-h-0 flex-1 flex-col items-center justify-center gap-3 overflow-hidden rounded-card bg-surface-raised p-4 text-center shadow-node transition-colors duration-[120ms]'
const CARD_BORDER_CLASS = 'border border-border group-hover:border-border-strong'
const CARD_SELECTED_BORDER_CLASS = 'border-[1.5px] border-border-selected'

const TITLE_CLASS =
  'flex h-7 shrink-0 items-center gap-[5px] overflow-hidden pl-1 text-xs whitespace-nowrap text-fg-muted group-data-[selected]:text-fg'

export function StageNodeView({ id, data, selected }: NodeProps<StageNode>) {
  const { t } = useTranslation('canvas-overlays')
  const patchStageNode = useCanvasStore((state) => state.patchStageNode)
  const openStage = useStageStore((state) => state.openStage)
  const [editingTitle, setEditingTitle] = useState(false)
  const [titleDraft, setTitleDraft] = useState(data.title)

  const submitTitle = (): void => {
    const next = titleDraft.trim()
    setEditingTitle(false)
    if (next && next !== data.title) patchStageNode(id, { title: next })
  }

  return (
    <div
      data-cnode
      data-node-kind="stage"
      data-selected={selected || undefined}
      className="group relative flex h-full w-full flex-col"
    >
      <div
        className={TITLE_CLASS}
        onDoubleClick={(event) => {
          event.stopPropagation()
          setTitleDraft(data.title)
          setEditingTitle(true)
        }}
      >
        <Icon name="frame" size={12} />
        {editingTitle ? (
          <Input
            className="nodrag nopan !h-5 !w-[140px] !rounded-md !border-border-strong !bg-surface-hover !px-1.5 !text-xs"
            value={titleDraft}
            autoFocus
            onChange={(event) => setTitleDraft(event.target.value)}
            onBlur={submitTitle}
            onKeyDown={(event) => {
              if (event.key === 'Enter') submitTitle()
              if (event.key === 'Escape') setEditingTitle(false)
            }}
            onClick={(event) => event.stopPropagation()}
          />
        ) : (
          <span>{data.title}</span>
        )}
        <span className="ml-auto rounded-pill bg-surface-hover px-[7px] py-px text-[10px] leading-4 whitespace-nowrap text-fg-muted">
          {t('stageNode.badge')}
        </span>
      </div>

      <div
        data-node-card
        className={`${CARD_CLASS} ${
          selected ? CARD_SELECTED_BORDER_CLASS : CARD_BORDER_CLASS
        }`}
        onDoubleClick={(event) => {
          event.stopPropagation()
          void openStage(id)
        }}
      >
        <div className="flex flex-col items-center gap-1 text-[11px] text-fg-subtle">
          <Icon name="grid" size={32} />
          <span>{t('stageNode.stage')}</span>
        </div>

        <div className="flex items-center gap-1.5 text-xs text-fg-muted">
          <span>{t('stageNode.objects', { count: data.objectCount ?? 0 })}</span>
          <span className="text-fg-subtle">·</span>
          <span>{t('stageNode.cameras', { count: data.cameraCount ?? 0 })}</span>
          <span className="text-fg-subtle">·</span>
          <span>{t('stageNode.shots', { count: data.shotCount ?? 0 })}</span>
        </div>

        <Button
          type="button"
          variant="ghost"
          size="none"
          className="nodrag nopan !h-[30px] gap-[5px] self-center !rounded-md !border !border-border !bg-surface !px-3 !text-xs !font-normal !text-fg hover:!bg-surface-hover hover:!text-fg cm-desktop-only"
          onClick={(event) => {
            event.stopPropagation()
            void openStage(id)
          }}
        >
          <Icon name="frame" size={13} />
          {t('stageNode.open')}
        </Button>
      </div>

      <Handle
        type="target"
        position={Position.Left}
        data-handle="left"
        title={t('stageNode.inputTitle')}
      >
        <Icon name="plus" size={12} />
      </Handle>

      <Handle
        type="source"
        position={Position.Right}
        data-handle="right" data-derived
        isConnectable={false}
        title={t('stageNode.outputTitle')}
      />
    </div>
  )
}
