import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button, Dialog } from '../components/ui'

export interface DeploymentGuideDialogProps {
  open: boolean
  path: string
  onClose: () => void
}

export function DeploymentGuideDialog({
  open,
  path,
  onClose
}: DeploymentGuideDialogProps) {
  const { t } = useTranslation('settings')
  const [copied, setCopied] = useState(false)

  const prompt = t('team.deploymentPrompt', { path })

  useEffect(() => {
    setCopied(false)
  }, [open, path])

  useEffect(() => {
    if (!copied) return
    const timer = window.setTimeout(() => setCopied(false), 1800)
    return () => window.clearTimeout(timer)
  }, [copied])

  const copyPrompt = async (): Promise<void> => {
    try {
      await window.api.clipboard.write(prompt)
      setCopied(true)
    } catch {
      setCopied(false)
    }
  }

  const reveal = async (): Promise<void> => {
    try {
      await window.api.team.revealDeploymentSop(path)
    } catch {
      // 打开文件夹失败不影响已保存的文档。
    }
  }

  return (
    <Dialog mobilePresentation="framed"
      open={open}
      onClose={onClose}
      title={t('team.guideTitle')}
      description={t('team.guideSavedTo')}
      size="lg"
      footer={
        <>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => void reveal()}
          >
            {t('team.openFolder')}
          </Button>
          <Button size="sm" onClick={() => void copyPrompt()}>
            {copied ? t('team.copied') : t('team.copyDeploymentPrompt')}
          </Button>
          <Button size="sm" variant="ghost" onClick={onClose}>
            {t('team.done')}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <code className="block break-all rounded-md border border-border bg-surface px-3 py-2 text-xs text-fg-muted">
          {path}
        </code>

        <div>
          <div className="text-xs font-medium text-fg">
            {t('team.guideNext')}
          </div>
          <div className="mt-1 text-[11px] text-fg-subtle">
            {t('team.guideAgents')}
          </div>
          <div className="mt-0.5 text-[11px] text-fg-subtle">
            {t('team.guideAgentHint')}
          </div>
        </div>

        <div className="whitespace-pre-wrap break-words rounded-md border border-border bg-surface p-3 text-[11px] leading-relaxed text-fg-muted">
          {prompt}
        </div>
      </div>
    </Dialog>
  )
}
