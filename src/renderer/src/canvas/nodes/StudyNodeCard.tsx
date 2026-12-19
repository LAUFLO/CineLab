import { useEffect, useMemo, useState } from 'react'
import type { CineNodeData } from '@shared/canvas-schema'
import type { FilmStudyOutputOptions } from '@shared/film-study'
import { listStudyModels, validateStudyModel } from '@shared/study-model'
import { useReactFlow } from '@xyflow/react'
import { Icon } from '../../components/Icon'
import { useCanvasStore, type CanvasNode } from '../../stores/canvas'
import { useFilmStudyStore } from '../../stores/film-study'
import { useSettingsStore } from '../../stores/settings'
import { useTranslation } from 'react-i18next'
import { useUIStore } from '../../stores/ui'
import { Button, Select, cn } from '../../components/ui'
import { motionDuration } from '../node-motion'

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

const OUTPUT_KEYS = [
  ['sheet', 'card.outputSheet'],
  ['storyboard', 'card.outputStoryboard'],
  ['insight', 'card.outputInsight'],
  ['motion', 'card.outputMotion'],
  ['scene', 'card.outputScene'],
  ['style', 'card.outputStyle'],
  ['music', 'card.outputMusic'],
  ['vocal', 'card.audioVocal'],
  ['background', 'card.audioBackground']
] as const

type OutputKey = (typeof OUTPUT_KEYS)[number][0]
type CineCanvasNode = Extract<CanvasNode, { type: 'cine' }>

function normalizeOutputs(
  value?: FilmStudyOutputOptions
): Record<OutputKey, boolean> {
  return {
    sheet: value?.sheet !== false,
    storyboard: value?.storyboard !== false,
    insight: value?.insight !== false,
    motion: value?.motion !== false,
    scene: value?.scene !== false,
    style: value?.style !== false,
    music: value?.music === true,
    vocal: value?.vocal === true,
    background: value?.background === true
  }
}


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
  const { t: tf } = useTranslation('film-study')
  const providers = useSettingsStore((state) => state.providers)
  const runAuto = useFilmStudyStore((state) => state.runAuto)
  const cancel = useFilmStudyStore((state) => state.cancel)
  const { fitView } = useReactFlow()
  const showToast = useUIStore((state) => state.showToast)
  const summary = data.studySummary
  const busy = data.status === 'queued' || data.status === 'running'
  const ready = data.status === 'done' && Boolean(data.studyId)
  const legacyStudy = ready && data.studyOutputs?.scene === undefined
  const [modelKey, setModelKey] = useState(data.studyModelKey ?? '')
  const [outputs, setOutputs] = useState(() =>
    normalizeOutputs(data.studyOutputs)
  )
  const [showCompleteness, setShowCompleteness] = useState(false)

  useEffect(() => {
    setModelKey(data.studyModelKey ?? '')
    setOutputs(normalizeOutputs(data.studyOutputs))
  }, [nodeId, data.studyModelKey, data.studyOutputs])

  const studyModels = useMemo(() => listStudyModels(providers), [providers])

  const modelCheck = useMemo(
    () => validateStudyModel(providers, modelKey),
    [providers, modelKey]
  )
  const modelIssue = modelCheck.ok
    ? undefined
    : t(
        modelCheck.reason === 'required'
          ? 'studyNode.modelRequired'
          : 'studyNode.modelUnavailable'
      )

  const modelOptions = useMemo(() => {
    const options = [
      { value: '', label: t('studyNode.autoSelect') },
      ...studyModels
    ]
    if (modelKey && !studyModels.some((option) => option.value === modelKey)) {
      options.push({
        value: modelKey,
        label: t('studyNode.modelUnavailableOption')
      })
    }
    return options
  }, [modelKey, studyModels, t])

  const focusOutput = (filter: (node: CineCanvasNode) => boolean): boolean => {
    const state = useCanvasStore.getState()
    const ids = new Set(data.studyOutputNodeIds ?? [])
    const cineNodes = state.nodes.filter(
      (node): node is CineCanvasNode => node.type === 'cine'
    )
    const matched = cineNodes.filter((node) => {
      const ref = node.data.studyRef
      const belongs = ids.has(node.id) || ref?.studyId === data.studyId
      return belongs && filter(node)
    })
    if (matched.length === 0) return false
    void fitView({ nodes: matched, padding: '20%', duration: motionDuration(300) })
    return true
  }

  const focusSheet = (): void => {
    if (!focusOutput((node) => node.data.studyRef?.kind === 'sheet')) {
      showToast(tf('parse.noSheet'), 'error')
    }
  }

  const resultActions = [
    {
      key: 'sheet',
      label: t('studyNode.resultShotList'),
      run: focusSheet
    },
    {
      key: 'storyboard',
      label: tf('card.outputStoryboard'),
      run: () => {
        if (
          !focusOutput(
            (node) =>
              node.data.studyRef?.kind === 'shot' ||
              node.data.studyRef?.kind === 'shot-text'
          )
        ) {
          showToast(tf('parse.noShotNodes'), 'error')
        }
      }
    },
    {
      key: 'insight',
      label: tf('card.outputInsight'),
      run: () => {
        if (
          !focusOutput((node) =>
            ['structure', 'emotion', 'macro'].includes(
              node.data.studyRef?.kind ?? ''
            )
          )
        ) {
          showToast(tf('parse.noInsight'), 'error')
        }
      }
    },
    {
      key: 'motion',
      label: tf('card.outputMotion'),
      run: () => {
        if (
          !focusOutput(
            (node) =>
              node.data.kind === 'video' &&
              node.data.studyRef?.kind === 'shot'
          )
        ) {
          showToast(tf('parse.noShotNodes'), 'error')
        }
      }
    },
    {
      key: 'scene',
      label: tf('card.outputScene'),
      run: () => {
        if (!focusOutput((node) => node.data.studyRef?.kind === 'scene')) {
          void useFilmStudyStore.getState().addStudyGroup(nodeId, 'scene')
        }
      }
    },
    {
      key: 'style',
      label: tf('card.outputStyle'),
      run: () => {
        if (!focusOutput((node) => node.data.studyRef?.kind === 'style')) {
          void useFilmStudyStore.getState().addStudyGroup(nodeId, 'style')
        }
      }
    },
    {
      key: 'music',
      label: tf('card.audioOriginal'),
      run: () => {
        if (
          !focusOutput(
            (node) =>
              node.data.studyRef?.kind === 'audio' &&
              node.data.studyRef.key === 'original'
          )
        ) {
          void useFilmStudyStore.getState().addStudyAudio(nodeId, 'original')
        }
      }
    },
    {
      key: 'vocal',
      label: tf('card.audioVocal'),
      run: () => {
        if (
          !focusOutput(
            (node) =>
              node.data.studyRef?.kind === 'audio' &&
              node.data.studyRef.key === 'vocal'
          )
        ) {
          void useFilmStudyStore.getState().addStudyAudio(nodeId, 'vocal')
        }
      }
    },
    {
      key: 'background',
      label: tf('card.audioBackground'),
      run: () => {
        if (
          !focusOutput(
            (node) =>
              node.data.studyRef?.kind === 'audio' &&
              node.data.studyRef.key === 'background'
          )
        ) {
          void useFilmStudyStore.getState().addStudyAudio(nodeId, 'background')
        }
      }
    }
  ]

  const toggleOutput = async (key: OutputKey): Promise<void> => {
    if ((key === 'vocal' || key === 'background') && !outputs[key]) {
      let installed = false
      try {
        const status = await window.api.components.status()
        installed =
          status.find((item) => item.kind === 'stem-model')?.state ===
          'installed'
      } catch {
        installed = false
      }
      if (!installed) {
        useUIStore.getState().showToast(tf('parse.stemComponentRequired'), 'error')
        useSettingsStore.getState().openPanel('components')
        return
      }
    }
    setOutputs((prev) => ({ ...prev, [key]: !prev[key] }))
  }

  const start = (): void => {
    if (!modelCheck.ok) {
      useUIStore
        .getState()
        .showToast(modelIssue ?? t('studyNode.modelRequired'), 'error')
      return
    }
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

    const config: FilmStudyOutputOptions = {
      sheet: outputs.sheet,
      storyboard: outputs.storyboard,
      insight: outputs.insight,
      motion: outputs.motion,
      scene: outputs.scene,
      style: outputs.style,
      music: outputs.music,
      vocal: outputs.vocal,
      background: outputs.background
    }
    store.patchNodeData(nodeId, {
      studyModelKey: modelKey || undefined,
      studyOutputs: config
    })
    void runAuto(nodeId, {
      interval: 0,
      modelKey,
      outputs: config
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
        summary.sceneCount ? t('studyNode.sceneCount', { count: summary.sceneCount }) : '',
        summary.dialogueCount
        ? t('studyNode.dialogueCount', { count: summary.dialogueCount })
        : ''
      ]
        .filter(Boolean)
        .join(' · ')
    : ''

  const completeness = summary?.completeness
  const hasCompletenessGaps = Boolean(
    completeness &&
      (completeness.missingImagePrompt.length > 0 ||
        completeness.missingWordDialogue.length > 0 ||
        completeness.lowConfidence.length > 0)
  )
  const completenessLine = hasCompletenessGaps && completeness
    ? t('studyNode.completenessLine', {
        image: completeness.missingImagePrompt.length,
        words: completeness.missingWordDialogue.length,
        low: completeness.lowConfidence.length
      })
    : ''
  const completenessDetail = hasCompletenessGaps && completeness
    ? t('studyNode.completenessDetail', {
        image:
          completeness.missingImagePrompt.map((n) => `#${n}`).join(' ') || '—',
        words:
          completeness.missingWordDialogue.map((n) => `#${n}`).join(' ') || '—',
        low: completeness.lowConfidence.map((n) => `#${n}`).join(' ') || '—'
      })
    : ''

  const currentStage = stageIndex(data.progress ?? 0)

  return (
    <div
      className="flex h-full w-full flex-col gap-1.5 overflow-y-auto rounded-card border border-border bg-surface px-3 py-2.5"
      onDoubleClick={(event) => {
        event.stopPropagation()
        if (ready) focusSheet()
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
          {completenessLine ? (
            <div>
              <Button
                type="button"
                variant="ghost"
                size="none"
                className="nodrag nopan !h-auto justify-start px-0 text-left text-[11px] text-fg-subtle"
                onClick={() => setShowCompleteness((value) => !value)}
              >
                {completenessLine}
              </Button>
              {showCompleteness && completenessDetail ? (
                <div className="whitespace-normal">{completenessDetail}</div>
              ) : null}
            </div>
          ) : null}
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
        <>
          <label className="nodrag nopan flex items-center gap-2 text-[11px] text-fg-subtle">
            <span className="w-[52px] shrink-0">{t('studyNode.analyzeModel')}</span>
            <Select
              value={modelKey}
              options={modelOptions}
              onChange={(value) => setModelKey(value)}
              className="!ml-auto !h-[26px] !w-[170px] !min-w-0 !rounded-md !px-2 !text-[11px]"
            />
          </label>
          {!ready ? (
            <div className="nodrag nopan grid grid-cols-3 gap-1">
              {OUTPUT_KEYS.map(([key, labelKey]) => (
                <Button
                  key={key}
                  type="button"
                  variant="ghost"
                  size="none"
                  className={cn(
                    CHIP_CLASS,
                    'flex items-center justify-center gap-1 !border',
                    outputs[key]
                      ? '!border-accent !bg-[color-mix(in_srgb,var(--accent)_14%,transparent)] !text-fg'
                      : '!border-border !bg-transparent !text-fg-subtle'
                  )}
                  onClick={(event) => {
                    event.stopPropagation()
                    void toggleOutput(key)
                  }}
                >
                  <span
                    className={cn(
                      'h-1.5 w-1.5 rounded-full',
                      outputs[key] ? 'bg-accent' : 'bg-border'
                    )}
                  />
                  {tf(labelKey)}
                </Button>
              ))}
            </div>
          ) : null}
        </>
      )}

      {ready ? (
        <div className="nodrag nopan grid grid-cols-3 gap-1">
          {resultActions.map((action) => (
            <Button
              key={action.key}
              type="button"
              variant="ghost"
              size="none"
              className={cn(CHIP_CLASS, CHIP_DISABLED_CLASS)}
              onClick={(event) => {
                event.stopPropagation()
                action.run()
              }}
            >
              {action.label}
            </Button>
          ))}
        </div>
      ) : null}

      {data.status === 'error' ? (
        <div
          className="line-clamp-2 text-[11px] leading-[1.45] text-danger"
          title={data.error}
        >
          {data.error ?? t('studyNode.failed')}
        </div>
      ) : null}

      {legacyStudy ? (
        <div className="text-[10px] leading-[1.4] text-fg-subtle">
          {t('studyNode.legacyHint')}
        </div>
      ) : null}

      {data.studyAnalysisError ? (
        <div
          className="line-clamp-2 text-[10px] leading-[1.4] text-warning"
          title={data.studyAnalysisError}
        >
          {t('studyNode.aiDescriptionFailed')}：{data.studyAnalysisError}
        </div>
      ) : null}

      {modelIssue ? (
        <div className="flex flex-wrap items-center justify-end gap-1 text-[10px] leading-[1.4] text-warning">
          <span>{modelIssue}</span>
          <Button
            type="button"
            variant="ghost"
            size="none"
            className="nodrag nopan cm-desktop-only h-[18px] px-1 text-[10px] text-link"
            onClick={(event) => {
              event.stopPropagation()
              useSettingsStore.getState().openPanel('models')
            }}
          >
            {t('studyNode.goConfigure')}
          </Button>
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
          <Button
            type="button"
            variant="secondary"
            size="none"
            className="nodrag nopan h-[30px] rounded-md px-[11px] text-xs"
            disabled={!modelCheck.ok}
            onClick={(event) => {
              event.stopPropagation()
              start()
            }}
          >
            {t('studyNode.restart')}
          </Button>
        ) : (
          <Button
            type="button"
            variant="primary"
            size="none"
            className="nodrag nopan h-[30px] rounded-md px-[11px] text-xs"
            disabled={!modelCheck.ok}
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
            disabled={!modelCheck.ok}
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
