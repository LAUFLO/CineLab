import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from '../components/ui'
import { useUIStore } from '../stores/ui'
import { useStageStore } from './stageStore'

const PACE = { fast: 0.6, normal: 1, slow: 1.6 } as const
type PaceKey = keyof typeof PACE
type CoverageMode = 'auto' | 'single' | 'dialogue' | 'group'

const GUIDE_BUTTON_CLASS =
  'h-8 w-full !rounded-md text-[11px] !font-normal text-fg hover:!border-border hover:bg-surface-hover hover:!text-fg'
const STEP_CLASS =
  'flex size-5 items-center justify-center rounded-full border border-border text-[10px] text-fg-subtle data-[active]:border-accent data-[active]:bg-accent data-[active]:text-accent-text'

export function StageBeginnerGuide({
  canGenerateFromScene,
  onImportReference,
  onGenerateFromScene,
  onDone
}: {
  canGenerateFromScene: boolean
  onImportReference: () => void
  onGenerateFromScene: () => void
  onDone: () => void
}) {
  const { t } = useTranslation('stage')
  const doc = useStageStore((state) => state.doc)
  const addObject = useStageStore((state) => state.addObject)
  const autoCoverage = useStageStore((state) => state.autoCoverage)
  const [step, setStep] = useState<1 | 2 | 3>(1)
  const [pace, setPace] = useState<PaceKey>('normal')

  const people = useMemo(
    () => doc?.objects.filter((object) => object.type === 'human') ?? [],
    [doc?.objects]
  )

  const generate = (mode: CoverageMode): void => {
    const count =
      mode === 'single'
        ? 1
        : mode === 'dialogue'
          ? 2
          : Math.min(8, people.length)
    const subjectIds = people.slice(0, count).map((object) => object.id)
    if (subjectIds.length === 0) {
      useUIStore.getState().showToast(t('guide.toastNoPeople'))
      return
    }
    const applied = autoCoverage({
      subjectIds,
      mode,
      pace: PACE[pace],
      replace: true
    })
    if (applied) {
      useUIStore.getState().showToast(t('guide.toastDone'))
      onDone()
    }
  }

  return (
    <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center">
      <section className="pointer-events-auto w-[420px] rounded-card border border-border bg-surface p-3.5 shadow-float">
        <header className="mb-2.5 flex items-start justify-between border-b border-border pb-2">
          <div className="flex flex-col gap-0.5">
            <span className="text-[10px] text-fg-subtle">
              {t('guide.eyebrow')}
            </span>
            <strong className="text-[13px]">{t('guide.title')}</strong>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="none"
            className="h-6 px-1.5 text-[10px] text-fg-subtle"
            onClick={onDone}
          >
            {t('guide.skip')}
          </Button>
        </header>

        <div className="mb-2.5 flex items-center gap-1.5 text-[10px] text-fg-subtle">
          {([1, 2, 3] as const).map((value) => (
            <span
              key={value}
              className={STEP_CLASS}
              data-active={step === value ? '' : undefined}
            >
              {value}
            </span>
          ))}
          <span className="ml-1">
            {step === 1
              ? t('guide.step1')
              : step === 2
                ? t('guide.step2')
                : t('guide.step3')}
          </span>
        </div>

        {step === 1 ? (
          <div className="flex flex-col gap-2">
            <p className="text-[11px] leading-relaxed text-fg-muted">
              {t('guide.step1Body')}
            </p>
            <div className="flex flex-col gap-1.5">
              <Button
                type="button"
                variant="secondary"
                size="none"
                className={GUIDE_BUTTON_CLASS}
                onClick={onImportReference}
              >
                {t('guide.importReference')}
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="none"
                className={GUIDE_BUTTON_CLASS}
                disabled={!canGenerateFromScene}
                title={
                  canGenerateFromScene
                    ? t('guide.generateSceneTitle')
                    : t('guide.generateSceneDisabledTitle')
                }
                onClick={onGenerateFromScene}
              >
                {t('guide.generateScene')}
              </Button>
              <Button
                type="button"
                variant="primary"
                size="none"
                className={GUIDE_BUTTON_CLASS}
                onClick={() => setStep(2)}
              >
                {t('guide.startBlank')}
              </Button>
            </div>
          </div>
        ) : null}

        {step === 2 ? (
          <div className="flex flex-col gap-2">
            <p className="text-[11px] leading-relaxed text-fg-muted">
              {t('guide.step2Body')}
            </p>
            <Button
              type="button"
              variant="secondary"
              size="none"
              className={GUIDE_BUTTON_CLASS}
              onClick={() => addObject('human')}
            >
              {t('guide.addHuman', { count: people.length })}
            </Button>
            <Button
              type="button"
              variant="primary"
              size="none"
              className={GUIDE_BUTTON_CLASS}
              disabled={people.length === 0}
              onClick={() => setStep(3)}
            >
              {t('guide.next')}
            </Button>
          </div>
        ) : null}

        {step === 3 ? (
          <div className="flex flex-col gap-2">
            <p className="text-[11px] leading-relaxed text-fg-muted">
              {t('guide.step3Body')}
            </p>
            <div className="flex items-center gap-1.5">
              <span className="shrink-0 text-[10px] text-fg-subtle">
                {t('guide.pace')}
              </span>
              {(
                [
                  ['fast', 'guide.paceFast'],
                  ['normal', 'guide.paceNormal'],
                  ['slow', 'guide.paceSlow']
                ] as const
              ).map(([key, labelKey]) => (
                <Button
                  key={key}
                  type="button"
                  variant="ghost"
                  size="none"
                  className="h-6 px-2 !rounded-md text-[10px] text-fg-muted data-[active]:bg-surface-hover data-[active]:text-fg"
                  data-active={pace === key ? '' : undefined}
                  onClick={() => setPace(key)}
                >
                  {t(labelKey)}
                </Button>
              ))}
            </div>
            <Button
              type="button"
              variant="primary"
              size="none"
              className={GUIDE_BUTTON_CLASS}
              onClick={() => generate('auto')}
            >
              {t('guide.generate')}
            </Button>
            <div className="grid grid-cols-3 gap-1.5">
              <Button
                type="button"
                variant="secondary"
                size="none"
                className="h-7 !rounded-md text-[10px] !font-normal text-fg-muted"
                disabled={people.length < 1}
                onClick={() => generate('single')}
              >
                {t('guide.single')}
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="none"
                className="h-7 !rounded-md text-[10px] !font-normal text-fg-muted"
                disabled={people.length < 2}
                onClick={() => generate('dialogue')}
              >
                {t('guide.dialogue')}
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="none"
                className="h-7 !rounded-md text-[10px] !font-normal text-fg-muted"
                disabled={people.length < 2}
                onClick={() => generate('group')}
              >
                {t('guide.group')}
              </Button>
            </div>
          </div>
        ) : null}
      </section>
    </div>
  )
}
