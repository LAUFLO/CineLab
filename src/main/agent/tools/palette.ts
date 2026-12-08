import type { AgentToolDefinition } from '@shared/agent-tools'

const limitParameter = {
  type: 'number',
  description: '最多返回数量，默认 20，最大 50',
  minimum: 1,
  maximum: 50
} as const

export const PALETTE_TOOLS: AgentToolDefinition[] = [
  {
    id: 'library.paletteList',
    name: 'palette_list',
    description:
      '列出配色库中的官方与用户配色。返回名称、英文名、颜色值、规则和来源，可用于给图片/视频节点做色彩参考。',
    profiles: ['canvas'],
    readOnly: true,
    scope: 'library',
    modes: ['read-only', 'current', 'full-access'],
    parameters: {
      type: 'object',
      properties: { limit: limitParameter },
      additionalProperties: false
    },
    replay: 'safe',
    executor: 'main',
    mcp: {
      title: '列出配色',
      category: '配色',
      expose: true
    }
  },
  {
    id: 'library.paletteSearch',
    name: 'palette_search',
    description:
      '按关键词搜索配色，匹配中文名、英文名、颜色值或颜色名称（如「暗红」）。',
    profiles: ['canvas'],
    readOnly: true,
    scope: 'library',
    modes: ['read-only', 'current', 'full-access'],
    parameters: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          description: '搜索关键词，匹配名称、#HEX 或颜色名称'
        },
        limit: limitParameter
      },
      required: ['query'],
      additionalProperties: false
    },
    replay: 'safe',
    executor: 'main',
    mcp: {
      title: '搜索配色',
      category: '配色',
      expose: true
    }
  },
  {
    id: 'library.paletteRead',
    name: 'palette_read',
    description:
      '读取一个配色的完整信息。id 来自 palette_list 或 palette_search 的返回值。',
    profiles: ['canvas'],
    readOnly: true,
    scope: 'library',
    modes: ['read-only', 'current', 'full-access'],
    parameters: {
      type: 'object',
      properties: {
        id: {
          type: 'string',
          description: '配色 id；官方为 slug，用户为 配色/<目录名>'
        }
      },
      required: ['id'],
      additionalProperties: false
    },
    replay: 'safe',
    executor: 'main',
    mcp: {
      title: '读取配色',
      category: '配色',
      expose: true
    }
  },
  {
    id: 'library.paletteApply',
    name: 'palette_apply',
    description:
      '把配色挂到图片或视频节点，作为下一次生成时的色彩参考。只修改节点参数，不生成、不调色。',
    profiles: ['canvas'],
    readOnly: false,
    scope: 'canvas',
    modes: ['current', 'full-access'],
    parameters: {
      type: 'object',
      properties: {
        nodeId: { type: 'string', description: '目标图片或视频节点 id' },
        paletteId: {
          type: 'string',
          description: '配色 id，来自 palette_list / palette_search'
        }
      },
      required: ['nodeId', 'paletteId'],
      additionalProperties: false
    },
    replay: 'unsafe',
    executor: 'renderer',
    mcp: {
      title: '应用配色',
      category: '配色',
      expose: true,
      confirm: true
    }
  }
]
