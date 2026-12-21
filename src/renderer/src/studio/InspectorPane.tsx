import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import type { TimelineAnalysisKind } from '@shared/ipc-contract'
import type { TimeRange } from '@shared/timeline-edit'
import { formatTimecode } from '@shared/timeline-layout'
import { evaluateClipKeys } from '@shared/timeline-keyframes'
import {
  buildBeatMarkerPlan,
  buildBeatSplitPlan,
  buildRemoveSilencePlan,
  buildSplitByShotsPlan,
  type TimelinePlan
} from '@shared/timeline-tools'
import { DEFAULT_AUDIO_FX } from '@shared/audio-fx'
import { DEFAULT_FILTER, FILTER_PRESETS } from '@shared/filters'
import { SUBTITLE_PRESETS } from '@shared/subtitle-presets'
import { DEFAULT_WORD_HIGHLIGHT } from '@shared/timeline-subtitles'
import {
  DEFAULT_BACKGROUND_COLOR,
  newMarkerId,
  type AudioFxSettings,
  type ClipFilter,
  type ClipKey,
  type TimelineClip,
  type TimelineDoc
} from '@shared/timeline-schema'
import { useTimelineStore } from '../stores/timeline'
import { useShortcutLabel } from '../shortcuts/useShortcut'
import { applyTimelinePlan } from './timeline-plan-runner'
import { useUIStore } from '../stores/ui'
import {
  Button,
  IconButton,
  Input,
  Select,
  Textarea,
  NativeSelect
} from '../components/ui'
import { BezierEditor } from './BezierEditor'
import { BackgroundPicker } from './BackgroundPicker'
import { MusicBeatSyncDialog } from './MusicBeatSyncDialog'

const FILTER_PRESET_KEY = {
  none: 'inspector.filterNone',
  bright: 'inspector.filterBright',
  vivid: 'inspector.filterVivid',
  mono: 'inspector.filterMono',
  retro: 'inspector.filterRetro',
  cool: 'inspector.filterCool',
  punch: 'inspector.filterPunch',
  vignette: 'inspector.filterVignette'
} as const

const BLEND_KEY = {
  normal: 'inspector.blendNormal',
  multiply: 'inspector.blendMultiply',
  screen: 'inspector.blendScreen',
  add: 'inspector.blendAdd',
  lighten: 'inspector.blendLighten',
  darken: 'inspector.blendDarken'
} as const satisfies Record<TimelineClip['blend'], string>

type TextStyle = NonNullable<TimelineClip['text']>

const DEFAULT_TEXT: TextStyle = {
  content: '',
  fontFamily: 'Arial',
  fontSize: 64,
  color: '#ffffff',
  bold: false,
  italic: false,
  align: 'center'
}

const FIELD = 'flex items-center gap-2'
const FIELD_LABEL = 'w-16 shrink-0 text-[11px] text-fg-subtle'
const FIELD_INPUT =
  '!h-7 min-w-0 flex-1 !rounded-md !bg-surface-raised !px-2 !py-0 !text-xs'
const FIELD_SELECT =
  '!h-7 !w-auto min-w-0 !rounded-md !bg-surface-raised !px-1.5 !py-0 !text-xs'
const FIELD_ROW = 'flex items-center gap-3.5 pb-2 pt-1'
const FIELD_HINT = '-mt-0.5 mb-2 block text-[10px] text-fg-subtle'
const CHECK_ROW = 'inline-flex items-center gap-[5px] text-xs text-fg-muted'
const CHECKBOX =
  '!h-[13px] !w-[13px] !rounded-none !border-0 !bg-transparent !p-0 accent-pick-bar'
const INSPECTOR_BTN =
  'h-7 justify-start gap-1 !rounded-md !font-normal whitespace-nowrap bg-surface-raised px-2 text-xs'
const TAB_BTN = '!justify-center !font-normal'
const TAB_IDLE = '!text-fg-subtle'
const TAB_ACTIVE =
  '!bg-[var(--ctl-selected-bg)] !font-semibold !text-accent'
const KEYFRAME_INPUT =
  '!h-6 !w-[52px] shrink-0 !rounded-md !bg-surface-raised !px-1 !py-0 !text-[11px]'
const KEYFRAME_SELECT =
  '!h-6 !w-auto !max-w-[72px] !rounded-md !bg-surface-raised !px-[3px] !py-0 !text-[11px]'
const KEYFRAME_PROP_SELECT =
  '!h-7 !w-auto !rounded-md !bg-surface-raised !px-1.5 !py-0 !text-xs'
const RATIO_BTN =
  'h-[26px] min-w-0 !rounded-md bg-surface-raised px-1 text-[10.5px] !font-normal whitespace-nowrap'
const RATIO_BTN_ACTIVE = '!border-border-selected !bg-surface-hover !text-fg'
const PANE =
  'min-h-0 min-w-0 overflow-x-hidden overflow-y-auto rounded-card border border-border bg-surface [grid-area:right]'
/** 移动端工作面板内嵌模式：去掉桌面卡片边框与 grid-area，由外层工作面板负责外观 */
const EMBEDDED_PANE =
  'min-h-0 min-w-0 flex-1 overflow-x-hidden overflow-y-auto bg-surface text-fg'

function Field({ label, value }: { label: string; value: string }) {
  return (
    <label className={FIELD}>
      <span className={FIELD_LABEL}>{label}</span>
      <Input readOnly value={value} className={FIELD_INPUT} />
    </label>
  )
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <details className="mb-1.5 pb-1 last:mb-0" open>
      <summary className="flex h-[34px] cursor-pointer list-none items-center px-3 text-xs text-fg-muted [&::-webkit-details-marker]:hidden after:ml-auto after:text-[10px] after:text-fg-subtle after:content-['▾']">
        {title}
      </summary>
      <div className="flex flex-col gap-1.5 px-3 pb-2.5">{children}</div>
    </details>
  )
}

function textOf(clip: TimelineClip): TextStyle {
  return { ...DEFAULT_TEXT, ...(clip.text ?? {}) }
}

function SubtitleSection({ clip }: { clip: TimelineClip }) {
  const { t } = useTranslation('studio')
  const dispatch = useTimelineStore((state) => state.dispatch)
  const text = textOf(clip)
  const [content, setContent] = useState(text.content)
  const [fontFamily, setFontFamily] = useState(text.fontFamily)
  const [color, setColor] = useState(text.color)
  const latestRef = useRef(text)

  useEffect(() => {
    const next = textOf(clip)
    latestRef.current = next
    setContent(next.content)
    setFontFamily(next.fontFamily)
    setColor(next.color)
  }, [clip.id, clip.text?.content, clip.text?.fontFamily, clip.text?.color])

  const commit = (patch: Partial<TextStyle>, coalesceKey?: string): void => {
    const next = {
      ...latestRef.current,
      ...patch,
      content: patch.content ?? content
    }
    latestRef.current = next
    dispatch(
      {
        op: 'updateClip',
        clipId: clip.id,
        patch: {
          name: (next.content.trim() || '字幕').slice(0, 60),
          text: next
        }
      },
      coalesceKey ? { coalesceKey } : undefined
    )
  }
  const highlight = text.wordHighlight ?? DEFAULT_WORD_HIGHLIGHT
  const hasWords = Boolean(text.words && text.words.length > 0)

  return (
    <Section title={t('inspector.subtitle')}>
      <label className={FIELD}>
        <span className={FIELD_LABEL}>{t('inspector.preset')}</span>
        <NativeSelect
          className={FIELD_SELECT}
          value=""
          onChange={(event) => {
            const preset = SUBTITLE_PRESETS.find(
              (item) => item.id === event.target.value
            )
            if (preset) commit(preset.style)
          }}
        >
          <option value="">{t('inspector.selectStyle')}</option>
          {SUBTITLE_PRESETS.map((preset) => (
            <option key={preset.id} value={preset.id}>
              {preset.name}
            </option>
          ))}
        </NativeSelect>
      </label>
      <label className={FIELD}>
        <span className={FIELD_LABEL}>{t('inspector.content')}</span>
        <Textarea
          className="!min-h-[76px] resize-none !rounded-md !bg-surface-raised !px-2 !py-1.5 !text-xs leading-normal"
          rows={4}
          value={content}
          onChange={(event) => setContent(event.target.value)}
          onBlur={() => commit({ content })}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
              event.preventDefault()
              commit({ content })
            }
          }}
        />
      </label>
      <small className={FIELD_HINT}>{t('inspector.subtitleCommitHint')}</small>

      <label className={FIELD}>
        <span className={FIELD_LABEL}>{t('inspector.font')}</span>
        <Input
          className={FIELD_INPUT}
          value={fontFamily}
          onChange={(event) => setFontFamily(event.target.value)}
          onBlur={() => commit({ fontFamily })}
        />
      </label>

      <label className={FIELD}>
        <span className={FIELD_LABEL}>{t('inspector.fontSize')}</span>
        <Input
          className={FIELD_INPUT}
          type="number"
          min={8}
          max={400}
          value={text.fontSize}
          onChange={(event) =>
            commit({ fontSize: Math.max(8, Number(event.target.value) || 64) })
          }
        />
      </label>

      <label className={FIELD}>
        <span className={FIELD_LABEL}>{t('inspector.color')}</span>
        <Input
          className={FIELD_INPUT}
          type="color"
          value={color}
          onChange={(event) => {
            setColor(event.target.value)
            commit({ color: event.target.value }, `subtitle:${clip.id}:color`)
          }}
        />
      </label>

      <label className={FIELD}>
        <span className={FIELD_LABEL}>{t('inspector.align')}</span>
        <NativeSelect
          className={FIELD_SELECT}
          value={text.align}
          onChange={(event) =>
            commit({ align: event.target.value as TextStyle['align'] })
          }
        >
          <option value="left">{t('inspector.alignLeft')}</option>
          <option value="center">{t('inspector.alignCenter')}</option>
          <option value="right">{t('inspector.alignRight')}</option>
        </NativeSelect>
      </label>

      <div className={FIELD_ROW}>
        <label className={CHECK_ROW}>
          <Input
            className={CHECKBOX}
            type="checkbox"
            checked={text.bold}
            onChange={(event) => commit({ bold: event.target.checked })}
          />
          {t('inspector.bold')}
        </label>
        <label className={CHECK_ROW}>
          <Input
            className={CHECKBOX}
            type="checkbox"
            checked={text.italic}
            onChange={(event) => commit({ italic: event.target.checked })}
          />
          {t('inspector.italic')}
        </label>
        <label className={CHECK_ROW}>
          <Input
            className={CHECKBOX}
            type="checkbox"
            checked={Boolean(text.shadow)}
            onChange={(event) =>
              commit({
                shadow: event.target.checked
                  ? {
                      color: '#000000',
                      blur: 8,
                      offsetX: 0,
                      offsetY: 2
                    }
                  : undefined
              })
            }
          />
          {t('inspector.shadow')}
        </label>
      </div>

      <label className={FIELD}>
        <span className={FIELD_LABEL}>{t('inspector.stroke')}</span>
        <Input
          className={FIELD_INPUT}
          type="number"
          min={0}
          max={20}
          value={text.stroke?.width ?? 0}
          onChange={(event) =>
            commit({
              stroke: {
                color: text.stroke?.color ?? '#000000',
                width: Math.max(0, Number(event.target.value) || 0)
              }
            })
          }
        />
      </label>
      <div className="flex flex-col gap-1.5 rounded-md bg-surface-raised p-2">
        <label className={CHECK_ROW}>
          <Input
            className={CHECKBOX}
            type="checkbox"
            disabled={!hasWords}
            checked={highlight.enabled}
            onChange={(event) =>
              commit({ wordHighlight: { ...highlight, enabled: event.target.checked } })
            }
          />
          {t('inspector.wordHighlight')}
        </label>
        {!hasWords ? (
          <small className={FIELD_HINT}>{t('inspector.wordHighlightNeedAuto')}</small>
        ) : null}
        <label className={FIELD}>
          <span className={FIELD_LABEL}>{t('inspector.wordHighlightColor')}</span>
          <Input
            className={FIELD_INPUT}
            type="color"
            disabled={!hasWords}
            value={highlight.activeColor}
            onChange={(event) =>
              commit(
                { wordHighlight: { ...highlight, activeColor: event.target.value } },
                `subtitle:${clip.id}:wordColor`
              )
            }
          />
        </label>
        <label className={FIELD}>
          <span className={FIELD_LABEL}>{t('inspector.wordHighlightBg')}</span>
          <Input
            className={FIELD_INPUT}
            type="color"
            disabled={!hasWords}
            value={highlight.activeBackground ?? DEFAULT_BACKGROUND_COLOR}
            onChange={(event) =>
              commit(
                { wordHighlight: { ...highlight, activeBackground: event.target.value } },
                `subtitle:${clip.id}:wordBg`
              )
            }
          />
        </label>
        <label className={FIELD}>
          <span className={FIELD_LABEL}>{t('inspector.wordHighlightScale')}</span>
          <Input
            className={FIELD_INPUT}
            type="number"
            min={1}
            max={2}
            step={0.05}
            disabled={!hasWords}
            value={highlight.activeScale}
            onChange={(event) =>
              commit(
                {
                  wordHighlight: {
                    ...highlight,
                    activeScale: Math.min(2, Math.max(1, Number(event.target.value) || 1))
                  }
                },
                `subtitle:${clip.id}:wordScale`
              )
            }
          />
        </label>
        <label className={CHECK_ROW}>
          <Input
            className={CHECKBOX}
            type="checkbox"
            disabled={!hasWords}
            checked={highlight.bold}
            onChange={(event) =>
              commit({ wordHighlight: { ...highlight, bold: event.target.checked } })
            }
          />
          {t('inspector.wordHighlightBold')}
        </label>
      </div>
    </Section>
  )
}

const ANALYSIS_KEY = {
  shots: 'inspector.analysisShots',
  silences: 'inspector.analysisSilences',
  beats: 'inspector.analysisBeats'
} as const satisfies Record<TimelineAnalysisKind, string>

function AnalysisSection({ clip }: { clip: TimelineClip }) {
  const { t } = useTranslation('studio')
  const dispatch = useTimelineStore((state) => state.dispatch)
  const showToast = useUIStore((state) => state.showToast)
  const [running, setRunning] = useState<TimelineAnalysisKind | null>(null)
  const media = clip.media

  if (!media) return null
  const canShots = clip.kind === 'video' && media.kind === 'video'

  const run = async (kind: TimelineAnalysisKind): Promise<void> => {
    if (running) return
    setRunning(kind)
    try {
      const result = await window.api.timeline.analyze({
        kind,
        path: media.path,
        scope: media.scope,
        sourceStartMs: clip.sourceStartMs,
        durationMs: clip.durationMs,
        speed: clip.speed
      })

      const latest = useTimelineStore.getState()
      const doc = latest.doc
      if (!doc) return
      if (result.markers.length === 0) {
        showToast(
          t('inspector.analysisNoResult', { name: t(ANALYSIS_KEY[kind]) }),
          'error'
        )
        return
      }

      const room = Math.max(0, 500 - doc.markers.length)
      if (room === 0) {
        showToast(t('inspector.markerLimit'), 'error')
        return
      }

      const markers = result.markers.slice(0, room).map((marker) => ({
        id: newMarkerId(),
        atMs: Math.max(0, Math.round(clip.startMs + marker.atMs)),
        durationMs: kind === 'silences' ? marker.durationMs : undefined,
        label: marker.label,
        color: marker.color
      }))

      latest.dispatch({
        op: 'batch',
        label: t('inspector.analysisHistoryLabel', { name: t(ANALYSIS_KEY[kind]) }),
        commands: markers.map((marker) => ({ op: 'addMarker', marker }))
      })
      showToast(
        t('inspector.analysisAdded', {
          count: markers.length,
          name: t(ANALYSIS_KEY[kind])
        })
      )
    } catch (error) {
      showToast(error instanceof Error ? error.message : String(error), 'error')
    } finally {
      setRunning(null)
    }
  }

  return (
    <Section title={t('inspector.aiAnalysis')}>
      <div className={FIELD_ROW}>
        {canShots ? (
          <Button
            variant="secondary"
            size="none"
            className={INSPECTOR_BTN}
            disabled={running !== null}
            onClick={() => void run('shots')}
          >
            {running === 'shots'
              ? t('inspector.detecting')
              : t('inspector.analysisShots')}
          </Button>
        ) : null}
        <Button
          variant="secondary"
          size="none"
          className={INSPECTOR_BTN}
          disabled={running !== null}
          onClick={() => void run('silences')}
        >
          {running === 'silences'
            ? t('inspector.detecting')
            : t('inspector.analysisSilences')}
        </Button>
        <Button
          variant="secondary"
          size="none"
          className={INSPECTOR_BTN}
          disabled={running !== null}
          onClick={() => void run('beats')}
        >
          {running === 'beats'
            ? t('inspector.detecting')
            : t('inspector.analysisBeats')}
        </Button>
      </div>
      <small className={FIELD_HINT}>{t('inspector.analysisHint')}</small>
    </Section>
  )
}

const KEYFRAME_KEY = {
  position: 'inspector.propPosition',
  scale: 'inspector.propScale',
  rotation: 'inspector.propRotation',
  opacity: 'inspector.propOpacity',
  volume: 'inspector.propVolume'
} as const satisfies Record<ClipKey['property'], string>

function KeyframeSection({ clip }: { clip: TimelineClip }) {
  const { t } = useTranslation('studio')
  const playheadMs = useTimelineStore((state) => state.playheadMs)
  const dispatch = useTimelineStore((state) => state.dispatch)
  const [property, setProperty] = useState<ClipKey['property']>('scale')
  const [value, setValue] = useState(1)
  const [x, setX] = useState(0)
  const [y, setY] = useState(0)

  const current = evaluateClipKeys(clip, playheadMs)
  const at =
    clip.durationMs <= 0
      ? 0
      : Math.min(1, Math.max(0, (playheadMs - clip.startMs) / clip.durationMs))

  const selectProperty = (next: ClipKey['property']): void => {
    setProperty(next)
    if (next === 'position') {
      setX(current.position.x)
      setY(current.position.y)
    } else {
      setValue(current[next])
    }
  }

  const updateKeys = (keys: ClipKey[], coalesceKey?: string): void => {
    dispatch(
      {
        op: 'updateClip',
        clipId: clip.id,
        patch: { keys }
      },
      coalesceKey ? { coalesceKey } : undefined
    )
  }

  const addKey = (): void => {
    const key: ClipKey = {
      property,
      at,
      value: property === 'position' ? { x, y } : value,
      ease: 'linear'
    }
    const keys = clip.keys.filter(
      (item) => !(item.property === property && Math.abs(item.at - at) < 0.001)
    )
    updateKeys([...keys, key])
  }

  const patchKey = (
    index: number,
    patch: Partial<ClipKey>,
    coalesceKey?: string
  ): void => {
    updateKeys(
      clip.keys.map((key, itemIndex) =>
        itemIndex === index ? { ...key, ...patch } : key
      ),
      coalesceKey
    )
  }

  return (
    <Section title={t('inspector.keyframes')}>
      <div className={FIELD_ROW}>
        <NativeSelect
          className={KEYFRAME_PROP_SELECT}
          value={property}
          onChange={(event) =>
            selectProperty(event.target.value as ClipKey['property'])
          }
        >
          <option value="position">{t('inspector.propPosition')}</option>
          <option value="scale">{t('inspector.propScale')}</option>
          <option value="rotation">{t('inspector.propRotation')}</option>
          <option value="opacity">{t('inspector.propOpacity')}</option>
          <option value="volume">{t('inspector.propVolume')}</option>
        </NativeSelect>
        {property === 'position' ? (
          <>
            <Input
              className={KEYFRAME_INPUT}
              type="number"
              step={0.01}
              value={x}
              onChange={(event) => setX(Number(event.target.value) || 0)}
            />
            <Input
              className={KEYFRAME_INPUT}
              type="number"
              step={0.01}
              value={y}
              onChange={(event) => setY(Number(event.target.value) || 0)}
            />
          </>
        ) : (
          <Input
            className={KEYFRAME_INPUT}
            type="number"
            step={property === 'rotation' ? 1 : 0.01}
            value={value}
            onChange={(event) => setValue(Number(event.target.value) || 0)}
          />
        )}
        <Button
          variant="secondary"
          size="none"
          className={INSPECTOR_BTN}
          onClick={addKey}
        >
          {t('inspector.add')}
        </Button>
      </div>

      {clip.keys.length === 0 ? (
        <small className={FIELD_HINT}>{t('inspector.keyframeHint')}</small>
      ) : (
        <div className="flex flex-col gap-1">
          {clip.keys.map((key, index) => (
            <div
              className="flex flex-col gap-0.5"
              key={`${key.property}-${index}`}
            >
              <div className="flex items-center gap-1 text-[11px] text-fg-muted">
                <span className="w-10 shrink-0">
                  {t(KEYFRAME_KEY[key.property])}
                </span>
                <Input
                  className={KEYFRAME_INPUT}
                  type="number"
                  min={0}
                  max={100}
                  step={0.1}
                  value={Math.round(key.at * 1000) / 10}
                  title={t('inspector.keyframeTimePercent')}
                  onChange={(event) =>
                    patchKey(index, {
                      at: Math.min(
                        1,
                        Math.max(0, (Number(event.target.value) || 0) / 100)
                      )
                    })
                  }
                />
                {typeof key.value === 'object' ? (
                  <>
                    <Input
                      className={KEYFRAME_INPUT}
                      type="number"
                      step={0.01}
                      value={key.value.x}
                      onChange={(event) =>
                        patchKey(index, {
                          value: {
                            x: Number(event.target.value) || 0,
                            y: (key.value as { x: number; y: number }).y
                          }
                        })
                      }
                    />
                    <Input
                      className={KEYFRAME_INPUT}
                      type="number"
                      step={0.01}
                      value={key.value.y}
                      onChange={(event) =>
                        patchKey(index, {
                          value: {
                            x: (key.value as { x: number; y: number }).x,
                            y: Number(event.target.value) || 0
                          }
                        })
                      }
                    />
                  </>
                ) : (
                  <Input
                    className={KEYFRAME_INPUT}
                    type="number"
                    step={0.01}
                    value={key.value}
                    onChange={(event) =>
                      patchKey(index, {
                        value: Number(event.target.value) || 0
                      })
                    }
                  />
                )}
                <NativeSelect
                  className={KEYFRAME_SELECT}
                  value={key.ease}
                  onChange={(event) =>
                    patchKey(index, {
                      ease: event.target.value as ClipKey['ease'],
                      bezier:
                        event.target.value === 'bezier'
                          ? (key.bezier ?? [0.42, 0, 0.58, 1])
                          : undefined
                    })
                  }
                >
                  <option value="linear">{t('inspector.easeLinear')}</option>
                  <option value="ease-in">{t('inspector.easeIn')}</option>
                  <option value="ease-out">{t('inspector.easeOut')}</option>
                  <option value="ease-in-out">{t('inspector.easeInOut')}</option>
                  <option value="bezier">{t('inspector.easeBezier')}</option>
                </NativeSelect>
                <IconButton
                  label={t('inspector.deleteKeyframe')}
                  onClick={() =>
                    updateKeys(
                      clip.keys.filter((_, itemIndex) => itemIndex !== index)
                    )
                  }
                >
                  ×
                </IconButton>
              </div>
              {key.ease === 'bezier' ? (
                <BezierEditor
                  value={key.bezier ?? [0.42, 0, 0.58, 1]}
                  onChange={(bezier) =>
                    patchKey(
                      index,
                      { ease: 'bezier', bezier },
                      `keyframe:${clip.id}:${index}:bezier`
                    )
                  }
                />
              ) : null}
            </div>
          ))}
        </div>
      )}
    </Section>
  )
}

export function InspectorPane({
  embedded = false
}: {
  embedded?: boolean
} = {}) {
  const { t } = useTranslation('studio')
  const undoShortcut = useShortcutLabel('timeline.undo')
  const doc = useTimelineStore((state) => state.doc)
  const selectedIds = useTimelineStore((state) => state.selectedIds)
  const dispatch = useTimelineStore((state) => state.dispatch)
  const showToast = useUIStore((state) => state.showToast)
  const requestConfirm = useUIStore((state) => state.requestConfirm)
  type AutoCutAction = 'silence' | 'shots' | 'beats' | 'beat-split'
  const [runningAction, setRunningAction] = useState<AutoCutAction | null>(null)
  const [pane, setPane] = useState<'props' | 'visual' | 'audio'>('props')
  const [musicSyncOpen, setMusicSyncOpen] = useState(false)
  const clip = doc?.clips.find((item) => item.id === selectedIds[0]) ?? null

  const confirmPlan = (
    plan: TimelinePlan,
    label: string,
    clearSelection = false
  ): void => {
    if (plan.commands.length === 0) {
      showToast(plan.summary, 'error')
      return
    }
    requestConfirm({
      title: t('inspector.autoCutTitle', { name: label }),
      message: [plan.summary, ...plan.warnings].join('\n'),
      confirmLabel: t('inspector.apply'),
      onConfirm: () => {
        applyTimelinePlan(plan, {
          label: t('inspector.autoCutTitle', { name: label }),
          clearSelection
        })
        showToast(plan.summary)
      }
    })
  }

  const runRemoveSilence = async (): Promise<void> => {
    if (runningAction) return
    const state = useTimelineStore.getState()
    const currentDoc = state.doc
    if (!currentDoc) return

    const selected = currentDoc.clips.find(
      (item) =>
        state.selectedIds.includes(item.id) &&
        item.media &&
        (item.kind === 'video' || item.kind === 'audio') &&
        !item.muted
    )
    const targets = selected
      ? [selected]
      : currentDoc.clips.filter((item) => {
          const track = currentDoc.tracks.find(
            (candidate) => candidate.id === item.trackId
          )
          return (
            item.media &&
            (item.kind === 'video' || item.kind === 'audio') &&
            !item.muted &&
            track?.locked !== true
          )
        })

    if (targets.length === 0) {
      showToast(t('inspector.noAnalyzableClips'), 'error')
      return
    }

    setRunningAction('silence')
    try {
      const ranges: TimeRange[] = []
      let failed = 0

      for (const item of targets) {
        if (!item.media) continue
        try {
          const result = await window.api.timeline.analyze({
            kind: 'silences',
            path: item.media.path,
            scope: item.media.scope,
            sourceStartMs: item.sourceStartMs,
            durationMs: item.durationMs,
            speed: item.speed
          })
          for (const marker of result.markers) {
            if (!marker.durationMs) continue
            ranges.push({
              startMs: item.startMs + marker.atMs,
              endMs: item.startMs + marker.atMs + marker.durationMs
            })
          }
        } catch {
          failed += 1
        }
      }

      const plan = buildRemoveSilencePlan(currentDoc, ranges, {
        paddingMs: 120,
        minDurationMs: 400
      })
      if (failed > 0) {
        plan.warnings.push(t('inspector.clipsFailed', { count: failed }))
      }
      confirmPlan(plan, t('inspector.removeSilence'), true)
    } finally {
      setRunningAction(null)
    }
  }

  const runSplitByShots = async (): Promise<void> => {
    if (runningAction) return
    const state = useTimelineStore.getState()
    const currentDoc = state.doc
    if (!currentDoc) return

    const target = currentDoc.clips.find(
      (item) =>
        state.selectedIds.includes(item.id) &&
        item.kind === 'video' &&
        item.media &&
        !item.muted
    )
    if (!target?.media) {
      showToast(t('inspector.selectVideoFirst'), 'error')
      return
    }

    setRunningAction('shots')
    try {
      const result = await window.api.timeline.analyze({
        kind: 'shots',
        path: target.media.path,
        scope: target.media.scope,
        sourceStartMs: target.sourceStartMs,
        durationMs: target.durationMs,
        speed: target.speed
      })
      const cuts = result.markers.map((marker) => target.startMs + marker.atMs)
      const plan = buildSplitByShotsPlan(currentDoc, target.id, cuts, {
        minShotMs: 500,
        edgePaddingMs: 100
      })
      confirmPlan(plan, t('inspector.splitByShots'))
    } catch (error) {
      showToast(error instanceof Error ? error.message : String(error), 'error')
    } finally {
      setRunningAction(null)
    }
  }

  const runBeatAction = async (mode: 'markers' | 'split'): Promise<void> => {
    if (runningAction) return
    const state = useTimelineStore.getState()
    const currentDoc = state.doc
    if (!currentDoc) return

    const target = currentDoc.clips.find(
      (item) =>
        state.selectedIds.includes(item.id) &&
        item.media &&
        (item.kind === 'video' || item.kind === 'audio') &&
        !item.muted
    )
    if (!target?.media) {
      showToast(t('inspector.selectAudioOrVideo'), 'error')
      return
    }

    setRunningAction(mode === 'markers' ? 'beats' : 'beat-split')
    try {
      const result = await window.api.timeline.analyze({
        kind: 'beats',
        path: target.media.path,
        scope: target.media.scope,
        sourceStartMs: target.sourceStartMs,
        durationMs: target.durationMs,
        speed: target.speed
      })
      const beats = result.markers.map((marker) => target.startMs + marker.atMs)
      const plan =
        mode === 'markers'
          ? buildBeatMarkerPlan(currentDoc, beats)
          : buildBeatSplitPlan(currentDoc, beats, {
              trackId: target.kind === 'video' ? target.trackId : undefined
            })
      confirmPlan(
        plan,
        mode === 'markers'
          ? t('inspector.beatMarkers')
          : t('inspector.beatSplit')
      )
    } catch (error) {
      showToast(error instanceof Error ? error.message : String(error), 'error')
    } finally {
      setRunningAction(null)
    }
  }

  const detachAudio = async (): Promise<void> => {
    if (!clip?.media || clip.kind !== 'video') return
    const probe = await window.api.media
      .probe(clip.media.path)
      .catch(() => null)
    if (!probe?.hasAudio) {
      showToast(t('inspector.noAudioTrack'), 'error')
      return
    }
    dispatch({ op: 'detachAudio', clipId: clip.id })
    showToast(t('inspector.audioDetached'))
  }

  const changeSpeed = (speed: number): void => {
    if (!clip) return
    dispatch({ op: 'setClipSpeed', clipId: clip.id, speed })
  }

  const changeTransition = (
    type: 'none' | NonNullable<TimelineClip['transitionIn']>['type'],
    durationMs: number
  ): void => {
    if (!clip) return
    dispatch({
      op: 'updateClip',
      clipId: clip.id,
      patch: {
        transitionIn:
          type === 'none'
            ? undefined
            : { type, durationMs: Math.min(3000, Math.max(200, durationMs)) }
      }
    })
  }

  const changeTransform = (
    patch: Partial<NonNullable<TimelineClip['transform']>>,
    coalesceKey?: string
  ): void => {
    if (!clip) return
    dispatch(
      { op: 'setClipTransform', clipId: clip.id, transform: patch },
      coalesceKey ? { coalesceKey } : undefined
    )
  }

  const updateAudioFx = (patch: Partial<AudioFxSettings>): void => {
    if (!clip) return
    dispatch({
      op: 'updateClip',
      clipId: clip.id,
      patch: {
        audioFx: { ...(clip.audioFx ?? DEFAULT_AUDIO_FX), ...patch }
      }
    })
  }

  const changeFilter = (patch: Partial<ClipFilter>, coalesceKey?: string): void => {
    if (!clip) return
    dispatch(
      {
        op: 'updateClip',
        clipId: clip.id,
        patch: {
          filter: { ...(clip.filter ?? DEFAULT_FILTER), ...patch }
        }
      },
      coalesceKey ? { coalesceKey } : undefined
    )
  }
  const changeCrop = (
    key: 'left' | 'top' | 'right' | 'bottom',
    percent: number
  ): void => {
    if (!clip) return
    const base = clip.crop ?? { left: 0, top: 0, right: 0, bottom: 0 }
    const value = Math.min(0.95, Math.max(0, (Number.isFinite(percent) ? percent : 0) / 100))
    const next = { ...base, [key]: value }
    const total = (key === 'left' || key === 'right' ? next.left + next.right : next.top + next.bottom)
    if (total > 0.98) return
    dispatch(
      {
        op: 'updateClip',
        clipId: clip.id,
        patch: { crop: next }
      },
      { coalesceKey: `clip:${clip.id}:crop:${key}` }
    )
  }
  const updateBackground = (
    patch: Partial<TimelineDoc['background']>,
    coalesceKey?: string
  ): void => {
    if (!doc) return
    dispatch(
      {
        op: 'setTimelineBackground',
        background: { ...doc.background, ...patch }
      },
      coalesceKey ? { coalesceKey } : undefined
    )
  }

  const rootClass = embedded ? EMBEDDED_PANE : PANE

  if (!doc) {
    return <aside className={rootClass} />
  }

  return (
    <aside className={rootClass}>
      <div className="sticky top-0 z-[2] flex items-center gap-1.5 bg-surface px-2 py-1">
        <Button
          type="button"
          variant="ghost"
          size="xs"
          className={`${TAB_BTN} ${pane === 'props' ? TAB_ACTIVE : TAB_IDLE}`}
          onClick={() => setPane('props')}
        >
          {t('inspector.tabProps')}
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="xs"
          className={`${TAB_BTN} ${pane === 'visual' ? TAB_ACTIVE : TAB_IDLE}`}
          onClick={() => setPane('visual')}
        >
          {t('inspector.tabVisual')}
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="xs"
          className={`${TAB_BTN} ${pane === 'audio' ? TAB_ACTIVE : TAB_IDLE}`}
          onClick={() => setPane('audio')}
        >
          {t('inspector.tabAudio')}
        </Button>
      </div>

      {clip ? (
        <>
          {pane === 'props' ? (
            <Section title={t('inspector.sectionBasic')}>
              <Field label={t('inspector.name')} value={clip.name || '—'} />
              <Field
                label={t('inspector.start')}
                value={formatTimecode(clip.startMs)}
              />
              <Field
                label={t('inspector.duration')}
                value={formatTimecode(clip.durationMs)}
              />
              {clip.kind !== 'text' ? (
                <label className={FIELD}>
                  <span className={FIELD_LABEL}>{t('inspector.speed')}</span>
                  <Select
                    value={String(clip.speed)}
                    options={[0.25, 0.5, 1, 1.5, 2, 4].map((speed) => ({
                      value: String(speed),
                      label: `${speed}×`
                    }))}
                    onChange={(value) => changeSpeed(Number(value))}
                  />
                </label>
              ) : (
                <Field
                  label={t('inspector.speed')}
                  value={`${clip.speed.toFixed(1)}×`}
                />
              )}
            </Section>
          ) : null}

          {pane === 'visual' ? (
            <Section title={t('inspector.sectionVisual')}>
              <label className={FIELD}>
                <span className={FIELD_LABEL}>{t('inspector.scale')}</span>
                <Input
                  className={FIELD_INPUT}
                  type="number"
                  min={0.01}
                  max={20}
                  step={0.05}
                  value={clip.transform?.scale ?? 1}
                  onChange={(event) =>
                    changeTransform(
                      {
                        scale: Math.max(0.01, Number(event.target.value) || 1)
                      },
                      `clip:${clip.id}:scale`
                    )
                  }
                />
              </label>
              <label className={FIELD}>
                <span className={FIELD_LABEL}>{t('inspector.offsetX')}</span>
                <Input
                  className={FIELD_INPUT}
                  type="number"
                  min={-10}
                  max={10}
                  step={0.01}
                  value={clip.transform?.offsetX ?? 0}
                  onChange={(event) =>
                    changeTransform(
                      { offsetX: Number(event.target.value) || 0 },
                      `clip:${clip.id}:offsetX`
                    )
                  }
                />
              </label>
              <label className={FIELD}>
                <span className={FIELD_LABEL}>{t('inspector.offsetY')}</span>
                <Input
                  className={FIELD_INPUT}
                  type="number"
                  min={-10}
                  max={10}
                  step={0.01}
                  value={clip.transform?.offsetY ?? 0}
                  onChange={(event) =>
                    changeTransform(
                      { offsetY: Number(event.target.value) || 0 },
                      `clip:${clip.id}:offsetY`
                    )
                  }
                />
              </label>
              <label className={FIELD}>
                <span className={FIELD_LABEL}>{t('inspector.rotation')}</span>
                <Input
                  className={FIELD_INPUT}
                  type="number"
                  min={-360}
                  max={360}
                  step={1}
                  value={clip.transform?.rotation ?? 0}
                  onChange={(event) =>
                    changeTransform(
                      { rotation: Number(event.target.value) || 0 },
                      `clip:${clip.id}:rotation`
                    )
                  }
                />
              </label>
              <label className={FIELD}>
                <span className={FIELD_LABEL}>{t('inspector.opacity')}</span>
                <Input
                  className={FIELD_INPUT}
                  type="number"
                  min={0}
                  max={100}
                  step={1}
                  value={Math.round(clip.opacity * 100)}
                  onChange={(event) =>
                    dispatch({
                      op: 'updateClip',
                      clipId: clip.id,
                      patch: {
                        opacity: Math.min(
                          1,
                          Math.max(0, (Number(event.target.value) || 0) / 100)
                        )
                      }
                    })
                  }
                />
              </label>
              <label className={FIELD}>
                <span className={FIELD_LABEL}>{t('inspector.blend')}</span>
                <Select
                  value={clip.blend}
                  options={(
                    Object.keys(BLEND_KEY) as Array<keyof typeof BLEND_KEY>
                  ).map((value) => ({
                    value,
                    label: t(BLEND_KEY[value])
                  }))}
                  onChange={(value) =>
                    dispatch({
                      op: 'updateClip',
                      clipId: clip.id,
                      patch: { blend: value as TimelineClip['blend'] }
                    })
                  }
                />
              </label>
              {clip.kind === 'video' || clip.kind === 'image' ? (
                <Button
                  variant="secondary"
                  size="none"
                  className={INSPECTOR_BTN}
                  title={t('inspector.pipPresetHint')}
                  onClick={() =>
                    changeTransform({
                      scale: 0.35,
                      offsetX: 0.28,
                      offsetY: 0.28,
                      rotation: 0
                    })
                  }
                >
                  {t('inspector.pipPreset')}
                </Button>
              ) : null}
            </Section>
          ) : null}

          {pane === 'visual' &&
          (clip.kind === 'video' || clip.kind === 'image') ? (
            <Section title={t('inspector.sectionFilter')}>
              <label className={FIELD}>
                <span className={FIELD_LABEL}>{t('inspector.preset')}</span>
                <Select
                  value=""
                  options={[
                    { value: '', label: t('inspector.selectFilter') },
                    ...FILTER_PRESETS.map((preset) => ({
                      value: preset.id,
                      label: t(
                        FILTER_PRESET_KEY[preset.id as keyof typeof FILTER_PRESET_KEY] ??
                          'inspector.filterNone'
                      )
                    }))
                  ]}
                  onChange={(value) => {
                    const preset = FILTER_PRESETS.find(
                      (item) => item.id === value
                    )
                    if (!preset) return
                    dispatch({
                      op: 'updateClip',
                      clipId: clip.id,
                      patch: { filter: { ...preset.value } }
                    })
                  }}
                />
              </label>
              <label className={FIELD}>
                <span className={FIELD_LABEL}>{t('inspector.brightness')}</span>
                <Input
                  className={FIELD_INPUT}
                  type="range"
                  min={0.5}
                  max={1.5}
                  step={0.01}
                  value={clip.filter?.brightness ?? 1}
                  onChange={(event) =>
                    changeFilter(
                      { brightness: Number(event.target.value) },
                      `clip:${clip.id}:filter:brightness`
                    )
                  }
                />
              </label>
              <label className={FIELD}>
                <span className={FIELD_LABEL}>{t('inspector.contrast')}</span>
                <Input
                  className={FIELD_INPUT}
                  type="range"
                  min={0.5}
                  max={1.8}
                  step={0.01}
                  value={clip.filter?.contrast ?? 1}
                  onChange={(event) =>
                    changeFilter(
                      { contrast: Number(event.target.value) },
                      `clip:${clip.id}:filter:contrast`
                    )
                  }
                />
              </label>
              <label className={FIELD}>
                <span className={FIELD_LABEL}>{t('inspector.saturation')}</span>
                <Input
                  className={FIELD_INPUT}
                  type="range"
                  min={0}
                  max={2}
                  step={0.01}
                  value={clip.filter?.saturation ?? 1}
                  onChange={(event) =>
                    changeFilter(
                      { saturation: Number(event.target.value) },
                      `clip:${clip.id}:filter:saturation`
                    )
                  }
                />
              </label>
              <label className={FIELD}>
                <span className={FIELD_LABEL}>{t('inspector.blur')}</span>
                <Input
                  className={FIELD_INPUT}
                  type="range"
                  min={0}
                  max={12}
                  step={0.5}
                  value={clip.filter?.blur ?? 0}
                  onChange={(event) =>
                    changeFilter(
                      { blur: Number(event.target.value) },
                      `clip:${clip.id}:filter:blur`
                    )
                  }
                />
              </label>
              <label className={FIELD}>
                <span className={FIELD_LABEL}>{t('inspector.vignette')}</span>
                <Input
                  className={FIELD_INPUT}
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={clip.filter?.vignette ?? 0}
                  onChange={(event) =>
                    changeFilter(
                      { vignette: Number(event.target.value) },
                      `clip:${clip.id}:filter:vignette`
                    )
                  }
                />
              </label>
              <label className={CHECK_ROW}>
                <Input
                  className={CHECKBOX}
                  type="checkbox"
                  checked={(clip.filter?.grayscale ?? 0) > 0}
                  onChange={(event) =>
                    changeFilter({ grayscale: event.target.checked ? 1 : 0 })
                  }
                />
                {t('inspector.grayscale')}
              </label>
              <label className={CHECK_ROW}>
                <Input
                  className={CHECKBOX}
                  type="checkbox"
                  checked={(clip.filter?.sepia ?? 0) > 0}
                  onChange={(event) =>
                    changeFilter({ sepia: event.target.checked ? 0.55 : 0 })
                  }
                />
                {t('inspector.sepia')}
              </label>
            </Section>
          ) : null}

          {pane === 'visual' &&
          (clip.kind === 'video' || clip.kind === 'image') ? (
            <Section title={t('inspector.sectionCrop')}>
              {(
                [
                  ['left', 'inspector.cropLeft'],
                  ['top', 'inspector.cropTop'],
                  ['right', 'inspector.cropRight'],
                  ['bottom', 'inspector.cropBottom']
                ] as const
              ).map(([key, labelKey]) => (
                <label className={FIELD} key={key}>
                  <span className={FIELD_LABEL}>{t(labelKey)}</span>
                  <Input
                    className={FIELD_INPUT}
                    type="number"
                    min={0}
                    max={90}
                    step={1}
                    value={Math.round((clip.crop?.[key] ?? 0) * 100)}
                    onChange={(event) =>
                      changeCrop(key, Number(event.target.value) || 0)
                    }
                  />
                </label>
              ))}
            </Section>
          ) : null}

          {pane === 'visual' &&
          (clip.kind === 'video' || clip.kind === 'image') ? (
            <Section title={t('inspector.sectionTransition')}>
              <label className={FIELD}>
                <span className={FIELD_LABEL}>{t('inspector.transitionType')}</span>
                <Select
                  value={clip.transitionIn?.type ?? 'none'}
                  options={[
                    { value: 'none', label: t('inspector.transitionNone') },
                    { value: 'fade', label: t('inspector.transitionFade') },
                    {
                      value: 'dip-black',
                      label: t('inspector.transitionDipBlack')
                    },
                    {
                      value: 'wipe-left',
                      label: t('inspector.transitionWipeLeft')
                    },
                    {
                      value: 'wipe-right',
                      label: t('inspector.transitionWipeRight')
                    },
                    {
                      value: 'slide-left',
                      label: t('inspector.transitionSlideLeft')
                    },
                    {
                      value: 'slide-right',
                      label: t('inspector.transitionSlideRight')
                    },
                    { value: 'zoom-in', label: t('inspector.transitionZoomIn') }
                  ]}
                  onChange={(value) =>
                    changeTransition(
                      value as
                        | 'none'
                        | NonNullable<TimelineClip['transitionIn']>['type'],
                      clip.transitionIn?.durationMs ?? 500
                    )
                  }
                />
              </label>
              <label className={FIELD}>
                <span className={FIELD_LABEL}>{t('inspector.duration')}</span>
                <Input
                  className={FIELD_INPUT}
                  type="number"
                  min={200}
                  max={3000}
                  step={100}
                  disabled={!clip.transitionIn}
                  value={clip.transitionIn?.durationMs ?? 500}
                  onChange={(event) =>
                    changeTransition(
                      clip.transitionIn?.type ?? 'none',
                      Number(event.target.value) || 500
                    )
                  }
                />
              </label>
            </Section>
          ) : null}

          {pane === 'audio' ? (
            <Section title={t('inspector.sectionAudio')}>
              <label className={FIELD}>
                <span className={FIELD_LABEL}>{t('inspector.volume')}</span>
                <Input
                  className={FIELD_INPUT}
                  type="number"
                  min={0}
                  max={400}
                  step={5}
                  value={Math.round(clip.volume * 100)}
                  onChange={(event) =>
                    dispatch(
                      {
                        op: 'updateClip',
                        clipId: clip.id,
                        patch: {
                          volume: Math.min(
                            4,
                            Math.max(0, (Number(event.target.value) || 0) / 100)
                          )
                        }
                      },
                      { coalesceKey: `clip:${clip.id}:volume` }
                    )
                  }
                />
              </label>
              <label className={FIELD}>
                <span className={FIELD_LABEL}>{t('inspector.fadeIn')}</span>
                <Input
                  className={FIELD_INPUT}
                  type="number"
                  min={0}
                  max={30000}
                  step={50}
                  value={clip.fadeInMs}
                  onChange={(event) =>
                    dispatch(
                      {
                        op: 'updateClip',
                        clipId: clip.id,
                        patch: { fadeInMs: Math.max(0, Number(event.target.value) || 0) }
                      },
                      { coalesceKey: `clip:${clip.id}:fadeIn` }
                    )
                  }
                />
              </label>
              <label className={FIELD}>
                <span className={FIELD_LABEL}>{t('inspector.fadeOut')}</span>
                <Input
                  className={FIELD_INPUT}
                  type="number"
                  min={0}
                  max={30000}
                  step={50}
                  value={clip.fadeOutMs}
                  onChange={(event) =>
                    dispatch(
                      {
                        op: 'updateClip',
                        clipId: clip.id,
                        patch: { fadeOutMs: Math.max(0, Number(event.target.value) || 0) }
                      },
                      { coalesceKey: `clip:${clip.id}:fadeOut` }
                    )
                  }
                />
              </label>
              {clip.kind !== 'text' ? (
                <label className={CHECK_ROW}>
                  <Input
                    className={CHECKBOX}
                    type="checkbox"
                    checked={clip.muted}
                    onChange={(event) =>
                      dispatch({
                        op: 'updateClip',
                        clipId: clip.id,
                        patch: { muted: event.target.checked }
                      })
                    }
                  />
                  {t('inspector.mutedClip')}
                </label>
              ) : null}
              {clip.kind !== 'text' ? (
                <label className={CHECK_ROW}>
                  <Input
                    className={CHECKBOX}
                    type="checkbox"
                    checked={clip.preservePitch}
                    onChange={(event) =>
                      dispatch({
                        op: 'updateClip',
                        clipId: clip.id,
                        patch: { preservePitch: event.target.checked }
                      })
                    }
                  />
                  {t('inspector.preservePitch')}
                </label>
              ) : null}
              {clip.kind !== 'text' ? (
                <>
                  <label className={CHECK_ROW}>
                    <Input
                      className={CHECKBOX}
                      type="checkbox"
                      checked={clip.audioFx?.denoise ?? false}
                      onChange={(event) =>
                        updateAudioFx({ denoise: event.target.checked })
                      }
                    />
                    {t('inspector.denoise')}
                  </label>
                  <label className={CHECK_ROW}>
                    <Input
                      className={CHECKBOX}
                      type="checkbox"
                      checked={clip.audioFx?.enhanceVoice ?? false}
                      onChange={(event) =>
                        updateAudioFx({ enhanceVoice: event.target.checked })
                      }
                    />
                    {t('inspector.enhanceVoice')}
                  </label>
                  <label className={CHECK_ROW}>
                    <Input
                      className={CHECKBOX}
                      type="checkbox"
                      checked={clip.audioFx?.loudness ?? false}
                      onChange={(event) =>
                        updateAudioFx({ loudness: event.target.checked })
                      }
                    />
                    {t('inspector.loudness')}
                  </label>
                  <label className={FIELD}>
                    <span className={FIELD_LABEL}>{t('inspector.voiceEffect')}</span>
                    <Select
                      value={clip.audioFx?.voiceEffect ?? 'none'}
                      options={[
                        { value: 'none', label: t('inspector.voiceNone') },
                        { value: 'chipmunk', label: t('inspector.voiceChipmunk') },
                        { value: 'robot', label: t('inspector.voiceRobot') },
                        {
                          value: 'telephone',
                          label: t('inspector.voiceTelephone')
                        }
                      ]}
                      onChange={(value) =>
                        updateAudioFx({
                          voiceEffect: value as AudioFxSettings['voiceEffect']
                        })
                      }
                    />
                  </label>
                  <small className={FIELD_HINT}>{t('inspector.audioFxHint')}</small>
                </>
              ) : null}
              {clip.kind === 'audio' && clip.media ? (
                <Button
                  variant="secondary"
                  size="none"
                  className={INSPECTOR_BTN}
                  onClick={() => setMusicSyncOpen(true)}
                >
                  {t('musicSync.open')}
                </Button>
              ) : null}
              {clip.kind === 'video' && clip.media ? (
                <Button
                  variant="secondary"
                  size="none"
                  className={INSPECTOR_BTN}
                  onClick={() => void detachAudio()}
                >
                  {t('inspector.detachAudio')}
                </Button>
              ) : null}
            </Section>
          ) : null}

          {pane === 'props' && clip.kind !== 'text' ? (
            <AnalysisSection clip={clip} />
          ) : null}

          {pane === 'audio' &&
          (clip.kind === 'video' || clip.kind === 'audio') &&
          clip.media ? (
            <Section title={t('inspector.sectionAutoCut')}>
              <Button
                variant="secondary"
                size="none"
                className={INSPECTOR_BTN}
                disabled={runningAction !== null}
                onClick={() => void runRemoveSilence()}
              >
                {runningAction === 'silence'
                  ? t('inspector.detecting')
                  : t('inspector.removeSilenceAction')}
              </Button>
              {clip.kind === 'video' ? (
                <Button
                  variant="secondary"
                  size="none"
                  className={INSPECTOR_BTN}
                  disabled={runningAction !== null}
                  onClick={() => void runSplitByShots()}
                >
                  {runningAction === 'shots'
                    ? t('inspector.detecting')
                    : t('inspector.splitByShots')}
                </Button>
              ) : null}
              <Button
                variant="secondary"
                size="none"
                className={INSPECTOR_BTN}
                disabled={runningAction !== null}
                onClick={() => void runBeatAction('markers')}
              >
                {runningAction === 'beats'
                  ? t('inspector.detecting')
                  : t('inspector.beatMarkers')}
              </Button>
              <Button
                variant="secondary"
                size="none"
                className={INSPECTOR_BTN}
                disabled={runningAction !== null}
                onClick={() => void runBeatAction('split')}
              >
                {runningAction === 'beat-split'
                  ? t('inspector.detecting')
                  : t('inspector.beatSplit')}
              </Button>
              <small className={FIELD_HINT}>
                {t('inspector.autoCutHint', { key: undoShortcut })}
              </small>
            </Section>
          ) : null}

          {pane === 'visual' && clip.kind !== 'text' ? (
            <KeyframeSection clip={clip} />
          ) : null}

          {pane === 'props' ? (
            clip.kind === 'text' ? (
              <SubtitleSection clip={clip} />
            ) : (
              <Section title={t('inspector.sectionText')}>
                <Field
                  label={t('inspector.content')}
                  value={clip.text?.content ?? '—'}
                />
                <Field
                  label={t('inspector.fontSize')}
                  value={`${clip.text?.fontSize ?? 64} px`}
                />
                <Field
                  label={t('inspector.color')}
                  value={clip.text?.color ?? '—'}
                />
              </Section>
            )
          ) : null}
        </>
      ) : (
        <Section title={t('inspector.sectionTimeline')}>
          <Field label={t('inspector.name')} value={doc.name} />
          <div className={FIELD}>
            <span className={FIELD_LABEL}>{t('inspector.aspect')}</span>
            <div className="grid flex-1 grid-cols-3 gap-1">
              {[
                { label: '9:16', width: 1080, height: 1920 },
                { label: '16:9', width: 1920, height: 1080 },
                { label: '21:9', width: 2560, height: 1080 },
                { label: '3:4', width: 1080, height: 1440 },
                { label: '4:3', width: 1440, height: 1080 },
                { label: '1:1', width: 1080, height: 1080 }
              ].map((item) => (
                <Button
                  key={item.label}
                  type="button"
                  variant="secondary"
                  size="none"
                  className={`${RATIO_BTN} ${
                    doc.video.width === item.width &&
                    doc.video.height === item.height
                      ? RATIO_BTN_ACTIVE
                      : ''
                  }`}
                  onClick={() =>
                    dispatch({
                      op: 'setTimelineVideo',
                      video: {
                        ...doc.video,
                        width: item.width,
                        height: item.height
                      }
                    })
                  }
                >
                  {item.label}
                </Button>
              ))}
            </div>
          </div>
          <Field
            label={t('inspector.resolution')}
            value={`${doc.video.width} × ${doc.video.height}`}
          />
          <Field
            label={t('inspector.fps')}
            value={`${doc.video.fps} fps`}
          />
          <Field
            label={t('inspector.clips')}
            value={t('inspector.clipsValue', { count: doc.clips.length })}
          />
          <Field
            label={t('inspector.tracks')}
            value={t('inspector.tracksValue', { count: doc.tracks.length })}
          />
          <Field
            label={t('inspector.markers')}
            value={t('inspector.markersValue', { count: doc.markers.length })}
          />
          <label className={FIELD}>
            <span className={FIELD_LABEL}>{t('inspector.background')}</span>
            <Select
              value={doc.background.type}
              options={[
                { value: 'none', label: t('inspector.backgroundNone') },
                { value: 'color', label: t('inspector.backgroundColor') },
                { value: 'image', label: t('inspector.backgroundImage') }
              ]}
              onChange={(value) =>
                updateBackground({
                  type: value as TimelineDoc['background']['type']
                })
              }
            />
          </label>
          {doc.background.type === 'color' ? (
            <label className={FIELD}>
              <span className={FIELD_LABEL}>{t('inspector.backgroundColor')}</span>
              <Input
                className={FIELD_INPUT}
                type="color"
                value={doc.background.color ?? DEFAULT_BACKGROUND_COLOR}
                onChange={(event) =>
                  updateBackground(
                    { color: event.target.value },
                    'timeline:background:color'
                  )
                }
              />
            </label>
          ) : null}
          {doc.background.type === 'image' ? (
            <BackgroundPicker
              background={doc.background}
              onChange={(patch) => updateBackground(patch)}
            />
          ) : null}
          <Button
            variant="secondary"
            size="none"
            className={INSPECTOR_BTN}
            disabled={runningAction !== null}
            onClick={() => void runRemoveSilence()}
          >
            {runningAction === 'silence'
              ? t('inspector.detecting')
              : t('inspector.removeSilenceWhole')}
          </Button>
          {doc.markers.length > 0 ? (
            <Button
              variant="secondary"
              size="none"
              className={INSPECTOR_BTN}
              onClick={() =>
                dispatch({
                  op: 'batch',
                  label: t('inspector.clearMarkers'),
                  commands: doc.markers.map((marker) => ({
                    op: 'removeMarker',
                    markerId: marker.id
                  }))
                })
              }
            >
              {t('inspector.clearMarkers')}
            </Button>
          ) : null}
        </Section>
      )}
      <MusicBeatSyncDialog
        open={musicSyncOpen}
        onClose={() => setMusicSyncOpen(false)}
      />
    </aside>
  )
}
