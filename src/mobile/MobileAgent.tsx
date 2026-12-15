import { useCallback, useEffect, useRef, useState } from 'react'
import type { MobileCanvasPush } from '@shared/mobile-schema'
import { mobileApi } from './api'
import { mobileNodeTitle } from './MobileCanvas'

interface ChatMessage {
  id: string
  role: 'user' | 'assistant'
  content: string
}

interface SessionSummary {
  id: string
  title?: string
  updatedAt?: number
}

interface AttachmentDraft {
  nodeId: string
  name: string
  path: string
  scope: 'project'
  kind: 'image' | 'video' | 'audio'
}

export interface MobileAgentProps {
  canvas: MobileCanvasPush | null
  selectedNodeId: string | null
}

function extractRelativePath(url: string): string | null {
  const meta = /((?:assets|exports)[\\/].+)$/.exec(url.replace(/\\/g, '/'))
  return meta ? meta[1].split('/').join('/') : null
}

export function MobileAgent({ canvas, selectedNodeId }: MobileAgentProps) {
  const [sessions, setSessions] = useState<SessionSummary[]>([])
  const [sessionId, setSessionId] = useState<string | null>(null)
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [draft, setDraft] = useState('')
  const [attachments, setAttachments] = useState<AttachmentDraft[]>([])
  const [pickerOpen, setPickerOpen] = useState(false)
  const [streamText, setStreamText] = useState('')
  const [confirmRequest, setConfirmRequest] = useState<{
    turnId: string
    callId: string
    reason: string
  } | null>(null)
  const [busy, setBusy] = useState(false)
  const [errorText, setErrorText] = useState<string | null>(null)
  const bottomRef = useRef<HTMLDivElement | null>(null)

  const refreshSessions = useCallback(async () => {
    try {
      const list = await mobileApi.fetchJson<SessionSummary[]>('/api/agent/sessions')
      setSessions(Array.isArray(list) ? list : [])
    } catch {
      // 列表拉取失败保留旧列表
    }
  }, [])

  useEffect(() => {
    void refreshSessions()
  }, [refreshSessions])

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, streamText])

  const openSession = useCallback(async (id: string) => {
    setSessionId(id)
    setStreamText('')
    setConfirmRequest(null)
    try {
      const loaded = await mobileApi.fetchJson<{
        messages?: Array<{ id?: string; role?: string; content?: string }>
      }>(`/api/agent/sessions/${encodeURIComponent(id)}`)
      const history = (loaded.messages ?? []).flatMap((item, index) => {
        if (typeof item.content !== 'string') return []
        return [
          {
            id: item.id ?? `m-${index}`,
            role: item.role === 'user' ? ('user' as const) : ('assistant' as const),
            content: item.content
          }
        ]
      })
      setMessages(history)
    } catch (error) {
      setErrorText(error instanceof Error ? error.message : String(error))
    }
  }, [])

  const handleNewSession = useCallback(async () => {
    try {
      const created = await mobileApi.fetchJson<{ id: string }>('/api/agent/sessions', {
        method: 'POST',
        body: JSON.stringify({ title: '新对话' })
      })
      await refreshSessions()
      if (created.id) await openSession(created.id)
    } catch (error) {
      setErrorText(error instanceof Error ? error.message : String(error))
    }
  }, [openSession, refreshSessions])

  const handleSend = useCallback(async () => {
    const text = draft.trim()
    if (!text || busy) return
    setErrorText(null)
    setBusy(true)
    setDraft('')
    setMessages((prev) => [
      ...prev,
      { id: `u-${Date.now()}`, role: 'user', content: text }
    ])
    try {
      const result = await mobileApi.fetchJson<{ turnId?: string }>('/api/agent/chat', {
        method: 'POST',
        body: JSON.stringify({
          profileId: 'canvas',
          permissionMode: 'current',
          message: text,
          canvasId: canvas?.canvasId ?? '',
          selectedNodeIds: selectedNodeId ? [selectedNodeId] : [],
          ...(sessionId ? { sessionId } : {}),
          ...(attachments.length > 0 ? { attachments } : {})
        })
      })
      if (result?.turnId) setActiveTurnRef.current = result.turnId
      setAttachments([])
    } catch (error) {
      setErrorText(error instanceof Error ? error.message : String(error))
    } finally {
      setBusy(false)
    }
  }, [attachments, busy, canvas?.canvasId, draft, selectedNodeId, sessionId])

  const activeTurnRef = useRef<string | null>(null)

  useEffect(() => {
    const off = mobileApi.on((event) => {
      if (event.type === 'agent.event') {
        const payload = (event as { event?: Record<string, unknown> }).event
        if (!payload || typeof payload !== 'object') return
        const type = String(payload.type ?? '')
        if (type === 'text_delta' && typeof payload.text === 'string') {
          setStreamText((prev) => prev + payload.text)
        } else if (type === 'text' && typeof payload.text === 'string') {
          setStreamText(String(payload.text))
        } else if (type === 'confirm_request') {
          setConfirmRequest({
            turnId: String(payload.turnId ?? activeTurnRef.current ?? ''),
            callId: String((payload.call as { id?: string } | undefined)?.id ?? ''),
            reason: String(payload.reason ?? '')
          })
        } else if (type === 'turn_end') {
          setStreamText((prev) => {
            if (prev) {
              setMessages((items) => [
                ...items,
                { id: `a-${Date.now()}`, role: 'assistant', content: prev }
              ])
            }
            return ''
          })
          setConfirmRequest(null)
        }
      }
    })
    return off
  }, [])

  const nodesWithOutput = (canvas?.nodes ?? []).filter((node) => {
    const data = node.data as { outputUrl?: unknown; outputs?: unknown }
    if (typeof data.outputUrl === 'string' && data.outputUrl) return true
    return Array.isArray(data.outputs) && data.outputs.length > 0
  })

  const toggleAttach = (nodeId: string) => {
    setAttachments((prev) => {
      if (prev.some((item) => item.nodeId === nodeId)) {
        return prev.filter((item) => item.nodeId !== nodeId)
      }
      if (prev.length >= 8) return prev
      const node = canvas?.nodes.find((item) => item.id === nodeId)
      if (!node) return prev
      const data = node.data as {
        kind?: unknown
        outputUrl?: unknown
        outputs?: Array<{ url?: unknown }>
      }
      const rawUrl =
        typeof data.outputUrl === 'string'
          ? data.outputUrl
          : typeof data.outputs?.[0]?.url === 'string'
            ? String(data.outputs[0].url)
            : ''
      const path = extractRelativePath(rawUrl)
      if (!path) return prev
      const kindValue = typeof data.kind === 'string' ? data.kind : 'image'
      const kind: AttachmentDraft['kind'] =
        kindValue === 'video' ? 'video' : kindValue === 'audio' ? 'audio' : 'image'
      return [
        ...prev,
        {
          nodeId,
          name: mobileNodeTitle(node),
          path,
          scope: 'project',
          kind
        }
      ]
    })
  }

  const handleConfirm = async (approved: boolean) => {
    if (!confirmRequest) return
    try {
      await mobileApi.fetchJson('/api/agent/confirm', {
        method: 'POST',
        body: JSON.stringify({
          turnId: confirmRequest.turnId,
          callId: confirmRequest.callId,
          approved
        })
      })
    } catch (error) {
      setErrorText(error instanceof Error ? error.message : String(error))
    } finally {
      setConfirmRequest(null)
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
      <div style={{ display: 'flex', gap: 8, padding: '10px 12px', overflowX: 'auto' }}>
        <button type="button" className="cm-btn" onClick={() => void handleNewSession()}>
          新对话
        </button>
        {sessions.map((session) => (
          <button
            key={session.id}
            type="button"
            className="cm-btn"
            data-active={session.id === sessionId || undefined}
            onClick={() => void openSession(session.id)}
            style={
              session.id === sessionId
                ? { background: 'var(--surface-raised)', color: 'var(--fg)' }
                : undefined
            }
          >
            {session.title || session.id}
          </button>
        ))}
      </div>

      <div
        style={{
          flex: 1,
          minHeight: 0,
          overflowY: 'auto',
          padding: '0 12px',
          display: 'flex',
          flexDirection: 'column',
          gap: 8
        }}
      >
        {messages.map((message) => (
          <div key={message.id} className="cm-chat-msg" data-role={message.role}>
            {message.content}
          </div>
        ))}
        {streamText ? (
          <div className="cm-chat-msg" data-role="assistant">
            {streamText}
          </div>
        ) : null}
        {confirmRequest ? (
          <div
            style={{
              background: 'var(--surface)',
              border: '1px solid var(--border)',
              borderRadius: 12,
              padding: 12
            }}
          >
            <div style={{ fontSize: 13 }}>{confirmRequest.reason || 'Agent 请求确认操作'}</div>
            <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
              <button type="button" className="cm-btn cm-btn-primary" onClick={() => void handleConfirm(true)}>
                允许
              </button>
              <button type="button" className="cm-btn" onClick={() => void handleConfirm(false)}>
                拒绝
              </button>
            </div>
          </div>
        ) : null}
        <div ref={bottomRef} />
      </div>

      {errorText ? (
        <p style={{ color: 'var(--danger)', padding: '0 12px', fontSize: 13 }}>{errorText}</p>
      ) : null}

      {pickerOpen ? (
        <div
          style={{
            maxHeight: 220,
            overflowY: 'auto',
            padding: '0 12px 8px',
            display: 'flex',
            flexDirection: 'column',
            gap: 6
          }}
        >
          {nodesWithOutput.length === 0 ? (
            <p style={{ color: 'var(--fg-muted)', fontSize: 13 }}>画布上暂无可引用附件的节点</p>
          ) : (
            nodesWithOutput.map((node) => {
              const active = attachments.some((item) => item.nodeId === node.id)
              return (
                <button
                  key={node.id}
                  type="button"
                  onClick={() => toggleAttach(node.id)}
                  style={{
                    textAlign: 'left',
                    background: active ? 'var(--surface-raised)' : 'var(--surface)',
                    color: 'var(--fg)',
                    border: '1px solid var(--border)',
                    borderRadius: 10,
                    padding: '8px 10px',
                    fontSize: 13
                  }}
                >
                  {active ? '✓ ' : ''}
                  {mobileNodeTitle(node)}
                </button>
              )
            })
          )}
        </div>
      ) : null}

      <div style={{ padding: '8px 12px calc(8px + env(safe-area-inset-bottom))' }}>
        <div style={{ display: 'flex', gap: 8 }}>
          <button
            type="button"
            className="cm-btn"
            onClick={() => setPickerOpen((v) => !v)}
            aria-label="选择画布节点附件"
          >
           附件
          </button>
          <textarea
            className="cm-input"
            rows={2}
            placeholder="输入消息…"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.shiftKey) {
                event.preventDefault()
                void handleSend()
              }
            }}
          />
          <button
            type="button"
            className="cm-btn cm-btn-primary"
            disabled={busy || !draft.trim()}
            onClick={() => void handleSend()}
          >
            发送
          </button>
        </div>
        {attachments.length > 0 ? (
          <p style={{ fontSize: 12, color: 'var(--fg-muted)', marginTop: 6 }}>
            附件：{attachments.map((item) => item.name).join('、')}
          </p>
        ) : null}
      </div>
    </div>
  )
}