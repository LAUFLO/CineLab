import { useCallback, useEffect, useState } from 'react'
import type { CanvasCommand } from '@shared/canvas-commands'
import type { MobileCanvasPush } from '@shared/mobile-schema'
import { mobileApi, type MobileEvent } from './api'
import { detectPaired } from './pairing'
import { MobileCanvas } from './MobileCanvas'
import { RemotePanel } from './RemotePanel'
import { MobileAgent } from './MobileAgent'

type TabId = 'canvas' | 'agent' | 'panel'

interface RecentProjectItem {
  path: string
  name: string
  lastOpenedAt?: string
}

export function App() {
  const [paired, setPaired] = useState<boolean | null>(null)
  const [tab, setTab] = useState<TabId>('canvas')
  const [connected, setConnected] = useState(false)
  const [canvas, setCanvas] = useState<MobileCanvasPush | null>(null)
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null)
  const [commandError, setCommandError] = useState<string | null>(null)
  const [projectMenuOpen, setProjectMenuOpen] = useState(false)
  const [recentProjects, setRecentProjects] = useState<RecentProjectItem[]>([])
  const [canvasIds, setCanvasIds] = useState<string[]>([])

  useEffect(() => {
    let alive = true
    void detectPaired().then((ok) => {
      if (!alive) return
      setPaired(ok)
      if (ok) mobileApi.connect()
    })
    return () => {
      alive = false
      mobileApi.close()
    }
  }, [])

  useEffect(() => {
    const off = mobileApi.on((event: MobileEvent) => {
      if (event.type === 'connection') {
        const next = Boolean((event as { connected?: boolean }).connected)
        setConnected(next)
        if (next) {
          void mobileApi
            .getCanvas()
            .then((state) => {
              if (state) setCanvas(state)
            })
            .catch(() => undefined)
        }
      } else if (event.type === 'canvas.state') {
        const next = (event as { state?: MobileCanvasPush }).state
        if (next) setCanvas(next)
      }
    })
    return off
  }, [])

  // 主题跟随桌面端（推送 theme 同步到 document 属性，tokens.css 双主题变量生效）
  useEffect(() => {
    if (canvas?.theme) {
      document.documentElement.dataset.theme = canvas.theme
    }
  }, [canvas?.theme])

  const loadSwitcherData = useCallback(async () => {
    try {
      const [projects, canvases] = await Promise.all([
        mobileApi.fetchJson<RecentProjectItem[]>('/api/projects'),
        mobileApi.fetchJson<string[]>('/api/canvases')
      ])
      setRecentProjects(Array.isArray(projects) ? projects : [])
      setCanvasIds(Array.isArray(canvases) ? canvases : [])
    } catch {
      // 拉取失败保留旧数据
    }
  }, [])

  const sendCommands = useCallback(async (commands: CanvasCommand[]) => {
    setCommandError(null)
    try {
      await mobileApi.sendCanvasCommand(commands)
    } catch (error) {
      setCommandError(error instanceof Error ? error.message : String(error))
      throw error
    }
  }, [])

  const runOperation = useCallback(async (nodeId: string, operationId?: string) => {
    setCommandError(null)
    try {
      await mobileApi.runOperation(nodeId, operationId)
    } catch (error) {
      setCommandError(error instanceof Error ? error.message : String(error))
      throw error
    }
  }, [])

  const handleOpenProject = useCallback(
    async (path: string) => {
      setProjectMenuOpen(false)
      setCommandError(null)
      try {
        await mobileApi.fetchJson('/api/projects/open', {
          method: 'POST',
          body: JSON.stringify({ path })
        })
      } catch (error) {
        setCommandError(error instanceof Error ? error.message : String(error))
      }
    },
    []
  )

  const handleSwitchCanvas = useCallback(async (canvasId: string) => {
    setProjectMenuOpen(false)
    setCommandError(null)
    try {
      await mobileApi.fetchJson('/api/canvases/switch', {
        method: 'POST',
        body: JSON.stringify({ canvasId })
      })
    } catch (error) {
      setCommandError(error instanceof Error ? error.message : String(error))
    }
  }, [])

  if (paired === null) {
    return (
      <div style={{ padding: 24, color: 'var(--text-2)' }}>正在确认配对状态…</div>
    )
  }

  if (!paired) {
    return (
      <div style={{ padding: 24, lineHeight: 1.7 }}>
        <h2 style={{ marginTop: 0 }}>尚未配对</h2>
        <p style={{ color: 'var(--text-2)' }}>
          请在电脑端 CineLab「设置 → 移动端配对」生成二维码，用手机相机扫码打开本页完成配对。
        </p>
      </div>
    )
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100dvh' }}>
      <header
        style={{
          height: 48,
          flex: 'none',
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          padding: '0 12px',
          background: 'color-mix(in srgb, var(--surface) 82%, transparent)',
          backdropFilter: 'blur(12px) saturate(1.4)',
          WebkitBackdropFilter: 'blur(12px) saturate(1.4)',
          borderBottom: '1px solid var(--border)'
        }}
      >
        <div
          style={{
            flex: 1,
            minWidth: 0,
            fontSize: 14,
            fontWeight: 600,
            color: 'var(--text-1)',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap'
          }}
        >
          {canvas?.projectName ?? '当前项目'}
        </div>
        <nav className="cm-segtab" aria-label="主导航">
          <button
            type="button"
            data-active={tab === 'canvas' || undefined}
            onClick={() => setTab('canvas')}
          >
            画布
          </button>
          <button
            type="button"
            data-active={tab === 'agent' || undefined}
            onClick={() => setTab('agent')}
          >
            对话
          </button>
          <button
            type="button"
            data-active={tab === 'panel' || undefined}
            onClick={() => setTab('panel')}
          >
            面板
          </button>
        </nav>
        <button
          type="button"
          className="cm-btn cm-btn-sm"
          onClick={() => {
            setProjectMenuOpen((v) => !v)
            if (!projectMenuOpen) void loadSwitcherData()
          }}
        >
          切换项目
        </button>
      </header>

      {projectMenuOpen ? (
        <div
          style={{
            position: 'absolute',
            top: 56,
            right: 12,
            zIndex: 320,
            width: 'min(320px, calc(100vw - 24px))',
            maxHeight: '60vh',
            overflowY: 'auto',
            background: 'var(--surface-raised)',
            border: '1px solid var(--border)',
            borderRadius: 12,
            boxShadow: 'var(--shadow-float)',
            padding: 10,
            display: 'flex',
            flexDirection: 'column',
            gap: 10
          }}
        >
          <div>
            <p style={{ margin: '0 0 6px', fontSize: 12, color: 'var(--text-2)' }}>项目</p>
            {recentProjects.length === 0 ? (
              <p style={{ fontSize: 13, color: 'var(--text-2)', margin: 0 }}>暂无最近项目</p>
            ) : (
              recentProjects.map((project) => (
                <button
                  key={project.path}
                  type="button"
                  onClick={() => void handleOpenProject(project.path)}
                  style={{
                    display: 'block',
                    width: '100%',
                    textAlign: 'left',
                    background: 'transparent',
                    border: 0,
                    color: 'var(--text-1)',
                    borderRadius: 8,
                    padding: '8px 6px',
                    font: 'inherit',
                    fontSize: 13,
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap'
                  }}
                >
                  {project.name}
                </button>
              ))
            )}
          </div>
          <div>
            <p style={{ margin: '0 0 6px', fontSize: 12, color: 'var(--text-2)' }}>画布</p>
            {canvasIds.length === 0 ? (
              <p style={{ fontSize: 13, color: 'var(--text-2)', margin: 0 }}>当前项目暂无其他画布</p>
            ) : (
              canvasIds.map((id) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => void handleSwitchCanvas(id)}
                  style={{
                    display: 'block',
                    width: '100%',
                    textAlign: 'left',
                    background: id === canvas?.canvasId ? 'var(--surface-hover)' : 'transparent',
                    border: 0,
                    color: 'var(--text-1)',
                    borderRadius: 8,
                    padding: '8px 6px',
                    font: 'inherit',
                    fontSize: 13
                  }}
                >
                  {id}
                </button>
              ))
            )}
          </div>
        </div>
      ) : null}

      {!connected ? <div className="cm-offline">已断开，正在重试…</div> : null}
      {commandError ? (
        <div className="cm-offline" role="alert" style={{ background: 'var(--danger)', color: 'var(--text-inverse)' }}>
          {commandError}
        </div>
      ) : null}
      <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
        {tab === 'canvas' ? (
          <MobileCanvas
            state={canvas}
            selectedNodeId={selectedNodeId}
            onSelect={setSelectedNodeId}
            onSendCommands={sendCommands}
            onRun={runOperation}
          />
        ) : null}
        {tab === 'agent' ? (
          <MobileAgent canvas={canvas} selectedNodeId={selectedNodeId} />
        ) : null}
        {tab === 'panel' ? <RemotePanel state={canvas} /> : null}
      </div>
    </div>
  )
}