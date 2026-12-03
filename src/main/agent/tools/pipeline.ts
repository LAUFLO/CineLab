import type { AgentScope, AgentToolCall } from '@shared/agent'
import type { AgentToolDefinition } from '@shared/agent-tools'
import { AgentToolError } from './errors'

const shotplanNodeParameter = {
  type: 'string',
  description: '分镜表 text 节点 ID；省略时自动找当前画布第一个分镜表节点'
}

const sceneIdsParameter = {
  type: 'array',
  items: { type: 'string' },
  description: '只处理这些场景 ID；省略时处理全部分镜场景'
}

export const PIPELINE_TOOLS: AgentToolDefinition[] = [
  {
    id: 'pipeline.get',
    name: 'pipeline_get',
    description:
      '读取当前画布的流水线状态：剧本、分镜表、导演台和视频节点的精简快照，以及下一步建议。不返回完整剧本或分镜内容。',
    profiles: ['canvas', 'stage'],
    readOnly: true,
    scope: 'pipeline',
    modes: ['read-only', 'current', 'full-access'],
    parameters: {
      type: 'object',
      properties: {},
      additionalProperties: false
    },
    replay: 'safe',
    mcp: {
      title: '读取流水线状态',
      category: '流水线'
    }
  },
  {
    id: 'pipeline.plan',
    name: 'pipeline_plan',
    description:
      '根据分镜表生成“分镜 → 场组 + 导演台 + 视频占位节点”的结构化执行计划，只生成计划，不写画布。用户已明确要求“搭预演 / 建架子 / 建好场组和导演台”时，生成计划后必须紧接着调用 pipeline_run，不要只返回计划或再问确认；只有范围或目标模糊时，才把计划摘要发给用户确认。',
    profiles: ['canvas', 'stage'],
    readOnly: true,
    scope: 'pipeline',
    modes: ['read-only', 'current', 'full-access'],
    parameters: {
      type: 'object',
      properties: {
        shotplanNodeId: shotplanNodeParameter,
        sceneIds: sceneIdsParameter,
        previsMode: {
          type: 'string',
          enum: ['reference-video', 'first-frame', 'camera-only'],
          description: 'PREVIS 镜头的预演参考方式；默认 reference-video'
        }
      },
      additionalProperties: false
    },
    replay: 'safe',
    mcp: {
      title: '生成预演编排计划',
      category: '流水线'
    }
  },
  {
    id: 'pipeline.run',
    name: 'pipeline_run',
    description:
      '执行 pipeline_plan 返回的计划：批量创建场组、导演台和视频占位节点并连线。意图明确或用户已确认时直接调用；不会自动提交生成，关键帧、预演和视频仍由用户手动触发。',
    profiles: ['canvas', 'stage'],
    readOnly: false,
    requiresConfirm: true,
    scope: 'pipeline',
    modes: ['current', 'full-access'],
    parameters: {
      type: 'object',
      properties: {
        plan: {
          type: 'object',
          description: 'pipeline_plan 返回的完整计划对象',
          additionalProperties: true
        },
        planId: {
          type: 'string',
          description: '已落盘的计划 ID；与 plan 二选一'
        },
        force: {
          type: 'boolean',
          description:
            '为 true 时忽略已有节点，强制重建；默认跳过已落地的 change，保留用户拖动后的位置'
        }
      },
      additionalProperties: false
    },
    replay: 'unsafe',
    mcp: {
      title: '执行预演编排',
      category: '流水线',
      confirm: true
    }
  },
  {
    id: 'shotplan.get',
    name: 'shotplan_get',
    description:
      '读取分镜表的结构化数据：场景、镜头行、时长、生成方式和提示词。可按场景过滤；默认不返回 Markdown 原文。',
    profiles: ['canvas', 'stage'],
    readOnly: true,
    scope: 'pipeline',
    modes: ['read-only', 'current', 'full-access'],
    parameters: {
      type: 'object',
      properties: {
        nodeId: shotplanNodeParameter,
        sceneId: {
          type: 'string',
          description: '只返回这个场景 ID 的镜头'
        },
        includeMarkdown: {
          type: 'boolean',
          description: '是否返回分镜表 Markdown 原文'
        }
      },
      additionalProperties: false
    },
    replay: 'safe',
    mcp: {
      title: '读取分镜表',
      category: '流水线'
    }
  },
  {
    id: 'shotplan.toStage',
    name: 'shotplan_to_stage',
    description:
      '把分镜表编译成导演台 StageDoc：场景占位、机位、镜头语义和相机轨迹，创建并保存一个新的导演台节点。可按场景只编译一场。',
    profiles: ['canvas', 'stage'],
    readOnly: false,
    requiresConfirm: true,
    scope: 'pipeline',
    modes: ['current', 'full-access'],
    parameters: {
      type: 'object',
      properties: {
        nodeId: shotplanNodeParameter,
        sceneId: {
          type: 'string',
          description: '只编译这个场景；省略时编译全片'
        }
      },
      additionalProperties: false
    },
    replay: 'unsafe',
    mcp: {
      title: '分镜转导演台',
      category: '流水线'
    }
  },
  {
    id: 'story.toShotplan',
    name: 'story_to_shotplan',
    description:
      '读取剧本节点，返回九列分镜表的目标结构、场次骨架和转换说明。只返回骨架，不调用模型；CineBot 按说明生成分镜表后写回 text 节点。',
    profiles: ['canvas', 'stage'],
    readOnly: true,
    scope: 'pipeline',
    modes: ['read-only', 'current', 'full-access'],
    parameters: {
      type: 'object',
      properties: {
        nodeId: {
          type: 'string',
          description: '剧本 text 节点 ID；省略时自动找第一个剧本节点'
        },
        aspect: {
          type: 'string',
          enum: ['16:9', '9:16', '1:1', '2.39:1']
        }
      },
      additionalProperties: false
    },
    replay: 'safe',
    mcp: {
      title: '剧本转分镜骨架',
      category: '流水线'
    }
  },
  {
    id: 'shotplan.toPrompts',
    name: 'shotplan_to_prompts',
    description:
      '读取分镜表，返回按镜头组织的提示词生成任务、目标模型、锚定串位置和写回列说明。只返回任务，不调用模型；CineBot 按提示词 skill 生成后回写「提示词」列。',
    profiles: ['canvas', 'stage'],
    readOnly: true,
    scope: 'pipeline',
    modes: ['read-only', 'current', 'full-access'],
    parameters: {
      type: 'object',
      properties: {
        nodeId: {
          type: 'string',
          description: '分镜表 text 节点 ID；省略时自动找第一个分镜表节点'
        },
        sceneId: {
          type: 'string',
          description: '只处理这个场景'
        },
        model: {
          type: 'string',
          enum: [
            'seedance-2.0',
            'seedance-2.5',
            'kling-4.0',
            'minimax-h3',
            'wan-3.0'
          ],
          description: '目标视频模型；决定提示词方言'
        }
      },
      required: ['model'],
      additionalProperties: false
    },
    replay: 'safe',
    mcp: {
      title: '分镜转提示词任务',
      category: '流水线'
    }
  },
  {
    id: 'timeline.assemble',
    name: 'timeline_assemble',
    description:
      '按分镜顺序把已完成的视频节点连接到一个剪辑室节点，自动建立成片时间线。只使用已有输出的视频节点，缺失镜头会在结果里列出。',
    profiles: ['canvas'],
    readOnly: false,
    requiresConfirm: true,
    scope: 'pipeline',
    modes: ['current', 'full-access'],
    parameters: {
      type: 'object',
      properties: {
        shotplanNodeId: {
          type: 'string',
          description: '分镜表 text 节点 ID；省略时自动找第一个'
        },
        title: {
          type: 'string',
          description: '剪辑室标题'
        }
      },
      additionalProperties: false
    },
    replay: 'unsafe',
    mcp: {
      title: '组装时间线',
      category: '流水线',
      confirm: true
    }
  },
  {
    id: 'document.setKind',
    name: 'document_set_kind',
    description:
      '设置 text 节点的文档类型：备注、剧本、分镜表或锚定串；同时可携带新正文。设置剧本/分镜时会立即解析并返回解析状态。',
    profiles: ['canvas', 'stage'],
    readOnly: false,
    scope: 'pipeline',
    modes: ['current', 'full-access'],
    parameters: {
      type: 'object',
      properties: {
        nodeId: { type: 'string', description: 'text 节点 ID' },
        docKind: {
          type: 'string',
          enum: ['note', 'script', 'shotplan', 'anchor']
        },
        text: { type: 'string', description: '可选，同时替换正文' }
      },
      required: ['nodeId', 'docKind'],
      additionalProperties: false
    },
    replay: 'safe',
    mcp: { title: '设置文档类型', category: '流水线' }
  },
  {
    id: 'story.save',
    name: 'story_save',
    description:
      '保存剧本 Markdown：已有剧本节点则更新，省略 nodeId 时新建一个剧本 text 节点。会按标准剧本格式解析并返回解析状态。',
    profiles: ['canvas', 'stage'],
    readOnly: false,
    requiresConfirm: true,
    scope: 'pipeline',
    modes: ['current', 'full-access'],
    parameters: {
      type: 'object',
      properties: {
        nodeId: { type: 'string', description: '已有剧本节点 ID；省略时新建' },
        text: { type: 'string', description: '剧本 Markdown 全文' },
        title: { type: 'string', description: '新建节点的标题' }
      },
      required: ['text'],
      additionalProperties: false
    },
    replay: 'unsafe',
    mcp: { title: '保存剧本', category: '流水线', confirm: true }
  },
  {
    id: 'shotplan.update',
    name: 'shotplan_update',
    description:
      '保存分镜表 Markdown：已有分镜表节点则更新，省略 nodeId 时新建一个分镜表 text 节点。会按九列格式解析并返回解析状态。',
    profiles: ['canvas', 'stage'],
    readOnly: false,
    requiresConfirm: true,
    scope: 'pipeline',
    modes: ['current', 'full-access'],
    parameters: {
      type: 'object',
      properties: {
        nodeId: { type: 'string', description: '已有分镜表节点 ID；省略时新建' },
        text: { type: 'string', description: '分镜表 Markdown 全文' },
        title: { type: 'string', description: '新建节点的标题' }
      },
      required: ['text'],
      additionalProperties: false
    },
    replay: 'unsafe',
    mcp: { title: '保存分镜表', category: '流水线', confirm: true }
  },
  {
    id: 'story.get',
    name: 'story_get',
    description: '读取剧本节点的结构化 StoryDoc：场次、动作、台词、角色和转场。可按场景过滤。',
    profiles: ['canvas', 'stage'],
    readOnly: true,
    scope: 'pipeline',
    modes: ['read-only', 'current', 'full-access'],
    parameters: {
      type: 'object',
      properties: {
        nodeId: { type: 'string', description: '剧本 text 节点 ID；省略时自动找第一个' },
        sceneId: { type: 'string', description: '只返回这个场景' }
      },
      additionalProperties: false
    },
    replay: 'safe',
    mcp: { title: '读取剧本结构', category: '流水线' }
  },
  {
    id: 'asset.get',
    name: 'asset_get',
    description: '读取画布上的资产锚定串和资产分组：锚定 text 节点、角色/场景/风格 group 标题。',
    profiles: ['canvas', 'stage'],
    readOnly: true,
    scope: 'pipeline',
    modes: ['read-only', 'current', 'full-access'],
    parameters: { type: 'object', properties: {}, additionalProperties: false },
    replay: 'safe',
    mcp: { title: '读取资产锚定', category: '流水线' }
  },
  {
    id: 'asset.update',
    name: 'asset_update',
    description: '更新锚定 text 节点的正文。只允许 doc.kind=anchor 的节点。',
    profiles: ['canvas', 'stage'],
    readOnly: false,
    requiresConfirm: true,
    scope: 'pipeline',
    modes: ['current', 'full-access'],
    parameters: {
      type: 'object',
      properties: {
        nodeId: { type: 'string', description: '锚定 text 节点 ID' },
        text: { type: 'string', description: '新的锚定串' }
      },
      required: ['nodeId', 'text'],
      additionalProperties: false
    },
    replay: 'unsafe',
    mcp: { title: '更新资产锚定', category: '流水线', confirm: true }
  },
  {
    id: 'generation.batch',
    name: 'generation_batch',
    description:
      '列出可直接生成的视频节点；submit=false 只返回清单，submit=true 才按清单提交生成，必须由用户明确授权。',
    profiles: ['canvas', 'stage'],
    readOnly: false,
    requiresConfirm: true,
    scope: 'pipeline',
    modes: ['current', 'full-access'],
    parameters: {
      type: 'object',
      properties: {
        sceneId: { type: 'string', description: '只列出这个场景的视频节点' },
        nodeIds: {
          type: 'array',
          items: { type: 'string' },
          description: '只处理这些视频节点'
        },
        submit: {
          type: 'boolean',
          description:
            'true 时按清单提交生成；必须由用户明确授权，默认 false'
        },
        modelKey: {
          type: 'string',
          description: '视频模型 key；省略时用节点或项目默认视频模型'
        }
      },
      additionalProperties: false
    },
    replay: 'unsafe',
    mcp: {
      title: '批量生成视频',
      category: '流水线',
      confirm: true,
      generation: true
    }
  },
  {
    id: 'previs.render',
    name: 'previs_render',
    description:
      '导出某个场景的导演台预演，复用 stage_export_preview；支持时间区间和分辨率。导出后把该场景的 PREVIS 视频节点标记为待更新。',
    profiles: ['canvas', 'stage'],
    readOnly: false,
    requiresConfirm: true,
    scope: 'pipeline',
    modes: ['current', 'full-access'],
    parameters: {
      type: 'object',
      properties: {
        stageNodeId: { type: 'string', description: '导演台节点 ID；省略时按 sceneId 查找' },
        sceneId: { type: 'string', description: '场景 ID，用于查找导演台和标记下游' },
        resolution: { type: 'string', enum: ['720p', '1080p'] },
        startMs: { type: 'number', description: '导出区间起点（毫秒）' },
        endMs: { type: 'number', description: '导出区间终点（毫秒）' },
        shotId: { type: 'string', description: '只导出这个镜头；省略时导出整场' },
        force: {
          type: 'boolean',
          description: 'true 时忽略预演切片缓存，强制重新渲染'
        }
      },
      additionalProperties: false
    },
    replay: 'unsafe',
    mcp: {
      title: '导出场景预演',
      category: '流水线',
      confirm: true,
      generation: true
    }
  },
  {
    id: 'pipeline.retry',
    name: 'pipeline_retry',
    description:
      '从失败点或指定 change 继续执行已确认的流水线计划；会跳过已经创建过的节点，避免重复。',
    profiles: ['canvas', 'stage'],
    readOnly: false,
    requiresConfirm: true,
    scope: 'pipeline',
    modes: ['current', 'full-access'],
    parameters: {
      type: 'object',
      properties: {
        plan: {
          type: 'object',
          description: 'pipeline_plan 返回的完整计划对象',
          additionalProperties: true
        },
        fromChangeId: {
          type: 'string',
          description: '从这个 change 开始重跑；省略时从头开始'
        }
      },
      required: ['plan'],
      additionalProperties: false
    },
    replay: 'unsafe',
    mcp: { title: '重跑流水线计划', category: '流水线', confirm: true }
  },
  {
    id: 'pipeline.focus',
    name: 'pipeline_focus',
    description:
      '把画布视口聚焦到某场或某镜：优先按 shotId 找视频节点，其次按 sceneId 找场组或导演台。',
    profiles: ['canvas', 'stage'],
    readOnly: true,
    scope: 'pipeline',
    modes: ['read-only', 'current', 'full-access'],
    parameters: {
      type: 'object',
      properties: {
        sceneId: { type: 'string', description: '场景 ID，例如 scene-1' },
        shotId: { type: 'string', description: '镜头 ID，例如 shot-3' },
        nodeId: { type: 'string', description: '直接指定要聚焦的节点 ID' }
      },
      additionalProperties: false
    },
    replay: 'safe',
    mcp: { title: '聚焦场或镜', category: '流水线' }
  },
  {
    id: 'pipeline.cancel',
    name: 'pipeline_cancel',
    description:
      '中断正在运行的流水线计划；返回是否已取消。计划未运行时返回未取消。',
    profiles: ['canvas', 'stage'],
    readOnly: true,
    scope: 'pipeline',
    modes: ['read-only', 'current', 'full-access'],
    parameters: {
      type: 'object',
      properties: {
        planId: {
          type: 'string',
          description: '正在运行的流水线计划 ID'
        }
      },
      additionalProperties: false
    },
    replay: 'safe',
    mcp: { title: '取消流水线计划', category: '流水线' }
  },
  {
    id: 'shotplan.validate',
    name: 'shotplan_validate',
    description:
      '校验分镜表：九列完整性、时长格式、镜号连续性、景别/角度词表、生成方式识别和生成单元合并建议。',
    profiles: ['canvas', 'stage'],
    readOnly: true,
    scope: 'pipeline',
    modes: ['read-only', 'current', 'full-access'],
    parameters: {
      type: 'object',
      properties: {
        nodeId: { type: 'string', description: '分镜表 text 节点 ID；省略时自动找第一个' },
        sceneId: { type: 'string', description: '只校验这个场景' }
      },
      additionalProperties: false
    },
    replay: 'safe',
    mcp: { title: '校验分镜表', category: '流水线' }
  },
  {
    id: 'shotplan.rebuildUnit',
    name: 'shotplan_rebuild_unit',
    description:
      '修改某镜的生成方式，并只重建该镜所在的生成单元节点；同场其它镜单元保持不变。',
    profiles: ['canvas', 'stage'],
    readOnly: false,
    requiresConfirm: true,
    scope: 'pipeline',
    modes: ['current', 'full-access'],
    parameters: {
      type: 'object',
      properties: {
        nodeId: {
          type: 'string',
          description: '分镜表 text 节点 ID；省略时自动找第一个'
        },
        shotId: {
          type: 'string',
          description: '分镜行 ID，例如 shot-7'
        },
        generationMode: {
          type: 'string',
          enum: [
            'text-to-video',
            'keyframe-to-video',
            'previs-to-video',
            'first-last',
            'multi-reference'
          ]
        }
      },
      required: ['shotId', 'generationMode'],
      additionalProperties: false
    },
    replay: 'unsafe',
    mcp: { title: '重建单镜单元', category: '流水线' }
  },
  {
    id: 'story.standardize',
    name: 'story_standardize',
    description:
      '检测剧本是否为标准格式。confirm=false 只返回问题和确认提示；confirm=true 且传入标准格式 text 才写回，原文备份到 doc.originalMarkdown；restore=true 可恢复原文。',
    profiles: ['canvas', 'stage'],
    readOnly: false,
    scope: 'pipeline',
    modes: ['current', 'full-access'],
    parameters: {
      type: 'object',
      properties: {
        nodeId: { type: 'string', description: '剧本 text 节点 ID；省略时自动找第一个' },
        confirm: {
          type: 'boolean',
          description: 'true 时才写回转换结果；默认 false'
        },
        text: {
          type: 'string',
          description: 'CineBot 按标准格式重写后的剧本 Markdown'
        },
        restore: {
          type: 'boolean',
          description: 'true 时恢复 doc.originalMarkdown 备份'
        }
      },
      additionalProperties: false
    },
    replay: 'unsafe',
    mcp: { title: '剧本转标准格式', category: '流水线' }
  },
]

export function validatePipelineToolArgs(
  call: AgentToolCall,
  _scope: AgentScope
): void {
  if (call.name === 'pipeline_cancel') {
    if (call.args.planId !== undefined && typeof call.args.planId !== 'string') {
      throw new AgentToolError('invalid_params', 'planId 必须是字符串')
    }
    return
  }

  if (call.name === 'pipeline_run' || call.name === 'pipeline_retry') {
    const plan = call.args.plan
    const planId = call.args.planId
    if (!plan && typeof planId !== 'string') {
      throw new AgentToolError('invalid_params', '需要 plan 或 planId')
    }
    if (plan) {
      if (typeof plan !== 'object') {
        throw new AgentToolError('invalid_params', 'plan 必须是对象')
      }
      const changes = (plan as { changes?: unknown }).changes
      if (!Array.isArray(changes) || changes.length === 0) {
        throw new AgentToolError('invalid_params', 'plan.changes 必须是非空数组')
      }
      if (changes.length > 200) {
        throw new AgentToolError('invalid_params', 'plan.changes 不能超过 200 条')
      }
    }
    return
  }

  if (call.name === 'pipeline_plan') {
    if (call.args.sceneIds !== undefined) {
      const sceneIds = call.args.sceneIds
      if (
        !Array.isArray(sceneIds) ||
        sceneIds.some((value) => typeof value !== 'string')
      ) {
        throw new AgentToolError('invalid_params', 'sceneIds 必须是字符串数组')
      }
    }
    return
  }

  if (call.name === 'story_standardize') {
    if (call.args.nodeId !== undefined && typeof call.args.nodeId !== 'string') {
      throw new AgentToolError('invalid_params', 'nodeId 必须是字符串')
    }
    if (call.args.text !== undefined && typeof call.args.text !== 'string') {
      throw new AgentToolError('invalid_params', 'text 必须是字符串')
    }
    if (call.args.confirm !== undefined && typeof call.args.confirm !== 'boolean') {
      throw new AgentToolError('invalid_params', 'confirm 必须是布尔值')
    }
    if (call.args.restore !== undefined && typeof call.args.restore !== 'boolean') {
      throw new AgentToolError('invalid_params', 'restore 必须是布尔值')
    }
    return
  }

  if (call.name === 'shotplan_rebuild_unit') {
    if (typeof call.args.shotId !== 'string' || !call.args.shotId.trim()) {
      throw new AgentToolError('invalid_params', 'shotId 不能为空')
    }
    if (typeof call.args.generationMode !== 'string') {
      throw new AgentToolError('invalid_params', 'generationMode 不能为空')
    }
    return
  }

  if (call.name === 'shotplan_validate') {
    if (call.args.nodeId !== undefined && typeof call.args.nodeId !== 'string') {
      throw new AgentToolError('invalid_params', 'nodeId 必须是字符串')
    }
    if (call.args.sceneId !== undefined && typeof call.args.sceneId !== 'string') {
      throw new AgentToolError('invalid_params', 'sceneId 必须是字符串')
    }
    return
  }

  if (call.name === 'document_set_kind') {
    if (typeof call.args.nodeId !== 'string' || !call.args.nodeId.trim()) {
      throw new AgentToolError('invalid_params', 'nodeId 不能为空')
    }
    const docKind = call.args.docKind
    if (
      docKind !== 'note' &&
      docKind !== 'script' &&
      docKind !== 'shotplan' &&
      docKind !== 'anchor'
    ) {
      throw new AgentToolError('invalid_params', 'docKind 不合法')
    }
    return
  }

  if (call.name === 'story_save' || call.name === 'shotplan_update') {
    if (typeof call.args.text !== 'string') {
      throw new AgentToolError('invalid_params', 'text 必须是字符串')
    }
    if (
      call.args.nodeId !== undefined &&
      typeof call.args.nodeId !== 'string'
    ) {
      throw new AgentToolError('invalid_params', 'nodeId 必须是字符串')
    }
    return
  }

  if (call.name === 'shotplan_to_prompts') {
    const model = call.args.model
    if (typeof model !== 'string' || !model.trim()) {
      throw new AgentToolError('invalid_params', 'model 不能为空')
    }
    return
  }

  if (
    call.name === 'shotplan_get' ||
    call.name === 'shotplan_to_stage' ||
    call.name === 'story_to_shotplan' ||
    call.name === 'timeline_assemble'
  ) {
    if (
      call.args.nodeId !== undefined &&
      typeof call.args.nodeId !== 'string'
    ) {
      throw new AgentToolError('invalid_params', 'nodeId 必须是字符串')
    }
    if (
      call.args.sceneId !== undefined &&
      typeof call.args.sceneId !== 'string'
    ) {
      throw new AgentToolError('invalid_params', 'sceneId 必须是字符串')
    }
  }
}
