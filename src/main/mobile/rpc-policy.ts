/**
 * 通道策略：用户已确认移动端即完整控制端，业务通道全量放行。
 * 只有两类例外：
 * - web-adapter：浏览器里必须换实现（原生文件选择/保存对话框/剪贴板），由前端垫片处理；
 * - noop：Web 里无意义的窗口行为（托盘/缩放/关闭确认/通知）。
 * 其余（含以后新增的）默认直通主进程。
 */
export type ChannelKind = 'passthrough' | 'web-adapter' | 'noop'

const WEB_ADAPTER_CHANNELS = new Set<string>([
  'project:import-assets',
  'project:pick-create',
  'project:pick-open',
  'library:pick-image-data-url',
  'library:pick-palette-source',
  'library:pick-pose-image',
  'library:pick-root',
  'library:pick-style-cover',
  'library:import-assets',
  'library:choose-root',
  'export:pick-file',
  'scene:pick-image',
  'scene:pick-model',
  'scene:upload-image',
  'scene:upload-asset',
  'skills:pick-import',
  'skills:import-install',
  'skills:upload-files',
  'settings:choose-project-dir',
  'settings:import-preferences',
  'settings:export-preferences',
  'settings:download-model-skill',
  'film-study:export-bundle',
  'workflow:import',
  'team:import-project',
  'team:download-deployment-sop',
  'team:export-project',
  'team:export-library-asset',
  'team:download-library-asset',
  'team:download-media-task',
  'team:download-team-workflow-package',
  'team:save-team-workflow'
])

const NOOP_CHANNELS = new Set<string>([
  'app:set-zoom',
  'app:confirm-close',
  'app:hide-to-tray',
  'app:restore-window',
  'window:minimize',
  'window:maximize',
  'window:close'
])

export function channelKind(channel: string): ChannelKind {
  if (WEB_ADAPTER_CHANNELS.has(channel)) return 'web-adapter'
  if (NOOP_CHANNELS.has(channel)) return 'noop'
  return 'passthrough'
}

