import { describe, expect, it } from 'vitest'
import {
  poseFolderName,
  poseMention,
  poseNameKey,
  poseViewId,
  validatePoseName,
  validatePoseNameEn
} from '@shared/pose-schema'

describe('pose schema', () => {
  it('validates names', () => {
    expect(validatePoseName('后仰坐・单膝立起')).toBeNull()
    expect(validatePoseName('')).not.toBeNull()
    expect(validatePoseName('a'.repeat(31))).not.toBeNull()
    expect(validatePoseName('a/b')).not.toBeNull()
    expect(validatePoseNameEn('Sitting pose')).toBeNull()
    expect(validatePoseNameEn('a'.repeat(81))).not.toBeNull()
  })

  it('normalizes name keys', () => {
    expect(poseNameKey('  Sitting   Pose ')).toBe('sittingpose')
    expect(poseNameKey('Ｓｉｔｔｉｎｇ')).toBe('sitting')
  })

  it('builds safe folder names', () => {
    expect(poseFolderName('我的/姿势')).toBe('我的-姿势')
    expect(poseFolderName('  a  b  ')).toBe('a b')
  })

  it('builds mentions and view ids', () => {
    expect(poseMention('后仰坐・单膝立起', '正面')).toBe(
      '后仰坐・单膝立起·正面'
    )
    expect(poseViewId('姿势/我的坐姿', '正面')).toBe('姿势/我的坐姿/front')
  })
})
