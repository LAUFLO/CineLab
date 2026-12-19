import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Icon } from '../../components/Icon'
import { IconButton } from '../../components/ui'

export function MessageActions({ content }: { content: string }) {
  const { t } = useTranslation('agent')
  const [copied, setCopied] = useState(false)

  return (
    <div className="cm-mobile-always-visible flex gap-1 opacity-0 transition-opacity duration-150 group-hover:opacity-100">
      <IconButton
        label={t('message.copy')}
        size="xs"
        variant="ghost"
        className="!rounded-md !font-normal !text-fg-subtle"
        onClick={() => {
          void navigator.clipboard
            .writeText(content)
            .then(() => {
              setCopied(true)
              window.setTimeout(() => setCopied(false), 1200)
            })
            .catch(() => undefined)
        }}
      >
        <Icon name={copied ? 'history' : 'copy'} size={12} />
      </IconButton>
    </div>
  )
}
