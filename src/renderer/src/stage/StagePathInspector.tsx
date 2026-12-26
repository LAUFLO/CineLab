import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type {
  StagePath,
  StagePathTimeKey,
  StageShot,
  StageVec3
} from '@shared/stage-schema'
import { STAGE_EASINGS } from '@shared/stage-schema'
import { normalizeTimeKeys, pathColor } from '@shared/stage-paths'
import { Button, Input, NativeSelect } from '../components/ui'
import { useUIStore } from '../stores/ui'
import { useStageEmbedded } from './stageEmbedded'
import { useStageStore } from './stageStore'

const FIELD_CLASS = '!h-7 !rounded-md !text-[11px]'
const EMBEDDED_FIELD_CLASS = '!rounded-md !px-2 !text-xs'
const FIELD_GROUP_CLASS = 'mt-2 flex flex-col gap-1'
const FIELD_LABEL_CLASS = 'whitespace-nowrap text-[11px] text-fg-subtle'
const DANGER_BUTTON_CLASS =
  'mt-2.5 h-7 !rounded-md border border-[color-mix(in_srgb,var(--danger)_40%,var(--border))] bg-transparent text-[11px] !font-normal !text-danger hover:bg-[color-mix(in_srgb,var(--danger)_12%,transparent)] hover:!text-danger'
const EMBEDDED_DANGER_BUTTON_CLASS =
  'mt-2.5 !rounded-md border border-[color-mix(in_srgb,var(--danger)_40%,var(--border))] bg-transparent text-xs !font-normal !text-danger hover:bg-[color-mix(in_srgb,var(--danger)_12%,transparent)] hover:!text-danger'
const KIND_LABEL_KEYS = {
  camera: 'path.kindCamera',
  object: 'path.kindObject',
  follow: 'path.kindFollow'
} as const

function NumberField({
  label,
  value,
  onCommit,
  step = 0.1,
  suffix = ''
}: {
  label: string
  value: number
  onCommit: (value: number) => void
  step?: number
  suffix?: string
}) {
  const [draft, setDraft] = useState(String(value))
  const embedded = useStageEmbedded()
  useEffect(() => {
    setDraft(String(value))
  }, [value])
  return (
    <label className={FIELD_GROUP_CLASS}>
      <span className={FIELD_LABEL_CLASS}>
        {label}
        {suffix ? <small className="ml-1 text-fg-subtle">{suffix}</small> : null}
      </span>
      <Input
        className={embedded ? EMBEDDED_FIELD_CLASS : FIELD_CLASS}
        inputMode="decimal"
        step={step}
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={() => {
          const next = Number(draft)
          if (Number.isFinite(next)) onCommit(next)
          else setDraft(String(value))
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter') event.currentTarget.blur()
        }}
      />
    </label>
  )
}

function PathEditor({ shot, path }: { shot: StageShot; path: StagePath }) {
  const { t } = useTranslation('stage')
  const embedded = useStageEmbedded()
  const updatePath = useStageStore((state) => state.updatePath)
  const applyPathTrack = useStageStore((state) => state.applyPathTrack)
  const removePath = useStageStore((state) => state.removePath)
  const [curveDraft, setCurveDraft] = useState<StagePathTimeKey[] | null>(null)
  const [smoothDraft, setSmoothDraft] = useState(path.smooth ?? 0.5)
  const dragIndexRef = useRef<number | null>(null)

  const keys = normalizeTimeKeys(path, shot.durationMs)
  const curveKeys = curveDraft ?? keys
  const commitKeys = (next: StagePathTimeKey[]): void => {
    updatePath(shot.id, path.id, { timeKeys: next })
    setCurveDraft(null)
  }

  useEffect(() => {
    setCurveDraft(null)
  }, [path.id, path.timeKeys])

  useEffect(() => {
    setSmoothDraft(path.smooth ?? 0.5)
  }, [path.smooth])

  const addTimeKey = (): void => {
    let index = 1
    let best = 0
    for (let i = 1; i < keys.length; i += 1) {
      const gap = keys[i].at - keys[i - 1].at
      if (gap > best) {
        best = gap
        index = i
      }
    }
    const before = keys[index - 1]
    const after = keys[index]
    const next = keys.slice()
    next.splice(index, 0, {
      at: (before.at + after.at) / 2,
      timeMs: Math.round((before.timeMs + after.timeMs) / 2),
      easing: 'linear'
    })
    commitKeys(next)
  }

  const removeTimeKey = (index: number): void => {
    if (index <= 0 || index >= keys.length - 1) return
    commitKeys(keys.filter((_, keyIndex) => keyIndex !== index))
  }

  const curvePointerDown = (
    event: React.PointerEvent<HTMLDivElement>
  ): void => {
    const rect = event.currentTarget.getBoundingClientRect()
    if (rect.width === 0 || rect.height === 0) return
    const x = (event.clientX - rect.left) / rect.width
    const y = (event.clientY - rect.top) / rect.height
    let nearest = 0
    let best = Infinity
    curveKeys.forEach((key, index) => {
      const distance = Math.hypot(
        key.at - x,
        key.timeMs / shot.durationMs - y
      )
      if (distance < best) {
        best = distance
        nearest = index
      }
    })
    dragIndexRef.current = nearest
    setCurveDraft(curveKeys)
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  const curvePointerMove = (
    event: React.PointerEvent<HTMLDivElement>
  ): void => {
    const index = dragIndexRef.current
    const draft = curveDraft
    if (index === null || !draft) return
    const rect = event.currentTarget.getBoundingClientRect()
    if (rect.width === 0 || rect.height === 0) return
    const previous = index > 0 ? draft[index - 1] : null
    const following = index < draft.length - 1 ? draft[index + 1] : null
    const rawAt = (event.clientX - rect.left) / rect.width
    const rawTime = ((event.clientY - rect.top) / rect.height) * shot.durationMs
    const at = Math.min(
      following ? following.at - 0.001 : 0.999,
      Math.max(previous ? previous.at + 0.001 : 0.001, rawAt)
    )
    const timeMs = Math.round(
      Math.min(
        following ? following.timeMs - 1 : shot.durationMs,
        Math.max(previous ? previous.timeMs + 1 : 0, rawTime)
      )
    )
    const next = draft.slice()
    next[index] = { ...next[index], at, timeMs }
    setCurveDraft(next)
  }

  const curvePointerUp = (): void => {
    if (dragIndexRef.current !== null && curveDraft) {
      commitKeys(curveDraft)
    }
    dragIndexRef.current = null
  }

  const addPoint = (): void => {
    const last = path.points[path.points.length - 1]?.position
    const previous = path.points[path.points.length - 2]?.position
    if (!last) return
    const next: StageVec3 = previous
      ? [last[0] + (last[0] - previous[0]), last[1], last[2] + (last[2] - previous[2])]
      : [last[0] + 1, last[1], last[2]]
    updatePath(shot.id, path.id, {
      points: [...path.points, { position: next }]
    })
  }

  const removeLastPoint = (): void => {
    if (path.points.length <= 2) return
    updatePath(shot.id, path.id, { points: path.points.slice(0, -1) })
  }

  return (
    <div className="mt-3 flex flex-col gap-1">
      <TextField
        label={t('path.name')}
        value={path.name ?? t(KIND_LABEL_KEYS[path.kind])}
        onCommit={(name) => updatePath(shot.id, path.id, { name })}
      />

      <div className="flex items-center gap-1.5 text-[10px] text-fg-subtle">
        <span>{t('path.type')}</span>
        <span className="text-fg-muted">{t(KIND_LABEL_KEYS[path.kind])}</span>
        <span>·</span>
        <span>{t('path.points', { count: path.points.length })}</span>
        {path.objectId ? (
          <>
            <span>·</span>
            <span>{t('path.boundObject')}</span>
          </>
        ) : null}
      </div>

      <NumberField
        label={t('path.height')}
        value={path.height ?? 0}
        onCommit={(height) => updatePath(shot.id, path.id, { height })}
        suffix="m"
      />

      <label className={FIELD_GROUP_CLASS}>
        <span className={FIELD_LABEL_CLASS}>{t('path.smooth')}</span>
        <Input
          type="range"
          min={0}
          max={1}
          step={0.05}
          value={smoothDraft}
          onChange={(event) => setSmoothDraft(Number(event.target.value))}
          onPointerUp={() =>
            updatePath(shot.id, path.id, { smooth: smoothDraft })
          }
          onBlur={() => updatePath(shot.id, path.id, { smooth: smoothDraft })}
          className="h-5 accent-pick-bar"
        />
      </label>

      {path.kind === 'camera' ? (
        <>
          <label className={FIELD_GROUP_CLASS}>
            <span className={FIELD_LABEL_CLASS}>{t('path.cameraTarget')}</span>
            <NativeSelect
              className={embedded ? EMBEDDED_FIELD_CLASS : FIELD_CLASS}
              value={path.targetMode ?? 'ahead'}
              onChange={(event) =>
                updatePath(shot.id, path.id, {
                  targetMode: event.target.value as StagePath['targetMode']
                })
              }
            >
              <option value="ahead">{t('path.targetAhead')}</option>
              <option value="fixed">{t('path.targetFixed')}</option>
              <option value="follow">{t('path.targetFollow')}</option>
            </NativeSelect>
          </label>
          <NumberField
            label={t('path.lookAhead')}
            value={path.lookAhead ?? 2}
            onCommit={(lookAhead) => updatePath(shot.id, path.id, { lookAhead })}
            suffix="m"
          />
        </>
      ) : null}

      {path.kind === 'object' ? (
        <>
          <label className="mt-2 flex items-center justify-between text-[11px] text-fg-subtle">
            <span>{t('path.faceTangent')}</span>
            <Input
              type="checkbox"
              className="!h-[13px] !w-[13px] !rounded-none !border-0 !bg-transparent !p-0 accent-pick-bar"
              checked={path.faceTangent !== false}
              onChange={(event) =>
                updatePath(shot.id, path.id, {
                  faceTangent: event.target.checked
                })
              }
            />
          </label>
          <NumberField
            label={t('path.rotationOffset')}
            value={((path.rotationOffset ?? 0) * 180) / Math.PI}
            onCommit={(degrees) =>
              updatePath(shot.id, path.id, {
                rotationOffset: (degrees * Math.PI) / 180
              })
            }
            suffix="°"
          />
        </>
      ) : null}

      <div className="mt-2 flex items-center justify-between text-[11px] text-fg-subtle">
        <span>{t('path.timeKeys')}</span>
        <Button
          type="button"
          variant="ghost"
          size="xs"
          className="px-1 text-[10px] !font-normal"
          onClick={addTimeKey}
        >
          {t('path.insert')}
        </Button>
      </div>

      <div
        className="relative h-20 w-full touch-none rounded-md border border-border bg-surface"
        onPointerDown={curvePointerDown}
        onPointerMove={curvePointerMove}
        onPointerUp={curvePointerUp}
      >
        <svg
          className="pointer-events-none absolute inset-0 h-full w-full"
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
        >
          <polyline
            points={curveKeys
              .map(
                (key) =>
                  `${key.at * 100},${(key.timeMs / shot.durationMs) * 100}`
              )
              .join(' ')}
            fill="none"
            stroke={path.color ?? pathColor(path.kind)}
            strokeWidth={2}
            vectorEffect="non-scaling-stroke"
          />
          {curveKeys.map((key) => (
            <circle
              key={`${key.at}-${key.timeMs}`}
              cx={key.at * 100}
              cy={(key.timeMs / shot.durationMs) * 100}
              r={2}
              fill={path.color ?? pathColor(path.kind)}
            />
          ))}
        </svg>
      </div>

      <div className="flex flex-col gap-1">
        {keys.map((key, index) => (
          <div
            key={`${index}-${key.at}`}
            className="flex items-center gap-1 text-[10px]"
          >
            <span className="w-9 text-right text-fg-subtle">
              {Math.round(key.at * 100)}%
            </span>
            <Input
              size="sm"
              className="!flex-1 !rounded-md !px-1.5 !text-[10px]"
              inputMode="numeric"
              defaultValue={key.timeMs}
              key={`time-${path.id}-${index}-${key.timeMs}`}
              onBlur={(event) => {
                const timeMs = Number(event.currentTarget.value)
                if (!Number.isFinite(timeMs)) return
                const next = keys.slice()
                next[index] = {
                  ...next[index],
                  timeMs: Math.max(0, Math.min(shot.durationMs, timeMs))
                }
                commitKeys(next)
              }}
            />
            <NativeSelect
              className="!w-[74px] !rounded-md !px-1 !text-[10px]"
              value={key.easing ?? 'linear'}
              onChange={(event) => {
                const next = keys.slice()
                next[index] = {
                  ...next[index],
                  easing: event.target.value as StagePathTimeKey['easing']
                }
                commitKeys(next)
              }}
            >
              {STAGE_EASINGS.map((easing) => (
                <option key={easing} value={easing}>
                  {easing}
                </option>
              ))}
            </NativeSelect>
            <Button
              type="button"
              variant="ghost"
              size="xs"
              className="w-7 shrink-0 px-0 text-[10px] !font-normal"
              disabled={index === 0 || index === keys.length - 1}
              onClick={() => removeTimeKey(index)}
            >
              ×
            </Button>
          </div>
        ))}
      </div>

      <div className="mt-2 flex items-center justify-between text-[11px] text-fg-subtle">
        <span>{t('path.controlPoints')}</span>
        <div className="flex gap-1">
          <Button
            type="button"
            variant="ghost"
            size="xs"
            className="px-1 text-[10px] !font-normal"
            onClick={addPoint}
          >
            {t('path.addTail')}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="xs"
            className="px-1 text-[10px] !font-normal"
            disabled={path.points.length <= 2}
            onClick={removeLastPoint}
          >
            {t('path.removeLast')}
          </Button>
        </div>
      </div>
      <p className="text-[10px] leading-relaxed text-fg-subtle">
        {t('path.dragHint')}
      </p>
      <label className="flex items-center justify-between text-[11px] text-fg-subtle">
        <span>{t('path.closed')}</span>
        <Input
          type="checkbox"
          className="!h-[13px] !w-[13px] !rounded-none !border-0 !bg-transparent !p-0 accent-pick-bar"
          checked={path.closed === true}
          onChange={(event) =>
            updatePath(shot.id, path.id, { closed: event.target.checked })
          }
        />
      </label>

      {path.kind === 'camera' ? (
        <div className="mt-2.5 flex flex-col gap-1">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            className="w-full text-[11px] !font-normal"
            onClick={() => {
              const ok = applyPathTrack(shot.id, path.id)
              if (ok) {
                useUIStore.getState().showToast(t('path.applyTrackDone'))
              }
            }}
          >
            {t('path.applyTrack')}
          </Button>
          <p className="text-[10px] leading-relaxed text-fg-subtle">
            {t('path.applyTrackHint')}
          </p>
        </div>
      ) : null}

      <Button
        type="button"
        variant="ghost"
        size={embedded ? 'sm' : 'none'}
        className={
          embedded ? EMBEDDED_DANGER_BUTTON_CLASS : DANGER_BUTTON_CLASS
        }
        onClick={() => removePath(shot.id, path.id)}
      >
        {t('path.delete')}
      </Button>
    </div>
  )
}

function TextField({
  label,
  value,
  onCommit
}: {
  label: string
  value: string
  onCommit: (value: string) => void
}) {
  const [draft, setDraft] = useState(value)
  const embedded = useStageEmbedded()
  useEffect(() => setDraft(value), [value])
  return (
    <label className={FIELD_GROUP_CLASS}>
      <span className={FIELD_LABEL_CLASS}>{label}</span>
      <Input
        className={embedded ? EMBEDDED_FIELD_CLASS : FIELD_CLASS}
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={() => {
          const next = draft.trim()
          if (next) onCommit(next)
          else setDraft(value)
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter') event.currentTarget.blur()
        }}
      />
    </label>
  )
}

export function StagePathInspector() {
  const { t } = useTranslation('stage')
  const doc = useStageStore((state) => state.doc)
  const shotId = useStageStore((state) => state.selectedShotId)
  const selectedPathId = useStageStore((state) => state.selectedPathId)
  const selectPath = useStageStore((state) => state.selectPath)
  const setPathVisible = useStageStore((state) => state.setPathVisible)
  const applyPathTrack = useStageStore((state) => state.applyPathTrack)

  if (!doc || !shotId) return null
  const shot = doc.shots.find((item) => item.id === shotId)
  if (!shot) return null
  const paths = shot.paths ?? []
  const selected = paths.find((path) => path.id === selectedPathId)
  const cameraPath = paths.find((path) => path.kind === 'camera')
  // 未选中相机路径时也在路径列表下方直接露出「重新生成轨迹」，避免需要先点路径才看得到按钮
  const quickCameraPath =
    cameraPath && selected?.id !== cameraPath.id ? cameraPath : null

  return (
    <section className="mt-2 flex flex-col gap-1">
      <header className="flex items-center justify-between text-[10px] text-fg-subtle">
        <span>{t('path.title')}</span>
        <span>{paths.length}</span>
      </header>

      {paths.length === 0 ? (
        <p className="text-[10px] leading-relaxed text-fg-subtle">
          {t('path.empty')}
        </p>
      ) : (
        <div className="flex flex-col gap-0.5">
          {paths.map((path) => (
            <div
              key={path.id}
              className={`flex items-center gap-1.5 rounded-md px-1.5 py-1 text-[11px] ${
                path.id === selectedPathId ? 'bg-surface-hover' : ''
              }`}
            >
              <span
                className="size-2 shrink-0 rounded-full"
                style={{ background: path.color ?? pathColor(path.kind) }}
              />
              <Button
                unstyled
                className="min-w-0 flex-1 truncate text-left text-[11px] text-fg-muted hover:text-fg"
                onClick={() => selectPath(path.id)}
                title={path.name ?? t(KIND_LABEL_KEYS[path.kind])}
              >
                {path.name ?? t(KIND_LABEL_KEYS[path.kind])}
              </Button>
              <span className="shrink-0 text-[10px] text-fg-subtle">
                {t(KIND_LABEL_KEYS[path.kind])}
              </span>
              <Input
                type="checkbox"
                className="!h-[13px] !w-[13px] !rounded-none !border-0 !bg-transparent !p-0 accent-pick-bar"
                checked={path.visible !== false}
                onChange={(event) =>
                  setPathVisible(shot.id, path.id, event.target.checked)
                }
                title={t('path.toggleVisible')}
              />
            </div>
          ))}
        </div>
      )}

      {quickCameraPath ? (
        <div className="mt-1 flex flex-col gap-1 rounded-md border border-border bg-surface-hover p-2">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            className="w-full text-[11px] !font-normal"
            onClick={() => {
              const ok = applyPathTrack(shot.id, quickCameraPath.id)
              if (ok) {
                useUIStore.getState().showToast(t('path.applyTrackDone'))
              }
            }}
          >
            {t('path.applyTrack')}
          </Button>
          <p className="text-[10px] leading-relaxed text-fg-subtle">
            {t('path.applyTrackHint')}
          </p>
        </div>
      ) : null}

      {selected ? <PathEditor shot={shot} path={selected} /> : null}
    </section>
  )
}
