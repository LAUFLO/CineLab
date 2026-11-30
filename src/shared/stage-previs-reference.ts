import type { DirectorStageDoc } from './stage-schema'

/** 白模预演回画布后，正式生成时用于锁定构图的结构参考提示词。 */
export const STAGE_PREVIS_REFERENCE_PROMPT =
  '保持人物位置、镜头运动方向、起始构图不变；参考这张图的角色与场景风格。'

function facingFromYaw(yaw: number): string {
  const normalized = Math.atan2(Math.sin(yaw), Math.cos(yaw))
  if (Math.abs(normalized) < Math.PI / 4) return 'toward_camera'
  if (Math.abs(normalized) > (3 * Math.PI) / 4) return 'away'
  return normalized > 0 ? 'left' : 'right'
}

