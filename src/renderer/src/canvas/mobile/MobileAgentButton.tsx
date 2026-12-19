import { useTranslation } from 'react-i18next'
import agentIcon from '../../assets/agent-icon.svg'
import { Button } from '../../components/ui'
import { isMobileWeb } from '../../lib/mobile-web'
import { useAgentStore } from '../../agent/agentStore'
import { useShortcutLabel } from '../../shortcuts/useShortcut'

/**
 * 移动端 CineBot 入口：放在底部工具栏右侧，和工具栏同一行（不再单独浮在右下角）。
 * 桌面端仍由 AgentPanel 自己的右下悬浮按钮负责。
 */
export function MobileAgentButton() {
  const { t } = useTranslation('agent')
  const visible = useAgentStore((state) => state.visible)
  const toggle = useAgentStore((state) => state.toggle)
  const agentShortcut = useShortcutLabel('app.agent.toggle')

  if (!isMobileWeb() || visible) return null

  return (
    <Button
      type="button"
      className="cm-mobile-agent-btn"
      onClick={toggle}
      aria-label={t('panel.open')}
      title={t('panel.openShortcut', { shortcut: agentShortcut })}
      variant="secondary"
      size="none"
    >
      <img className="block h-full w-full rounded-full" src={agentIcon} alt="" />
    </Button>
  )
}
