import type { TimelineExportSettings } from '@shared/ipc-contract'

export {
  frameWorkerCount,
  hardwareEncoderArgs,
  resolveExportCrf,
  softwareEncoderArgs,
  splitFrameRanges
} from '../media/export-encoding'

export function sourceCodecMatches(
  sourceCodec: string | undefined,
  targetCodec: TimelineExportSettings['codec'] | undefined
): boolean {
  if (!targetCodec) return true
  const codec = (sourceCodec ?? '').toLowerCase()
  if (!codec) return false
  if (targetCodec === 'h264') return codec === 'h264' || codec === 'avc1'
  if (targetCodec === 'hevc') return codec === 'hevc' || codec === 'h265'
  if (targetCodec === 'av1') return codec === 'av1'
  return true
}
