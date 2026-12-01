import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { LibraryMigrateProgress } from '@shared/library-migration'
import { Button, Dialog } from '../components/ui'
import { useLibraryStore } from '../stores/library'
import { useUIStore } from '../stores/ui'

export type LibraryMigrateTarget =
  | { kind: 'path'; path: string }
  | { kind: 'default' }
  | null

interface LibraryMigrateDialogProps {
  target: LibraryMigrateTarget
  onClose: () => void
}

export function LibraryMigrateDialog({
  target,
  onClose
}: LibraryMigrateDialogProps) {
  const { t } = useTranslation('library')
  const root = useLibraryStore((state) => state.root)
  const refresh = useLibraryStore((state) => state.refresh)
  const showToast = useUIStore((state) => state.showToast)
  const [progress, setProgress] = useState<LibraryMigrateProgress | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    return window.api.library.onMigrateProgress(setProgress)
  }, [])

  if (!target) return null

  const targetLabel =
    target.kind === 'default' ? t('migrate.defaultRoot') : target.path
  const percent =
    progress && progress.totalBytes > 0
      ? Math.min(
          100,
          Math.round((progress.copiedBytes / progress.totalBytes) * 100)
        )
      : 0

  const migrate = async (): Promise<void> => {
    setBusy(true)
    setError(null)
    try {
      const result =
        target.kind === 'default'
          ? await window.api.library.migrateDefault()
          : await window.api.library.migrateRoot(target.path)
      await refresh()
      showToast(
        t('migrate.transferred', {
          files: result.files,
          size: (result.bytes / 1024 / 1024).toFixed(1)
        })
      )
      if (result.warnings.length > 0) {
        showToast(result.warnings[0], 'error')
      }
      onClose()
    } catch (migrationError) {
      setError(
        migrationError instanceof Error
          ? migrationError.message
          : String(migrationError)
      )
    } finally {
      setBusy(false)
      setProgress(null)
    }
  }

  const switchOnly = async (): Promise<void> => {
    setBusy(true)
    setError(null)
    try {
      if (target.kind === 'default') {
        await window.api.library.resetRoot()
      } else {
        await window.api.library.setRoot(target.path)
      }
      await refresh()
      showToast(t('migrate.switchDone'))
      onClose()
    } catch (switchError) {
      setError(
        switchError instanceof Error ? switchError.message : String(switchError)
      )
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog
      open
      onClose={() => {
        if (!busy) onClose()
      }}
      title={t('migrate.title')}
      description={t('migrate.description')}
      ariaLabel={t('migrate.title')}
      panelClassName="w-[min(520px,100%)] p-5"
    >
      <div className="mb-3 flex flex-col gap-1 rounded-md bg-surface-hover px-2.5 py-2 text-[11px] leading-[1.6] text-fg-muted">
        <div>
          <span className="text-fg-subtle">{t('migrate.current')}</span>
          <span className="break-all">{root || t('migrate.reading')}</span>
        </div>
        <div>
          <span className="text-fg-subtle">{t('migrate.newLocation')}</span>
          <span className="break-all">{targetLabel}</span>
        </div>
      </div>

      {progress ? (
        <div className="mb-3">
          <div className="mb-1.5 flex items-center justify-between text-[11px] text-fg-subtle">
            <span>
              {progress.phase === 'scan'
                ? t('migrate.scanning')
                : progress.phase === 'verify'
                  ? t('migrate.verifying')
                  : progress.phase === 'switch'
                    ? t('migrate.switchPhase')
                    : t('migrate.migrating', {
                        copied: progress.copiedFiles,
                        total: progress.totalFiles
                      })}
            </span>
            <span>{percent}%</span>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-surface-hover">
            <div
              className="h-full bg-accent transition-[width] duration-[160ms]"
              style={{ width: `${percent}%` }}
            />
          </div>
        </div>
      ) : null}

      {error ? (
        <div className="mb-3 break-all rounded-md bg-[rgba(239,68,68,0.08)] px-2.5 py-2 text-[11px] leading-[1.6] text-danger">
          {error}
        </div>
      ) : null}

      <div className="flex justify-end gap-2">
        {busy ? (
          <Button
            variant="secondary"
            onClick={() => void window.api.library.cancelMigrate()}
          >
            {t('migrate.cancel')}
          </Button>
        ) : (
          <>
            <Button variant="secondary" onClick={onClose}>
              {t('common.cancel')}
            </Button>
            <Button variant="secondary" onClick={() => void switchOnly()}>
              {t('migrate.onlySwitch')}
            </Button>
            <Button variant="primary" onClick={() => void migrate()}>
              {t('migrate.transferAll')}
            </Button>
          </>
        )}
      </div>
    </Dialog>
  )
}
