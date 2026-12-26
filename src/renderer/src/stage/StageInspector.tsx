import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  STAGE_ASPECTS,
  STAGE_LIGHT_KINDS,
  STAGE_POSE_PRESETS,
  type StageAspect,
  type StageCamera,
  type StageLight,
  type StageLightKind,
  type StageObject,
  type StageVec3
} from '@shared/stage-schema'
import { STAGE_MOTIONS } from '@shared/stage-motions'
import { ShotInspector } from './ShotInspector'
import { StagePathInspector } from './StagePathInspector'
import { StageEmbeddedContext, useStageEmbedded } from './stageEmbedded'
import { useStageStore } from './stageStore'
import { Input, NativeSelect, Button } from '../components/ui'

export const TYPE_LABEL_KEYS = {
  human: 'inspector.typeHuman',
  box: 'inspector.typeBox',
  sphere: 'inspector.typeSphere',
  plane: 'inspector.typePlane',
  gltf: 'inspector.typeGltf',
  crowd: 'inspector.typeCrowd'
} as const

const ASPECTS: StageAspect[] = STAGE_ASPECTS
const EmbeddedProvider = StageEmbeddedContext.Provider

const FIELD_CLASS = '!h-[26px] !rounded-md !px-1.5 !text-[10px] font-mono'
/** 移动端嵌入：不写死高度（交给 Input 组件 32px 移动高度），字号与内边距更易触控 */
const EMBEDDED_FIELD_CLASS = '!rounded-md !px-2 !text-xs font-mono'
const FIELD_LABEL_CLASS =
  'flex items-baseline justify-between whitespace-nowrap text-[11px] text-fg-subtle'
const FIELD_GROUP_CLASS = 'mt-2 flex flex-col gap-1'
const DANGER_BUTTON_CLASS =
  'mt-2.5 h-7 !rounded-md border border-[color-mix(in_srgb,var(--danger)_40%,var(--border))] bg-transparent text-[11px] !font-normal !text-danger hover:bg-[color-mix(in_srgb,var(--danger)_12%,transparent)] hover:!text-danger'
const ACTION_BUTTON_CLASS =
  'mt-2.5 h-7 !rounded-md bg-surface text-[11px] !font-normal !text-fg hover:bg-surface-hover hover:!text-fg'

function format(value: number, scale = 1): string {
  const result = value * scale
  return Number.isInteger(result) ? String(result) : result.toFixed(2)
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-2.5 py-[3px]">
      <span className="shrink-0 text-[11px] text-fg-subtle">{label}</span>
      <strong className="overflow-hidden text-right font-mono text-[10px] font-medium text-ellipsis whitespace-nowrap text-fg">
        {value}
      </strong>
    </div>
  )
}

function Vec3Field({
  label,
  value,
  onCommit,
  scale = 1,
  suffix = ''
}: {
  label: string
  value: StageVec3
  onCommit: (value: StageVec3) => void
  scale?: number
  suffix?: string
}) {
  const [draft, setDraft] = useState(() =>
    value.map((item) => format(item, scale))
  )
  const embedded = useStageEmbedded()

  useEffect(() => {
    setDraft(value.map((item) => format(item, scale)))
  }, [value, scale])

  const commit = (index: number, raw: string): void => {
    const next = [...draft]
    next[index] = raw
    setDraft(next)

    const numbers = next.map((item) => Number(item))
    if (numbers.every((item) => Number.isFinite(item))) {
      onCommit([numbers[0], numbers[1], numbers[2]])
    } else {
      setDraft(value.map((item) => format(item, scale)))
    }
  }

  return (
    <div className={FIELD_GROUP_CLASS}>
      <span className={FIELD_LABEL_CLASS}>
        {label}
        {suffix ? (
          <small className="text-[10px] text-fg-subtle">{suffix}</small>
        ) : null}
      </span>
      <div className="grid grid-cols-3 gap-1">
        {draft.map((item, index) => (
          <Input
            key={index}
            className={embedded ? EMBEDDED_FIELD_CLASS : FIELD_CLASS}
            value={item}
            inputMode="decimal"
            onChange={(event) => {
              const next = [...draft]
              next[index] = event.target.value
              setDraft(next)
            }}
            onBlur={(event) => commit(index, event.currentTarget.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') event.currentTarget.blur()
            }}
          />
        ))}
      </div>
    </div>
  )
}

function NumberField({
  label,
  value,
  min,
  max,
  onCommit
}: {
  label: string
  value: number
  min: number
  max: number
  onCommit: (value: number) => void
}) {
  const [draft, setDraft] = useState(String(value))
  const embedded = useStageEmbedded()

  useEffect(() => {
    setDraft(String(value))
  }, [value])

  const commit = (raw: string): void => {
    const number = Number(raw)
    if (Number.isFinite(number) && number >= min && number <= max) {
      onCommit(number)
    } else {
      setDraft(String(value))
    }
  }

  return (
    <label className={FIELD_GROUP_CLASS}>
      <span className={FIELD_LABEL_CLASS}>
        {label}
        <small className="text-[10px] text-fg-subtle">
          {min}-{max}
        </small>
      </span>
      <Input
        className={embedded ? EMBEDDED_FIELD_CLASS : FIELD_CLASS}
        value={draft}
        inputMode="decimal"
        onChange={(event) => setDraft(event.target.value)}
        onBlur={(event) => commit(event.currentTarget.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') event.currentTarget.blur()
        }}
      />
    </label>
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

  useEffect(() => {
    setDraft(value)
  }, [value])

  return (
    <label className={FIELD_GROUP_CLASS}>
      <span className={FIELD_LABEL_CLASS}>{label}</span>
      <Input
        className={embedded ? EMBEDDED_FIELD_CLASS : FIELD_CLASS}
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={(event) => {
          const next = event.currentTarget.value.trim()
          if (next && next !== value) onCommit(next)
          else setDraft(value)
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter') event.currentTarget.blur()
        }}
      />
    </label>
  )
}

function ObjectInspector({ object }: { object: StageObject }) {
  const { t } = useTranslation('stage')
  const embedded = useStageEmbedded()
  const updateObject = useStageStore((state) => state.updateObject)
  const removeSelectedObject = useStageStore(
    (state) => state.removeSelectedObject
  )

  return (
    <section className="flex flex-col gap-1">
      <header className="mb-1 flex flex-col gap-0.5 pb-1">
        <span className="text-[10px] text-fg-subtle">
          {t('inspector.object')}
        </span>
        <Input
          className="!text-[13px]"
          value={object.name}
          onChange={(event) =>
            updateObject(object.id, { name: event.target.value })
          }
        />
      </header>
      <Row label={t('inspector.type')} value={t(TYPE_LABEL_KEYS[object.type])} />
      {object.type === 'gltf' ? (
        <Row
          label={t('inspector.model')}
          value={
            object.assetPath
              ? object.assetPath.split('/').pop() ?? object.assetPath
              : t('inspector.modelNone')
          }
        />
      ) : null}

      <Vec3Field
        label={t('inspector.position')}
        value={object.transform.position}
        onCommit={(position) =>
          updateObject(object.id, { transform: { position } })
        }
      />
      <Vec3Field
        label={t('inspector.rotation')}
        value={object.transform.rotation}
        scale={180 / Math.PI}
        suffix="°"
        onCommit={(rotation) =>
          updateObject(object.id, {
            transform: {
              rotation: rotation.map(
                (item) => (item * Math.PI) / 180
              ) as StageVec3
            }
          })
        }
      />
      <Vec3Field
        label={t('inspector.scale')}
        value={object.transform.scale}
        onCommit={(scale) => updateObject(object.id, { transform: { scale } })}
      />

      <label className={FIELD_GROUP_CLASS}>
        <span className={FIELD_LABEL_CLASS}>{t('inspector.pose')}</span>
        <NativeSelect
          className={embedded ? EMBEDDED_FIELD_CLASS : FIELD_CLASS}
          value={object.pose ?? 'stand'}
          onChange={(event) =>
            updateObject(object.id, { pose: event.target.value })
          }
        >
          {STAGE_POSE_PRESETS.map((pose) => (
            <option key={pose} value={pose}>
              {STAGE_MOTIONS[pose]?.name ?? pose}
            </option>
          ))}
        </NativeSelect>
      </label>

      <label className={FIELD_GROUP_CLASS}>
        <span className={FIELD_LABEL_CLASS}>{t('inspector.color')}</span>
        <Input
          className="!rounded-md !p-0.5 cursor-pointer"
          type="color"
          value={object.color ?? '#9ca3af'}
          onChange={(event) =>
            updateObject(object.id, { color: event.target.value })
          }
        />
      </label>

      <label
        className={`${FIELD_GROUP_CLASS} !flex-row items-center justify-between`}
      >
        <span className={FIELD_LABEL_CLASS}>{t('inspector.visible')}</span>
        <Input
          className="!h-[13px] !w-[13px] !rounded-none !border-0 !bg-transparent !p-0 accent-pick-bar"
          type="checkbox"
          checked={object.visible !== false}
          onChange={(event) =>
            updateObject(object.id, { visible: event.target.checked })
          }
        />
      </label>

      <Button
        type="button"
        variant="ghost"
        size="none"
        className={DANGER_BUTTON_CLASS}
        onClick={() => removeSelectedObject()}
      >
        {t('inspector.deleteObject')}
      </Button>
    </section>
  )
}

function CameraInspector({ camera }: { camera: StageCamera }) {
  const { t } = useTranslation('stage')
  const embedded = useStageEmbedded()
  const updateCamera = useStageStore((state) => state.updateCamera)
  const removeSelectedCamera = useStageStore(
    (state) => state.removeSelectedCamera
  )
  const selectCamera = useStageStore((state) => state.selectCamera)

  return (
    <section className="flex flex-col gap-1">
      <header className="mb-1 flex flex-col gap-0.5 pb-1">
        <span className="text-[10px] text-fg-subtle">
          {t('inspector.camera')}
        </span>
        <strong className="overflow-hidden text-ellipsis whitespace-nowrap text-[13px]">
          {camera.name}
        </strong>
      </header>

      <TextField
        label={t('inspector.name')}
        value={camera.name}
        onCommit={(name) => updateCamera(camera.id, { name })}
      />
      <Vec3Field
        label={t('inspector.position')}
        value={camera.position}
        onCommit={(position) => updateCamera(camera.id, { position })}
      />
      <Vec3Field
        label={t('inspector.target')}
        value={camera.target}
        onCommit={(target) => updateCamera(camera.id, { target })}
      />
      <NumberField
        label="FOV"
        value={camera.fov}
        min={10}
        max={120}
        onCommit={(fov) => updateCamera(camera.id, { fov })}
      />

      <label className={FIELD_GROUP_CLASS}>
        <span className={FIELD_LABEL_CLASS}>{t('inspector.aspect')}</span>
        <NativeSelect
          className={embedded ? EMBEDDED_FIELD_CLASS : FIELD_CLASS}
          value={camera.aspect ?? '16:9'}
          onChange={(event) =>
            updateCamera(camera.id, {
              aspect: event.target.value as StageAspect
            })
          }
        >
          {ASPECTS.map((aspect) => (
            <option key={aspect} value={aspect}>
              {aspect}
            </option>
          ))}
        </NativeSelect>
      </label>

      <Button
        type="button"
        variant="secondary"
        size="none"
        className={ACTION_BUTTON_CLASS}
        onClick={() => selectCamera(camera.id)}
      >
        {t('inspector.switchCamera')}
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="none"
        className={DANGER_BUTTON_CLASS}
        onClick={() => removeSelectedCamera()}
      >
        {t('inspector.deleteCamera')}
      </Button>
    </section>
  )
}

const LIGHT_KIND_KEYS = {
  point: 'inspector.lightPoint',
  spot: 'inspector.lightSpot',
  directional: 'inspector.lightDirectional'
} as const satisfies Record<StageLightKind, string>

function ActionInspector({ objectId }: { objectId: string }) {
  const { t } = useTranslation('stage')
  const embedded = useStageEmbedded()
  const doc = useStageStore((state) => state.doc)
  const selectedShotId = useStageStore((state) => state.selectedShotId)
  const updateActionKeyframe = useStageStore(
    (state) => state.updateActionKeyframe
  )
  const removeActionKeyframe = useStageStore(
    (state) => state.removeActionKeyframe
  )
  const captureActionKeyframe = useStageStore(
    (state) => state.captureActionKeyframe
  )
  const shot = doc?.shots.find((item) => item.id === selectedShotId)
  const track = shot?.actionTracks?.find((item) => item.objectId === objectId)
  if (!doc || !shot) return null
  const keys = track?.keys ?? []

  return (
    <section className="flex flex-col gap-1.5">
      <header className="flex items-center justify-between gap-2">
        <span className="text-[10px] text-fg-subtle">
          {t('inspector.actionTrack')}
        </span>
        <Button
          type="button"
          variant="secondary"
          size="xs"
          onClick={() => captureActionKeyframe()}
        >
          {t('inspector.captureAction')}
        </Button>
      </header>
      {keys.length === 0 ? (
        <p className="text-[10px] leading-relaxed text-fg-subtle">
          {t('inspector.actionTrackEmpty')}
        </p>
      ) : null}
      {keys.map((key, index) => (
        <div
          key={`${key.timeMs}-${index}`}
          className="flex flex-col gap-1 rounded-md border border-border p-2"
        >
          <div className="flex items-center justify-between gap-2">
            <NumberField
              label={t('inspector.actionTime')}
              value={key.timeMs}
              min={0}
              max={shot.durationMs}
              onCommit={(timeMs) =>
                updateActionKeyframe(objectId, index, {
                  timeMs: Math.round(timeMs)
                })
              }
            />
            <Button
              type="button"
              variant="ghost"
              size="xs"
              onClick={() => removeActionKeyframe(objectId, index)}
            >
              {t('inspector.deleteKeyframe')}
            </Button>
          </div>
          <label className={FIELD_GROUP_CLASS}>
            <span className={FIELD_LABEL_CLASS}>{t('inspector.pose')}</span>
            <NativeSelect
              className={embedded ? EMBEDDED_FIELD_CLASS : FIELD_CLASS}
              value={key.pose ?? ''}
              onChange={(event) =>
                updateActionKeyframe(objectId, index, {
                  pose: event.target.value || undefined
                })
              }
            >
              <option value="">{t('inspector.poseNone')}</option>
              {STAGE_POSE_PRESETS.map((pose) => (
                <option key={pose} value={pose}>
                  {STAGE_MOTIONS[pose]?.name ?? pose}
                </option>
              ))}
            </NativeSelect>
          </label>
          {key.position ? (
            <Vec3Field
              label={t('inspector.position')}
              value={key.position}
              onCommit={(position) =>
                updateActionKeyframe(objectId, index, { position })
              }
            />
          ) : null}
          {key.rotation ? (
            <Vec3Field
              label={t('inspector.rotation')}
              value={key.rotation}
              scale={180 / Math.PI}
              suffix="°"
              onCommit={(rotation) =>
                updateActionKeyframe(objectId, index, {
                  rotation: rotation.map(
                    (item) => (item * Math.PI) / 180
                  ) as StageVec3
                })
              }
            />
          ) : null}
        </div>
      ))}
    </section>
  )
}

function LightInspector() {
  const { t } = useTranslation('stage')
  const embedded = useStageEmbedded()
  const doc = useStageStore((state) => state.doc)
  const addLight = useStageStore((state) => state.addLight)
  const updateLight = useStageStore((state) => state.updateLight)
  const removeLight = useStageStore((state) => state.removeLight)
  if (!doc) return null
  const lights = doc.lights ?? []

  return (
    <section className="flex flex-col gap-1.5">
      <header className="flex items-center justify-between gap-2">
        <span className="text-[10px] text-fg-subtle">
          {t('inspector.lights')}
        </span>
        <Button
          type="button"
          variant="secondary"
          size="xs"
          onClick={() => addLight('point')}
        >
          {t('inspector.addLight')}
        </Button>
      </header>
      {lights.length === 0 ? (
        <p className="text-[10px] leading-relaxed text-fg-subtle">
          {t('inspector.lightsEmpty')}
        </p>
      ) : null}
      {lights.map((light: StageLight) => (
        <div
          key={light.id}
          className="flex flex-col gap-1 rounded-md border border-border p-2"
        >
          <div className="flex items-center gap-1.5">
            <Input
              size="sm"
              className="min-w-0 flex-1 text-[11px]"
              value={light.name}
              onChange={(event) =>
                updateLight(light.id, { name: event.target.value })
              }
            />
            <Button
              type="button"
              variant="ghost"
              size="xs"
              onClick={() => removeLight(light.id)}
              title={t('inspector.deleteLight')}
            >
              {t('inspector.deleteLight')}
            </Button>
          </div>
          <label className={FIELD_GROUP_CLASS}>
            <span className={FIELD_LABEL_CLASS}>
              {t('inspector.lightKind')}
            </span>
            <NativeSelect
              className={embedded ? EMBEDDED_FIELD_CLASS : FIELD_CLASS}
              value={light.kind}
              onChange={(event) =>
                updateLight(light.id, {
                  kind: event.target.value as StageLightKind
                })
              }
            >
              {STAGE_LIGHT_KINDS.map((kind) => (
                <option key={kind} value={kind}>
                  {t(LIGHT_KIND_KEYS[kind])}
                </option>
              ))}
            </NativeSelect>
          </label>
          <Vec3Field
            label={t('inspector.position')}
            value={light.position}
            onCommit={(position) => updateLight(light.id, { position })}
          />
          {light.kind !== 'point' ? (
            <Vec3Field
              label={t('inspector.target')}
              value={light.target ?? [0, 0, 0]}
              onCommit={(target) => updateLight(light.id, { target })}
            />
          ) : null}
          <NumberField
            label={t('inspector.intensity')}
            value={light.intensity}
            min={0}
            max={100}
            onCommit={(intensity) => updateLight(light.id, { intensity })}
          />
          {light.kind !== 'directional' ? (
            <NumberField
              label={t('inspector.lightRange')}
              value={light.range ?? 0}
              min={0}
              max={500}
              onCommit={(range) => updateLight(light.id, { range })}
            />
          ) : null}
          {light.kind === 'spot' ? (
            <NumberField
              label={t('inspector.lightAngle')}
              value={light.angle ?? 0.5}
              min={0.05}
              max={1.5}
              onCommit={(angle) => updateLight(light.id, { angle })}
            />
          ) : null}
          <label className="flex items-center justify-between gap-2 text-[11px] text-fg-muted">
            <span className="shrink-0 whitespace-nowrap">
              {t('inspector.lightColor')}
            </span>
            <Input
              type="color"
              className="!w-12 shrink-0 !rounded-md !p-0.5 cursor-pointer"
              value={light.color}
              onChange={(event) =>
                updateLight(light.id, { color: event.target.value })
              }
            />
          </label>
          <label className="flex items-center justify-between gap-2 text-[11px] text-fg-muted">
            <span className="shrink-0 whitespace-nowrap">
              {t('inspector.visible')}
            </span>
            <Input
              unstyled
              type="checkbox"
              checked={light.visible !== false}
              onChange={(event) =>
                updateLight(light.id, { visible: event.target.checked })
              }
            />
          </label>
        </div>
      ))}
    </section>
  )
}

const RIGHT_TABS = [
  { id: 'props', labelKey: 'inspector.tabProps' },
  { id: 'shot', labelKey: 'inspector.tabShot' },
  { id: 'lights', labelKey: 'inspector.tabLights' }
] as const

type RightTab = (typeof RIGHT_TABS)[number]['id']

export function StageInspector({
  embedded = false
}: {
  embedded?: boolean
} = {}) {
  const { t } = useTranslation('stage')
  const doc = useStageStore((state) => state.doc)
  const selectedObjectId = useStageStore((state) => state.selectedObjectId)
  const selectedCameraId = useStageStore((state) => state.selectedCameraId)
  const selectedShotId = useStageStore((state) => state.selectedShotId)
  const [rightTab, setRightTab] = useState<RightTab>('props')
  const prevSelectionRef = useRef<{
    objectId: string | null
    cameraId: string | null
    shotId: string | null
    stageId: string | null
  }>({ objectId: null, cameraId: null, shotId: null, stageId: null })

  useEffect(() => {
    const stageId = doc?.stageId ?? null
    const prev = prevSelectionRef.current
    if (prev.stageId !== stageId) {
      prevSelectionRef.current = {
        objectId: selectedObjectId,
        cameraId: selectedCameraId,
        shotId: selectedShotId,
        stageId
      }
      setRightTab(
        selectedObjectId || selectedCameraId
          ? 'props'
          : selectedShotId
            ? 'shot'
            : 'props'
      )
      return
    }
    const objectChanged =
      selectedObjectId !== prev.objectId && Boolean(selectedObjectId)
    const cameraChanged =
      selectedCameraId !== prev.cameraId && Boolean(selectedCameraId)
    const shotChanged =
      selectedShotId !== prev.shotId && Boolean(selectedShotId)
    prevSelectionRef.current = {
      objectId: selectedObjectId,
      cameraId: selectedCameraId,
      shotId: selectedShotId,
      stageId
    }
    if (rightTab === 'lights') return
    if (objectChanged || cameraChanged) setRightTab('props')
    else if (shotChanged) setRightTab('shot')
  }, [doc?.stageId, selectedObjectId, selectedCameraId, selectedShotId, rightTab])

  if (!doc) return null

  const object = doc.objects.find((item) => item.id === selectedObjectId)
  const camera = doc.cameras.find((item) => item.id === selectedCameraId)
  const sceneSection = (
    <section className="flex flex-col gap-1">
      <header className="mb-1 flex flex-col gap-0.5 pb-1">
        <span className="text-[10px] text-fg-subtle">
          {t('inspector.scene')}
        </span>
        <strong className="overflow-hidden text-ellipsis whitespace-nowrap text-[13px]">
          {doc.name}
        </strong>
      </header>
      <Row label={t('inspector.object')} value={`${doc.objects.length}`} />
      <Row label={t('inspector.camera')} value={`${doc.cameras.length}`} />
      <Row label={t('inspector.shots')} value={`${doc.shots.length}`} />
      <Row label={t('inspector.background')} value={doc.background.kind} />
      {doc.background.kind === 'color' ? (
        <label className="mt-2 flex items-center justify-between gap-2 text-[11px] text-fg-subtle">
          <span className="shrink-0 whitespace-nowrap">
            {t('inspector.backgroundColor')}
          </span>
          <Input
            type="color"
            className={`${embedded ? '!h-8 !w-12' : '!h-6 !w-10'} shrink-0 !p-0.5`}
            value={doc.background.value || '#242428'}
            onChange={(event) =>
              useStageStore.getState().applyCommands([
                {
                  type: 'setBackground',
                  background: {
                    kind: 'color',
                    value: event.target.value
                  }
                }
              ])
            }
          />
        </label>
      ) : null}
      {doc.background.kind === 'model' ? (
        <p className="text-[10px] leading-relaxed text-warning">
          {t('inspector.backgroundModelWarning')}
        </p>
      ) : null}
      <p className="mt-2.5 text-[10px] leading-relaxed text-fg-subtle">
        {t('inspector.tip')}
      </p>
    </section>
  )

  return (
    <EmbeddedProvider value={embedded}>
      <div
        className={`flex min-h-0 flex-1 flex-col ${
          embedded ? 'gap-2.5' : 'gap-2'
        }`}
      >
        <div
          className="flex shrink-0 items-center gap-1 rounded-md border border-border bg-surface-hover p-1"
          role="tablist"
        >
        {RIGHT_TABS.map((tab) => {
          const active = rightTab === tab.id
          return (
            <Button
              key={tab.id}
              type="button"
              variant="ghost"
              size="xs"
              role="tab"
              aria-selected={active}
              className={`min-w-0 flex-1 !justify-center !font-normal ${
                active
                  ? '!bg-[var(--ctl-selected-bg)] !font-semibold !text-accent'
                  : '!text-fg-subtle'
              }`}
              onClick={() => setRightTab(tab.id)}
            >
              {t(tab.labelKey)}
            </Button>
          )
        })}
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto pr-0.5">
        {rightTab === 'props' ? (
          object ? (
            <>
              <ObjectInspector object={object} />
              {selectedShotId ? <ActionInspector objectId={object.id} /> : null}
            </>
          ) : camera ? (
            <CameraInspector camera={camera} />
          ) : (
            sceneSection
          )
        ) : null}
        {rightTab === 'shot' ? (
          selectedShotId ? (
            <>
              <ShotInspector />
              <StagePathInspector />
            </>
          ) : (
            <p className="rounded-card border border-border bg-surface-hover p-2 text-[10px] leading-relaxed text-fg-muted">
              {t('inspector.selectShotFirst')}
            </p>
          )
        ) : null}
        {rightTab === 'lights' ? <LightInspector /> : null}
        </div>
      </div>
    </EmbeddedProvider>
  )
}
