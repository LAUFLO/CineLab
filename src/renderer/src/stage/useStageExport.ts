import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { buildProgramTimeline } from '@shared/stage-program'
import { isStageNode, useCanvasStore } from '../stores/canvas'
import { useUIStore } from '../stores/ui'
import { exportStagePreviewToCanvas } from './preview-runner'
import type { StageExportSettings } from './stageExportSettings'
import { useStageStore } from './stageStore'

export interface StageExportController {
  exporting: boolean
  exportProgress: number
  exportDialogOpen: boolean
  exportConfirmOpen: boolean
  openExportDialog: () => void
  closeExportDialog: () => void
  closeExportConfirm: () => void
  confirmLongExport: () => void
  handleExportRequest: (settings: StageExportSettings) => void
  handleExportAction: () => void
}

/**
 * 导演台导出流程（桌面 StageWindow 与移动端 StageLayout 共用）：
 * 导出设置对话框 → 超时拦截 / 长导出确认 → 渲染导出 → 进度 / 取消 → 成片节点回画布。
 */
export function useStageExport(): StageExportController {
  const { t } = useTranslation('stage')
  const exporting = useStageStore((state) => state.exporting)
  const [exportProgress, setExportProgress] = useState(0)
  const [exportDialogOpen, setExportDialogOpen] = useState(false)
  const [exportConfirmOpen, setExportConfirmOpen] = useState(false)
  const [pendingExport, setPendingExport] =
    useState<StageExportSettings | null>(null)

  useEffect(() => {
    return window.api.stage.onExportProgress((progress) => {
      const current = useStageStore.getState()
      if (current.doc?.stageId !== progress.stageId) return
      setExportProgress(
        progress.total > 0 ? progress.frame / progress.total : 0
      )
    })
  }, [])

  const exportDurationMs = useCallback(
    (settings: StageExportSettings): number => {
      const state = useStageStore.getState()
      if (!state.doc) return 0
      const total =
        settings.scope === 'program'
          ? buildProgramTimeline(state.doc).durationMs
          : (state.doc.shots.find((item) => item.id === state.selectedShotId)
              ?.durationMs ?? 0)
      if (!settings.useRange) return total
      const start = Math.max(
        0,
        Math.min(settings.rangeStartSec * 1000, total)
      )
      const endSec =
        settings.rangeEndSec > 0 ? settings.rangeEndSec : total / 1000
      const end = Math.max(start, Math.min(endSec * 1000, total))
      return end - start
    },
    []
  )

  const openExportDialog = useCallback((): void => {
    if (exporting) return
    const state = useStageStore.getState()
    if (!state.doc) {
      useStageStore.setState({ error: t('window.errorOpenScene') })
      return
    }
    setExportDialogOpen(true)
  }, [exporting, t])

  const doExport = useCallback(
    async (settings: StageExportSettings): Promise<void> => {
      if (exporting) return
      const state = useStageStore.getState()
      if (!state.doc || !state.nodeId) {
        useStageStore.setState({ error: t('window.errorOpenScene') })
        return
      }
      const scope = settings.scope
      if (scope === 'shot' && !state.selectedShotId) {
        useStageStore.setState({ error: t('window.errorNoShot') })
        return
      }
      if (
        scope === 'program' &&
        buildProgramTimeline(state.doc).durationMs <= 0
      ) {
        useStageStore.setState({ error: t('window.errorNoProgramShots') })
        return
      }

      const stageNode = useCanvasStore
        .getState()
        .nodes.find((node) => node.id === state.nodeId)
      if (!stageNode || !isStageNode(stageNode)) return

      const shot =
        scope === 'shot'
          ? state.doc.shots.find((item) => item.id === state.selectedShotId)
          : undefined
      const shotName = shot
        ? shot.name?.trim() || `镜头 ${state.doc.shots.indexOf(shot) + 1}`
        : undefined
      const startMs = settings.useRange
        ? Math.round(settings.rangeStartSec * 1000)
        : undefined
      const endMs =
        settings.useRange && settings.rangeEndSec > 0
          ? Math.round(settings.rangeEndSec * 1000)
          : undefined
      const withExtras = scope === 'program' && !settings.useRange

      useStageStore.getState().setExporting(true)
      setExportProgress(0)
      useUIStore
        .getState()
        .showToast(t('window.exportingToast'))
      try {
        const result = await exportStagePreviewToCanvas({
          stageNodeId: stageNode.id,
          stageId: state.doc.stageId,
          scope,
          ...(scope === 'shot'
            ? { shotId: state.selectedShotId ?? undefined }
            : {}),
          ...(shotName ? { shotName } : {}),
          stageName: state.doc.name,
          resolution: settings.resolution,
          fps: settings.fps,
          quality: settings.quality,
          hardware: settings.hardware,
          ...(withExtras
            ? {
                items: settings.items,
                frameDensity: settings.frameDensity
              }
            : {}),
          ...(startMs !== undefined ? { startMs } : {}),
          ...(endMs !== undefined ? { endMs } : {})
        })

        const firstNodeId = result.nodeIds[0]
        const message =
          result.nodeIds.length > 0
            ? scope === 'program'
              ? t('window.exportProgramDone')
              : t('window.exportShotDone')
            : t('window.exportDone')
        useUIStore.getState().showToast(
          message,
          'info',
          firstNodeId
            ? {
                label: t('window.viewNode'),
                onClick: () => {
                  const canvas = useCanvasStore.getState()
                  canvas.clearSelection()
                  canvas.onNodesChange([
                    { id: firstNodeId, type: 'select', selected: true }
                  ])
                  useUIStore.getState().requestFitView()
                }
              }
            : undefined
        )
      } catch (exportError) {
        const message =
          exportError instanceof Error
            ? exportError.message
            : t('window.exportFailed')
        // 主进程取消导出时抛出中文「导出已取消」，按原文匹配，不做翻译
        if (message.includes('取消')) {
          useUIStore.getState().showToast(t('window.exportCanceled'))
        } else {
          useStageStore.setState({ error: message })
        }
      } finally {
        useStageStore.getState().setExporting(false)
      }
    },
    [exporting, t]
  )

  const handleExportRequest = useCallback(
    (settings: StageExportSettings): void => {
      setExportDialogOpen(false)
      const seconds = exportDurationMs(settings) / 1000
      if (seconds > 1800) {
        useStageStore.setState({
          error: t('window.errorTooLong')
        })
        return
      }
      if (seconds > 300) {
        setPendingExport(settings)
        setExportConfirmOpen(true)
        return
      }
      void doExport(settings)
    },
    [doExport, exportDurationMs, t]
  )

  const handleExportAction = useCallback((): void => {
    if (exporting) {
      const stageId = useStageStore.getState().doc?.stageId
      if (stageId) void window.api.stage.cancelExport(stageId)
      return
    }
    openExportDialog()
  }, [exporting, openExportDialog])

  const confirmLongExport = useCallback((): void => {
    setExportConfirmOpen(false)
    const settings = pendingExport
    setPendingExport(null)
    if (settings) void doExport(settings)
  }, [doExport, pendingExport])

  return {
    exporting,
    exportProgress,
    exportDialogOpen,
    exportConfirmOpen,
    openExportDialog,
    closeExportDialog: () => setExportDialogOpen(false),
    closeExportConfirm: () => setExportConfirmOpen(false),
    confirmLongExport,
    handleExportRequest,
    handleExportAction
  }
}
