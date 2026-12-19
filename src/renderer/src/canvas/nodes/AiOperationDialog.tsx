import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { ModelDef } from '@shared/provider-schema'
import { modelInputs } from '@shared/provider-schema'
import {
  outpaintSupport,
  type OutpaintRatio
} from '@shared/outpaint'
import { Icon } from '../../components/Icon'
import { mobileWebText } from '../../lib/mobile-web'
import { useSettingsStore } from '../../stores/settings'
import { usePreferencesStore } from '../../stores/preferences'
import {
  Button,
  DIALOG_PANEL,
  Dialog,
  IconButton,
  Select,
  Textarea
} from '../../components/ui'

interface AiOperationDialogProps {
  open: boolean
  title: string
  initialPrompt: string
  busy: boolean
  masked?: boolean
  /** 生成结果会创建新节点，而不是写回当前节点版本栈 */
  createsNode?: boolean
  /** 选择图片模型还是支持图片输入的文本模型 */
  modelKind?: 'image' | 'text'
  /** 提示词保存键；同一操作/菜单项只保存一个版本 */
  operationKey?: string
  /** 扩图目标比例；模型优先精确，没有精确时自动近似 */
  outpaintRatio?: OutpaintRatio
  /** 优先选中的模型；不可用时退回第一个可用模型 */
  preferredModelKey?: string
  onClose: () => void
  onConfirm: (prompt: string, modelKey: string, model: ModelDef) => void
}

export function AiOperationDialog({
  open,
  title,
  initialPrompt,
  busy,
  masked = false,
  createsNode = false,
  modelKind = 'image',
  operationKey,
  outpaintRatio,
  preferredModelKey,
  onClose,
  onConfirm
}: AiOperationDialogProps) {
  const { t } = useTranslation('canvas')
  const providers = useSettingsStore((state) => state.providers)
  const openSettings = useSettingsStore((state) => state.openPanel)
  const promptOverrides = usePreferencesStore(
    (state) => state.preferences.operationPrompts
  )
  const setOperationPrompt = usePreferencesStore(
    (state) => state.setOperationPrompt
  )
  const resetOperationPrompt = usePreferencesStore(
    (state) => state.resetOperationPrompt
  )
  const wantsText = modelKind === 'text'
  const savedPrompt = operationKey ? promptOverrides[operationKey] : undefined
  const savedPromptRef = useRef(savedPrompt)
  savedPromptRef.current = savedPrompt

  const models = useMemo(() => {
    return providers
      .flatMap((provider) =>
        provider.models
          .filter((model) => {
            if (wantsText) {
              return (
                model.capability === 'text.chat' &&
                modelInputs(model).includes('image')
              )
            }
            return (
              model.capability === 'image.i2i' ||
              model.capability === 'image.t2i'
            )
          })
          .map((model) => {
            const supportsImage = modelInputs(model).includes('image')
            const support =
              !wantsText && outpaintRatio
                ? outpaintSupport(model, outpaintRatio)
                : null
            let reason: string | undefined
            if (!supportsImage) {
              reason = wantsText
      ? t('aiOperation.noImageInput')
      : t('aiOperation.noReferenceImage')
            } else if (support && !support.supported) {
              reason = support.reason ?? t('aiOperation.unsupportedRatio', { ratio: outpaintRatio })
            }
            return {
              key: `${provider.id}/${model.id}`,
              providerName: provider.name,
              model,
              disabled: Boolean(reason),
              reason,
              exact: support?.supported ? support.exact !== false : undefined,
              effective: support?.supported ? support.effective : undefined
            }
          })
      )
      .sort((a, b) => {
        const tier = (item: {
          disabled: boolean
          exact?: boolean
        }): number => (item.disabled ? 2 : item.exact === false ? 1 : 0)
        if (tier(a) !== tier(b)) return tier(a) - tier(b)
        const rank = (item: { model: ModelDef }): number => {
          if (wantsText) {
            return modelInputs(item.model).includes('image') ? 0 : 10
          }
          return (
            (modelInputs(item.model).includes('image') ? 0 : 10) +
            (item.model.capability === 'image.i2i' ? 0 : 1)
          )
        }
        return rank(a) - rank(b)
      })
  }, [providers, wantsText, outpaintRatio])

  const availableModels = models.filter((item) => !item.disabled)
  const firstModelKey =
    availableModels.find((item) => item.key === preferredModelKey)?.key ??
    availableModels[0]?.key ??
    ''
  const [prompt, setPrompt] = useState(initialPrompt)
  const [modelKey, setModelKey] = useState(firstModelKey)
  const [savedNotice, setSavedNotice] = useState(false)

  useEffect(() => {
    if (!open) return
    setPrompt(savedPromptRef.current ?? initialPrompt)
    setModelKey(firstModelKey)
    setSavedNotice(false)
  }, [open, initialPrompt, firstModelKey])

  if (!open) return null

  const active = models.find((item) => item.key === modelKey)
  const activeSupportsImage = active
    ? !active.disabled && modelInputs(active.model).includes('image')
    : false
  const activeApproximate =
    active && !active.disabled && active.exact === false ? active : undefined
  const valid =
    Boolean(active) && activeSupportsImage && prompt.trim().length > 0
  const dirty = prompt.trim() !== (savedPrompt ?? initialPrompt).trim()

  return (
    <Dialog
      open={open}
      onClose={busy ? () => {} : onClose}
      bare
      ariaLabel={title}
      overlayClassName="fixed inset-0 z-[240] flex items-center justify-center bg-overlay px-6 py-12 max-[720px]:px-3 max-[720px]:py-6"
      panelClassName={`w-[520px] max-w-full max-h-[calc(100dvh-48px)] ${DIALOG_PANEL}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="text-[15px] font-semibold">{title}</div>
          <div className="mt-1 text-xs text-fg-subtle">
            {masked
              ? t('aiOperation.maskVersion')
              : createsNode
                ? wantsText
                  ? t('aiOperation.newTextNode')
                  : t('aiOperation.newVersion')
                : t('aiOperation.canvasVersion')}
          </div>
        </div>
        <IconButton
          label={t('aiOperation.close')}
          size="sm"
          className="disabled:!opacity-100"
          disabled={busy}
          onClick={onClose}
        >
          <Icon name="close" size={14} />
        </IconButton>
      </div>

      {availableModels.length === 0 ? (
        <div className="mt-4 flex flex-col gap-2 rounded-card border border-border bg-surface-hover p-[14px] text-xs text-fg-muted">
          <p>
            {wantsText
              ? t('aiOperation.noTextModel')
              : outpaintRatio
                ? t('aiOperation.outpaintModelMissing')
                : t('aiOperation.imageModelMissing')}
          </p>
          <p>
            {wantsText
              ? t('aiOperation.noTextModelHint')
              : outpaintRatio
                ? t('aiOperation.outpaintHint')
                : t('aiOperation.imageModelHint')}
          </p>
          <Button
            type="button"
            variant="primary"
            className="mt-1 self-start cm-desktop-only"
            onClick={() => {
              onClose()
              openSettings()
            }}
          >
            {t('aiOperation.openSettings')}
          </Button>
          <span className="cm-mobile-only mt-1 text-[11px] leading-relaxed text-fg-subtle">
            {mobileWebText('settingsDesktopOnly')}
          </span>
        </div>
      ) : (
        <>
          <label className="flex flex-col gap-1.5 text-xs text-fg-muted">
            <span>{t('aiOperation.model')}</span>
            <Select
              value={modelKey}
              options={models.map((item) => ({
                value: item.key,
                label: `${item.providerName} · ${item.model.name}`,
                disabled: item.disabled,
                ...(item.disabled && item.reason
                  ? { hint: item.reason }
                  : item.exact === false && item.effective
                    ? { hint: t('aiOperation.approximate', { ratio: item.effective }) }
                    : {})
              }))}
              onChange={(next) => setModelKey(next)}
              disabled={busy}
            />
          </label>

          {activeApproximate?.effective ? (
            <div className="text-[11px] leading-[1.6] text-fg-subtle">
              {t('aiOperation.approximateHint', {
                ratio: outpaintRatio,
                effective: activeApproximate.effective
              })}
            </div>
          ) : null}

          <label className="flex flex-col gap-1.5 text-xs text-fg-muted">
            <span>{t('aiOperation.prompt')}</span>
            <Textarea
              className="!min-h-[132px] !rounded-md !border-border-strong !bg-surface-hover !px-2 !py-2 !text-xs leading-[1.6] focus:!border-border-selected"
              rows={7}
              value={prompt}
              onChange={(event) => {
                setPrompt(event.target.value)
                setSavedNotice(false)
              }}
              disabled={busy}
            />
          </label>

          {operationKey ? (
            <div className="flex items-center justify-between gap-2 text-[11px] text-fg-subtle">
              <span className="truncate">
                {savedPrompt
                  ? savedNotice
                    ? t('aiOperation.promptSaved')
                    : t('aiOperation.promptSavedCustom')
                  : t('aiOperation.defaultPrompt')}
              </span>
              <div className="flex shrink-0 items-center gap-1.5">
                {savedPrompt ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="none"
                    className="!h-6 !rounded-md !px-1.5 !text-[11px] !font-normal"
                    disabled={busy}
                    onClick={() => {
                      if (!operationKey) return
                      setPrompt(initialPrompt)
                      setSavedNotice(false)
                      void resetOperationPrompt(operationKey)
                    }}
                  >
                    {t('aiOperation.resetDefault')}
                  </Button>
                ) : null}
                <Button
                  type="button"
                  variant="secondary"
                  size="none"
                  className="!h-6 !rounded-md !px-2 !text-[11px] !font-normal"
                  disabled={!dirty || busy || !prompt.trim()}
                  onClick={() => {
                    if (!operationKey) return
                    void setOperationPrompt(operationKey, prompt).then(() =>
                      setSavedNotice(true)
                    )
                  }}
                >
                  {t('aiOperation.save')}
                </Button>
              </div>
            </div>
          ) : null}

          <div className="mt-3 text-[11px] leading-[1.6] text-fg-subtle">
            {wantsText
              ? t('aiOperation.suggestText')
              : outpaintRatio
                ? t('aiOperation.outpaintModelHint', { ratio: outpaintRatio })
                : t('aiOperation.suggestImage')}
            {masked
              ? t('aiOperation.maskHint')
              : ''}
          </div>
        </>
      )}

      <div className="mt-4 flex justify-end gap-2 pt-3.5">
        <Button
          type="button"
          variant="secondary"
          disabled={busy}
          onClick={onClose}
        >
          {t('aiOperation.cancel')}
        </Button>
        <Button
          type="button"
          variant="primary"
          disabled={!valid || busy}
          onClick={() => {
            if (!active || active.disabled || !prompt.trim()) return
            onConfirm(prompt.trim(), modelKey, active.model)
          }}
        >
          {busy
            ? t('aiOperation.submitting')
            : wantsText
              ? t('aiOperation.analyze')
              : t('aiOperation.generate')}
        </Button>
      </div>
    </Dialog>
  )
}
