import { useTimelineStore } from '../../stores/timeline'
import { useTimelineExport } from '../useTimelineExport'

/**
 * 移动端导出适配：复用桌面导出的保存→暂停→进度→取消→成片回写流程，
 * 数据源为当前打开剪辑室的时间线 store。
 */
export function useMobileStudioExport() {
  const controller = useTimelineExport({
    nodeId: null,
    resolveDoc: async () => useTimelineStore.getState().doc,
    saveBeforeExport: true
  })
  return {
    ...controller,
    exportFilm: controller.exportFilm
  }
}
