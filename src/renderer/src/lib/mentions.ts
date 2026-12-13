export interface MentionMember {
  id: string
  name: string
}

/** 返回光标前正在输入的 @ 查询；不在 @ 语境时返回 null。 */
export function mentionQueryAt(value: string, cursor: number): string | null {
  const before = value.slice(0, Math.max(0, cursor))
  const match = /(?:^|\s)@([^\s@]*)$/.exec(before)
  return match ? match[1] : null
}

/** 将 @name 插入光标位置，返回新文本与光标位置。 */
export function insertMentionAt(
  value: string,
  cursor: number,
  name: string
): { text: string; cursor: number } {
  const at = value.lastIndexOf('@', Math.max(0, cursor - 1))
  const text =
    at >= 0
      ? `${value.slice(0, at)}@${name} ${value.slice(cursor)}`
      : `${value}@${name} `
  return {
    text,
    cursor: at >= 0 ? at + name.length + 2 : text.length
  }
}

/** 按成员名解析正文中的 @，只返回传入成员列表内的 ID。 */
export function mentionIdsInText(
  body: string,
  members: MentionMember[]
): string[] {
  return members
    .filter((member) => {
      const escaped = member.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      return new RegExp(
        `(^|\\s)@${escaped}(?=\\s|$|[，。,.!?：:；;])`,
        'i'
      ).test(body)
    })
    .map((member) => member.id)
}
