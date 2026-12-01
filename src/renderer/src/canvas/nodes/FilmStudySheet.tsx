import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'
import { useFilmStudyStore } from '../../stores/film-study'
import { useUIStore } from '../../stores/ui'
import { Icon } from '../../components/Icon'
import {
  buildStudyTableMarkdown,
  buildStudyTableRows,
  studyClock
} from './study-sheet'
import { Button, IconButton } from '../../components/ui'

const TH_CLASS =
  'sticky top-0 z-[1] whitespace-nowrap border-b border-border bg-surface p-2 text-left font-medium text-fg-subtle'
const TD_CLASS = 'border-b border-divider p-2 align-top leading-[1.55]'

// 与 study-sheet.ts 的 STUDY_TABLE_HEADERS 一一对应；导出 Markdown 仍用中文表头。
const HEADER_KEYS = [
  'filmStudy.headers.shotIndex',
  'filmStudy.headers.time',
  'filmStudy.headers.duration',
  'filmStudy.headers.shotSize',
  'filmStudy.headers.cameraAngle',
  'filmStudy.headers.cameraMove',
  'filmStudy.headers.lighting',
  'filmStudy.headers.visual',
  'filmStudy.headers.dialogue',
  'filmStudy.headers.production',
  'filmStudy.headers.prompt',
  'filmStudy.headers.audio'
] as const
const TEXT_CLASS = `max-w-[340px] min-w-[180px] ${TD_CLASS}`

export function FilmStudySheet() {
  const { t } = useTranslation('canvas-overlays')
  const nodeId = useFilmStudyStore((state) => state.sheetNodeId)
  const study = useFilmStudyStore((state) => state.sheetStudy)
  const loading = useFilmStudyStore((state) => state.sheetLoading)
  const close = useFilmStudyStore((state) => state.closeSheet)
  const showToast = useUIStore((state) => state.showToast)

  if (!nodeId) return null

  const rows = study ? buildStudyTableRows(study) : []

  const copy = async (text: string): Promise<void> => {
    try {
      await navigator.clipboard.writeText(text)
      showToast(t('filmStudy.copied'))
    } catch {
      showToast(t('filmStudy.copyFailed'), 'error')
    }
  }

  const body = loading ? (
    <div className="p-10 text-center text-xs text-fg-subtle">
      {t('filmStudy.loading')}
    </div>
  ) : !study ? (
    <div className="p-10 text-center text-xs text-fg-subtle">
      {t('filmStudy.empty')}
    </div>
  ) : (
    <>
      {!study.autoAnalyzedAt ? (
        <div className="mb-2.5 rounded-card border border-[color-mix(in_srgb,var(--warning)_40%,transparent)] bg-[color-mix(in_srgb,var(--warning)_8%,transparent)] px-2.5 py-2 text-[11px] leading-[1.55] text-warning">
          {t('filmStudy.partial')}
        </div>
      ) : null}

      <div className="min-w-[1280px]">
        <table className="w-full border-collapse text-[11.5px]">
          <thead>
            <tr>
              {HEADER_KEYS.map((key) => (
                <th key={key} className={TH_CLASS}>
                  {t(key)}
                </th>
              ))}
              <th className={TH_CLASS} />
            </tr>
          </thead>
          <tbody className="text-fg-muted">
            {rows.map((row) => (
              <tr key={row.index} className="hover:[&>td]:bg-surface-hover">
                <td
                  className={`${TD_CLASS} whitespace-nowrap tabular-nums text-fg`}
                >
                  {String(row.index).padStart(2, '0')}
                </td>
                <td
                  className={`${TD_CLASS} whitespace-nowrap tabular-nums text-fg-subtle`}
                >
                  {row.time}
                </td>
                <td className={`${TD_CLASS} whitespace-nowrap tabular-nums`}>
                  {row.duration}
                </td>
                <td className={TD_CLASS}>{row.shotSize || '—'}</td>
                <td className={TD_CLASS}>{row.cameraAngle || '—'}</td>
                <td className={TD_CLASS}>{row.cameraMove || '—'}</td>
                <td className={TD_CLASS}>{row.lighting || '—'}</td>
                <td className={TEXT_CLASS}>{row.visual || '—'}</td>
                <td className={TEXT_CLASS}>{row.dialogue || '—'}</td>
                <td className={TD_CLASS}>{row.production || '—'}</td>
                <td className={TEXT_CLASS}>{row.prompt || '—'}</td>
                <td className={TEXT_CLASS}>{row.sound || '—'}</td>
                <td className={TD_CLASS}>
                  <IconButton
                    label={t('filmStudy.copyShotPrompt')}
                    size="sm"
                    onClick={() =>
                      void copy(
                        [
                          t('filmStudy.shotLine', {
                            index: String(row.index).padStart(2, '0'),
                            time: row.time
                          }),
                          [
                            row.shotSize,
                            row.cameraAngle,
                            row.cameraMove
                          ]
                            .filter(Boolean)
                            .join(' · '),
                          row.prompt || row.visual
                        ]
                          .filter(Boolean)
                          .join('\n')
                      )
                    }
                  >
                    <Icon name="copy" size={12} />
                  </IconButton>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  )

  return createPortal(
    <div
      className="fixed inset-0 z-[950] flex items-center justify-center bg-overlay px-6 pt-12 pb-6"
      onPointerDown={close}
    >
      <div
        className="flex h-[min(900px,calc(100vh_-_72px))] w-[min(1440px,calc(100vw_-_48px))] flex-col overflow-hidden rounded-panel border border-border bg-surface shadow-float"
        onPointerDown={(event) => event.stopPropagation()}
      >
        <header className="flex h-[52px] shrink-0 items-center gap-4 border-b border-divider pr-3.5 pl-[18px]">
          <div className="flex min-w-0 items-center gap-[7px] text-[13px] text-fg">
            <Icon name="film" size={15} />
            <span>{t('filmStudy.title')}</span>
            <span className="max-w-[320px] truncate text-xs text-fg-subtle">
              {study?.sourceName ?? ''}
            </span>
          </div>
          <div className="ml-auto flex items-center gap-2.5 whitespace-nowrap text-[11px] text-fg-subtle">
            {study ? (
              <>
                <span>{t('filmStudy.shotCount', { count: rows.length })}</span>
                <span>
                  {t('filmStudy.frameCount', { count: study.frames.length })}
                </span>
                <span>{studyClock(study.duration)}</span>
              </>
            ) : null}
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={!study}
              onClick={() =>
                void copy(study ? buildStudyTableMarkdown(study) : '')
              }
            >
              {t('filmStudy.copyTable')}
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={!study}
              onClick={() =>
                study
                  ? void window.api.filmStudy
                      .exportMarkdown(study.id)
                      .catch((error) =>
                        showToast(
                          error instanceof Error
                            ? error.message
                            : String(error),
                          'error'
                        )
                      )
                  : undefined
              }
            >
              {t('filmStudy.exportMarkdown')}
            </Button>
            <IconButton label={t('common.close')} size="sm" onClick={close}>
              <Icon name="close" size={14} />
            </IconButton>
          </div>
        </header>

        <div className="min-h-0 flex-1 overflow-auto px-4 pt-3 pb-4">
          {body}
        </div>
      </div>
    </div>,
    document.body
  )
}
