import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'
import type { AgentModelInfo } from '@shared/agent'
import type { SkillAdminEntry } from '@shared/skills'
import { Icon } from '../components/Icon'
import {
  isGroupNode,
  selectedNodeOutput,
  useCanvasStore
} from '../stores/canvas'
import { useProjectStore } from '../stores/project'
import { useSettingsStore } from '../stores/settings'
import { useStudioStore } from '../stores/studio'
import { useUIStore } from '../stores/ui'
import { useStageStore } from '../stage/stageStore'
import {
  AGENT_CONTEXT_BUDGET_TOKENS,
  agentContextStats,
  agentTurnChangeCount,
  useAgentStore,
} from './agentStore'
import { CineBotIcon } from '../components/CineBotIcon'
import {
  Button,
  IconButton,
  Input,
  LAYER,
  LayerGroupProvider,
  Popover,
  Textarea,
  useExitAnimation
} from '../components/ui'
import { useShortcutLabel } from '../shortcuts/useShortcut'
import { isMobileWeb } from '../lib/mobile-web'

import { ContextRing } from './panel/ContextRing'
import { MessageBubble } from './panel/MessageBubble'
import { ProposalCard } from './panel/ProposalCard'
import { ThoughtGroup } from './panel/ThoughtGroup'
import {
  buildRenderItems,
  modelNameOf,
  relativeTime,
  toolLabel,
  type MentionItem,
} from './panel/utils'

export function AgentPanel() {
  const { t } = useTranslation('agent')
  const visible = useAgentStore((state) => state.visible)
  const { rendered: agentRendered, closing: agentClosing } =
    useExitAnimation(visible, 140)
  const agentShortcut = useShortcutLabel('app.agent.toggle')
  const sessionId = useAgentStore((state) => state.sessionId)
  const sessionTitle = useAgentStore((state) => state.sessionTitle)
  const sessions = useAgentStore((state) => state.sessions)
  const messages = useAgentStore((state) => state.messages)
  const attachments = useAgentStore((state) => state.attachments)
  const references = useAgentStore((state) => state.references)
  const contextSummary = useAgentStore((state) => state.contextSummary)
  const compacting = useAgentStore((state) => state.compacting)
  const running = useAgentStore((state) => state.running)
  const error = useAgentStore((state) => state.error)
  const activity = useAgentStore((state) => state.activity)
  const modelInfo = useAgentStore((state) => state.modelInfo)
  const modelKey = useAgentStore((state) => state.modelKey)
  const allModels = useAgentStore((state) => state.allModels)
  const generationModels = useAgentStore((state) => state.generationModels)
  const permissionMode = useAgentStore((state) => state.permissionMode)
  const lastTurn = useAgentStore((state) => state.lastTurn)
  const proposal = useAgentStore((state) => state.proposal)
  const proposalBusy = useAgentStore((state) => state.proposalBusy)
  const pendingConfirm = useAgentStore((state) => state.pendingConfirm)
  const confirming = useAgentStore((state) => state.confirming)
  const pendingDraft = useAgentStore((state) => state.pendingDraft)

  const toggle = useAgentStore((state) => state.toggle)
  const close = useAgentStore((state) => state.close)
  const send = useAgentStore((state) => state.send)
  const cancel = useAgentStore((state) => state.cancel)
  const setPermissionMode = useAgentStore((state) => state.setPermissionMode)
  const attachLocalAssets = useAgentStore((state) => state.attachLocalAssets)
  const removeAttachment = useAgentStore((state) => state.removeAttachment)
  const addReference = useAgentStore((state) => state.addReference)
  const removeReference = useAgentStore((state) => state.removeReference)
  const compactContext = useAgentStore((state) => state.compactContext)
  const loadSessions = useAgentStore((state) => state.loadSessions)
  const newSession = useAgentStore((state) => state.newSession)
  const selectSession = useAgentStore((state) => state.selectSession)
  const deleteSession = useAgentStore((state) => state.deleteSession)
  const loadModelInfo = useAgentStore((state) => state.loadModelInfo)
  const loadModels = useAgentStore((state) => state.loadModels)
  const setModelKey = useAgentStore((state) => state.setModelKey)
  const setGenerationModel = useAgentStore((state) => state.setGenerationModel)
  const loadProposal = useAgentStore((state) => state.loadProposal)
  const submitProposal = useAgentStore((state) => state.submitProposal)
  const cancelProposal = useAgentStore((state) => state.cancelProposal)
  const confirmTool = useAgentStore((state) => state.confirmTool)
  const undoLastTurn = useAgentStore((state) => state.undoLastTurn)
  const clearError = useAgentStore((state) => state.clearError)
  const retryLastTurn = useAgentStore((state) => state.retryLastTurn)
  const consumePendingDraft = useAgentStore((state) => state.consumePendingDraft)

  const clipMode = useStudioStore((state) => state.open)
  const stageMode = useStageStore((state) => state.open)
  const overlayMode = stageMode || clipMode
  const openSettings = useSettingsStore((state) => state.openPanel)
  const requestConfirm = useUIStore((state) => state.requestConfirm)
  const showToast = useUIStore((state) => state.showToast)
  const [draft, setDraft] = useState('')
  const [sessionMenuOpen, setSessionMenuOpen] = useState(false)
  const [sessionSearch, setSessionSearch] = useState('')
  const [modelPickerOpen, setModelPickerOpen] = useState(false)
  const [modelTab, setModelTab] = useState<
    'text' | 'image' | 'video' | 'audio'
  >('text')
  const [permissionMenuOpen, setPermissionMenuOpen] = useState(false)
  const [skillPickerOpen, setSkillPickerOpen] = useState(false)
  const [skillSearch, setSkillSearch] = useState('')
  const [skills, setSkills] = useState<SkillAdminEntry[]>([])
  const [mentionOpen, setMentionOpen] = useState(false)
  const [mentionQuery, setMentionQuery] = useState('')
  const [mentionItems, setMentionItems] = useState<MentionItem[]>([])
  const [mentionIndex, setMentionIndex] = useState(0)
  const [skillIndex, setSkillIndex] = useState(0)
  const mentionLoadedRef = useRef(false)
  const listRef = useRef<HTMLDivElement>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const sessionButtonRef = useRef<HTMLButtonElement>(null)
  const permissionButtonRef = useRef<HTMLButtonElement>(null)
  const skillButtonRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!visible) return
    void loadSessions()
    void loadModels()
    void loadModelInfo()
  }, [visible, loadSessions, loadModels, loadModelInfo])

  useEffect(() => {
    if (!visible || !pendingDraft) return
    setDraft(pendingDraft)
    consumePendingDraft()
    requestAnimationFrame(() => textareaRef.current?.focus())
  }, [visible, pendingDraft, consumePendingDraft])

  useEffect(() => {
    if (!visible) return
    const sync = (): void => {
      void useAgentStore.getState().syncContextSession()
    }
    sync()
    const unsubscribers = [
      useProjectStore.subscribe((state, previous) => {
        if (state.canvasId !== previous.canvasId) sync()
      }),
      useStageStore.subscribe((state, previous) => {
        if (state.open !== previous.open || state.nodeId !== previous.nodeId) {
          sync()
        }
      }),
      useStudioStore.subscribe((state, previous) => {
        if (state.open !== previous.open || state.nodeId !== previous.nodeId) {
          sync()
        }
      })
    ]
    return () => {
      for (const unsubscribe of unsubscribers) unsubscribe()
    }
  }, [visible])

  useEffect(() => {
    if (!visible || !sessionId) return
    void loadProposal()
  }, [visible, sessionId, loadProposal])

  useEffect(() => {
    if (!visible) return
    const element = listRef.current
    if (element) element.scrollTop = element.scrollHeight
  }, [messages, visible])

  const submit = (): void => {
    const text = draft.trim()
    if (!text || running) return
    setDraft('')
    setSessionMenuOpen(false)
    void send(text)
  }

  const suggestion = stageMode
    ? t('panel.suggestionStage')
    : clipMode
      ? t('panel.suggestionClip')
      : attachments.length > 0 || references.length > 0
        ? t('panel.suggestionRefs')
        : t('panel.suggestionNodes')
  const changedCount = agentTurnChangeCount(lastTurn)
  const contextStats = useMemo(
    () => agentContextStats(messages, contextSummary),
    [messages, contextSummary]
  )
  const contextTitle = compacting
    ? t('context.compacting')
    : t('context.stats', {
        used: contextStats.usedTokens.toLocaleString(),
        budget: Math.round(AGENT_CONTEXT_BUDGET_TOKENS / 1000),
        compacted:
          contextStats.coveredMessages > 0
            ? t('context.compacted', { count: contextStats.coveredMessages })
            : ''
      })
  const requestCompact = (): void => {
    if (running || compacting) return
    if (contextStats.compactableMessages === 0) {
      showToast(t('context.tooShort'), 'info')
      return
    }
    requestConfirm({
      title: t('context.compactTitle'),
      message: t('context.compactMessage', {
        tokens: contextStats.usedTokens.toLocaleString(),
        count: contextStats.compactableMessages
      }),
      confirmLabel: t('context.compact'),
      onConfirm: () => {
        void compactContext()
      }
    })
  }
  const renderItems = useMemo(() => buildRenderItems(messages), [messages])
  const visibleSessions = sessions.filter(
    (session) => session.messageCount > 0 || session.sessionId === sessionId
  )
  const filteredSessions = visibleSessions.filter((session) => {
    const query = sessionSearch.trim().toLowerCase()
    if (!query) return true
    return (
      session.title.toLowerCase().includes(query) ||
      (session.preview ?? '').toLowerCase().includes(query)
    )
  })
  const filteredSkills = skills.filter(
    (skill) =>
      skill.enabled &&
      (!skillSearch.trim() ||
        skill.name.toLowerCase().includes(skillSearch.trim().toLowerCase()) ||
        skill.description
          .toLowerCase()
          .includes(skillSearch.trim().toLowerCase()))
  )
  const filteredMentionItems = mentionItems
    .filter((item) => {
      const query = mentionQuery.trim().toLowerCase()
      if (!query) return true
      return (
        item.name.toLowerCase().includes(query) ||
        item.path.toLowerCase().includes(query)
      )
    })
    .slice(0, 24)

  const openSkillPicker = (): void => {
    setSkillPickerOpen(true)
    setSkillSearch('')
    setSkillIndex(0)
    setMentionOpen(false)
    void window.api.skills
      .list()
      .then(setSkills)
      .catch(() => setSkills([]))
  }

  const loadMentionItems = async (): Promise<void> => {
    if (mentionLoadedRef.current) return
    mentionLoadedRef.current = true
    const items: MentionItem[] = []
    const seen = new Set<string>()
    const push = (item: MentionItem): void => {
      const key = `${item.scope}:${item.path}`
      if (seen.has(key)) return
      seen.add(key)
      items.push(item)
    }

    const nodes = useCanvasStore.getState().nodes
    for (const node of nodes) {
      if (isGroupNode(node)) continue
      const output = selectedNodeOutput(node)
      if (
        !output ||
        (output.kind !== 'image' &&
          output.kind !== 'video' &&
          output.kind !== 'audio')
      ) {
        continue
      }
      push({
        key: `node:${node.id}`,
        name: String(
          (node.data as { title?: unknown }).title ?? t('panel.untitledAsset')
        ),
        kind: output.kind,
        path: output.path,
        scope: output.scope ?? 'project',
        nodeId: node.id
      })
    }

    try {
      const assets = await window.api.library.listAllAssets()
      for (const asset of assets) {
        if (asset.kind === 'template') continue
        push({
          key: `asset:${asset.path}`,
          name: asset.name,
          kind: asset.kind,
          path: asset.path,
          scope: 'global'
        })
      }
    } catch {
      // 资产库读取失败时仅展示画布素材
    }

    setMentionItems(items.slice(0, 80))
  }

  const syncInputTriggers = (value: string): void => {
    const mentionMatch = /(^|[^\w@])@([^\s@]*)$/.exec(value)
    if (mentionMatch) {
      setSkillPickerOpen(false)
      setPermissionMenuOpen(false)
      setMentionOpen(true)
      setMentionQuery(mentionMatch[2] ?? '')
      setMentionIndex(0)
      if (!mentionLoadedRef.current) void loadMentionItems()
    } else if (mentionOpen) {
      setMentionOpen(false)
      setMentionQuery('')
    }

    const slashMatch = /(^|[^\w/])\/([^\s/]*)$/.exec(value)
    if (slashMatch && !mentionMatch) {
      setMentionOpen(false)
      setMentionQuery('')
      if (!skillPickerOpen) {
        setSkillPickerOpen(true)
        setSkillIndex(0)
        void window.api.skills
          .list()
          .then(setSkills)
          .catch(() => setSkills([]))
      }
      setSkillSearch(slashMatch[2] ?? '')
    }
  }

  const insertReference = (item: MentionItem): void => {
    addReference({
      ...(item.nodeId ? { nodeId: item.nodeId } : {}),
      name: item.name,
      path: item.path,
      scope: item.scope,
      kind: item.kind
    })
    setDraft((current) =>
      current.replace(/(^|[^\w@])@[^\s@]*$/, '$1').trimEnd()
    )
    setMentionOpen(false)
    setMentionQuery('')
    setMentionIndex(0)
    textareaRef.current?.focus()
  }

  const insertSkill = (skill: SkillAdminEntry): void => {
    setDraft((current) => {
      const cleaned = current.replace(/(^|[^\w/])\/[^\s/]*$/, '$1').trimEnd()
      return cleaned
        ? `${cleaned} 使用技能：${skill.name}`
        : `使用技能：${skill.name}`
    })
    setSkillPickerOpen(false)
    textareaRef.current?.focus()
  }

  const confirmDeleteSession = (session: (typeof sessions)[number]): void => {
    requestConfirm({
      title: t('session.deleteTitle'),
      message: t('session.deleteMessage', { title: session.title }),
      confirmLabel: t('session.delete'),
      onConfirm: () => {
        setSessionMenuOpen(false)
        void deleteSession(session.sessionId)
      }
    })
  }

  const modelGroups: Array<{
    key: 'text' | 'image' | 'video' | 'audio'
    tabLabel: string
    label: string
    desc: string
    selected: string | null
    models: AgentModelInfo[]
    setModel: (modelKey: string | null) => Promise<void>
  }> = [
    {
      key: 'text',
      tabLabel: t('panel.modelTabText'),
      label: t('panel.modelText'),
      desc: t('panel.modelTextDesc'),
      selected: modelKey,
      models: allModels.filter((model) => model.output === 'text'),
      setModel: setModelKey
    },
    {
      key: 'image',
      tabLabel: t('panel.modelTabImage'),
      label: t('panel.modelImage'),
      desc: t('panel.modelImageDesc'),
      selected: generationModels.image ?? null,
      models: allModels.filter((model) => model.output === 'image'),
      setModel: (key) => setGenerationModel('image', key)
    },
    {
      key: 'video',
      tabLabel: t('panel.modelTabVideo'),
      label: t('panel.modelVideo'),
      desc: t('panel.modelVideoDesc'),
      selected: generationModels.video ?? null,
      models: allModels.filter((model) => model.output === 'video'),
      setModel: (key) => setGenerationModel('video', key)
    },
    {
      key: 'audio',
      tabLabel: t('panel.modelTabAudio'),
      label: t('panel.modelAudio'),
      desc: t('panel.modelAudioDesc'),
      selected: generationModels.audio ?? null,
      models: allModels.filter((model) => model.output === 'audio'),
      setModel: (key) => setGenerationModel('audio', key)
    }
  ]

  const activeModelGroup =
    modelGroups.find((group) => group.key === modelTab) ?? modelGroups[0]

  const mobile = isMobileWeb()
  const panel = createPortal(
    <LayerGroupProvider group={overlayMode ? 'workbench' : 'canvas'}>
      {agentRendered ? (
        <>
          {mobile ? (
            <div
              className="cm-mobile-agent-layer"
              aria-hidden
              style={
                agentClosing
                  ? {
                      animation: 'dialog-overlay-out 130ms ease-in forwards'
                    }
                  : undefined
              }
              onPointerDown={() => close()}
            />
          ) : null}
          <section
            data-testid="agent-panel"
            className={`fixed bottom-4 ${
              overlayMode
                ? 'right-5 top-[100px] max-[560px]:top-[100px]'
                : 'right-3 top-12 max-[560px]:top-[44px]'
            } flex w-[420px] max-w-[calc(100vw-24px)] flex-col overflow-hidden rounded-panel border border-border-strong bg-surface-raised text-[13px] text-fg shadow-float animate-[panel-in_180ms_ease-out] max-[720px]:inset-x-2 max-[720px]:bottom-3 max-[720px]:w-auto max-[720px]:max-w-none`}
            style={{
              zIndex: overlayMode ? LAYER.agentPanelOverlay : LAYER.agentPanel,
              ...(agentClosing
                ? { animation: 'dialog-out 140ms ease-in forwards' }
                : {})
            }}
            aria-label="CineBot"
          >
          <header className="flex shrink-0 items-center justify-between gap-2.5 px-3 py-2.5">
            <Button
              ref={sessionButtonRef}
              type="button"
              className="min-w-0 max-w-[280px] justify-start gap-[5px] px-2 py-1 text-[13px] !font-semibold !text-fg"
              onClick={() => setSessionMenuOpen((open) => !open)}
              title={t('session.historyTooltip')}
              variant="ghost"
              size="none"
            >
              <span className="shrink-0 font-bold text-fg">CineBot</span>
              <span className="shrink-0 text-fg-subtle">·</span>
              <span className="truncate font-medium text-fg-muted">
                {sessionTitle || t('session.newChat')}
              </span>
              <Icon name="chevron-down" size={12} />
            </Button>
            <div className="flex shrink-0 items-center gap-[3px]">
              {running ? (
                <span className="mr-[3px] size-[7px] rounded-full bg-success animate-pulse" />
              ) : null}
              <IconButton
                label={t('session.newChat')}
                onClick={() => void newSession()}
                disabled={running}
                variant="ghost"
                size="sm"
              >
                <Icon name="plus" size={15} />
              </IconButton>
              <IconButton
                label={t('panel.collapse')}
                onClick={close}
                variant="ghost"
                size="sm"
              >
                <Icon name="chevron-down" size={15} />
              </IconButton>
            </div>
          </header>

          {sessionMenuOpen ? (
            <Popover
              open={sessionMenuOpen}
              onClose={() => setSessionMenuOpen(false)}
              anchorRef={sessionButtonRef}
              align="start"
              width={400}
              className="!p-2.5 flex !max-h-[420px] flex-col gap-2 !overflow-hidden"
            >
              <div className="text-xs font-semibold text-fg">
                {t('session.history')}
              </div>
              <div className="flex shrink-0 items-center gap-1.5 rounded-md border border-border bg-surface px-2 py-1.5 text-fg-subtle">
                <Icon name="search" size={13} />
                <Input
                  autoFocus
                  value={sessionSearch}
                  onChange={(event) => setSessionSearch(event.target.value)}
                  placeholder={t('session.search')}
                  className="!h-auto min-w-0 flex-1 !rounded-none !border-0 !bg-transparent !p-0 !text-xs !text-fg placeholder:!text-fg-subtle"
                />
              </div>
              <Button
                type="button"
                className="shrink-0 justify-start gap-1.5 rounded-md border border-border bg-surface px-2 py-[7px] text-left text-xs !font-normal !text-fg disabled:!opacity-100"
                onClick={() => {
                  setSessionMenuOpen(false)
                  void newSession()
                }}
                disabled={running}
                variant="ghost"
                size="none"
              >
                <Icon name="plus" size={13} />
                {t('session.newChat')}
              </Button>
              <div className="flex min-h-0 flex-col gap-0.5 overflow-y-auto">
                {filteredSessions.length === 0 ? (
                  <div className="px-1.5 py-2.5 text-[11px] text-fg-subtle">
                    {t('session.noMatches')}
                  </div>
                ) : (
                  filteredSessions.map((session) => (
                    <div
                      key={session.sessionId}
                      className={`group flex items-center gap-0.5 rounded-md border pr-1 text-xs ${
                        session.sessionId === sessionId
                          ? 'border-border-strong bg-surface-hover text-fg'
                          : 'border-transparent text-fg-muted hover:bg-surface-hover'
                      }`}
                    >
                      <Button
                        type="button"
                        className="min-w-0 flex-1 !justify-between gap-2 !rounded-none px-1 py-[7px] pl-2 text-left text-xs !font-normal !text-inherit hover:!text-inherit disabled:!opacity-100"
                        onClick={() => {
                          setSessionMenuOpen(false)
                          void selectSession(session.sessionId)
                        }}
                        disabled={running}
                        variant="ghost"
                        size="none"
                      >
                        <span className="truncate">{session.title}</span>
                        <small className="shrink-0 text-[10px] text-fg-subtle">
                          {relativeTime(session.updatedAt, t)}
                        </small>
                      </Button>
                      <IconButton
                        label={t('session.deleteTitle')}
                        unstyled
                        className={`cm-mobile-always-visible size-[22px] shrink-0 !rounded-md !p-0 !text-fg-subtle hover:!bg-surface-raised hover:!text-danger disabled:!opacity-30 ${
                          session.sessionId === sessionId
                            ? 'opacity-100'
                            : 'opacity-0 group-hover:opacity-100'
                        }`}
                        disabled={running}
                        onClick={(event) => {
                          event.stopPropagation()
                          confirmDeleteSession(session)
                        }}
                      >
                        <Icon name="trash" size={12} />
                      </IconButton>
                    </div>
                  ))
                )}
              </div>
            </Popover>
          ) : null}

          <div
            className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-3.5"
            ref={listRef}
          >
            {messages.length === 0 ? (
              <div className="my-auto flex flex-col items-start gap-2.5 px-2 py-6">
                <CineBotIcon variant="avatar" size={56} className="size-14 shrink-0" />
                <div className="mt-1 text-lg font-semibold text-fg">
                  {t('panel.greeting')}
                </div>
                <div className="max-w-[330px] text-xs leading-[1.7] text-fg-subtle">
                  {stageMode
                    ? t('panel.introStage')
                    : clipMode
                      ? t('panel.introClip')
                      : t('panel.introCanvas')}
                </div>
                <Button
                  type="button"
                  className="max-w-full !justify-start !rounded-md bg-surface px-2.5 py-2 text-left text-xs !font-normal"
                  onClick={() => {
                    setDraft(suggestion)
                    textareaRef.current?.focus()
                  }}
                  variant="secondary"
                  size="none"
                >
                  {suggestion}
                </Button>
              </div>
            ) : (
              renderItems.map((item, index) =>
                item.kind === 'thoughts' ? (
                  <ThoughtGroup key={item.id} tools={item.tools} />
                ) : (
                  <MessageBubble
                    key={item.message.id}
                    message={item.message}
                    animateIn={index === renderItems.length - 1}
                  />
                )
              )
            )}
          </div>

          {pendingConfirm ? (
            <section className="mx-3 mb-2 shrink-0 rounded-card border border-[color-mix(in_srgb,var(--warning)_55%,var(--border-strong))] bg-surface p-2.5 text-[11px]">
              <header className="flex items-center justify-between gap-2 text-xs font-semibold text-warning">
                <span>{t('panel.confirmRequired')}</span>
                <span className="text-[10px] font-normal text-fg-subtle">
                  {toolLabel(pendingConfirm.call.name, t)}
                </span>
              </header>
              <div className="mt-1.5 leading-[1.5] text-fg">
                {pendingConfirm.reason}
              </div>
              <div className="mt-2 flex justify-end gap-2">
                <Button
                  type="button"
                  className="!rounded-md px-2.5 py-1 text-[11px] !font-normal"
                  disabled={confirming}
                  onClick={() => void confirmTool(true)}
                  variant="primary"
                  size="none"
                >
                  {confirming ? t('panel.processing') : t('panel.allowOnce')}
                </Button>
                <Button
                  type="button"
                  className="!rounded-md px-2.5 py-1 text-[11px] !font-normal"
                  disabled={confirming}
                  onClick={() => void confirmTool(false)}
                  variant="secondary"
                  size="none"
                >
                  {t('panel.cancel')}
                </Button>
              </div>
            </section>
          ) : null}

          {proposal ? (
            <ProposalCard
              proposal={proposal}
              busy={proposalBusy}
              onSubmit={() => void submitProposal()}
              onCancel={() => void cancelProposal()}
            />
          ) : null}

          {error ? (
            <div
              className="mx-3 mb-2 flex shrink-0 flex-col gap-2 rounded-card border border-[color-mix(in_srgb,var(--danger)_30%,var(--border))] bg-[color-mix(in_srgb,var(--danger)_12%,transparent)] px-2.5 py-2 text-[11px] text-danger"
              role="status"
            >
              <span className="max-h-32 overflow-y-auto whitespace-pre-wrap break-words">
                {error}
              </span>
              <div className="flex justify-end gap-2">
                <Button
                  type="button"
                  className="!rounded-md px-1.5 py-0.5 text-[10px] !font-normal !text-inherit hover:!text-inherit"
                  onClick={() => void retryLastTurn()}
                  disabled={running}
                  variant="secondary"
                  size="none"
                >
                  {t('error.retry')}
                </Button>
                <Button
                  type="button"
                  className="shrink-0 !rounded-md px-1.5 py-0.5 text-[10px] !font-normal !text-inherit hover:!text-inherit"
                  onClick={clearError}
                  variant="secondary"
                  size="none"
                >
                  {t('error.dismiss')}
                </Button>
              </div>
            </div>
          ) : null}

          {changedCount > 0 ? (
            <div className="mx-3 mb-2 flex shrink-0 flex-col gap-2">
              <div className="flex items-center justify-between gap-2 rounded-card border border-border px-2.5 py-[7px] text-[11px] text-fg-muted">
                <span>{t('panel.turnChanges', { count: changedCount })}</span>
                <Button
                  type="button"
                  className="!rounded-md px-2 py-[3px] text-[11px] !font-normal !text-fg"
                  onClick={undoLastTurn}
                  disabled={running}
                  variant="secondary"
                  size="none"
                >
                  {t('panel.undoTurn')}
                </Button>
              </div>
              {lastTurn?.change.timelineDiff ? (
                <details className="rounded-card border border-border bg-surface px-2.5 py-2 text-[11px] text-fg-muted">
                  <summary className="cursor-pointer select-none">
                    {t('panel.timelineDiff')}
                  </summary>
                  <div className="mt-2 flex flex-col gap-1">
                    <span>
                      {t('panel.timelineDiffSummary', {
                        added: lastTurn.change.timelineDiff.addedClips.length,
                        removed: lastTurn.change.timelineDiff.removedClips.length,
                        changed: lastTurn.change.timelineDiff.changedClips.length,
                        delta: Math.round(
                          lastTurn.change.timelineDiff.durationDeltaMs / 1000
                        )
                      })}
                    </span>
                    {lastTurn.change.timelineDiff.addedClips.slice(0, 8).map((clip) => (
                      <span key={`add-${clip.id}`} className="truncate text-success">
                        + {clip.name || clip.id}
                      </span>
                    ))}
                    {lastTurn.change.timelineDiff.removedClips.slice(0, 8).map((clip) => (
                      <span key={`remove-${clip.id}`} className="truncate text-danger">
                        - {clip.name || clip.id}
                      </span>
                    ))}
                    {lastTurn.change.timelineDiff.changedClips.slice(0, 8).map((clip) => (
                      <span key={`change-${clip.id}`} className="truncate">
                        ~ {clip.name || clip.id}:{' '}
                        {clip.changes.map((change) => change.field).join(', ')}
                      </span>
                    ))}
                  </div>
                </details>
              ) : null}
            </div>
          ) : null}

          {activity.compaction ||
          activity.retry ||
          activity.thinking.trim() ||
          activity.steering.length > 0 ||
          activity.followUp.length > 0 ? (
            <div className="mx-3 mb-2 flex shrink-0 flex-col gap-1 rounded-card border border-border px-2.5 py-[7px] text-[11px] text-fg-muted">
              {activity.compaction ? (
                <span>{t('context.compacting')}</span>
              ) : null}
              {activity.retry ? <span>{activity.retry}</span> : null}
              {activity.steering.length > 0 || activity.followUp.length > 0 ? (
                <span>
                  {t('panel.queue', {
                    steering: activity.steering.length,
                    followUp: activity.followUp.length
                  })}
                </span>
              ) : null}
              {activity.thinking.trim() ? (
                <details className="group">
                  <summary className="cursor-pointer select-none text-fg-subtle">
                    {t('panel.thinking')}
                  </summary>
                  <div className="mt-1 max-h-32 overflow-y-auto whitespace-pre-wrap break-words text-fg-subtle">
                    {activity.thinking}
                  </div>
                </details>
              ) : null}
            </div>
          ) : null}

          <div className="relative mx-2.5 mb-2.5 mt-2 shrink-0 rounded-panel border border-border-strong bg-surface p-2">
            {attachments.length > 0 || references.length > 0 ? (
              <div className="flex flex-wrap gap-1 px-0.5 pb-1.5 pt-0.5">
                {attachments.map((item) => (
                  <span
                    className="inline-flex max-w-[180px] items-center gap-1 rounded-md border border-border bg-surface-raised py-[3px] pl-1.5 pr-[5px] text-[10px] text-fg-muted"
                    key={item.nodeId}
                  >
                    <Icon
                      name={
                        item.kind === 'video'
                          ? 'video'
                          : item.kind === 'audio'
                            ? 'audio'
                            : 'image'
                      }
                      size={11}
                    />
                    <span className="truncate">{item.name}</span>
                    <IconButton
                      label={t('panel.removeAttachment')}
                      unstyled
                      className="size-4 !rounded-md !p-0 !text-fg-subtle disabled:!opacity-40"
                      disabled={running}
                      onClick={() => removeAttachment(item.nodeId)}
                    >
                      <Icon name="close" size={10} />
                    </IconButton>
                  </span>
                ))}
                {references.map((item) => (
                  <span
                    className="inline-flex max-w-[180px] items-center gap-1 rounded-md border border-[color-mix(in_srgb,var(--accent)_45%,var(--border))] bg-surface-raised py-[3px] pl-1.5 pr-[5px] text-[10px] text-fg"
                    key={`${item.scope}:${item.path}`}
                  >
                    <Icon
                      name={
                        item.kind === 'video'
                          ? 'video'
                          : item.kind === 'audio'
                            ? 'audio'
                            : 'image'
                      }
                      size={11}
                    />
                    <span className="truncate">@{item.name}</span>
                    <IconButton
                      label={t('panel.removeReference')}
                      unstyled
                      className="size-4 !rounded-md !p-0 !text-fg-subtle disabled:!opacity-40"
                      disabled={running}
                      onClick={() => removeReference(item)}
                    >
                      <Icon name="close" size={10} />
                    </IconButton>
                  </span>
                ))}
              </div>
            ) : null}
            {mentionOpen ? (
              <Popover
                open={mentionOpen}
                onClose={() => setMentionOpen(false)}
                anchorRef={textareaRef}
                align="center"
                width={400}
                className="!p-2.5 flex !max-h-[300px] flex-col gap-2"
              >
                <div className="text-xs font-semibold text-fg">
                  {t('panel.mentionTitle')}
                </div>
                <div className="flex min-h-0 flex-col gap-0.5 overflow-y-auto">
                  {filteredMentionItems.length === 0 ? (
                    <div className="px-2 py-3.5 text-[11px] leading-[1.6] text-fg-subtle">
                      {t('panel.noMatchingAssets')}
                    </div>
                  ) : (
                    filteredMentionItems.map((item, index) => (
                      <Button
                        key={item.key}
                        type="button"
                        className={`!justify-start gap-2 !rounded-md px-2 py-[7px] text-left text-xs !font-normal ${
                          index === mentionIndex
                            ? '!bg-surface-hover !text-fg'
                            : ''
                        }`}
                        onMouseEnter={() => setMentionIndex(index)}
                        onClick={() => insertReference(item)}
                        variant="ghost"
                        size="none"
                      >
                        <Icon
                          name={
                            item.kind === 'video'
                              ? 'video'
                              : item.kind === 'audio'
                                ? 'audio'
                                : 'image'
                          }
                          size={13}
                        />
                        <span className="flex-1 truncate">{item.name}</span>
                        <small className="shrink-0 text-[10px] text-fg-subtle">
                          {item.nodeId
                            ? t('panel.canvasScope')
                            : t('panel.libraryScope')}
                        </small>
                      </Button>
                    ))
                  )}
                </div>
              </Popover>
            ) : null}
            <Textarea
              ref={textareaRef}
              className="!min-h-[42px] !max-h-[140px] !resize-none !rounded-none !border-0 !bg-transparent !px-1 !py-[3px] !text-[13px] !leading-[1.55] placeholder:!text-fg-subtle disabled:cursor-not-allowed disabled:!text-fg-subtle disabled:!opacity-100"
              value={draft}
              onChange={(event) => {
                const value = event.target.value
                setDraft(value)
                syncInputTriggers(value)
              }}
              onKeyDown={(event) => {
                if (mentionOpen) {
                  if (event.key === 'ArrowDown') {
                    event.preventDefault()
                    setMentionIndex((index) =>
                      Math.min(
                        index + 1,
                        Math.max(0, filteredMentionItems.length - 1)
                      )
                    )
                    return
                  }
                  if (event.key === 'ArrowUp') {
                    event.preventDefault()
                    setMentionIndex((index) => Math.max(0, index - 1))
                    return
                  }
                  if (event.key === 'Enter') {
                    const item = filteredMentionItems[mentionIndex]
                    if (item) {
                      event.preventDefault()
                      insertReference(item)
                      return
                    }
                  }
                  if (event.key === 'Escape') {
                    event.preventDefault()
                    setMentionOpen(false)
                    return
                  }
                }
                if (event.key === 'Enter' && !event.shiftKey) {
                  event.preventDefault()
                  submit()
                }
              }}
              placeholder={
                clipMode
                  ? t('panel.composerClipPlaceholder')
                  : t('panel.composerPlaceholder')
              }
              disabled={running}
              rows={2}
              onFocus={() => {
                if (skillPickerOpen) setSkillPickerOpen(false)
                if (permissionMenuOpen) setPermissionMenuOpen(false)
              }}
            />
            <div className="mt-1 flex items-center justify-between gap-2">
              <div className="flex min-w-0 flex-nowrap items-center gap-0.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                <Button
                  type="button"
                  className="shrink-0 !justify-start gap-1 !rounded-md px-[5px] py-1 text-[10px] !font-normal !text-fg hover:!bg-surface-hover disabled:!opacity-45"
                  onClick={() => void attachLocalAssets()}
                  disabled={running}
                  title={t('panel.uploadTitle')}
                  variant="ghost"
                  size="none"
                >
                  <Icon name="paperclip" size={12} className="shrink-0" />
                  {t('panel.upload')}
                </Button>
                <Button
                  type="button"
                  className="shrink-0 !justify-start gap-1 !rounded-md px-[5px] py-1 text-[10px] !font-normal !text-fg hover:!bg-surface-hover disabled:!opacity-45"
                  onClick={() => {
                    setModelTab('text')
                    setModelPickerOpen(true)
                  }}
                  title={t('panel.selectModel')}
                  variant="ghost"
                  size="none"
                >
                  <Icon name="robot" size={12} className="shrink-0" />
                  <span className="max-w-[112px] truncate">
                    {modelNameOf(modelInfo, t)}
                  </span>
                </Button>
                <span className="relative inline-flex shrink-0">
                  <Button
                    ref={permissionButtonRef}
                    type="button"
                    className="shrink-0 !justify-start gap-1 !rounded-md px-[5px] py-1 text-[10px] !font-normal !text-fg hover:!bg-surface-hover disabled:!opacity-45"
                    onClick={() => setPermissionMenuOpen((open) => !open)}
                    title={t('panel.permissionScope')}
                    variant="ghost"
                    size="none"
                  >
                    <Icon name="target" size={12} className="shrink-0" />
                    {permissionMode === 'read-only'
                      ? t('panel.permissionReadOnly')
                      : t('panel.permissionCurrent')}
                  </Button>
                  {permissionMenuOpen ? (
                    <Popover
                      open={permissionMenuOpen}
                      onClose={() => setPermissionMenuOpen(false)}
                      anchorRef={permissionButtonRef}
                      align="center"
                      width={250}
                    >
                      <Button
                        type="button"
                        className={`!h-auto flex-col !items-stretch !justify-start gap-0.5 !rounded-md px-2 py-[7px] text-left text-xs !font-normal ${
                          permissionMode === 'read-only'
                            ? '!bg-surface-hover !text-fg'
                            : ''
                        }`}
                        onClick={() => {
                          setPermissionMode('read-only')
                          setPermissionMenuOpen(false)
                        }}
                        variant="ghost"
                        size="none"
                      >
                        <span className="text-xs">
                          {t('panel.permissionReadOnly')}
                        </span>
                        <small className="text-[10px] leading-[1.4] text-fg-subtle">
                          {t('panel.permissionReadOnlyDesc')}
                        </small>
                      </Button>
                      <Button
                        type="button"
                        className={`!h-auto flex-col !items-stretch !justify-start gap-0.5 !rounded-md px-2 py-[7px] text-left text-xs !font-normal ${
                          permissionMode === 'current'
                            ? '!bg-surface-hover !text-fg'
                            : ''
                        }`}
                        onClick={() => {
                          setPermissionMode('current')
                          setPermissionMenuOpen(false)
                        }}
                        variant="ghost"
                        size="none"
                      >
                        <span className="text-xs">
                          {t('panel.permissionCurrent')}
                        </span>
                        <small className="text-[10px] leading-[1.4] text-fg-subtle">
                          {t('panel.permissionCurrentDesc')}
                        </small>
                      </Button>
                    </Popover>
                  ) : null}
                </span>
                <span className="relative inline-flex shrink-0">
                  <Button
                    ref={skillButtonRef}
                    type="button"
                    className="shrink-0 !justify-start gap-1 !rounded-md px-[5px] py-1 text-[10px] !font-normal !text-fg hover:!bg-surface-hover disabled:!opacity-45"
                    onClick={openSkillPicker}
                    title={t('panel.selectSkill')}
                    variant="ghost"
                    size="none"
                  >
                    <Icon name="sparkles" size={12} className="shrink-0" />
                    {t('panel.skillButton')}
                  </Button>
                  {skillPickerOpen ? (
                    <Popover
                      open={skillPickerOpen}
                      onClose={() => setSkillPickerOpen(false)}
                      anchorRef={skillButtonRef}
                      align="center"
                      width={300}
                      className="!p-2.5 flex !max-h-[360px] flex-col gap-2"
                    >
                      <div className="text-xs font-semibold text-fg">
                        {t('panel.selectSkill')}
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5 rounded-md border border-border bg-surface px-2 py-1.5 text-fg-subtle">
                        <Icon name="search" size={13} />
                        <Input
                          autoFocus
                          value={skillSearch}
                          onChange={(event) => {
                            setSkillSearch(event.target.value)
                            setSkillIndex(0)
                          }}
                          onKeyDown={(event) => {
                            if (event.key === 'ArrowDown') {
                              event.preventDefault()
                              setSkillIndex((index) =>
                                Math.min(
                                  index + 1,
                                  Math.max(0, filteredSkills.length - 1)
                                )
                              )
                              return
                            }
                            if (event.key === 'ArrowUp') {
                              event.preventDefault()
                              setSkillIndex((index) => Math.max(0, index - 1))
                              return
                            }
                            if (event.key === 'Enter') {
                              const skill = filteredSkills[skillIndex]
                              if (skill) {
                                event.preventDefault()
                                insertSkill(skill)
                              }
                              return
                            }
                            if (event.key === 'Escape') {
                              event.preventDefault()
                              setSkillPickerOpen(false)
                            }
                          }}
                          placeholder={t('panel.searchSkill')}
                          className="!h-auto min-w-0 flex-1 !rounded-none !border-0 !bg-transparent !p-0 !text-xs !text-fg placeholder:!text-fg-subtle"
                        />
                      </div>
                      <div className="flex min-h-0 flex-col gap-0.5 overflow-y-auto">
                        {filteredSkills.length === 0 ? (
                          <div className="px-2 py-3.5 text-[11px] leading-[1.6] text-fg-subtle">
                            {t('panel.noSkills')}
                          </div>
                        ) : (
                          filteredSkills.map((skill, index) => (
                            <Button
                              key={`${skill.scope}:${skill.name}`}
                              type="button"
                              className={`!h-auto !justify-between gap-2.5 !rounded-md border !border-transparent px-[9px] py-2 text-left !font-normal ${
                                index === skillIndex ? '!bg-surface-hover' : ''
                              }`}
                              onMouseEnter={() => setSkillIndex(index)}
                              onClick={() => insertSkill(skill)}
                              variant="ghost"
                              size="none"
                            >
                              <div className="flex min-w-0 flex-col gap-0.5">
                                <span className="text-xs text-fg">
                                  {skill.name}
                                </span>
                                <small className="truncate text-[10px] leading-[1.4] text-fg-subtle">
                                  {skill.description}
                                </small>
                              </div>
                              <span className="shrink-0 text-[10px] text-fg-subtle">
                                {skill.scope}
                              </span>
                            </Button>
                          ))
                        )}
                      </div>
                      <Button
                        type="button"
                        className="!justify-center gap-[5px] !rounded-md border border-border !bg-surface px-2 py-1.5 text-[11px] !font-normal !text-fg-muted hover:!border-border-strong hover:!bg-surface hover:!text-fg cm-desktop-only"
                        onClick={() => {
                          setSkillPickerOpen(false)
                          openSettings('skills')
                        }}
                        variant="ghost"
                        size="none"
                      >
                        <Icon name="settings" size={12} />
                        {t('panel.manageSkills')}
                      </Button>
                    </Popover>
                  ) : null}
                </span>
              </div>
              <ContextRing
                percent={contextStats.percent}
                compacting={compacting}
                title={contextTitle}
                disabled={running || compacting}
                onClick={requestCompact}
              />
              {running ? (
                <IconButton
                  label={t('panel.stop')}
                  shape="circle"
                  size="sm"
                  className="shrink-0 !border-0 !bg-danger !text-accent-text hover:!bg-danger/90 disabled:!opacity-[0.35]"
                  onClick={() => void cancel()}
                  variant="primary"
                >
                  <Icon name="stop" size={14} />
                </IconButton>
              ) : (
                <IconButton
                  label={t('panel.send')}
                  shape="circle"
                  size="sm"
                  className="shrink-0 disabled:!opacity-[0.35]"
                  onClick={submit}
                  disabled={!draft.trim()}
                  variant="primary"
                >
                  <Icon name="arrow-up" size={14} />
                </IconButton>
              )}
            </div>
          </div>

          {modelPickerOpen ? (
            <div
              className="absolute inset-0 z-30 flex items-start justify-center bg-overlay px-3 pb-3 pt-[54px] backdrop-blur-[2px]"
              onPointerDown={() => setModelPickerOpen(false)}
            >
              <div
                className="flex max-h-full w-full flex-col overflow-hidden rounded-panel border border-border-strong bg-surface-raised shadow-float"
                onPointerDown={(event) => event.stopPropagation()}
              >
                <header className="flex items-start justify-between gap-2.5 p-3 pb-1.5">
                  <div>
                    <div className="text-sm font-semibold">
                      {t('panel.selectModel')}
                    </div>
                    <div className="mt-[3px] text-[10px] text-fg-subtle">
                      {t('panel.modelPickerDesc')}
                    </div>
                  </div>
                  <IconButton
                    label={t('panel.closeModelPicker')}
                    onClick={() => setModelPickerOpen(false)}
                    variant="ghost"
                    size="sm"
                  >
                    <Icon name="close" size={14} />
                  </IconButton>
                </header>
                <div
                  className="flex shrink-0 gap-1 px-2 pt-2"
                  role="tablist"
                >
                  {modelGroups.map((group) => (
                    <Button
                      key={group.key}
                      type="button"
                      role="tab"
                      aria-selected={modelTab === group.key}
                      className={`flex-1 !justify-center gap-[5px] !rounded-md text-xs !font-normal ${
                        modelTab === group.key
                          ? '!bg-surface-hover !font-semibold !text-fg'
                          : '!text-fg-subtle'
                      }`}
                      onClick={() => setModelTab(group.key)}
                      variant="ghost"
                      size="xs"
                    >
                      {group.tabLabel}
                      {group.selected ? (
                        <span className="size-[5px] rounded-full bg-success" />
                      ) : null}
                    </Button>
                  ))}
                </div>
                <div className="flex min-h-0 flex-col gap-[3px] overflow-y-auto p-2">
                  <section className="mb-2 flex flex-col gap-0.5 pb-1 last:mb-0 last:pb-0">
                    <header className="flex flex-col gap-0.5 px-2 pb-1 pt-1.5">
                      <span className="text-xs font-semibold text-fg">
                        {activeModelGroup.label}
                      </span>
                      <small className="text-[10px] leading-[1.4] text-fg-subtle">
                        {activeModelGroup.desc}
                      </small>
                    </header>
                    <Button
                      type="button"
                      className={`!h-auto !justify-between gap-2.5 !rounded-md border !border-transparent px-[9px] py-2 text-left !font-normal ${
                        !activeModelGroup.selected
                          ? '!border-border-strong !bg-surface-hover'
                          : ''
                      }`}
                      onClick={() => {
                        void activeModelGroup.setModel(null)
                      }}
                      variant="ghost"
                      size="none"
                    >
                      <div className="flex min-w-0 flex-col gap-0.5">
                        <span className="text-xs text-fg">
                          {t('panel.autoModel')}
                        </span>
                        <small className="truncate text-[10px] leading-[1.4] text-fg-subtle">
                          {t('panel.autoModelDesc')}
                        </small>
                      </div>
                      {!activeModelGroup.selected ? (
                        <Icon name="target" size={14} />
                      ) : null}
                    </Button>
                    {activeModelGroup.models.map((model) => {
                      const key = `${model.providerId}/${model.modelId}`
                      return (
                        <Button
                          key={`${activeModelGroup.key}:${key}`}
                          type="button"
                          className={`!h-auto !justify-between gap-2.5 !rounded-md border !border-transparent px-[9px] py-2 text-left !font-normal ${
                            activeModelGroup.selected === key
                              ? '!border-border-strong !bg-surface-hover'
                              : ''
                          }`}
                          onClick={() => {
                            void activeModelGroup.setModel(key)
                          }}
                          variant="ghost"
                          size="none"
                        >
                          <div className="flex min-w-0 flex-col gap-0.5">
                            <span className="text-xs text-fg">
                              {model.name}
                            </span>
                            <small className="truncate text-[10px] leading-[1.4] text-fg-subtle">
                              {model.providerName ?? model.providerId}
                            </small>
                          </div>
                          {activeModelGroup.selected === key ? (
                            <Icon name="target" size={14} />
                          ) : null}
                        </Button>
                      )
                    })}
                    {activeModelGroup.models.length === 0 ? (
                      <div className="px-2 py-3.5 text-[11px] leading-[1.6] text-fg-subtle">
                        {t('panel.noModels', {
                          capability: activeModelGroup.label
                        })}
                      </div>
                    ) : null}
                  </section>
                </div>
              </div>
            </div>
          ) : null}
          </section>
        </>
      ) : !mobile ? (
        <IconButton
          label={t('panel.open')}
          title={t('panel.openShortcut', { shortcut: agentShortcut })}
          variant="secondary"
          shape="circle"
          size="lg"
          className="fixed bottom-[26px] right-[26px] shadow-float"
          style={{
            zIndex: overlayMode ? LAYER.agentPanelOverlay : LAYER.agentPanel
          }}
          onClick={toggle}
        >
          <CineBotIcon variant="glyph" size={26} />
        </IconButton>
      ) : null}
    </LayerGroupProvider>,
    document.body
  )

  return panel
}
