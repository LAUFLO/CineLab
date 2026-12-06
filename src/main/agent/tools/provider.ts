import type { AgentToolCall } from '@shared/agent'
import type { AgentToolDefinition } from '@shared/agent-tools'
import { AgentToolError } from './errors'

export const PROVIDER_TOOLS: AgentToolDefinition[] = [
  {
    id: 'provider.inspect',
    name: 'provider_inspect',
    description:
      '只读查看已配置的供应商和模型：baseUrl、是否配置 Key、模型能力、输入、模式、参数、输出契约和 profileOverrides。排查模型配置或选择 modelKey 时使用；不会返回 API Key。',
    profiles: ['canvas', 'clip', 'stage', 'film'],
    readOnly: true,
    scope: 'generation',
    modes: ['read-only', 'current', 'full-access'],
    parameters: {
      type: 'object',
      properties: {
        providerId: {
          type: 'string',
          description: '只看某个供应商；省略时返回全部'
        },
        modelKey: {
          type: 'string',
          description: '查看某个模型的完整配置，格式 providerId/modelId'
        },
        includeModels: {
          type: 'boolean',
          description: '供应商列表是否包含模型摘要，默认 false'
        }
      },
      additionalProperties: false
    },
    replay: 'safe',
    mcp: {
      title: '检查供应商',
      category: '适配器',
    },
    executor: 'main'
  },
  {
    id: 'provider.requestPreview',
    name: 'provider_request_preview',
    description:
      '只读预热请求：按模型当前参数或传入参数生成 method/URL/headers/body 预览，不改配置、不发请求。检查参数映射、协议模板和最终尺寸/时长时使用；API Key 与认证头会脱敏。',
    profiles: ['canvas', 'clip', 'stage', 'film'],
    readOnly: true,
    scope: 'generation',
    modes: ['read-only', 'current', 'full-access'],
    parameters: {
      type: 'object',
      properties: {
        modelKey: {
          type: 'string',
          description: '模型标识，格式 providerId/modelId'
        },
        params: {
          type: 'object',
          description: '覆盖参数；省略时使用模型参数默认值',
          additionalProperties: true
        },
        prompt: {
          type: 'string',
          description: '预览用提示词；省略时使用 “preview”'
        }
      },
      required: ['modelKey'],
      additionalProperties: false
    },
    replay: 'safe',
    mcp: {
      title: '预览请求',
      category: '适配器',
    },
    executor: 'main'
  },
  {
    id: 'provider.logs',
    name: 'provider_logs',
    description:
      '只读读取脱敏后的供应商/本地适配器日志：本地适配器最近日志和主进程日志尾部。排查鉴权、协议、崩溃或参数错误时使用；不会返回 API Key。',
    profiles: ['canvas', 'clip', 'stage', 'film'],
    readOnly: true,
    scope: 'generation',
    modes: ['read-only', 'current', 'full-access'],
    parameters: {
      type: 'object',
      properties: {
        providerId: {
          type: 'string',
          description: '按供应商 ID 过滤主进程日志；local:/sidecar:/declarative: 前缀也可'
        },
        adapterId: {
          type: 'string',
          description: '只读取某个本地适配器的最近日志'
        },
        limit: {
          type: 'number',
          description: '返回行数，默认 100，最大 500'
        }
      },
      additionalProperties: false
    },
    replay: 'safe',
    mcp: {
      title: '供应商日志',
      category: '适配器',
    },
    executor: 'main'
  },
  {
    id: 'provider.repairRequest',
    name: 'provider_repair_request',
    description:
      '只读读取本地适配器的 repair-request.json 与脱敏日志，返回修复提示词；没有修复请求时返回 found=false，不修改任何文件。',
    profiles: ['canvas', 'clip', 'stage', 'film'],
    readOnly: true,
    scope: 'generation',
    modes: ['read-only', 'current', 'full-access'],
    parameters: {
      type: 'object',
      properties: {
        adapterId: {
          type: 'string',
          description: '本地适配器目录名，必须与 manifest.id 一致'
        }
      },
      required: ['adapterId'],
      additionalProperties: false
    },
    replay: 'safe',
    mcp: {
      title: '读取修复请求',
      category: '适配器',
    },
    executor: 'main'
  },
  {
    id: 'provider.pluginReload',
    name: 'provider_plugin_reload',
    description:
      '重载一个本地适配器：重新构建、重启 utilityProcess 并返回最新状态。会中断该适配器正在进行的请求，需要用户确认。',
    profiles: ['canvas', 'clip', 'stage', 'film'],
    readOnly: false,
    requiresConfirm: true,
    scope: 'generation',
    modes: ['current', 'full-access'],
    parameters: {
      type: 'object',
      properties: {
        adapterId: {
          type: 'string',
          description: '本地适配器目录名，必须与 manifest.id 一致'
        }
      },
      required: ['adapterId'],
      additionalProperties: false
    },
    replay: 'safe',
    mcp: {
      title: '重载本地适配器',
      category: '适配器',
      confirm: true,
    },
    executor: 'main'
  }
]

function optionalString(value: unknown, name: string): string | undefined {
  if (value === undefined) return undefined
  if (typeof value !== 'string' || !value.trim()) {
    throw new AgentToolError('invalid_params', `${name} 必须是非空字符串`)
  }
  return value.trim()
}

export function validateProviderToolArgs(call: AgentToolCall): void {
  if (call.name === 'provider_inspect') {
    optionalString(call.args.providerId, 'providerId')
    const modelKey = optionalString(call.args.modelKey, 'modelKey')
    if (modelKey && !modelKey.includes('/')) {
      throw new AgentToolError(
        'invalid_params',
        'modelKey 必须是 providerId/modelId'
      )
    }
    if (
      call.args.includeModels !== undefined &&
      typeof call.args.includeModels !== 'boolean'
    ) {
      throw new AgentToolError('invalid_params', 'includeModels 必须是布尔值')
    }
  }

  if (call.name === 'provider_request_preview') {
    const modelKey = optionalString(call.args.modelKey, 'modelKey')
    if (!modelKey || !modelKey.includes('/')) {
      throw new AgentToolError(
        'invalid_params',
        'modelKey 必须是 providerId/modelId'
      )
    }
    if (
      call.args.params !== undefined &&
      (!call.args.params ||
        typeof call.args.params !== 'object' ||
        Array.isArray(call.args.params))
    ) {
      throw new AgentToolError('invalid_params', 'params 必须是对象')
    }
    if (
      call.args.prompt !== undefined &&
      (typeof call.args.prompt !== 'string' ||
        call.args.prompt.length > 8000)
    ) {
      throw new AgentToolError(
        'invalid_params',
        'prompt 必须是不超过 8000 字的字符串'
      )
    }
  }

  if (call.name === 'provider_logs') {
    optionalString(call.args.providerId, 'providerId')
    optionalString(call.args.adapterId, 'adapterId')
    if (call.args.limit !== undefined) {
      const limit = call.args.limit
      if (
        typeof limit !== 'number' ||
        !Number.isInteger(limit) ||
        limit < 1 ||
        limit > 500
      ) {
        throw new AgentToolError('invalid_params', 'limit 必须是 1-500 的整数')
      }
    }
  }

  if (
    call.name === 'provider_repair_request' ||
    call.name === 'provider_plugin_reload'
  ) {
    const adapterId = optionalString(call.args.adapterId, 'adapterId')
    if (!adapterId || !/^[A-Za-z0-9._-]+$/.test(adapterId)) {
      throw new AgentToolError(
        'invalid_params',
        'adapterId 只能包含字母、数字、点、下划线和短横线'
      )
    }
  }
}
