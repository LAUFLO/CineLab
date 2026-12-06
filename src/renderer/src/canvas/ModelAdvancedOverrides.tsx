import { useTranslation } from 'react-i18next'
import { Button, Input, Select, Textarea, cn } from '../components/ui'
import { Icon } from '../components/Icon'
import {
  EXTRA_BODY_TYPE_LABEL,
  type ExtraBodyRow,
  type ExtraBodyValueType
} from './nodes/model-advanced-form'

export function ModelAdvancedOverrides({
  extraBodyMode,
  onExtraBodyModeChange,
  extraBodyRows,
  onUpdateExtraBodyRow,
  onAddExtraBodyRow,
  onRemoveExtraBodyRow,
  extraBodyText,
  onExtraBodyTextChange,
  omitBodyTags,
  omitBodyInput,
  onOmitBodyInputChange,
  onAddOmitTag,
  onRemoveOmitTag,
  templateText,
  onTemplateTextChange,
  onFormatTemplate,
  showTemplate
}: {
  extraBodyMode: 'rows' | 'json'
  onExtraBodyModeChange: (mode: 'rows' | 'json') => void
  extraBodyRows: ExtraBodyRow[]
  onUpdateExtraBodyRow: (index: number, patch: Partial<ExtraBodyRow>) => void
  onAddExtraBodyRow: () => void
  onRemoveExtraBodyRow: (index: number) => void
  extraBodyText: string
  onExtraBodyTextChange: (value: string) => void
  omitBodyTags: string[]
  omitBodyInput: string
  onOmitBodyInputChange: (value: string) => void
  onAddOmitTag: () => void
  onRemoveOmitTag: (tag: string) => void
  templateText: string
  onTemplateTextChange: (value: string) => void
  onFormatTemplate: () => void
  showTemplate: boolean
}) {
  const { t } = useTranslation('canvas-model-config')

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1.5 text-[11px] text-fg-subtle">
        <div className="flex items-center justify-between gap-2">
          <span>{t('modelConfig.requestExt')}</span>
          <div className="inline-flex gap-0.5 rounded-md bg-surface-hover p-0.5">
            <Button
              type="button"
              variant="ghost"
              size="none"
              className={cn(
                '!h-[22px] !rounded-md px-2 !text-[11px]',
                extraBodyMode === 'rows'
                  ? 'bg-surface !text-fg hover:!bg-surface'
                  : '!text-fg-subtle hover:!bg-transparent'
              )}
              onClick={() => onExtraBodyModeChange('rows')}
            >
              {t('modelConfig.keyValue')}
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="none"
              className={cn(
                '!h-[22px] !rounded-md px-2 !text-[11px]',
                extraBodyMode === 'json'
                  ? 'bg-surface !text-fg hover:!bg-surface'
                  : '!text-fg-subtle hover:!bg-transparent'
              )}
              onClick={() => onExtraBodyModeChange('json')}
            >
              JSON
            </Button>
          </div>
        </div>

        {extraBodyMode === 'rows' ? (
          <div className="flex flex-col gap-1.5">
            <div className="grid grid-cols-[minmax(100px,1fr)_minmax(140px,1.4fr)_72px_28px] items-center gap-1.5 text-[10px] text-fg-subtle">
              <span>{t('modelConfig.fieldName')}</span>
              <span>{t('modelConfig.fieldValue')}</span>
              <span>{t('modelConfig.fieldType')}</span>
              <span />
            </div>
            {extraBodyRows.map((row, index) => (
              <div
                className="grid grid-cols-[minmax(100px,1fr)_minmax(140px,1.4fr)_72px_28px] items-center gap-1.5"
                key={index}
              >
                <Input
                  value={row.key}
                  placeholder={t('modelConfig.providerKeyPlaceholder')}
                  onChange={(event) =>
                    onUpdateExtraBodyRow(index, {
                      key: event.target.value
                    })
                  }
                />
                {row.type === 'boolean' ? (
                  <Select
                    value={row.value}
                    options={[
                      { value: 'true', label: t('modelConfig.booleanOn') },
                      { value: 'false', label: t('modelConfig.booleanOff') }
                    ]}
                    onChange={(next) =>
                      onUpdateExtraBodyRow(index, { value: next })
                    }
                  />
                ) : row.type === 'json' ? (
                  <Textarea
                    className="!h-[34px] !min-h-[34px] !rounded-md border-border bg-surface-hover !px-2 !py-1.5 !text-[11px] font-mono leading-[1.6] text-fg focus:border-link"
                    value={row.value}
                    spellCheck={false}
                    onChange={(event) =>
                      onUpdateExtraBodyRow(index, {
                        value: event.target.value
                      })
                    }
                  />
                ) : (
                  <Input
                    value={row.value}
                    placeholder="{{params.camera_fixed}}"
                    onChange={(event) =>
                      onUpdateExtraBodyRow(index, {
                        value: event.target.value
                      })
                    }
                  />
                )}
                <Select
                  value={row.type}
                  options={(
                    ['text', 'number', 'boolean', 'json'] as ExtraBodyValueType[]
                  ).map((value) => ({
                    value,
                    label: t(EXTRA_BODY_TYPE_LABEL[value])
                  }))}
                  onChange={(next) =>
                    onUpdateExtraBodyRow(index, {
                      type: next as ExtraBodyValueType
                    })
                  }
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="none"
                  className="h-7 w-7"
                  title={t('modelConfig.deleteField')}
                  onClick={() => onRemoveExtraBodyRow(index)}
                >
                  <Icon name="close" size={12} />
                </Button>
              </div>
            ))}
            <Button
              type="button"
              variant="secondary"
              size="xs"
              onClick={onAddExtraBodyRow}
            >
              {t('modelConfig.addField')}
            </Button>
          </div>
        ) : (
          <Textarea
            className="!min-h-[84px] !rounded-card border-border bg-surface-hover !px-2.5 !py-2 !text-[11px] font-mono leading-[1.6] text-fg focus:border-link"
            value={extraBodyText}
            spellCheck={false}
            placeholder={'{\n  "resolution": "{{params.resolution}}"\n}'}
            onChange={(event) => onExtraBodyTextChange(event.target.value)}
          />
        )}
      </div>

      <div className="flex flex-col gap-1.5 text-[11px] text-fg-subtle">
        <span>{t('modelConfig.deleteFieldTitle')}</span>
        <div className="flex flex-wrap items-center gap-1.5 rounded-card border border-border bg-surface-hover px-2 py-1.5">
          {omitBodyTags.map((tag) => (
            <span
              className="inline-flex h-[22px] items-center gap-1 rounded-full bg-surface px-1.5 text-[11px] text-fg"
              key={tag}
            >
              {tag}
              <Button
                type="button"
                variant="ghost"
                size="none"
                className="h-3.5 w-3.5 rounded-full !text-fg-subtle hover:!bg-transparent hover:!text-danger"
                title={t('modelConfig.removeTag', { tag })}
                onClick={() => onRemoveOmitTag(tag)}
              >
                <Icon name="close" size={10} />
              </Button>
            </span>
          ))}
          <Input
            className="!h-6 min-w-[140px] flex-1 !border-0 bg-transparent !px-0 !text-[11px] focus:!border-0"
            value={omitBodyInput}
            placeholder={t('modelConfig.removeFieldPlaceholder')}
            onChange={(event) => onOmitBodyInputChange(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault()
                onAddOmitTag()
              }
            }}
          />
        </div>
      </div>

      {showTemplate ? (
        <div className="flex flex-col gap-1.5 text-[11px] text-fg-subtle">
          <div className="flex items-center justify-between gap-2">
            <span>{t('modelConfig.customProtocol')}</span>
            <Button
              type="button"
              variant="secondary"
              size="xs"
              onClick={onFormatTemplate}
            >
              {t('modelConfig.format')}
            </Button>
          </div>
          <Textarea
            className="!min-h-[180px] !rounded-card border-border bg-surface-hover !px-2.5 !py-2 !text-[11px] font-mono leading-[1.6] text-fg focus:border-link"
            value={templateText}
            spellCheck={false}
            onChange={(event) => onTemplateTextChange(event.target.value)}
          />
        </div>
      ) : null}
    </div>
  )
}
