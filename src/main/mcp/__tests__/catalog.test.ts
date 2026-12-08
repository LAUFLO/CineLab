import { describe, expect, it } from 'vitest'
import { AGENT_TOOLS } from '../../agent/tools'
import { buildMcpTools, MCP_TOOL_CATALOG } from '../auto-tools'

const tools = buildMcpTools()

describe('mcp tool catalog', () => {
  it('has mcp metadata for every agent tool', () => {
    const missing = AGENT_TOOLS.filter((tool) => !tool.mcp).map(
      (tool) => tool.name
    )
    expect(missing).toEqual([])
  })

  it('has a title for every exposed tool', () => {
    const missing = AGENT_TOOLS.filter(
      (tool) => tool.mcp?.expose !== false && !tool.mcp?.title
    ).map((tool) => tool.name)
    expect(missing).toEqual([])
  })

  it('keeps tool names unique', () => {
    const names = tools.map((tool) => tool.name)
    expect(new Set(names).size).toBe(names.length)
  })

  it('matches the catalog', () => {
    expect(MCP_TOOL_CATALOG.map((tool) => tool.name).sort()).toEqual(
      tools.map((tool) => tool.name).sort()
    )
  })

  it('has a chinese title for every tool', () => {
    const invalid = tools
      .filter((tool) => !/[\u4e00-\u9fa5]/.test(tool.title))
      .map((tool) => tool.name)
    expect(invalid).toEqual([])
  })

  it('marks confirm for high-impact pipeline write tools', () => {
    const expected = [
      'pipeline_run',
      'pipeline_retry',
      'story_save',
      'shotplan_update',
      'timeline_assemble',
      'asset_update',
      'generation_batch',
      'previs_render'
    ]
    for (const name of expected) {
      expect(tools.find((tool) => tool.name === name)?.confirm, name).toBe(true)
    }
  })

  it('keeps cancel and lightweight writes free of confirmation', () => {
    for (const name of ['pipeline_cancel', 'document_set_kind']) {
      expect(tools.find((tool) => tool.name === name)?.confirm, name).toBe(false)
    }
  })

  it('uses object json schema for every tool', () => {
    const invalid = tools
      .filter(
        (tool) =>
          !tool.inputSchema ||
          typeof tool.inputSchema !== 'object' ||
          tool.inputSchema.type !== 'object'
      )
      .map((tool) => tool.name)
    expect(invalid).toEqual([])
  })

  it('does not expose generation_propose', () => {
    expect(tools.some((tool) => tool.name === 'generation_propose')).toBe(false)
  })

  it('exposes generation tools behind the generation gate', () => {
    const gated = AGENT_TOOLS.filter((tool) => tool.mcp?.generation === true).map(
      (tool) => tool.name
    )
    expect(gated.sort()).toEqual(['generation_batch', 'previs_render'])
    for (const name of gated) {
      expect(tools.some((tool) => tool.name === name), name).toBe(true)
    }
  })

  it('exposes the expected number of tools', () => {
    expect(tools).toHaveLength(142)
    expect(tools.map((tool) => tool.name)).toEqual(
      expect.arrayContaining([
        'provider_inspect',
        'provider_request_preview',
        'provider_logs',
        'provider_repair_request',
        'provider_plugin_reload',
        'palette_list',
        'palette_search',
        'palette_read',
        'palette_apply'
      ])
    )
  })
})
