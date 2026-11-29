export type CanvasEmotionPreset = {
  id: string
  label: string
  intimacy: number
  arousal: number
  prompt: string
}

const LABELS = [
  ['欣然愉悦', '骤然错愕', '惊魂未定', '心跳骤停', '暴怒沉怒'],
  ['浅然莞尔', '难以置信', '受惊后退', '强忍悲戚', '隐忍愠怒'],
  ['含情凝望', '欲言又止', '淡然自若', '警觉审视', '眉宇凝霜'],
  ['满眼宠溺', '万般无奈', '触景伤情', '隐忍心伤', '冷眼漠然'],
  ['积郁憋闷', '默然垂泪', '疲惫失神', '哀悼压抑', '疏离冷淡']
] as const

const PROMPTS = [
  [
    '自然明亮的笑，嘴角上扬，眼角微弯，脸颊轻抬',
    '眼睛睁大，眉毛抬起，嘴唇微张，面部略僵',
    '双眼睁大，呼吸一滞，面部肌肉紧绷',
    '瞳孔收缩，眼神失焦，嘴唇微微发白',
    '眉头压低，眼神凌厉，下颌收紧，怒气外显'
  ],
  [
    '浅浅的笑意，嘴角轻扬，眼神柔和',
    '眉头微皱，眼神疑惑，嘴唇轻抿',
    '身体后倾，眼睛睁大，表情带防备',
    '嘴唇抿紧，眉心紧锁，强压悲伤',
    '眉头压低，嘴角紧绷，怒意克制在眼神里'
  ],
  [
    '目光专注而温柔，嘴角带一点笑意',
    '嘴唇微张又合上，眼神犹豫，像有话没说',
    '中性、放松、情绪不外露，呼吸感自然',
    '眼神锐利，眉头微收，保持警觉',
    '眉头压低，眼神冷硬，嘴角平直'
  ],
  [
    '眼神柔软，嘴角带笑，面部放松',
    '眉头轻皱，嘴角无奈，眼神泄气',
    '眼神黯淡，嘴角下垂，像被回忆击中',
    '内眉抬起，嘴唇压紧，眼神隐忍',
    '目光冷淡，面部松弛，拒绝情绪外露'
  ],
  [
    '眉心紧锁，嘴角下压，情绪憋在心里',
    '眼眶湿润，嘴角下垂，安静流泪',
    '眼睑下垂，眼神发散，面部失去力气',
    '眉眼下垂，表情空洞，像在哀悼',
    '眼神空洞，面部完全放松，情绪退到很远'
  ]
] as const

export const canvasEmotionPresets: CanvasEmotionPreset[] = LABELS.flatMap(
  (row, rowIndex) =>
    row.map((label, columnIndex) => {
      const intimacy = 2 - columnIndex
      const arousal = 2 - rowIndex
      return {
        id: `emotion-${intimacy}-${arousal}`,
        label,
        intimacy,
        arousal,
        prompt: PROMPTS[rowIndex][columnIndex]
      }
    })
)

export const neutralEmotionPreset = canvasEmotionPresets.find(
  (preset) => preset.intimacy === 0 && preset.arousal === 0
)!

export function clampEmotionAxis(value: number): number {
  return Math.max(-2, Math.min(2, Math.round(value)))
}

export function findEmotionPreset(intimacy: number, arousal: number) {
  const x = clampEmotionAxis(intimacy)
  const y = clampEmotionAxis(arousal)
  return (
    canvasEmotionPresets.find(
      (preset) => preset.intimacy === x && preset.arousal === y
    ) ?? neutralEmotionPreset
  )
}
