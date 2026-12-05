import type { PoseRef } from './pose-schema'

function mentionVariants(
  name: string | undefined,
  angle: string | undefined
): string[] {
  if (!name || !angle) return []
  return [`${name}・${angle}`, `${name}·${angle}`]
}

function mentionsOf(ref: PoseRef): string[] {
  const values = new Set<string>(mentionVariants(ref.name, ref.angle))
  if (ref.nameEn) {
    for (const value of mentionVariants(ref.nameEn, ref.angle)) {
      values.add(value)
    }
  }
  values.add(ref.mention)
  if (ref.mentionEn) values.add(ref.mentionEn)
  return [...values].filter(Boolean).map((value) => `@${value}`)
}

function clean(text: string): string {
  return text
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

/** 生成前移除所有姿势 @ 标记，只把参考图传给模型。 */
export function stripPoseMentions(
  prompt: string,
  refs: PoseRef[] | undefined
): string {
  if (!refs || refs.length === 0) return prompt

  const mentions = refs
    .flatMap(mentionsOf)
    .filter(Boolean)
    .sort((a, b) => b.length - a.length)

  let result = prompt
  for (const mention of mentions) {
    result = result.split(mention).join('')
  }
  return clean(result)
}

/** 提示词里是否仍然保留某个姿势引用。 */
export function hasPoseMention(prompt: string, ref: PoseRef): boolean {
  return mentionsOf(ref).some((mention) => prompt.includes(mention))
}

/** 删除单个姿势引用时，从提示词里移除对应标记。 */
export function removePoseMention(prompt: string, ref: PoseRef): string {
  let result = prompt
  for (const mention of mentionsOf(ref).sort((a, b) => b.length - a.length)) {
    result = result.split(mention).join('')
  }
  return clean(result)
}
