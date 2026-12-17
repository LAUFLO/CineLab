import agentEn from './locales/en-US/agent.json'
import agentToolsEn from './locales/en-US/agent-tools.json'
import annotationEn from './locales/en-US/annotation.json'
import canvasEn from './locales/en-US/canvas.json'
import canvasDocEn from './locales/en-US/canvas-doc.json'
import canvasModelConfigEn from './locales/en-US/canvas-model-config.json'
import canvasMenuEn from './locales/en-US/canvas-menu.json'
import canvasModel3dEn from './locales/en-US/canvas-model3d.json'
import canvasNodeRunnerEn from './locales/en-US/canvas-node-runner.json'
import canvasOverlaysEn from './locales/en-US/canvas-overlays.json'
import canvasVideoOpEn from './locales/en-US/canvas-video-op.json'
import commonEn from './locales/en-US/common.json'
import contentEn from './locales/en-US/content.json'
import dialogEn from './locales/en-US/dialog.json'
import errorsEn from './locales/en-US/errors.json'
import errorsAppEn from './locales/en-US/errors-app.json'
import filmStudyEn from './locales/en-US/film-study.json'
import generationEn from './locales/en-US/generation.json'
import libraryEn from './locales/en-US/library.json'
import menuEn from './locales/en-US/menu.json'
import nodeOperationsEn from './locales/en-US/node-operations.json'
import panelsEn from './locales/en-US/panels.json'
import settingsEn from './locales/en-US/settings.json'
import stageEn from './locales/en-US/stage.json'
import studioEn from './locales/en-US/studio.json'
import agentZh from './locales/zh-CN/agent.json'
import agentToolsZh from './locales/zh-CN/agent-tools.json'
import annotationZh from './locales/zh-CN/annotation.json'
import canvasZh from './locales/zh-CN/canvas.json'
import canvasDocZh from './locales/zh-CN/canvas-doc.json'
import canvasModelConfigZh from './locales/zh-CN/canvas-model-config.json'
import canvasMenuZh from './locales/zh-CN/canvas-menu.json'
import canvasModel3dZh from './locales/zh-CN/canvas-model3d.json'
import canvasNodeRunnerZh from './locales/zh-CN/canvas-node-runner.json'
import canvasOverlaysZh from './locales/zh-CN/canvas-overlays.json'
import canvasVideoOpZh from './locales/zh-CN/canvas-video-op.json'
import commonZh from './locales/zh-CN/common.json'
import contentZh from './locales/zh-CN/content.json'
import dialogZh from './locales/zh-CN/dialog.json'
import errorsZh from './locales/zh-CN/errors.json'
import errorsAppZh from './locales/zh-CN/errors-app.json'
import filmStudyZh from './locales/zh-CN/film-study.json'
import generationZh from './locales/zh-CN/generation.json'
import libraryZh from './locales/zh-CN/library.json'
import menuZh from './locales/zh-CN/menu.json'
import nodeOperationsZh from './locales/zh-CN/node-operations.json'
import panelsZh from './locales/zh-CN/panels.json'
import settingsZh from './locales/zh-CN/settings.json'
import stageZh from './locales/zh-CN/stage.json'
import studioZh from './locales/zh-CN/studio.json'

export const NAMESPACES = [
  'common',
  'settings',
  'annotation',
  'canvas',
  'canvas-doc',
  'canvas-model-config',
  'canvas-menu',
  'canvas-model3d',
  'canvas-node-runner',
  'canvas-overlays',
  'canvas-video-op',
  'generation',
  'library',
  'studio',
  'stage',
  'film-study',
  'agent',
  'agent-tools',
  'menu',
  'node-operations',
  'panels',
  'errors',
  'errors-app',
  'content',
  'dialog'
] as const

export const resources = {
  'zh-CN': {
    common: commonZh,
    settings: settingsZh,
    annotation: annotationZh,
    canvas: canvasZh,
    'canvas-doc': canvasDocZh,
    'canvas-model-config': canvasModelConfigZh,
    'canvas-menu': canvasMenuZh,
    'canvas-model3d': canvasModel3dZh,
    'canvas-node-runner': canvasNodeRunnerZh,
    'canvas-overlays': canvasOverlaysZh,
    'canvas-video-op': canvasVideoOpZh,
    generation: generationZh,
    library: libraryZh,
    studio: studioZh,
    stage: stageZh,
    'film-study': filmStudyZh,
    agent: agentZh,
    'agent-tools': agentToolsZh,
    menu: menuZh,
    'node-operations': nodeOperationsZh,
    panels: panelsZh,
    errors: errorsZh,
    'errors-app': errorsAppZh,
    content: contentZh,
    dialog: dialogZh
  },
  'en-US': {
    common: commonEn,
    settings: settingsEn,
    annotation: annotationEn,
    canvas: canvasEn,
    'canvas-doc': canvasDocEn,
    'canvas-model-config': canvasModelConfigEn,
    'canvas-menu': canvasMenuEn,
    'canvas-model3d': canvasModel3dEn,
    'canvas-node-runner': canvasNodeRunnerEn,
    'canvas-overlays': canvasOverlaysEn,
    'canvas-video-op': canvasVideoOpEn,
    generation: generationEn,
    library: libraryEn,
    studio: studioEn,
    stage: stageEn,
    'film-study': filmStudyEn,
    agent: agentEn,
    'agent-tools': agentToolsEn,
    menu: menuEn,
    'node-operations': nodeOperationsEn,
    panels: panelsEn,
    errors: errorsEn,
    'errors-app': errorsAppEn,
    content: contentEn,
    dialog: dialogEn
  }
} as const
