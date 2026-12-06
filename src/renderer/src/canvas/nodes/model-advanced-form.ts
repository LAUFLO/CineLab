export type ExtraBodyValueType = 'text' | 'number' | 'boolean' | 'json'

export interface ExtraBodyRow {
  key: string
  value: string
  type: ExtraBodyValueType
}

export const EXTRA_BODY_TYPE_LABEL = {
  text: 'modelConfig.typeText',
  number: 'modelConfig.typeNumber',
  boolean: 'modelConfig.typeBoolean',
  json: 'modelConfig.typeJson'
} as const satisfies Record<ExtraBodyValueType, string>

export function toExtraBodyRows(
  value: Record<string, unknown> | undefined
): ExtraBodyRow[] {
  if (!value) return []

  return Object.entries(value).map(([key, item]) => {
    if (typeof item === 'boolean') {
      return { key, value: item ? 'true' : 'false', type: 'boolean' }
    }
    if (typeof item === 'number') {
      return { key, value: String(item), type: 'number' }
    }
    if (typeof item === 'string') {
      return { key, value: item, type: 'text' }
    }
    return { key, value: JSON.stringify(item, null, 2), type: 'json' }
  })
}

export function fromExtraBodyRows(
  rows: ExtraBodyRow[]
): Record<string, unknown> | undefined {
  const result: Record<string, unknown> = {}

  for (const row of rows) {
    const key = row.key.trim()
    if (!key) continue

    if (row.type === 'boolean') {
      result[key] = row.value === 'true'
    } else if (row.type === 'number') {
      const number = Number(row.value)
      result[key] = Number.isFinite(number) ? number : row.value
    } else if (row.type === 'json') {
      result[key] = JSON.parse(row.value) as unknown
    } else {
      result[key] = row.value
    }
  }

  return Object.keys(result).length > 0 ? result : undefined
}
