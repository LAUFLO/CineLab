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

const QUALITY_OPTIONS: { value: TimelineExportQuality; labelKey: 'export.qualityHigh' | 'export.qualityBalanced' | 'export.qualityCompact' }[] = [
  { value: 'high', labelKey: 'export.qualityHigh' },
  { value: 'balanced', labelKey: 'export.qualityBalanced' },
  { value: 'compact', labelKey: 'export.qualityCompact' }
]

const CODEC_OPTIONS: { value: TimelineVideoCodec; label: string }[] = [
  { value: 'h264', label: 'H.264' },
  { value: 'hevc', label: 'HEVC' },
  { value: 'av1', label: 'AV1' }
]

export function ExportOptions({ disabled = false }: ExportOptionsProps) {
  const { t } = useTranslation('studio')
  const codec = useStudioStore((state) => state.exportCodec)
  const quality = useStudioStore((state) => state.exportQuality)
  const hardware = useStudioStore((state) => state.exportHardware)
  const setCodec = useStudioStore((state) => state.setExportCodec)
  const setQuality = useStudioStore((state) => state.setExportQuality)
  const setHardware = useStudioStore((state) => state.setExportHardware)

  return (
    <div className="flex min-w-0 items-center gap-1.5">
      <Select
        className="nodrag nopan !w-auto !min-w-0 !flex-none !rounded-md !bg-surface !px-2 !text-[11.5px]"
        title={t('export.codec')}
        value={codec}
        disabled={disabled}
        options={CODEC_OPTIONS}
        onChange={(value) => setCodec(value as TimelineVideoCodec)}
      />
      <Select
        className="nodrag nopan !w-auto !min-w-0 !flex-none !rounded-md !bg-surface !px-2 !text-[11.5px]"
        title={t('export.quality')}
        value={quality}
        disabled={disabled}
        options={QUALITY_OPTIONS.map((item) => ({
          value: item.value,
          label: t(item.labelKey)
        }))}
        onChange={(value) => setQuality(value as TimelineExportQuality)}
      />
      <label className="nodrag nopan inline-flex shrink-0 items-center gap-1 text-[11px] text-fg-muted">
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
