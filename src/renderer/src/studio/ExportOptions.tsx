import { useTranslation } from 'react-i18next'
import type {
  TimelineExportQuality,
  TimelineVideoCodec
} from '@shared/ipc-contract'
import { Input, Select } from '../components/ui'
import { useStudioStore } from '../stores/studio'

export interface ExportOptionsProps {
  disabled?: boolean
  /** 紧凑模式用于画布节点底栏/移动端菜单 */
  compact?: boolean
}

type QualityOptionKey =
  | 'export.qualityHigh'
  | 'export.qualityBalanced'
  | 'export.qualityCompact'
type QualityOptionShortKey =
  | 'export.qualityHighShort'
  | 'export.qualityBalancedShort'
  | 'export.qualityCompactShort'

const QUALITY_OPTIONS: {
  value: TimelineExportQuality
  labelKey: QualityOptionKey
  shortKey: QualityOptionShortKey
}[] = [
  {
    value: 'high',
    labelKey: 'export.qualityHigh',
    shortKey: 'export.qualityHighShort'
  },
  {
    value: 'balanced',
    labelKey: 'export.qualityBalanced',
    shortKey: 'export.qualityBalancedShort'
  },
  {
    value: 'compact',
    labelKey: 'export.qualityCompact',
    shortKey: 'export.qualityCompactShort'
  }
]

const CODEC_OPTIONS: { value: TimelineVideoCodec; label: string }[] = [
  { value: 'h264', label: 'H.264' },
  { value: 'hevc', label: 'HEVC' },
  { value: 'av1', label: 'AV1' }
]

export function ExportOptions({
  disabled = false,
  compact = false
}: ExportOptionsProps) {
  const { t } = useTranslation('studio')
  const codec = useStudioStore((state) => state.exportCodec)
  const quality = useStudioStore((state) => state.exportQuality)
  const hardware = useStudioStore((state) => state.exportHardware)
  const setCodec = useStudioStore((state) => state.setExportCodec)
  const setQuality = useStudioStore((state) => state.setExportQuality)
  const setHardware = useStudioStore((state) => state.setExportHardware)
  const selectClass = compact
    ? 'nodrag nopan !w-auto !min-w-0 !flex-none !gap-1 !rounded-md !bg-surface !px-1.5 !text-[11px]'
    : 'nodrag nopan !w-auto !min-w-0 !flex-none !rounded-md !bg-surface !px-2 !text-[11.5px]'

  return (
    <div
      className={`flex min-w-0 items-center ${
        compact ? 'flex-nowrap gap-1' : 'flex-wrap gap-1.5'
      }`}
    >
      <Select
        className={selectClass}
        title={t('export.codec')}
        value={codec}
        disabled={disabled}
        options={CODEC_OPTIONS}
        onChange={(value) => setCodec(value as TimelineVideoCodec)}
      />
      <Select
        className={selectClass}
        title={t('export.quality')}
        value={quality}
        disabled={disabled}
        options={QUALITY_OPTIONS.map((item) => ({
          value: item.value,
          label: t(compact ? item.shortKey : item.labelKey)
        }))}
        onChange={(value) => setQuality(value as TimelineExportQuality)}
      />
      <label
        className={`nodrag nopan inline-flex shrink-0 items-center whitespace-nowrap text-fg-muted ${
          compact ? 'gap-0.5 text-[10.5px]' : 'gap-1 text-[11px]'
        }`}
      >
        <Input
          type="checkbox"
          className="!h-[13px] !w-[13px] !rounded-none !border-0 !bg-transparent !p-0 accent-pick-bar"
          checked={hardware}
          disabled={disabled}
          onChange={(event) => setHardware(event.target.checked)}
        />
        {t('export.hardware')}
      </label>
    </div>
  )
}
