import { describe, expect, it } from 'vitest'
import { resources } from '@shared/i18n/resources'
import { NODE_OPERATION_AGENT_SPECS } from '@shared/node-operation-specs'
import {
  NODE_OPERATIONS,
  OPERATION_SECTION_KEYS,
  operationsForKind,
  type OperationMenuItem
} from '../node-operations'

function flatten(
  value: unknown,
  prefix = '',
  out = new Set<string>()
): Set<string> {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    for (const [key, child] of Object.entries(value)) {
      flatten(child, prefix ? `${prefix}.${key}` : key, out)
    }
    return out
  }
  out.add(prefix)
  return out
}

const ZH = flatten(resources['zh-CN']['node-operations'])
const EN = flatten(resources['en-US']['node-operations'])

function expectTranslated(keys: Iterable<string>): void {
  for (const key of keys) {
    expect(ZH.has(key), `zh-CN missing ${key}`).toBe(true)
    expect(EN.has(key), `en-US missing ${key}`).toBe(true)
  }
}

function menuKeys(items: OperationMenuItem[] | undefined): string[] {
  const keys: string[] = []
  for (const item of items ?? []) {
    if (item.labelKey) keys.push(item.labelKey)
    if (item.hintKey) keys.push(item.hintKey)
  }
  return keys
}

describe('node operation i18n keys', () => {
  it('resolves every label, hint, menu and section key in both languages', () => {
    const keys: string[] = []
    for (const op of NODE_OPERATIONS) {
      keys.push(op.labelKey)
      if (op.hintKey) keys.push(op.hintKey)
      if (op.disabledReasonKey) keys.push(op.disabledReasonKey)
      keys.push(...Object.values(op.labelKeyByKind ?? {}))
      if (op.requires?.labelKey) keys.push(op.requires.labelKey)
      keys.push(...menuKeys(op.menu))
      for (const items of Object.values(op.menuByKind ?? {})) {
        keys.push(...menuKeys(items))
      }
    }
    keys.push(...Object.values(OPERATION_SECTION_KEYS))
    expectTranslated(keys)
  })

  it('resolves every agent param label and description in both languages', () => {
    const keys: string[] = []
    for (const spec of Object.values(NODE_OPERATION_AGENT_SPECS)) {
      for (const param of spec.params ?? []) {
        if (param.labelKey) keys.push(param.labelKey)
        if (param.descriptionKey) keys.push(param.descriptionKey)
      }
    }
    expect(keys.length).toBeGreaterThan(0)
    expectTranslated(keys)
  })

  it('overrides the label key for kind-specific operations', () => {
    const op = operationsForKind('audio').find((item) => item.id === 'split-av')
    expect(op?.label).toBe('音频分离')
    expect(op?.labelKey).toBe('op.splitAv.labelByKind.audio')
  })
})
