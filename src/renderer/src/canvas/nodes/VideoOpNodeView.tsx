import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Handle, Position, type NodeProps } from '@xyflow/react'
import type { OutputRef } from '@shared/canvas-schema'
import {
  modelInputs,
  modelModeIds,
  modelSupportsOperation,
  type ModelDef
} from '@shared/provider-schema'
import {
  VIDEO_OPERATIONS,
  type VideoOperationId
} from '@shared/operation-schema'
import { Icon, type IconName } from '../../components/Icon'
import { assetUrl } from '../../lib/asset-url'
import { VideoPreview } from './VideoPreview'
import {
  absolutePosition,
  nodeSize,
  useCanvasStore,
  type CanvasNode,
  type VideoOpNode
} from '../../stores/canvas'
import { useGenerationStore } from '../../stores/generation'
import { useSettingsStore } from '../../stores/settings'
import { useUIStore } from '../../stores/ui'
import { Button, Input, Select, Textarea } from '../../components/ui'

const OPERATION_ICON: Record<VideoOperationId, IconName> = {
  'shot-retake': 'history',
  extend: 'arrow-up',
  'subject-remove': 'target',
  'subject-modify': 'edit',
  'subject-replace': 'cursor'
}



const BADGE_TONE: Record<string, string> = {
  done: 'bg-[color-mix(in_srgb,var(--link)_14%,transparent)] text-link',
  error: 'bg-[color-mix(in_srgb,var(--danger)_14%,transparent)] text-danger'
}
const FIELD_CLASS =
  'grid grid-cols-[52px_1fr_64px] items-center gap-2 text-[11.5px] text-fg-subtle'

const RANGE_CLASS = 'w-full accent-link !h-6 !border-0 !bg-transparent !px-0'

const NUMBER_CLASS =
  'w-full !h-[26px] !rounded-md !bg-surface-hover !px-1.5 !text-[11px]'

const TAB_BASE = '!h-6 !rounded-md !px-2 !text-[11px] !font-normal'

const tabClass = (active: boolean): string =>
  `${TAB_BASE} ${
    active
      ? '!bg-[color-mix(in_srgb,var(--link)_14%,transparent)] !text-fg'
      : '!bg-surface-hover !text-fg-subtle'
  }`

function operationDef(operation: VideoOperationId) {
  return VIDEO_OPERATIONS.find((item) => item.id === operation)
}

function defaultParams(model: ModelDef): Record<string, unknown> {
  const values: Record<string, unknown> = {}
  for (const param of model.params) {
    if (param.defaultValue !== undefined) values[param.key] = param.defaultValue
  }
  return values
}

function sourceOutputOf(node: CanvasNode | undefined): OutputRef | undefined {
  if (!node) return undefined
  if (node.type !== 'cine' && node.type !== 'film') return undefined
  const outputs = node.data.outputs ?? []
  return (
    outputs.find((item) => item.id === node.data.selectedOutputId) ?? outputs[0]
  )
}

export function VideoOpNodeView({
  id,
  data,
  selected
}: NodeProps<VideoOpNode>) {
  const { t } = useTranslation('canvas-video-op')
  const nodes = useCanvasStore((state) => state.nodes)
  const patchVideoOpNode = useCanvasStore((state) => state.patchVideoOpNode)
  const addNode = useCanvasStore((state) => state.addNode)
  const onConnect = useCanvasStore((state) => state.onConnect)
  const patchNodeData = useCanvasStore((state) => state.patchNodeData)
  const providers = useSettingsStore((state) => state.providers)
  const runGeneration = useGenerationStore((state) => state.run)
  const showToast = useUIStore((state) => state.showToast)

  const node = nodes.find((item) => item.id === id) as VideoOpNode | undefined
  const source = nodes.find((item) => item.id === data.sourceNodeId)
  const sourceOutput = sourceOutputOf(source)
  const resultNode = data.resultNodeId
    ? nodes.find((item) => item.id === data.resultNodeId)
    : undefined
  const resultStatus =
    resultNode?.type === 'cine' ? resultNode.data.status : data.status

  const [duration, setDuration] = useState(sourceOutput?.duration ?? 0)
  const [start, setStart] = useState(data.range?.start ?? 0)
  const [end, setEnd] = useState(data.range?.end ?? sourceOutput?.duration ?? 0)
  const [direction, setDirection] = useState<'forward' | 'backward'>(
    data.direction ?? 'forward'
  )
  const [extendDuration, setExtendDuration] = useState(data.duration ?? 5)
  const [modelKey, setModelKey] = useState<string | null>(data.modelKey ?? null)
  const [prompt, setPrompt] = useState(data.prompt ?? '')
  const [thumbs, setThumbs] = useState<Array<{ at: number; url: string }>>([])

  useEffect(() => {
    setStart(data.range?.start ?? 0)
    setEnd(data.range?.end ?? sourceOutput?.duration ?? 0)
    setDirection(data.direction ?? 'forward')
    setExtendDuration(data.duration ?? 5)
    setModelKey(data.modelKey ?? null)
    setPrompt(data.prompt ?? '')
  }, [id])

  useEffect(() => {
    if (!sourceOutput) return
    let cancelled = false

    const load = async (): Promise<void> => {
      if (sourceOutput.duration && sourceOutput.duration > 0) {
        setDuration(sourceOutput.duration)
        setEnd((current) =>
          current > 0 ? current : (sourceOutput.duration ?? 0)
        )
        return
      }
      try {
        const info = await window.api.media.probe(sourceOutput.path)
        if (cancelled) return
        if (info.duration) {
          setDuration(info.duration)
          setEnd((current) => (current > 0 ? current : (info.duration ?? 0)))
        }
      } catch {
        // 保留 0，使用视频元数据兜底
      }
    }

    void load()
    return () => {
      cancelled = true
    }
  }, [sourceOutput?.id, sourceOutput?.path])

  useEffect(() => {
    if (!sourceOutput || duration <= 0) return
    let cancelled = false
    const count = 10
    setThumbs([])

    void Promise.all(
      Array.from({ length: count }, (_, index) => {
        const at = (duration * (index + 0.5)) / count
        return window.api.media
          .thumbnail(sourceOutput.path, at, 'video')
          .then((url) => (url ? { at, url } : null))
          .catch(() => null)
      })
    ).then((items) => {
      if (cancelled) return
      setThumbs(
        items.filter((item): item is { at: number; url: string } =>
          Boolean(item)
        )
      )
    })

    return () => {
      cancelled = true
    }
  }, [sourceOutput?.id, sourceOutput?.path, duration])

  const videoModels = useMemo(
    () =>
      providers.flatMap((provider) =>
        provider.models
          .filter((model) => model.capability.startsWith('video'))
          .map((model) => ({
            key: `${provider.id}/${model.id}`,
            providerName: provider.name,
            model
          }))
      ),
    [providers]
  )

  const operationModeId =
    data.operation === 'extend' ? 'video-extend' : 'video-edit'

  const availability = (model: ModelDef): string | null => {
    const declaredMode = modelModeIds(model).includes(operationModeId)
    const declaredOperation = modelSupportsOperation(model, data.operation)
    if (!declaredMode && !declaredOperation) {
      return data.operation === 'extend'
        ? t('videoOp.noExtendMode')
        : t('videoOp.noEditMode')
    }
    if (!modelInputs(model).includes('video')) return t('videoOp.noVideoInput')
    if (!declaredMode) return null
    if (!declaredOperation) {
      return t('videoOp.unsupported', {
        label: operationDef(data.operation)?.label ?? data.operation
      })
    }
    return null
  }

  const active =
    videoModels.find((item) => item.key === modelKey)?.model ?? null

  useEffect(() => {
    if (!data.expanded) return
    const first = videoModels.find((item) => availability(item.model) === null)
    setModelKey((current) => {
      if (current) {
        const existing = videoModels.find((item) => item.key === current)
        if (existing && availability(existing.model) === null) return current
      }
      return first?.key ?? null
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data.expanded, data.operation, providers])

  if (!node) return null

  const label = operationDef(data.operation)?.label ?? data.operation
  const needsRange = data.operation === 'shot-retake'
  const max = Math.max(duration, 1)
  const startValue = Math.min(Math.max(start, 0), max)
  const endValue = Math.min(Math.max(end, startValue + 0.1), max)
  const activeMissing = active ? availability(active) : t('videoOp.noModel')
  const modelOptions = videoModels.map((item) => {
    const reason = availability(item.model)
    const resolution = item.model.params.find(
      (param) => param.key === 'resolution'
    )?.defaultValue
    return {
      value: item.key,
      label: `${item.model.name}${
        typeof resolution === 'string' ? ` · ${resolution}` : ''
      }${
        availability(item.model) === null &&
        !modelModeIds(item.model).includes(operationModeId)
          ? ` · ${t('videoOp.undeclaredMode')}`
          : ''
      }`,
      disabled: Boolean(reason),
      hint: reason ?? item.providerName
    }
  })
  const durationParam = active?.params.find((param) => param.key === 'duration')

  const handleGenerate = (): void => {
    if (!sourceOutput) {
      showToast(t('videoOp.sourceNoOutput'), 'error')
      return
    }
    if (!active || activeMissing) {
      showToast(t('videoOp.noVideoModel'), 'error')
      return
    }
    if (!modelModeIds(active).includes(operationModeId)) {
      showToast(t('videoOp.modeMissing'), 'error')
      return
    }
    if (!prompt.trim()) {
      showToast(t('videoOp.describeRequired'), 'error')
      return
    }
    if (needsRange && endValue - startValue < 0.1) {
      showToast(t('videoOp.intervalTooShort'), 'error')
      return
    }
    if (
      durationParam &&
      duration > 0 &&
      ((durationParam.min !== undefined && duration < durationParam.min) ||
        (durationParam.max !== undefined && duration > durationParam.max))
    ) {
      showToast(
        t('videoOp.durationRange', {
          min: durationParam.min ?? 1,
          max: durationParam.max ?? '∞'
        }),
        'error'
      )
      return
    }

    const state = useCanvasStore.getState()
    const absolute = absolutePosition(node, state.nodes)
    const width = nodeSize(node).width
    const resultId = addNode('video', {
      x: absolute.x + width + 80,
      y: absolute.y
    })
    patchNodeData(resultId, {
      title: t('videoOp.result', { label }),
      assetOnly: true
    })
    onConnect({ source: id, target: resultId })

    patchVideoOpNode(id, {
      status: 'queued',
      resultNodeId: resultId,
      modelKey: modelKey ?? undefined,
      prompt: prompt.trim(),
      ...(needsRange ? { range: { start: startValue, end: endValue } } : {}),
      ...(data.operation === 'extend'
        ? { duration: extendDuration, direction }
        : {})
    })

    void runGeneration({
      nodeId: resultId,
      modelKey: modelKey!,
      prompt: prompt.trim(),
      params: { ...defaultParams(active), watermark: false },
      video: {
        path: sourceOutput.path,
        role: 'reference',
        ...(sourceOutput.scope ? { scope: sourceOutput.scope } : {})
      },
      videoOptions: {
        operation: data.operation,
        ...(needsRange ? { range: { start: startValue, end: endValue } } : {}),
        ...(data.operation === 'extend'
          ? { duration: extendDuration, direction }
          : {})
      },
      op: data.operation
    })

    showToast(t('videoOp.submitted', { label }))
  }

  return (
    <div
      data-cnode
      data-node-kind="video-op"
      data-selected={selected || undefined}
      className="group relative flex h-full w-full flex-col"
    >
      <div className="flex h-7 shrink-0 items-center gap-[5px] overflow-hidden pl-1 text-xs whitespace-nowrap text-fg-muted group-data-[selected]:text-fg">
        <Icon name={OPERATION_ICON[data.operation]} size={12} />
        <span>{data.title}</span>
        <span
          className={`ml-auto rounded-md bg-surface-hover px-1.5 py-px text-[10px] ${
            BADGE_TONE[resultStatus] ?? 'text-fg-subtle'
          }`}
        >
          {resultStatus
              ? t(
                  resultStatus === 'idle'
                    ? 'videoOp.statusIdle'
                    : resultStatus === 'queued'
                      ? 'videoOp.statusQueued'
                      : resultStatus === 'running'
                        ? 'videoOp.statusRunning'
                        : resultStatus === 'done'
                          ? 'videoOp.statusDone'
                          : 'videoOp.statusError'
                )
              : ''}
        </span>
      </div>

      <div
        data-node-card
        className={`relative flex min-h-0 flex-1 flex-col gap-2 overflow-hidden rounded-card border bg-surface-raised p-2.5 shadow-node transition-colors duration-[120ms] ${
          selected
            ? 'border-border-selected'
            : 'border-border group-hover:border-border-strong'
        }`}
      >
        <div className="flex flex-col gap-0.5 text-[11px] text-fg-subtle">
          <span>{source?.data.title ?? t('videoOp.sourceVideo')}</span>
          <span>
            {data.operation === 'extend'
              ? t('videoOp.extendInfo', {
              seconds: extendDuration,
              direction:
                direction === 'forward'
                  ? t('videoOp.forward')
                  : t('videoOp.backward')
            })
              : needsRange
                ? `${startValue.toFixed(1)}s – ${endValue.toFixed(1)}s`
                : `${(duration || sourceOutput?.duration || 0).toFixed(1)}s`}
          </span>
          <span>{active?.name ?? t('videoOp.noModelSelected')}</span>
        </div>

        <Button
          type="button"
          variant="ghost"
          size="none"
          className="nodrag nopan !h-[26px] self-start !rounded-md !bg-surface-hover !px-2.5 !text-[11px] !font-normal !text-fg-muted hover:!bg-surface-hover hover:!text-fg-muted"
          onClick={() => patchVideoOpNode(id, { expanded: !data.expanded })}
        >
          {data.expanded
              ? t('videoOp.collapseParams')
              : t('videoOp.expandParams')}
        </Button>

        {data.expanded ? (
          <div className="nodrag nopan flex flex-col gap-3 border-t border-border pt-1">
            {sourceOutput ? (
              <div className="relative aspect-video w-full overflow-hidden rounded-card bg-media-bg">
                <VideoPreview
                  src={assetUrl(sourceOutput.path, sourceOutput.scope)}
                  path={sourceOutput.path}
                  onDurationChange={(value) => {
                    if (value <= 0) return
                    setDuration((current) => (current > 0 ? current : value))
                    setEnd((current) => (current > 0 ? current : value))
                  }}
                />
              </div>
            ) : (
              <div className="rounded-card border border-dashed border-danger p-2.5 text-center text-[11px] text-danger">
                {t('videoOp.sourceNoVideo')}
              </div>
            )}

            {needsRange ? (
              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between gap-2 text-[11.5px] text-fg-muted">
                  <span>{t('videoOp.repaintRange')}</span>
                  <span>
                    {startValue.toFixed(1)}s – {endValue.toFixed(1)}s
                  </span>
                </div>

                <div className="flex h-14 overflow-hidden rounded-card bg-surface-hover">
                  {thumbs.map((item) => (
                    <img
                      key={item.at}
                      src={item.url}
                      alt=""
                      className="h-full min-w-0 flex-1 object-cover"
                    />
                  ))}
                  {thumbs.length === 0 ? (
                    <div className="flex w-full items-center justify-center text-[11px] text-fg-subtle">
                      {t('videoOp.loadingThumbs')}
                    </div>
                  ) : null}
                </div>

                <div className="relative h-1 rounded-[2px] bg-surface-hover">
                  <div
                    className="absolute top-0 bottom-0 rounded-[2px] bg-link"
                    style={{
                      left: `${(startValue / max) * 100}%`,
                      right: `${100 - (endValue / max) * 100}%`
                    }}
                  />
                </div>

                <label className={FIELD_CLASS}>
                  <span>{t('videoOp.start')}</span>
                  <Input
                    type="range"
                    min={0}
                    max={max}
                    step={0.1}
                    value={startValue}
                    className={RANGE_CLASS}
                    onChange={(event) =>
                      setStart(
                        Math.min(Number(event.target.value), endValue - 0.1)
                      )
                    }
                  />
                  <Input
                    type="number"
                    min={0}
                    max={max}
                    step={0.1}
                    value={startValue.toFixed(1)}
                    className={NUMBER_CLASS}
                    onChange={(event) =>
                      setStart(
                        Math.min(
                          Math.max(Number(event.target.value), 0),
                          endValue - 0.1
                        )
                      )
                    }
                  />
                </label>

                <label className={FIELD_CLASS}>
                  <span>{t('videoOp.end')}</span>
                  <Input
                    type="range"
                    min={0}
                    max={max}
                    step={0.1}
                    value={endValue}
                    className={RANGE_CLASS}
                    onChange={(event) =>
                      setEnd(
                        Math.max(Number(event.target.value), startValue + 0.1)
                      )
                    }
                  />
                  <Input
                    type="number"
                    min={0}
                    max={max}
                    step={0.1}
                    value={endValue.toFixed(1)}
                    className={NUMBER_CLASS}
                    onChange={(event) =>
                      setEnd(
                        Math.min(
                          Math.max(
                            Number(event.target.value),
                            startValue + 0.1
                          ),
                          max
                        )
                      )
                    }
                  />
                </label>
              </div>
            ) : null}

            {data.operation === 'extend' ? (
              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between gap-2 text-[11.5px] text-fg-muted">
                  <span>{t('videoOp.extendDirection')}</span>
                  <div className="flex gap-1">
                    <Button
                      type="button"
                      variant="ghost"
                      size="none"
                      className={tabClass(direction === 'forward')}
                      onClick={() => setDirection('forward')}
                    >
                      {t('videoOp.forward')}
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="none"
                      className={tabClass(direction === 'backward')}
                      onClick={() => setDirection('backward')}
                    >
                      {t('videoOp.backward')}
                    </Button>
                  </div>
                </div>

                <label className={FIELD_CLASS}>
                  <span>{t('videoOp.extendDuration')}</span>
                  <Input
                    type="range"
                    min={1}
                    max={10}
                    step={1}
                    value={extendDuration}
                    className={RANGE_CLASS}
                    onChange={(event) =>
                      setExtendDuration(Number(event.target.value))
                    }
                  />
                  <Input
                    type="number"
                    min={1}
                    max={10}
                    step={1}
                    value={extendDuration}
                    className={NUMBER_CLASS}
                    onChange={(event) =>
                      setExtendDuration(
                        Math.min(10, Math.max(1, Number(event.target.value)))
                      )
                    }
                  />
                </label>
              </div>
            ) : null}

            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2 text-[11.5px] text-fg-muted">
                <span>{t('videoOp.model')}</span>
                {activeMissing ? (
                  <span className="text-[10px] text-danger">
                    {activeMissing}
                  </span>
                ) : null}
              </div>

              {videoModels.length > 0 ? (
                <Select
                  size="sm"
                  className="!h-8 w-[220px] max-w-full !text-[11.5px]"
                  menuWidth="trigger"
                  value={modelKey ?? ''}
                  options={modelOptions}
                  onChange={setModelKey}
                  ariaLabel={t('videoOp.modelAria')}
                />
              ) : (
                <div className="p-2.5 text-center text-[11px] text-fg-subtle">
                  {t('videoOp.noVideoModels')}
                </div>
              )}
            </div>

            <label className={`${FIELD_CLASS} !grid-cols-1`}>
              <span>{t('videoOp.description')}</span>
              <Textarea
                rows={3}
                value={prompt}
                placeholder={
                  data.operation === 'extend'
                    ? t('videoOp.extendHint')
                    : t('videoOp.repaintHint')
                }
                className="!rounded-md !bg-surface-hover !p-2 !text-xs !min-h-0"
                onChange={(event) => setPrompt(event.target.value)}
              />
            </label>

            <Button
              type="button"
              variant="primary"
              size="none"
              className="nodrag nopan !h-[34px] w-full !rounded-md !text-[13px]"
              disabled={Boolean(activeMissing) || !prompt.trim()}
              onClick={handleGenerate}
            >
              {t('videoOp.generate')}
            </Button>
          </div>
        ) : null}
      </div>

      <Handle
        type="target"
        position={Position.Left}
        data-handle="left"
        title={t('videoOp.receiveSource')}
      >
        <Icon name="plus" size={12} />
      </Handle>

      <Handle
        type="source"
        position={Position.Right}
        data-handle="right"
        title={t('videoOp.generateResult')}
      />
    </div>
  )
}
