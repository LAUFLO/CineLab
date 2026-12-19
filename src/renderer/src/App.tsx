import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode
} from 'react'
import { useTranslation } from 'react-i18next'
import { translateError } from './i18n/translate-error'
import { BottomBar } from './canvas/BottomBar'
import { Canvas } from './canvas/Canvas'
import { StatusBar } from './canvas/StatusBar'
import { WorkflowSaveDialog } from './canvas/WorkflowSaveDialog'
import { TopBar } from './canvas/TopBar'
import { AppTooltip } from './components/AppTooltip'
import { BrandWordmark } from './components/Brand'
import { ErrorBoundary } from './components/ErrorBoundary'
import { Toast } from './components/Toast'
import { ProjectConflictBanner } from './components/ProjectConflictBanner'
import { ProjectReadOnlyBanner } from './components/ProjectReadOnlyBanner'
import { WindowControls } from './components/WindowControls'
import { ConfirmDialog } from './panels/ConfirmDialog'
import { CloseConfirmDialog } from './components/CloseConfirmDialog'
import { LibraryPanel } from './panels/LibraryPanel'
import { ToolbarSettings } from './canvas/nodes/ToolbarSettings'
import { ProjectCenter } from './panels/ProjectCenter'
import { SettingsPanel } from './panels/SettingsPanel'
const StudioWindow = lazy(() =>
  import('./studio/StudioWindow').then((module) => ({
    default: module.StudioWindow
  }))
)
const StageWindow = lazy(() =>
  import('./stage/StageWindow').then((module) => ({
    default: module.StageWindow
  }))
)
import { AgentPanel } from './agent/AgentPanel'
import { initAgentBridge } from './agent/commandHandlers'
import { initMcpCommandBridge } from './mcp/commandBridge'
import { shortcutMatches } from './shortcuts/useShortcut'
import { useAgentStore } from './agent/agentStore'
import { useAnnotationStore } from './stores/annotations'
import { useCanvasStore } from './stores/canvas'
import { useGenerationStore } from './stores/generation'
import { useGenerationHistoryStore } from './stores/generation-history'
import { useFilmStudyStore } from './stores/film-study'
import { usePreferencesStore } from './stores/preferences'
import { useComponentsStore } from './stores/components'
import { useProjectStore } from './stores/project'
import { useSettingsStore } from './stores/settings'
import { useTeamStore } from './stores/team'
import { useUIStore } from './stores/ui'
import { useUpdateStore } from './stores/update'
import { subscribeDepthTasks } from './stores/depth-tasks'
import {
  cancelAllTrackedStemTasks,
  subscribeStemTasks
} from './stores/stem-tasks'
import { subscribeVisionTasks } from './stores/vision-tasks'
import { useTheme } from './theme/useTheme'
import { isMobileWeb } from './lib/mobile-web'
import { useStudioStore } from './stores/studio'
import { useStageStore } from './stage/stageStore'
import {
  Button,
  LAYER,
  LayerGroupProvider,
  Toast as ToastView
} from './components/ui'

export default function App() {
  const { t } = useTranslation()
  const tRef = useRef(t)
  tRef.current = t
  const { resolved, toggle } = useTheme()

  const phase = useProjectStore((state) => state.phase)
  const bootstrap = useProjectStore((state) => state.bootstrap)
  const scheduleSave = useProjectStore((state) => state.scheduleSave)
  const error = useProjectStore((state) => state.error)
  const canvasId = useProjectStore((state) => state.canvasId)

  const nodes = useCanvasStore((state) => state.nodes)
  const edges = useCanvasStore((state) => state.edges)
  const hydrated = useCanvasStore((state) => state.hydrated)

  const studioOpen = useStudioStore((state) => state.open)
  const stageOpen = useStageStore((state) => state.open)
  const projectCenterOpen = useUIStore((state) => state.projectCenterOpen)
  const closeProjectCenter = useUIStore((state) => state.closeProjectCenter)

  const loadProviders = useSettingsStore((state) => state.load)
  const subscribeGeneration = useGenerationStore((state) => state.subscribe)
  const subscribeFilmStudy = useFilmStudyStore((state) => state.subscribe)
  const initUpdate = useUpdateStore((state) => state.init)
  const loadPreferences = usePreferencesStore((state) => state.load)
  const historyLimit = usePreferencesStore(
    (state) => state.preferences.generation.historyLimit
  )
  const closeDefaultAction = usePreferencesStore(
    (state) => state.preferences.project.closeDefaultAction
  )
  const [closeDialogOpen, setCloseDialogOpen] = useState(false)

  useEffect(() => {
    void loadPreferences()
  }, [loadPreferences])

  useEffect(() => {
    useGenerationHistoryStore.getState().trim()
  }, [historyLimit])

  const performClose = useCallback(
    async (action: 'background' | 'quit', remember: boolean): Promise<void> => {
      cancelAllTrackedStemTasks()
      try {
        await useProjectStore.getState().saveNow()
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        useUIStore
          .getState()
          .showToast(t('app.saveFailedBeforeClose', { message }), 'error')
        return
      }
      if (remember) {
        await usePreferencesStore
          .getState()
          .updateProject({ closeRememberBackground: true })
      }
      if (action === 'background') window.api.app.hideToTray()
      else window.api.app.quit()
    },
    [t]
  )

  useEffect(() => {
    const handleClose = (): void => {
      const settings = usePreferencesStore.getState().preferences.project
      if (settings.closeRememberBackground) {
        void performClose('background', false)
        return
      }
      if (!settings.confirmBeforeClose) {
        void performClose(settings.closeDefaultAction, false)
        return
      }
      setCloseDialogOpen(true)
    }
    const offClose = window.api.app.onCloseRequested(handleClose)
    const offQuit = window.api.app.onQuitRequested(() =>
      setCloseDialogOpen(true)
    )
    return () => {
      offClose()
      offQuit()
    }
  }, [performClose])

  useEffect(() => {
    void bootstrap()
  }, [bootstrap])

  // 移动 Web 端主题按钮通过窗口事件复用这里唯一的主题状态
  useEffect(() => {
    const onToggleTheme = (): void => toggle()
    window.addEventListener('cinelab:toggle-theme', onToggleTheme)
    return () => window.removeEventListener('cinelab:toggle-theme', onToggleTheme)
  }, [toggle])

  useEffect(() => {
    initUpdate()
  }, [initUpdate])

  useEffect(() => {
    void loadProviders()
  }, [loadProviders])

  useEffect(() => {
    return window.api.localAdapters.onChanged(() => {
      void loadProviders()
    })
  }, [loadProviders])

  useEffect(() => {
    return window.api.settings.onModelsChanged(() => {
      void loadProviders()
    })
  }, [loadProviders])

  useEffect(() => {
    const unsubscribe = subscribeGeneration()
    return unsubscribe
  }, [subscribeGeneration])

  useEffect(() => {
    const off = window.api.project.onCanvasChanged((payload) => {
      void useProjectStore.getState().applyRemoteCanvas(payload)
    })
    return off
  }, [])

  useEffect(() => {
    return window.api.project.onAnnotationsChanged((payload) => {
      useAnnotationStore.getState().applyRemoteAnnotations(payload)
    })
  }, [])

  useEffect(() => {
    const unsubscribe = subscribeFilmStudy()
    return unsubscribe
  }, [subscribeFilmStudy])

  useEffect(() => subscribeDepthTasks(), [])

  useEffect(() => subscribeVisionTasks(), [])

  useEffect(() => subscribeStemTasks(), [])

  useEffect(() => {
    const unsubscribeEvent = window.api.agent.onEvent((event) => {
      useAgentStore.getState().applyEvent(event)
    })
    const unsubscribeBridge = initAgentBridge()
    const onKeyDown = (event: KeyboardEvent): void => {
      if (shortcutMatches(event, 'app.agent.toggle')) {
        event.preventDefault()
        useAgentStore.getState().toggle()
      }
    }

    window.addEventListener('keydown', onKeyDown)
    return () => {
      unsubscribeEvent()
      unsubscribeBridge()
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [])

  useEffect(() => initMcpCommandBridge(), [])

  useEffect(() => {
    void useComponentsStore.getState().check()
  }, [])

  useEffect(() => {
    useTeamStore.getState().initRealtime()
  }, [])

  useEffect(() => {
    if (!hydrated || phase !== 'ready') return
    scheduleSave()
  }, [nodes, edges, hydrated, phase, scheduleSave])

  // 应用重启会清空内存中的任务队列；项目里遗留的 running/queued 节点不应永远显示生成中。
  // 本地视觉任务（抠像/去字幕等）和云端生成分开提示；不依赖 t，
  // 避免切换界面语言时重跑并误杀正在运行的本地任务。
  useEffect(() => {
    if (!hydrated || phase !== 'ready') return
    const state = useCanvasStore.getState()
    const running = useGenerationStore.getState().running
    const interrupted = state.nodes.filter(
      (node) =>
        node.type === 'cine' &&
        (node.data.status === 'running' || node.data.status === 'queued') &&
        !running[node.id]
    )
    void window.api.app.log(
      'info',
      `interrupted check running=${Object.keys(running).join(',')} nodes=${interrupted.length} total=${state.nodes.length}`
    )
    for (const node of interrupted) {
      const message = node.data.localTask
        ? tRef.current('app.localTaskInterrupted')
        : node.data.kind === 'study'
          ? tRef.current('app.studyInterrupted')
          : tRef.current('app.taskInterrupted')
      state.patchNodeData(node.id, { status: 'error', error: message })
    }
  }, [hydrated, phase])

  useEffect(() => {
    const onWheel = (event: WheelEvent): void => {
      const target = event.target
      if (!(target instanceof Element)) return

      let element: HTMLElement | null = target as HTMLElement
      while (element && element !== document.body) {
        const style = window.getComputedStyle(element)
        const scrollable =
          (style.overflowY === 'auto' || style.overflowY === 'scroll') &&
          element.scrollHeight > element.clientHeight
        if (scrollable) {
          event.stopPropagation()
          return
        }
        element = element.parentElement
      }
    }

    document.addEventListener('wheel', onWheel, {
      capture: true,
      passive: true
    })
    return () =>
      document.removeEventListener('wheel', onWheel, { capture: true })
  }, [])

  let content: ReactNode

  if (phase === 'loading') {
    content = (
      <div className="flex h-full w-full flex-col items-center justify-center gap-3 bg-canvas">
        <BrandWordmark
          height={22}
          className="text-[20px] font-bold tracking-[0.02em]"
        />
        <div className="text-[13px] text-fg-muted">
          {t('app.openingProject')}
        </div>
      </div>
    )
  } else if (phase === 'welcome') {
    content = <ProjectCenter />
  } else if (phase === 'error') {
    content = (
      <div className="flex h-full w-full flex-col items-center justify-center gap-3 bg-canvas">
        <BrandWordmark
          height={22}
          className="text-[20px] font-bold tracking-[0.02em]"
        />
        <div className="text-[13px] text-fg-muted">
          {t('app.projectOpenFailed')}
        </div>
        <div className="max-w-[520px] break-all text-center text-xs text-danger">
          {translateError(error, t)}
        </div>
        <Button
          type="button"
          variant="secondary"
          size="none"
          className="h-11 gap-2 !rounded-card bg-surface px-4 text-[13px] !font-normal hover:bg-surface-hover"
          onClick={() => void bootstrap()}
        >
          {t('actions.retry')}
        </Button>
      </div>
    )
  } else {
    content = (
      <div className="relative h-full w-full bg-canvas">
        <Canvas key={canvasId ?? 'canvas'} theme={resolved} />
        <TopBar />
        <ProjectReadOnlyBanner />
        <ProjectConflictBanner />
        {isMobileWeb() ? null : (
          <>
            <BottomBar />
            <StatusBar />
          </>
        )}
        <LibraryPanel />
        <ToolbarSettings />
        {projectCenterOpen ? (
          <ProjectCenter overlay onClose={closeProjectCenter} />
        ) : null}
        {error ? (
          <ToastView tone="error" className="animate-[toast-in_150ms_ease-out]">
            {error}
          </ToastView>
        ) : null}
      </div>
    )
  }

  return (
    <>
      <ErrorBoundary>{content}</ErrorBoundary>
      {phase === 'ready' ? null : (
        <div
          className="fixed inset-x-0 top-0 h-10 [-webkit-app-region:drag]"
          style={{ zIndex: LAYER.appDragStrip }}
        />
      )}
      <LayerGroupProvider group="settings">
        <SettingsPanel />
      </LayerGroupProvider>
      <ConfirmDialog />
      <CloseConfirmDialog
        open={closeDialogOpen}
        defaultAction={closeDefaultAction}
        onBackground={(remember) => {
          setCloseDialogOpen(false)
          void performClose('background', remember)
        }}
        onQuit={() => {
          setCloseDialogOpen(false)
          void performClose('quit', false)
        }}
        onCancel={() => setCloseDialogOpen(false)}
      />
      <WorkflowSaveDialog />
      {studioOpen ? (
        <LayerGroupProvider group="workbench">
          <Suspense fallback={null}>
            <StudioWindow />
          </Suspense>
        </LayerGroupProvider>
      ) : null}
      {stageOpen ? (
        <LayerGroupProvider group="workbench">
          <ErrorBoundary label={t('app.stageLoadFailed')}>
            <Suspense fallback={null}>
              <StageWindow />
            </Suspense>
          </ErrorBoundary>
        </LayerGroupProvider>
      ) : null}
      {phase === 'ready' ? <AgentPanel /> : null}
      <WindowControls theme={resolved} onToggleTheme={toggle} />
      <Toast />
      <AppTooltip />
    </>
  )
}
