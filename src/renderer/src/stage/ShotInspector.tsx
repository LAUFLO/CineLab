import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type {
  StageCameraAim,
  StageCameraDistance,
  StageCameraHeight,
  StageCameraRelation,
  StageShotFraming,
  StageShotIntent,
  StageShotIntentKey
} from '@shared/stage-schema'
import { solveStageShotIntent } from '@shared/stage-shot-intent'
import {
  buildCameraMoveTrack,
  CAMERA_MOVE_PRESETS,
  stageCameraMoveLabelKey,
  stageCameraMovePreset,
  type CameraMovePreset
} from '@shared/stage-camera-moves'
import { Icon } from '../components/Icon'
import { Button, Input, Menu, MenuItem, NativeSelect } from '../components/ui'
import { useUIStore } from '../stores/ui'
import { STAGE_MENU_ITEM_CLASS } from './stageStyles'
import { useStageStore } from './stageStore'

const FRAMINGS: StageShotFraming[] = ['single', 'two_shot', 'group']
const RELATIONS: StageCameraRelation[] = [
  'front',
  'front_side',
  'side',
  'back_side',
  'behind',
  'over_shoulder',
  'hold'
]
const DISTANCES: StageCameraDistance[] = ['close', 'medium', 'far']
const HEIGHTS: StageCameraHeight[] = ['floor', 'low', 'eye', 'high', 'crane']
const AIMS: StageCameraAim[] = ['feet', 'body', 'face']

const LABEL_KEYS = {
  front: 'shot.relationFront',
  front_side: 'shot.relationFrontSide',
  side: 'shot.relationSide',
  back_side: 'shot.relationBackSide',
  behind: 'shot.relationBehind',
  over_shoulder: 'shot.relationOverShoulder',
  hold: 'shot.relationHold',
  close: 'shot.distanceClose',
  medium: 'shot.distanceMedium',
  far: 'shot.distanceFar',
  floor: 'shot.heightFloor',
  low: 'shot.heightLow',
  eye: 'shot.heightEye',
  high: 'shot.heightHigh',
  crane: 'shot.heightCrane',
  feet: 'shot.aimFeet',
  body: 'shot.aimBody',
  face: 'shot.aimFace',
  single: 'shot.framingSingle',
  two_shot: 'shot.framingTwoShot',
  group: 'shot.framingGroup'
} as const

type LabelKey = (typeof LABEL_KEYS)[keyof typeof LABEL_KEYS]

function labelKeyFor(option: string): LabelKey | undefined {
  return LABEL_KEYS[option as keyof typeof LABEL_KEYS]
}

function Field({
  label,
  children
}: {
  label: string
  children: React.ReactNode
}) {
  return (
    <label className="flex items-center justify-between gap-2 text-[11px] text-fg-muted">
      <span className="shrink-0 whitespace-nowrap">{label}</span>
      {children}
    </label>
  )
}

function Select<T extends string>({
  value,
  options,
  onChange
}: {
  value: T
  options: readonly T[]
  onChange: (value: T) => void
}) {
  const { t } = useTranslation('stage')
  return (
    <NativeSelect
      className="min-w-0 flex-1 rounded-md px-1.5 text-[11px]"
      value={value}
      onChange={(event) => onChange(event.target.value as T)}
    >
      {options.map((option) => {
        const key = labelKeyFor(option)
        return (
          <option key={option} value={option}>
            {key ? t(key) : option}
          </option>
        )
      })}
    </NativeSelect>
  )
}

export function ShotInspector() {
  const { t } = useTranslation('stage')
  const doc = useStageStore((state) => state.doc)
  const shotId = useStageStore((state) => state.selectedShotId)
  const playbackMs = useStageStore((state) => state.playbackMs)
  const setShotIntent = useStageStore((state) => state.setShotIntent)
  const clearShotIntent = useStageStore((state) => state.clearShotIntent)

  const shot = doc?.shots.find((item) => item.id === shotId)
  const [framing, setFraming] = useState<StageShotFraming>('single')
  const [relation, setRelation] = useState<StageCameraRelation>('front')
  const [side, setSide] = useState<'left' | 'right'>('right')
  const [distance, setDistance] = useState<StageCameraDistance>('medium')
  const [height, setHeight] = useState<StageCameraHeight>('eye')
  const [aim, setAim] = useState<StageCameraAim>('body')
  const [angleOffset, setAngleOffset] = useState(0)
  const [subjectIds, setSubjectIds] = useState<string[]>([])
  const [towardId, setTowardId] = useState('')
  const [notes, setNotes] = useState<string[]>([])
  const [advancedOpen, setAdvancedOpen] = useState(false)
  const [moveMenuOpen, setMoveMenuOpen] = useState(false)
  const [moveMenuPosition, setMoveMenuPosition] = useState({ x: 0, y: 0 })

  useEffect(() => {
    if (!shot) return
    const first = shot.intent?.keys[0]
    if (first) {
      setFraming(first.framing)
      setRelation(first.relation)
      setSide(first.side ?? 'right')
      setDistance(first.distance ?? 'medium')
      setHeight(first.height ?? 'eye')
      setAim(first.aim ?? 'body')
      setAngleOffset(first.angleOffsetDeg ?? 0)
      setSubjectIds(first.subjectIds)
      setTowardId(first.towardId ?? '')
    } else if (doc?.objects[0]) {
      setSubjectIds([doc.objects[0].id])
      setTowardId('')
    }
    setNotes([])
  }, [shot?.id, doc?.objects.length])

  const subjects = useMemo(() => doc?.objects ?? [], [doc?.objects])

  if (!doc || !shot) return null

  const moveLabelKey = stageCameraMoveLabelKey(shot)
  const currentMove = stageCameraMovePreset(shot)

  const toggleSubject = (objectId: string) => {
    setSubjectIds((current) => {
      if (current.includes(objectId)) {
        const next = current.filter((id) => id !== objectId)
        return next.length > 0 ? next : current
      }
      const limit =
        framing === 'single' ? 1 : framing === 'two_shot' ? 2 : 8
      return [...current, objectId].slice(0, limit)
    })
  }

  const apply = () => {
    const key: StageShotIntentKey = {
      timeMs: Math.round(playbackMs),
      subjectIds:
        subjectIds.length > 0 ? subjectIds : [subjects[0]?.id ?? ''],
      framing,
      relation,
      side,
      distance,
      height,
      aim,
      angleOffsetDeg: angleOffset
    }
    if (relation === 'over_shoulder' && towardId) key.towardId = towardId

    const existing = (shot.intent?.keys ?? []).filter(
      (item) => Math.abs(item.timeMs - key.timeMs) > 1
    )
    const intent: StageShotIntent = {
      version: 1,
      keys: [...existing, key].sort((a, b) => a.timeMs - b.timeMs)
    }
    const solved = solveStageShotIntent(doc, { ...shot, intent })
    setNotes(solved.notes)
    setShotIntent(intent)
  }

  const applyCameraMove = (presetId: string): void => {
    if (!presetId) return
    const camera = doc.cameras.find((item) => item.id === shot.cameraId)
    if (!camera) return
    const state = useStageStore.getState()
    const applied = state.applyCommands([
      {
        type: 'setCameraTrack',
        shotId: shot.id,
        track: buildCameraMoveTrack(
          presetId as CameraMovePreset,
          camera,
          shot.durationMs
        ),
        cameraMove: presetId as CameraMovePreset
      },
      ...(shot.intent
        ? [{ type: 'clearShotIntent' as const, shotId: shot.id }]
        : [])
    ])
    if (applied && shot.paths?.some((item) => item.kind === 'camera')) {
      useUIStore
        .getState()
        .showToast(t('timeline.cameraMoveApplied'), 'info')
    }
  }

  return (
    <section className="flex flex-col gap-2">
      <header className="mb-1 flex flex-col gap-0.5 pb-1">
        <span className="text-[10px] text-fg-subtle">
          {t('shot.semantics')}
        </span>
        <strong className="overflow-hidden text-ellipsis whitespace-nowrap text-[13px]">
          {shot.name ?? shot.id}
        </strong>
      </header>

      <Button
        type="button"
        variant="secondary"
        size="sm"
        className="w-full justify-center gap-1.5 text-[11px] !font-normal"
        title={t('timeline.cameraMoveTitle')}
        onClick={(event) => {
          const rect = event.currentTarget.getBoundingClientRect()
          setMoveMenuPosition({
            x: rect.right - 140,
            y: rect.bottom + 6
          })
          setMoveMenuOpen((open) => !open)
        }}
      >
        {moveLabelKey ? t(moveLabelKey) : t('shot.cameraMove')}
        <Icon name="chevron-down" size={10} />
      </Button>
      <Menu
        open={moveMenuOpen}
        onClose={() => setMoveMenuOpen(false)}
        x={moveMenuPosition.x}
        y={moveMenuPosition.y}
        width={140}
        placement="auto"
        maxHeight={240}
      >
        {CAMERA_MOVE_PRESETS.map((item) => (
          <MenuItem
            key={item.id}
            className={STAGE_MENU_ITEM_CLASS}
            active={currentMove === item.id}
            onSelect={() => {
              applyCameraMove(item.id)
              setMoveMenuOpen(false)
            }}
          >
            {t(item.labelKey)}
          </MenuItem>
        ))}
      </Menu>

      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="w-full text-[11px] text-fg-muted"
        onClick={() => setAdvancedOpen((open) => !open)}
      >
        {advancedOpen ? t('shot.collapseAdvanced') : t('shot.advanced')}
      </Button>

      {advancedOpen ? (
        <>
          <Field label={t('shot.framing')}>
        <Select value={framing} options={FRAMINGS} onChange={setFraming} />
      </Field>
      <Field label={t('shot.relation')}>
        <Select value={relation} options={RELATIONS} onChange={setRelation} />
      </Field>
      <Field label={t('shot.side')}>
        <Select
          value={side}
          options={['left', 'right'] as const}
          onChange={setSide}
        />
      </Field>
      <Field label={t('shot.distance')}>
        <Select value={distance} options={DISTANCES} onChange={setDistance} />
      </Field>
      <Field label={t('shot.height')}>
        <Select value={height} options={HEIGHTS} onChange={setHeight} />
      </Field>
      <Field label={t('shot.aim')}>
        <Select value={aim} options={AIMS} onChange={setAim} />
      </Field>
      <Field label={t('shot.angleOffset')}>
        <Input
          type="number"
          size="sm"
          className="w-20 text-right text-[11px]"
          value={angleOffset}
          min={0}
          max={360}
          step={5}
          onChange={(event) => setAngleOffset(Number(event.target.value))}
        />
      </Field>

      {relation === 'over_shoulder' ? (
        <Field label={t('shot.toward')}>
          <NativeSelect
            className="min-w-0 flex-1 px-1.5 text-[11px]"
            value={towardId}
            onChange={(event) => setTowardId(event.target.value)}
          >
            <option value="">{t('shot.selectObject')}</option>
            {subjects
              .filter((item) => !subjectIds.includes(item.id))
              .map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
          </NativeSelect>
        </Field>
      ) : null}

      <div className="mt-1 flex flex-col gap-1">
        <span className="text-[10px] text-fg-subtle">
          {t('shot.subjects', {
            range: framing === 'single' ? '1' : framing === 'two_shot' ? '2' : '2–8'
          })}
        </span>
        <div className="max-h-32 overflow-auto rounded-md border border-border p-1">
          {subjects.length === 0 ? (
            <span className="text-[10px] text-fg-subtle">
              {t('shot.noObjects')}
            </span>
          ) : (
            subjects.map((item) => (
              <label
                key={item.id}
                className="flex cursor-pointer items-center gap-1.5 rounded-md px-1 py-0.5 text-[11px] hover:bg-[var(--ctl-ghost-hover)]"
              >
                <Input
                  unstyled
                  type="checkbox"
                  checked={subjectIds.includes(item.id)}
                  onChange={() => toggleSubject(item.id)}
                />
                <span className="truncate">{item.name}</span>
              </label>
            ))
          )}
        </div>
      </div>

      <Button
        variant="primary"
        size="sm"
        className="mt-1 w-full text-[12px] font-semibold"
        onClick={apply}
      >
        {t('shot.apply')}
      </Button>
      <Button
        variant="secondary"
        size="sm"
        className="w-full text-[11px] text-fg-muted"
        onClick={() => {
          clearShotIntent()
          setNotes([])
        }}
      >
        {t('shot.toManual')}
      </Button>
        </>
      ) : (
        <p className="rounded-md border border-border bg-surface-hover p-2 text-[10px] leading-relaxed text-fg-muted">
          {t('shot.hint')}
        </p>
      )}

      {notes.length > 0 ? (
        <div className="mt-1 flex flex-col gap-1 rounded-md border border-border bg-surface-hover/40 p-1.5 text-[10px] leading-relaxed text-fg-muted">
          {notes.map((note) => (
            <span key={note}>{note}</span>
          ))}
        </div>
      ) : null}
    </section>
  )
}
