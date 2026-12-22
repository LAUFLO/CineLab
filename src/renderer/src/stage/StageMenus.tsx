import { useTranslation } from 'react-i18next'
import type { DirectorStageDoc } from '@shared/stage-schema'
import { STAGE_LIGHTING_PRESETS } from '@shared/stage-lighting'
import { Icon } from '../components/Icon'
import { Button, Menu, MenuItem, MenuSeparator } from '../components/ui'
import type { StageDrawMode } from './stageStore'
import { STAGE_MENU_ITEM_CLASS, TEXT_BUTTON_CLASS } from './stageStyles'
import type { AnchoredMenuController } from './useAnchoredMenu'

export function StageLightingMenu({
  controller,
  activePreset,
  onSelect
}: {
  controller: AnchoredMenuController
  activePreset: string
  onSelect: (presetId: string) => void
}) {
  const { t } = useTranslation('stage')
  const active = STAGE_LIGHTING_PRESETS.find(
    (preset) => preset.id === activePreset
  )
  const activeLabel = active ? t(active.labelKey) : null
  return (
    <>
      <Button
        type="button"
        variant="secondary"
        size="none"
        className={`${TEXT_BUTTON_CLASS} ${
          activePreset
            ? '!border-border-strong !bg-surface-hover !text-fg'
            : ''
        }`}
        onClick={(event) =>
          controller.toggle(event.currentTarget.getBoundingClientRect(), {
            offsetX: -140
          })
        }
        title={
          activeLabel
            ? t('window.lightingCurrentTitle', { name: activeLabel })
            : t('window.lightingTitle')
        }
      >
        <Icon name="sun" size={14} />
        {activeLabel ?? t('window.lighting')}
        <Icon name="chevron-down" size={10} />
      </Button>
      <Menu
        open={controller.open}
        onClose={controller.close}
        x={controller.position.x}
        y={controller.position.y}
        width={140}
        placement="auto"
        maxHeight={360}
      >
        {STAGE_LIGHTING_PRESETS.map((preset) => (
          <MenuItem
            className={STAGE_MENU_ITEM_CLASS}
            key={preset.id}
            active={activePreset === preset.id}
            onSelect={() => {
              onSelect(preset.id)
              controller.close()
            }}
          >
            {t(preset.labelKey)}
          </MenuItem>
        ))}
      </Menu>
    </>
  )
}

export function StageImportMenu({
  controller,
  panoramaController,
  disabled,
  importing,
  onImportReference,
  onImportModel
}: {
  controller: AnchoredMenuController
  panoramaController: AnchoredMenuController
  disabled: boolean
  importing: boolean
  onImportReference: () => void
  onImportModel: () => void
}) {
  const { t } = useTranslation('stage')
  return (
    <>
      <Button
        type="button"
        variant="secondary"
        size="none"
        className={TEXT_BUTTON_CLASS}
        disabled={disabled}
        onClick={(event) =>
          controller.toggle(event.currentTarget.getBoundingClientRect(), {
            offsetX: -136
          })
        }
        title={t('window.importTitle')}
      >
        <Icon name="folder" size={14} />
        {importing ? t('window.importing') : t('window.import')}
        <Icon name="chevron-down" size={10} />
      </Button>
      <Menu
        open={controller.open}
        onClose={controller.close}
        x={controller.position.x}
        y={controller.position.y}
        width={136}
        placement="auto"
        maxHeight={260}
      >
        <MenuItem
          className={STAGE_MENU_ITEM_CLASS}
          disabled={disabled}
          onSelect={() => {
            controller.close()
            onImportReference()
          }}
        >
          {t('window.importReference')}
        </MenuItem>
        <MenuItem
          className={STAGE_MENU_ITEM_CLASS}
          disabled={disabled}
          onSelect={() => {
            controller.close()
            onImportModel()
          }}
        >
          {t('window.importModel')}
        </MenuItem>
        <MenuSeparator />
        <MenuItem
          className={STAGE_MENU_ITEM_CLASS}
          onSelect={() => {
            const x = controller.position.x - 88
            const y = controller.position.y
            controller.close()
            panoramaController.openAt(x, y)
          }}
        >
          {t('window.panorama')}…
        </MenuItem>
      </Menu>
    </>
  )
}

export function StagePathMenu({
  controller,
  drawMode,
  onSelect
}: {
  controller: AnchoredMenuController
  drawMode: StageDrawMode
  onSelect: (mode: StageDrawMode) => void
}) {
  const { t } = useTranslation('stage')
  return (
    <>
      <Button
        type="button"
        variant="secondary"
        size="none"
        className={`${TEXT_BUTTON_CLASS} ${
          drawMode !== 'off'
            ? '!border-border-strong !bg-surface-hover !text-fg'
            : ''
        }`}
        onClick={(event) =>
          controller.toggle(event.currentTarget.getBoundingClientRect(), {
            offsetX: -120
          })
        }
        title={t('window.drawTitle')}
      >
        <Icon name="edit" size={14} />
        {t('window.path')}
        <Icon name="chevron-down" size={10} />
      </Button>
      <Menu
        open={controller.open}
        onClose={controller.close}
        x={controller.position.x}
        y={controller.position.y}
        width={120}
        placement="auto"
        maxHeight={260}
      >
        {[
          { value: 'off', label: t('window.drawOff') },
          { value: 'camera', label: t('window.drawCamera') },
          { value: 'object', label: t('window.drawObject') },
          { value: 'follow', label: t('window.drawFollow') }
        ].map((mode) => (
          <MenuItem
            className={STAGE_MENU_ITEM_CLASS}
            key={mode.value}
            active={drawMode === mode.value}
            onSelect={() => {
              onSelect(mode.value as StageDrawMode)
              controller.close()
            }}
          >
            {mode.label}
          </MenuItem>
        ))}
      </Menu>
    </>
  )
}

export function StageGenerateMenu({
  controller,
  generateDisabled,
  generating,
  canGenerate,
  onGenerate,
  sceneModelKey,
  onSelectModel,
  modelOptions
}: {
  controller: AnchoredMenuController
  generateDisabled: boolean
  generating: boolean
  canGenerate: boolean
  onGenerate: () => void
  sceneModelKey: string
  onSelectModel: (key: string) => void
  modelOptions: Array<{ value: string; label: string }>
}) {
  const { t } = useTranslation('stage')
  return (
    <>
      <div className="flex overflow-hidden rounded-md border border-border">
        <Button
          type="button"
          variant="secondary"
          size="sm"
          className="!rounded-none !border-0 !px-2.5 !text-[11px] !font-normal !text-fg hover:bg-surface-hover disabled:cursor-default disabled:!opacity-40"
          onClick={onGenerate}
          disabled={generateDisabled}
          title={
            canGenerate
              ? t('window.generateTitle')
              : t('window.generateTitleDisabled')
          }
        >
          {generating
            ? t('window.generateScene')
            : canGenerate
              ? t('window.generate')
              : t('window.generateNeedsImage')}
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="!rounded-none !border-0 !border-l !border-border !px-2 !text-fg-muted hover:bg-surface-hover"
          onClick={(event) =>
            controller.toggle(event.currentTarget.getBoundingClientRect(), {
              offsetX: -260
            })
          }
          title={t('window.modelMenuTitle')}
          aria-label={t('window.modelMenuTitle')}
        >
          <Icon name="chevron-down" size={10} />
        </Button>
      </div>
      <Menu
        open={controller.open}
        onClose={controller.close}
        x={controller.position.x}
        y={controller.position.y}
        width={260}
        placement="auto"
        maxHeight={360}
      >
        <div className="px-2 pb-1 pt-1 text-[10px] text-fg-subtle">
          {t('window.visionModel')}
        </div>
        <MenuItem
          className={STAGE_MENU_ITEM_CLASS}
          active={!sceneModelKey}
          onSelect={() => {
            onSelectModel('')
            controller.close()
          }}
        >
          {t('window.auto')}
        </MenuItem>
        {modelOptions.map((option) => (
          <MenuItem
            className={STAGE_MENU_ITEM_CLASS}
            key={option.value}
            active={sceneModelKey === option.value}
            onSelect={() => {
              onSelectModel(option.value)
              controller.close()
            }}
          >
            {option.label}
          </MenuItem>
        ))}
        {modelOptions.length === 0 ? (
          <div className="px-2 py-2 text-[11px] text-fg-subtle">
            {t('window.noVisionModel')}
          </div>
        ) : null}
      </Menu>
    </>
  )
}

export function StageOutputMenu({
  controller,
  doc,
  exporting,
  exportProgress,
  playbackScope,
  capturing,
  onExportAction,
  onCapture
}: {
  controller: AnchoredMenuController
  doc: DirectorStageDoc | null
  exporting: boolean
  exportProgress: number
  playbackScope: 'shot' | 'program'
  capturing: boolean
  onExportAction: () => void
  onCapture: () => void
}) {
  const { t } = useTranslation('stage')
  return (
    <>
      <Button
        type="button"
        variant="secondary"
        size="none"
        className={TEXT_BUTTON_CLASS}
        onClick={(event) =>
          controller.toggle(event.currentTarget.getBoundingClientRect(), {
            offsetX: -136
          })
        }
        title={t('window.outputTitle')}
      >
        <Icon name="download" size={14} />
        {t('window.output')}
        <Icon name="chevron-down" size={10} />
      </Button>
      <Menu
        open={controller.open}
        onClose={controller.close}
        x={controller.position.x}
        y={controller.position.y}
        width={136}
        placement="auto"
        maxHeight={260}
      >
        <MenuItem
          className={STAGE_MENU_ITEM_CLASS}
          disabled={!doc}
          onSelect={() => {
            controller.close()
            onExportAction()
          }}
        >
          {exporting
            ? t('window.exportCancel', {
                percent: Math.round(exportProgress * 100)
              })
            : playbackScope === 'program'
              ? t('window.exportProgram')
              : t('window.exportShot')}
        </MenuItem>
        <MenuItem
          className={STAGE_MENU_ITEM_CLASS}
          disabled={!doc || capturing}
          onSelect={() => {
            controller.close()
            onCapture()
          }}
        >
          {capturing ? t('window.capturing') : t('window.capture')}
        </MenuItem>
      </Menu>
    </>
  )
}

export function StagePanoramaMenu({
  controller,
  candidates,
  onSelect
}: {
  controller: AnchoredMenuController
  candidates: Array<{ id: string; label: string; url: string }>
  onSelect: (url: string) => void
}) {
  const { t } = useTranslation('stage')
  return (
    <Menu
      open={controller.open}
      onClose={controller.close}
      x={controller.position.x}
      y={controller.position.y}
      width={224}
      placement="auto"
      maxHeight={320}
    >
      {candidates.length ? (
        candidates.map((item) => (
          <MenuItem
            className={STAGE_MENU_ITEM_CLASS}
            key={item.id}
            onSelect={() => {
              onSelect(item.url)
              controller.close()
            }}
          >
            {item.label}
          </MenuItem>
        ))
      ) : (
        <div className="px-2 py-2 text-[11px] text-fg-subtle">
          {t('window.panoramaEmpty')}
        </div>
      )}
    </Menu>
  )
}
