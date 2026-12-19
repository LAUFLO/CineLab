import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { AuditEntry } from '@shared/team-schema'
import { Dialog } from '../components/ui'
import { useTeamStore } from '../stores/team'

export function TeamAuditDialog({
  open,
  onClose
}: {
  open: boolean
  onClose: () => void
}) {
  const { t } = useTranslation()
  const activeServerId = useTeamStore((state) => state.activeServerId)
  const [entries, setEntries] = useState<AuditEntry[]>([])
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    if (!open || !activeServerId) return
    setLoading(true)
    void window.api.team
      .listAudit(activeServerId, 'admin', 200)
      .then(setEntries)
      .catch(() => setEntries([]))
      .finally(() => setLoading(false))
  }, [open, activeServerId])

  return (
    <Dialog mobilePresentation="framed"
      open={open}
      onClose={onClose}
      title={t('audit.title')}
      description={t('audit.description')}
      size="lg"
    >
      {loading ? (
        <div className="text-xs text-fg-subtle">{t('audit.loading')}</div>
      ) : entries.length === 0 ? (
        <div className="text-xs text-fg-subtle">{t('audit.empty')}</div>
      ) : (
        <div className="max-h-[460px] overflow-y-auto pr-1">
          <table className="w-full text-left text-[11px]">
            <thead className="text-fg-subtle">
              <tr>
                <th className="py-1 pr-2">{t('audit.time')}</th>
                <th className="py-1 pr-2">{t('audit.action')}</th>
                <th className="py-1 pr-2">{t('audit.user')}</th>
                <th className="py-1">{t('audit.project')}</th>
              </tr>
            </thead>
            <tbody>
              {entries.map((entry) => (
                <tr key={entry.id} className="transition-colors hover:bg-surface-hover/45">
                  <td className="py-1.5 pr-2 text-fg-subtle">
                    {new Date(entry.at).toLocaleString()}
                  </td>
                  <td className="py-1.5 pr-2 text-fg">{entry.action}</td>
                  <td className="py-1.5 pr-2 text-fg-muted">
                    {entry.userId.slice(0, 12)}
                  </td>
                  <td className="py-1.5 text-fg-muted">
                    {entry.projectId?.slice(0, 12) ?? '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Dialog>
  )
}
