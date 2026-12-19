import { useTranslation } from 'react-i18next'
import { Button, LAYER } from './ui'
import { useProjectStore } from '../stores/project'
import { useUIStore } from '../stores/ui'

/**
 * 画布冲突提示条。
 *
 * 另一个实例保存后，自动保存暂停；这里提供「载入最新」与「保留本地」两条显式路径，
 * 两者都有二次确认，避免误丢修改。
 */
export function ProjectConflictBanner() {
  const { t } = useTranslation()
  const conflict = useProjectStore((state) => state.conflict)
  const conflictNodes = useProjectStore((state) => state.conflictNodes)
  const reloadFromDisk = useProjectStore((state) => state.reloadFromDisk)
  const keepLocal = useProjectStore((state) => state.keepLocal)
  const saveConflictCopy = useProjectStore((state) => state.saveConflictCopy)
  const requestConfirm = useUIStore((state) => state.requestConfirm)

  if (!conflict) return null

  const confirmReload = (): void => {
    requestConfirm({
      title: t('projectConflict.reload'),
      message: t('projectConflict.reloadHint'),
      confirmLabel: t('projectConflict.reload'),
      danger: true,
      onConfirm: () => void reloadFromDisk()
    })
  }

  const confirmKeepLocal = (): void => {
    requestConfirm({
      title: t('projectConflict.keepLocal'),
      message: t('projectConflict.keepLocalHint'),
      confirmLabel: t('projectConflict.keepLocal'),
      danger: true,
      onConfirm: () => keepLocal()
    })
  }

  return (
    <div
      role="alert"
      className="absolute inset-x-0 top-[46px] mx-auto flex w-[min(760px,calc(100%-32px))] flex-col gap-2 rounded-card border border-danger/40 bg-surface-raised px-4 py-3 shadow-float"
      style={{ zIndex: LAYER.projectConflictBanner }}
    >
      <div className="text-[13px] font-medium text-fg">
        {t('projectConflict.title')}
      </div>
      <div className="text-[11.5px] leading-[1.6] text-fg-subtle">
        {t('projectConflict.body')}
      </div>
      {conflictNodes.length > 0 ? (
        <div className="text-[11px] leading-[1.6] text-warning">
          {t('projectConflict.overlap', { count: conflictNodes.length })}
        </div>
      ) : null}
      <div className="flex flex-wrap items-start gap-x-4 gap-y-2">
        <div className="flex flex-col items-start gap-1">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={confirmReload}
          >
            {t('projectConflict.reload')}
          </Button>
          <span className="text-[10px] text-fg-subtle">
            {t('projectConflict.reloadHint')}
          </span>
        </div>
        <div className="flex flex-col items-start gap-1">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => void saveConflictCopy()}
          >
            {t('projectConflict.copy')}
          </Button>
          <span className="text-[10px] text-fg-subtle">
            {t('projectConflict.copyHint')}
          </span>
        </div>
        <div className="flex flex-col items-start gap-1">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={confirmKeepLocal}
          >
            {t('projectConflict.keepLocal')}
          </Button>
          <span className="text-[10px] text-fg-subtle">
            {t('projectConflict.keepLocalHint')}
          </span>
        </div>
      </div>
    </div>
  )
}
