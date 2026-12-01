import { useEffect, useMemo, useState } from 'react'
import type { CineNodeData } from '@shared/canvas-schema'
import { modelInputs, type ModelDef } from '@shared/provider-schema'
import { Icon } from '../../components/Icon'
import { useCanvasStore } from '../../stores/canvas'
import { useFilmStudyStore } from '../../stores/film-study'
import { useSettingsStore } from '../../stores/settings'
import { useTranslation } from 'react-i18next'
import { useUIStore } from '../../stores/ui'
import { Button, Select, cn } from '../../components/ui'

interface StudyNodeCardProps {
  nodeId: string
  data: CineNodeData
}

const CHIP_CLASS =
  'h-[22px] rounded-md bg-surface-hover px-1 text-[10.5px] !font-normal !text-fg-subtle'
const CHIP_DISABLED_CLASS = 'disabled:!opacity-40 disabled:!cursor-not-allowed'

const STAGE_KEYS = [
  'studyNode.stageShots',
  'studyNode.stagePerShot',
  'studyNode.stageEvidence',
  'studyNode.stageAggregate'
] as const



function stageIndex(progress: number): number {
  if (progress >= 85) return 3
  if (progress >= 60) return 2
  if (progress >= 25) return 1
  return 0
}

function percent(value?: number): string {
  return `${Math.round((value ?? 0) * 100)}%`
}

export function StudyNodeCard({ nodeId, data }: StudyNodeCardProps) {
  const { t } = useTranslation('canvas')
  const providers = useSettingsStore((state) => state.providers)
  const runAuto = useFilmStudyStore((state) => state.runAuto)
  const cancel = useFilmStudyStore((state) => state.cancel)
  const openSheet = useFilmStudyStore((state) => state.openSheet)
  const opening = useFilmStudyStore((state) => state.sheetLoading)
  const summary = data.studySummary
  const busy = data.status === 'queued' || data.status === 'running'
  const ready = data.status === 'done' && Boolean(data.studyId)
  const [modelKey, setModelKey] = useState(data.studyModelKey ?? '')

  useEffect(() => {
    setModelKey(data.studyModelKey ?? '')
  }, [nodeId, data.studyModelKey])

  const visionModels = useMemo(
    () =>
      providers.flatMap((provider) =>
        provider.models
          .filter(
            (model) =>
              model.capability === 'text.chat' &&
              modelInputs(model as ModelDef).includes('image')
          )
          .map((model) => ({
            value: `${provider.id}/${model.id}`,
            label: `${provider.name} · ${model.name}`
          }))
      ),
    [providers]
  )

  const modelOptions = [
    { value: '', label: t('studyNode.autoSelect') },
    ...visionModels
  ]

  const start = (): void => {
    const store = useCanvasStore.getState()
    if (!data.sourcePath) {
      const incoming = store.edges
        .filter((edge) => edge.target === nodeId)
        .map((edge) => store.nodes.find((node) => node.id === edge.source))
        .filter((node): node is NonNullable<typeof node> => Boolean(node))
      const video = incoming.find(
        (node) =>
          node.type === 'cine' &&
          node.data.outputs?.some((output) => output.kind === 'video')
      )
      const output =
        video && video.type === 'cine'
          ? video.data.outputs?.find((item) => item.kind === 'video')
          : undefined
      if (!video || video.type !== 'cine' || !output) {
        useUIStore.getState().showToast(t('studyNode.connectVideoFirst'), 'error')
        return
      }
      store.patchNodeData(nodeId, {
        sourcePath: output.path,
        sourceScope: output.scope,
        sourceName: video.data.title,
        sourceNodeId: video.id
      })
    }

    void runAuto(nodeId, {
      interval: 0,
      modelKey: modelKey || undefined,
      outputs: { storyboard: true, sheet: true }
    })
  }

  const shotCount = summary?.shotCount ?? summary?.segmentCount ?? 0
  const kindLabel = summary?.kind
    ? t(
        summary.kind === 'live'
          ? 'studyNode.kindLive'
          : summary.kind === 'ai'
            ? 'studyNode.kindAi'
            : summary.kind === '2d'
              ? 'studyNode.kind2d'
              : summary.kind === '3d'
                ? 'studyNode.kind3d'
                : summary.kind === 'motion-comic'
                  ? 'studyNode.kindMotionComic'
                  : 'studyNode.kindCommentary'
      )
    : undefined
  const duration = summary ? `${Math.round(summary.duration)}s` : undefined

  const productionLine = summary?.production
    ? [
        summary.production.live
        ? t('studyNode.livePercent', { percent: percent(summary.production.live) })
        : '',
        summary.production.ai ? `AI ${percent(summary.production.ai)}` : '',
        summary.production.cg ? `3D ${percent(summary.production.cg)}` : '',
        summary.production.code
        ? t('studyNode.codePercent', { percent: percent(summary.production.code) })
        : ''
      ]
        .filter(Boolean)
        .join(' · ')
    : ''

  const countLine = summary
    ? [
        summary.castCount ? t('studyNode.castCount', { count: summary.castCount }) : '',
        summary.sceneCount ? t('studyNode.sceneCount', { count: summary.sceneCount }) : '',
        summary.dialogueCount
        ? t('studyNode.dialogueCount', { count: summary.dialogueCount })
        : ''
      ]
        .filter(Boolean)
        .join(' · ')
    : ''

  const currentStage = stageIndex(data.progress ?? 0)

  return (
    <div
      className="flex h-full w-full flex-col gap-1.5 overflow-y-auto rounded-card border border-border bg-surface px-3 py-2.5"
      onDoubleClick={(event) => {
        event.stopPropagation()
        if (ready) void openSheet(nodeId)
      }}
    >
      <div className="flex min-w-0 items-center gap-2">
        <span className="inline-flex shrink-0 items-center gap-1 rounded-md bg-surface-hover px-1.5 py-0.5 text-[10px] text-fg-muted">
          <Icon name="film" size={12} />
          {t('studyNode.filmStudy')}
        </span>
        <span
          className="min-w-0 flex-1 truncate text-xs text-fg"
          title={data.sourceName}
        >
          {data.sourceName ?? data.sourcePath ?? t('studyNode.noVideo')}
        </span>
      </div>

      {summary ? (
        <div className="space-y-0.5 text-[11px] leading-[1.45] text-fg-subtle">
          <div className="truncate">
            {t('studyNode.shotCount', { count: shotCount })}
            {duration ? ` · ${duration}` : ''}
            {kindLabel ? ` · ${kindLabel}` : ''}
          </div>
          {productionLine ? (
            <div className="truncate">{productionLine}</div>
          ) : null}
          {countLine ? <div className="truncate">{countLine}</div> : null}
        </div>
      ) : (
        <div className="text-[11px] text-fg-subtle">
          {t('studyNode.connectVideoHint')}
        </div>
      )}

      {busy ? (
        <div className="nodrag nopan space-y-1">
          <div className="flex items-center gap-1 text-[10px]">
            {STAGE_KEYS.map((stage, index) => (
              <span
                key={stage}
                className={cn(
                  'inline-flex items-center gap-1',
                  index <= currentStage ? 'text-fg' : 'text-fg-subtle'
                )}
              >
                <i
                  className={cn(
                    'h-1.5 w-1.5 rounded-full',
                    index <= currentStage ? 'bg-link' : 'bg-surface-hover'
                  )}
                />
                {t(stage)}
              </span>
            ))}
            <span className="ml-auto tabular-nums text-fg-subtle">
              {Math.round(data.progress ?? 0)}%
            </span>
          </div>
          <div className="h-1 overflow-hidden rounded-pill bg-surface-hover">
            <div
              className="h-full rounded-[inherit] bg-link [transition:width_0.2s_ease]"
              style={{ width: `${Math.max(2, data.progress ?? 0)}%` }}
            />
          </div>
        </div>
      ) : (
        <label className="nodrag nopan flex items-center gap-2 text-[11px] text-fg-subtle">
          <span className="w-[52px] shrink-0">{t('studyNode.analyzeModel')}</span>
          <Select
            value={modelKey}
            options={modelOptions}
            onChange={(value) => setModelKey(value)}
            className="!ml-auto !h-[26px] !w-[170px] !min-w-0 !rounded-md !px-2 !text-[11px]"
          />
        </label>
      )}

      <div className="nodrag nopan grid grid-cols-4 gap-1">
        <Button
          type="button"
          variant="ghost"
          size="none"
          disabled={!ready || opening}
          className={cn(
            CHIP_CLASS,
            CHIP_DISABLED_CLASS,
            ready && '!text-fg'
          )}
          onClick={(event) => {
            event.stopPropagation()
            if (ready) void openSheet(nodeId)
          }}
        >
          {t('studyNode.resultShotList')}
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="none"
          disabled={!ready || opening}
          title={t('studyNode.shotNodeR1')}
          className={cn(CHIP_CLASS, CHIP_DISABLED_CLASS)}
          onClick={(event) => {
            event.stopPropagation()
            if (ready) void openSheet(nodeId)
          }}
        >
          {t('studyNode.shot')}
        </Button>
        {(
          [
            [t('studyNode.categoryCast'), 'cast'],
            [t('studyNode.categoryScene'), 'scene'],
            [t('studyNode.categoryStyle'), 'style'],
            [t('studyNode.categoryAudio'), 'audio']
          ] as const
        ).map(([label, kind]) => (
          <Button
            key={kind}
            type="button"
            variant="ghost"
            size="none"
            disabled={!ready}
            title={ready ? label : t('studyNode.unavailableAfterStudy')}
            className={cn(CHIP_CLASS, CHIP_DISABLED_CLASS)}
            onClick={(event) => {
              event.stopPropagation()
              void useFilmStudyStore.getState().addStudyGroup(nodeId, kind)
            }}
          >
            {label}
          </Button>
        ))}
        <Button
          type="button"
          variant="ghost"
          size="none"
          disabled={!ready}
          title={
              ready
                ? t('studyNode.remakeHint')
                : t('studyNode.unavailableAfterStudy')
            }
          className={cn(CHIP_CLASS, CHIP_DISABLED_CLASS)}
          onClick={(event) => {
            event.stopPropagation()
            void useFilmStudyStore.getState().remakeAll(nodeId)
          }}
        >
          {t('studyNode.remake')}
        </Button>
      </div>

      {data.status === 'error' ? (
        <div
          className="line-clamp-2 text-[11px] leading-[1.45] text-danger"
          title={data.error}
        >
          {data.error ?? t('studyNode.failed')}
        </div>
      ) : null}

      {data.studyAnalysisError ? (
        <div
          className="text-[10px] leading-[1.4] text-warning"
          title={data.studyAnalysisError}
        >
          {t('studyNode.aiDescriptionFailed')}
        </div>
      ) : null}

      <div className="mt-auto flex flex-wrap items-center justify-end gap-2 pt-0.5">
        {busy ? (
          <Button
            type="button"
            variant="secondary"
            size="sm"
            className="nodrag nopan"
            onClick={(event) => {
              event.stopPropagation()
              void cancel(nodeId)
            }}
          >
            {t('studyNode.cancel')}
          </Button>
        ) : ready ? (
          <>
            <Button
              type="button"
              variant="ghost"
              size="none"
              disabled={opening}
              className="nodrag nopan h-[30px] gap-[5px] rounded-md border border-border-strong bg-surface-hover px-[11px] text-xs !font-normal !text-fg enabled:hover:!border-border-selected enabled:hover:!bg-surface-raised disabled:!pointer-events-auto disabled:!cursor-not-allowed disabled:!opacity-45"
              onClick={(event) => {
                event.stopPropagation()
                void openSheet(nodeId)
              }}
            >
              <Icon name="film" size={12} />
              {opening ? t('studyNode.opening') : t('studyNode.openShotList')}
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="none"
              className="nodrag nopan h-[30px] rounded-md px-[11px] text-xs"
              onClick={(event) => {
                event.stopPropagation()
                start()
              }}
            >
              {t('studyNode.restart')}
            </Button>
          </>
        ) : (
          <Button
            type="button"
            variant="primary"
            size="none"
            className="nodrag nopan h-[30px] rounded-md px-[11px] text-xs"
            onClick={(event) => {
              event.stopPropagation()
              start()
            }}
          >
            <Icon name="play" size={12} />
            {t('studyNode.start')}
          </Button>
        )}
      </div>

      {data.status === 'error' ? (
        <div className="mt-auto flex flex-wrap items-center justify-end gap-2 pt-0.5">
          <Button
            type="button"
            variant="secondary"
            size="none"
            className="nodrag nopan h-[30px] rounded-md px-[11px] text-xs"
            onClick={(event) => {
              event.stopPropagation()
              void useCanvasStore.getState().patchNodeData(nodeId, {
                status: 'idle'
              })
              start()
            }}
          >
            {t('studyNode.retry')}
          </Button>
        </div>
      ) : null}
    </div>
  )
}
