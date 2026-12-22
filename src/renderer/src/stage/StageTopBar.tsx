import { useTranslation } from 'react-i18next'
import type { DirectorStageDoc, StageCamera } from '@shared/stage-schema'
import { Icon } from '../components/Icon'
import { SaveStatus, type SaveState } from '../components/SaveStatus'
import { Button } from '../components/ui'
import type {
  StageDrawMode,
  StagePlaybackScope,
  StageViewMode
} from './stageStore'
import { useStageStore } from './stageStore'
import {
  StageGenerateMenu,
  StageImportMenu,
  StageLightingMenu,
  StageOutputMenu,
  StagePanoramaMenu,
  StagePathMenu
} from './StageMenus'
import { ICON_BUTTON_CLASS, VIEW_SWITCH_CLASS } from './stageStyles'
import { useAnchoredMenu } from './useAnchoredMenu'

export interface StageTopBarProps {
  doc: DirectorStageDoc | null
  loading: boolean
  saveState: SaveState
  saveLabels: Record<SaveState, string>
  onRetrySave: () => void
  onClose: () => void
  viewMode: StageViewMode
  onSetViewMode: (mode: StageViewMode) => void
  playbackScope: StagePlaybackScope
  onSetPlaybackScope: (scope: StagePlaybackScope) => void
  activeCamera: StageCamera | undefined
  lightingPreset: string
  onLightingPreset: (presetId: string) => void
  importing: boolean
  generatingScene: boolean
  onImportReference: () => void
  onImportModel: () => void
  drawMode: StageDrawMode
  onSetDrawMode: (mode: StageDrawMode) => void
  canGenerate: boolean
  onGenerate: () => void
  sceneModelKey: string
  onSceneModelKey: (key: string) => void
  sceneModelOptions: Array<{ value: string; label: string }>
  exporting: boolean
  exportProgress: number
  onExportAction: () => void
  capturing: boolean
  onCapture: () => void
  panoramaCandidates: Array<{ id: string; label: string; url: string }>
  onPanoramaSelect: (url: string) => void
}

export function StageTopBar(props: StageTopBarProps) {
  const { t } = useTranslation('stage')
  const lightingMenu = useAnchoredMenu()
  const importMenu = useAnchoredMenu()
  const pathMenu = useAnchoredMenu()
  const generateMenu = useAnchoredMenu()
  const outputMenu = useAnchoredMenu()
  const panoramaMenu = useAnchoredMenu()

  const { doc } = props
  const importDisabled = !doc || props.importing || props.generatingScene
  const generateDisabled = !doc || props.generatingScene || !props.canGenerate

  return (
    <header className="flex min-w-0 items-center gap-2 rounded-card border border-border bg-surface px-2.5 [grid-area:top]">
      <div className="flex min-w-0 shrink-0 items-baseline gap-1.5">
        <span className="max-w-[180px] truncate text-[13px] font-semibold">
          {doc?.name ?? t('window.title')}
        </span>
        <SaveStatus
          state={props.loading ? 'saving' : props.saveState}
          labels={props.saveLabels}
          onRetry={props.onRetrySave}
          retryLabel={t('window.retrySave')}
        />
      </div>

      <div className="flex min-w-0 flex-1 items-center justify-center gap-2">
        <div
          className="flex overflow-hidden rounded-md border border-border"
          role="group"
          aria-label={t('window.viewGroup')}
        >
          <Button
            type="button"
            variant="ghost"
            size="none"
            className={VIEW_SWITCH_CLASS}
            data-active={props.viewMode === 'director' ? '' : undefined}
            onClick={() => props.onSetViewMode('director')}
          >
            {t('window.directorView')}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="none"
            className={VIEW_SWITCH_CLASS}
            data-active={props.viewMode === 'camera' ? '' : undefined}
            onClick={() => props.onSetViewMode('camera')}
            disabled={!doc || doc.cameras.length === 0}
          >
            {t('window.cameraView')}
          </Button>
        </div>
        <div
          className="flex overflow-hidden rounded-md border border-border"
          role="group"
          aria-label={t('window.playbackScope')}
        >
          <Button
            type="button"
            variant="ghost"
            size="none"
            className={VIEW_SWITCH_CLASS}
            data-active={props.playbackScope === 'shot' ? '' : undefined}
            onClick={() => {
              useStageStore.getState().pause()
              props.onSetPlaybackScope('shot')
            }}
          >
            {t('window.scopeShot')}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="none"
            className={VIEW_SWITCH_CLASS}
            data-active={props.playbackScope === 'program' ? '' : undefined}
            onClick={() => {
              useStageStore.getState().pause()
              props.onSetPlaybackScope('program')
            }}
            disabled={!doc}
          >
            {t('window.scopeProgram')}
          </Button>
        </div>
        <span className="hidden max-w-[160px] truncate text-[11px] text-fg-subtle min-[1100px]:inline">
          {props.activeCamera
            ? `${props.activeCamera.name} · ${props.activeCamera.fov}°`
            : t('window.noCamera')}
        </span>
      </div>

      <div className="relative flex shrink-0 items-center gap-1.5">
        <StageLightingMenu
          controller={lightingMenu}
          activePreset={props.lightingPreset}
          onSelect={props.onLightingPreset}
        />
        <StageImportMenu
          controller={importMenu}
          panoramaController={panoramaMenu}
          disabled={importDisabled}
          importing={props.importing}
          onImportReference={props.onImportReference}
          onImportModel={props.onImportModel}
        />
        <StagePathMenu
          controller={pathMenu}
          drawMode={props.drawMode}
          onSelect={props.onSetDrawMode}
        />
        <StageGenerateMenu
          controller={generateMenu}
          generateDisabled={generateDisabled}
          generating={props.generatingScene}
          canGenerate={props.canGenerate}
          onGenerate={props.onGenerate}
          sceneModelKey={props.sceneModelKey}
          onSelectModel={props.onSceneModelKey}
          modelOptions={props.sceneModelOptions}
        />
        <StageOutputMenu
          controller={outputMenu}
          doc={doc}
          exporting={props.exporting}
          exportProgress={props.exportProgress}
          playbackScope={props.playbackScope}
          capturing={props.capturing}
          onExportAction={props.onExportAction}
          onCapture={props.onCapture}
        />
        <StagePanoramaMenu
          controller={panoramaMenu}
          candidates={props.panoramaCandidates}
          onSelect={props.onPanoramaSelect}
        />
        <Button
          type="button"
          variant="ghost"
          size="none"
          className={ICON_BUTTON_CLASS}
          onClick={props.onClose}
          title={t('window.close')}
        >
          <Icon name="close" size={16} />
        </Button>
      </div>
    </header>
  )
}
