import { useTranslation } from 'react-i18next'
import { buildProgramTimeline } from '@shared/stage-program'
import { Button, Dialog } from '../components/ui'
import { StageExportDialog } from './StageExportDialog'
import { useStageStore } from './stageStore'
import type { StageCanvasBridge } from './useStageCanvasBridge'
import type { StageExportController } from './useStageExport'

/** 导出相关浮层：长导出确认 + 导出设置对话框（桌面与移动共用） */
export function StageExportOverlays({
  controller
}: {
  controller: StageExportController
}) {
  const { t } = useTranslation('stage')
  const doc = useStageStore((state) => state.doc)
  const selectedShotId = useStageStore((state) => state.selectedShotId)
  const playbackScope = useStageStore((state) => state.playbackScope)
  const programDurationMs = doc ? buildProgramTimeline(doc).durationMs : 0

  return (
    <>
      <Dialog
        open={controller.exportConfirmOpen}
        onClose={controller.closeExportConfirm}
        title={t('window.exportLongTitle')}
        size="sm"
        footer={
          <div className="flex items-center justify-end gap-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={controller.closeExportConfirm}
            >
              {t('window.cancel')}
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={controller.confirmLongExport}
            >
              {t('window.continueExport')}
            </Button>
          </div>
        }
      >
        <p className="text-xs leading-relaxed text-fg-muted">
          {t('window.exportLongBody')}
        </p>
      </Dialog>
      <StageExportDialog
        open={controller.exportDialogOpen}
        onClose={controller.closeExportDialog}
        defaultScope={playbackScope}
        shotAvailable={Boolean(selectedShotId)}
        programAvailable={programDurationMs > 0}
        maxDurationSec={
          doc
            ? playbackScope === 'program'
              ? programDurationMs / 1000
              : (doc.shots.find((item) => item.id === selectedShotId)
                  ?.durationMs ?? 0) / 1000
            : 0
        }
        onExport={controller.handleExportRequest}
      />
    </>
  )
}

/** 场景图 → 白模首次隐私确认（桌面与移动共用） */
export function StagePrivacyDialog({
  bridge
}: {
  bridge: StageCanvasBridge
}) {
  const { t } = useTranslation('stage')
  return (
    <Dialog
      open={bridge.privacyOpen}
      onClose={() => bridge.setPrivacyOpen(false)}
      title={t('window.privacyTitle')}
      size="sm"
      footer={
        <div className="flex items-center justify-end gap-2">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => bridge.setPrivacyOpen(false)}
          >
            {t('window.cancel')}
          </Button>
          <Button
            variant="primary"
            size="sm"
            onClick={() => bridge.confirmPrivacy()}
          >
            {t('window.continue')}
          </Button>
        </div>
      }
    >
      <p className="text-xs leading-relaxed text-fg-muted">
        {t('window.privacyBody')}
      </p>
    </Dialog>
  )
}
