import type { AgentScope, AgentToolCall } from '@shared/agent'
import { AgentToolError } from './errors'
import { assertSelectedNode } from './scope'

import type { AgentToolDefinition } from '@shared/agent-tools'
import {
  STAGE_ASPECTS,
  STAGE_EASINGS,
  STAGE_LIGHT_KINDS,
  STAGE_LIMITS,
  STAGE_OBJECT_TYPES
} from '@shared/stage-schema'


const stageNodeIdParameter = {
  type: 'string',
  description:
    '导演台画布节点 ID；导演台模式下由系统提示直接给出，其他模式来自 canvas_get 的 selectedNodes'
}

const stageVec3Parameter = {
  type: 'array',
  items: { type: 'number' },
  minItems: 3,
  maxItems: 3,
  description: '3 个有限数字：[x, y, z]'
}

export const STAGE_TOOLS: AgentToolDefinition[] = [
  {
    id: 'stage.get',
    name: 'stage_get',
    description:
      '读取导演台场景的对象、机位、镜头和当前激活机位。所有 stage 工具都需要先确认 nodeId。',
    profiles: ['canvas', 'stage'],
    readOnly: true,
    scope: 'stage',
    modes: ['read-only', 'current', 'full-access'],
    parameters: {
      type: 'object',
      properties: {
        nodeId: stageNodeIdParameter
      },
      required: ['nodeId'],
      additionalProperties: false
    },
    replay: 'safe',
    mcp: {
      title: '读取导演台',
      category: '导演台',
    },
  },
  {
    id: 'stage.capabilities',
    name: 'stage_capabilities',
    description:
      '返回导演台支持的对象类型、姿势预设、关键帧缓动、数量限制和预览参数。',
    profiles: ['canvas', 'stage'],
    readOnly: true,
    scope: 'stage',
    modes: ['read-only', 'current', 'full-access'],
    parameters: {
      type: 'object',
      properties: {},
      additionalProperties: false
    },
    replay: 'safe',
    mcp: {
      title: '读取导演台能力',
      category: '导演台',
    },
    executor: 'main'
  },
  {
    id: 'stage.addObject',
    name: 'stage_add_object',
    description:
      '向导演台场景添加人物、立方体、球体、平面、群众，或按道具预设（如 desk、chair、tree、car）生成白模道具。坐标单位为米，y 轴向上；不传坐标时放在原点。type 与 preset 至少提供一个。',
    profiles: ['canvas', 'stage'],
    readOnly: false,
    scope: 'stage',
    modes: ['current', 'full-access'],
    parameters: {
      type: 'object',
      properties: {
        nodeId: stageNodeIdParameter,
        type: { type: 'string', enum: STAGE_OBJECT_TYPES },
        preset: {
          type: 'string',
          description:
            '白模道具预设名称或中文别名（如 desk、椅子、tree、路灯）；省略 type 时按预设生成'
        },
        name: { type: 'string', description: '对象名称；省略时自动命名' },
        position: stageVec3Parameter,
        rotation: stageVec3Parameter,
        scale: stageVec3Parameter,
        pose: { type: 'string', description: '姿势预设名称，可选' },
        color: { type: 'string', description: '十六进制颜色，例如 #60a5fa' },
        count: {
          type: 'number',
          description: '群众数量 1-100；仅 type=crowd 时使用'
        }
      },
      required: ['nodeId'],
      additionalProperties: false
    },
    replay: 'safe',
    mcp: {
      title: '添加对象',
      category: '导演台',
    },
  },
  {
    id: 'stage.transformObject',
    name: 'stage_transform_object',
    description:
      '修改导演台对象的位置、旋转或缩放，支持只传其中一部分。旋转使用弧度。',
    profiles: ['canvas', 'stage'],
    readOnly: false,
    scope: 'stage',
    modes: ['current', 'full-access'],
    parameters: {
      type: 'object',
      properties: {
        nodeId: stageNodeIdParameter,
        objectId: { type: 'string', description: '对象 ID，来自 stage_get' },
        position: stageVec3Parameter,
        rotation: stageVec3Parameter,
        scale: stageVec3Parameter
      },
      required: ['nodeId', 'objectId'],
      additionalProperties: false
    },
    replay: 'safe',
    mcp: {
      title: '变换对象',
      category: '导演台',
    },
  },
  {
    id: 'stage.addCamera',
    name: 'stage_add_camera',
    description:
      '向导演台场景添加机位。坐标单位为米；不传时使用默认正面机位。',
    profiles: ['canvas', 'stage'],
    readOnly: false,
    scope: 'stage',
    modes: ['current', 'full-access'],
    parameters: {
      type: 'object',
      properties: {
        nodeId: stageNodeIdParameter,
        name: { type: 'string', description: '机位名称；省略时自动命名' },
        position: stageVec3Parameter,
        target: stageVec3Parameter,
        fov: { type: 'number', description: '视场角 10-120，默认 50' },
        aspect: { type: 'string', enum: STAGE_ASPECTS }
      },
      required: ['nodeId'],
      additionalProperties: false
    },
    replay: 'safe',
    mcp: {
      title: '添加机位',
      category: '导演台',
    },
  },
  {
    id: 'stage.transformCamera',
    name: 'stage_transform_camera',
    description:
      '调整一个已有机位的位置、朝向目标、视场角、画幅或名称，支持只传其中一部分。cameraId 必须来自 stage_get。',
    profiles: ['canvas', 'stage'],
    readOnly: false,
    scope: 'stage',
    modes: ['current', 'full-access'],
    parameters: {
      type: 'object',
      properties: {
        nodeId: stageNodeIdParameter,
        cameraId: { type: 'string', description: '机位 ID，来自 stage_get' },
        name: { type: 'string', description: '机位名称；省略时不修改' },
        position: stageVec3Parameter,
        target: stageVec3Parameter,
        fov: { type: 'number', description: '视场角 10-120；省略时不修改' },
        aspect: { type: 'string', enum: STAGE_ASPECTS }
      },
      required: ['nodeId', 'cameraId'],
      additionalProperties: false
    },
    replay: 'safe',
    mcp: {
      title: '调整机位',
      category: '导演台',
    },
  },
  {
    id: 'stage.addShot',
    name: 'stage_add_shot',
    description:
      '向导演台场景添加一个镜头，绑定已有机位并设置时长和画幅。',
    profiles: ['canvas', 'stage'],
    readOnly: false,
    scope: 'stage',
    modes: ['current', 'full-access'],
    parameters: {
      type: 'object',
      properties: {
        nodeId: stageNodeIdParameter,
        cameraId: { type: 'string', description: '机位 ID，来自 stage_get' },
        name: { type: 'string', description: '镜头名称；省略时自动命名' },
        durationMs: {
          type: 'number',
          description: '镜头时长毫秒，100-600000'
        },
        aspect: { type: 'string', enum: STAGE_ASPECTS }
      },
      required: ['nodeId', 'cameraId', 'durationMs', 'aspect'],
      additionalProperties: false
    },
    replay: 'safe',
    mcp: {
      title: '添加镜头',
      category: '导演台',
    },
  },
  {
    id: 'stage.updateShot',
    name: 'stage_update_shot',
    description:
      '修改导演台镜头的名称、机位、时长或画幅，支持只传其中一部分。',
    profiles: ['canvas', 'stage'],
    readOnly: false,
    scope: 'stage',
    modes: ['current', 'full-access'],
    parameters: {
      type: 'object',
      properties: {
        nodeId: stageNodeIdParameter,
        shotId: { type: 'string', description: '镜头 ID，来自 stage_get' },
        name: { type: 'string', description: '镜头名称' },
        cameraId: { type: 'string', description: '新的机位 ID' },
        durationMs: { type: 'number', description: '镜头时长毫秒' },
        aspect: { type: 'string', enum: STAGE_ASPECTS }
      },
      required: ['nodeId', 'shotId'],
      additionalProperties: false
    },
    replay: 'safe',
    mcp: {
      title: '修改镜头',
      category: '导演台',
    },
  },
  {
    id: 'stage.removeShot',
    name: 'stage_remove_shot',
    description: '删除导演台的一个镜头及其运镜和动作轨。',
    profiles: ['canvas', 'stage'],
    readOnly: false,
    scope: 'stage',
    modes: ['current', 'full-access'],
    parameters: {
      type: 'object',
      properties: {
        nodeId: stageNodeIdParameter,
        shotId: { type: 'string', description: '镜头 ID' }
      },
      required: ['nodeId', 'shotId'],
      additionalProperties: false
    },
    replay: 'unsafe',
    mcp: {
      title: '删除镜头',
      category: '导演台',
      destructive: true,
    },
    requiresConfirm: true
  },
  {
    id: 'stage.setCameraTrack',
    name: 'stage_set_camera_track',
    description:
      '整体替换一个镜头的机位关键帧轨道，用于运镜。关键帧时间单位为毫秒。',
    profiles: ['canvas', 'stage'],
    readOnly: false,
    scope: 'stage',
    modes: ['current', 'full-access'],
    parameters: {
      type: 'object',
      properties: {
        nodeId: stageNodeIdParameter,
        shotId: { type: 'string', description: '镜头 ID' },
        keyframes: {
          type: 'array',
          minItems: 1,
          maxItems: 60,
          description: '机位关键帧',
          items: {
            type: 'object',
            properties: {
              timeMs: { type: 'number', description: '相对镜头起点的毫秒' },
              position: stageVec3Parameter,
              target: stageVec3Parameter,
              fov: { type: 'number', description: '视场角 10-120' },
              easing: {
                type: 'string',
                enum: ['linear', 'ease-in', 'ease-out', 'ease-in-out']
              }
            },
            required: ['timeMs', 'position', 'target', 'fov'],
            additionalProperties: false
          }
        }
      },
      required: ['nodeId', 'shotId', 'keyframes'],
      additionalProperties: false
    },
    replay: 'unsafe',
    mcp: {
      title: '设置运镜',
      category: '导演台',
    },
    requiresConfirm: true
  },
  {
    id: 'stage.setBackground',
    name: 'stage_set_background',
    description:
      '设置导演台背景：纯色 color、全景图 panorama 或模型 model。value 为颜色值、项目相对路径或模型标识。',
    profiles: ['canvas', 'stage'],
    readOnly: false,
    scope: 'stage',
    modes: ['current', 'full-access'],
    parameters: {
      type: 'object',
      properties: {
        nodeId: stageNodeIdParameter,
        kind: { type: 'string', enum: ['color', 'panorama', 'model'] },
        value: { type: 'string', description: '背景值，最多 2000 字符' }
      },
      required: ['nodeId', 'kind', 'value'],
      additionalProperties: false
    },
    replay: 'safe',
    mcp: {
      title: '设置背景',
      category: '导演台',
    },
  },
  {
    id: 'stage.updateObject',
    name: 'stage_update_object',
    description:
      '修改导演台对象的姿势、颜色或可见性，支持只传其中一部分。位置/旋转/缩放请用 stage_transform_object。',
    profiles: ['canvas', 'stage'],
    readOnly: false,
    scope: 'stage',
    modes: ['current', 'full-access'],
    parameters: {
      type: 'object',
      properties: {
        nodeId: stageNodeIdParameter,
        objectId: { type: 'string', description: '对象 ID，来自 stage_get' },
        pose: { type: 'string', description: '姿势预设名称' },
        color: { type: 'string', description: '十六进制颜色，例如 #60a5fa' },
        visible: { type: 'boolean', description: '是否可见' }
      },
      required: ['nodeId', 'objectId'],
      additionalProperties: false
    },
    replay: 'safe',
    mcp: {
      title: '修改对象',
      category: '导演台',
    },
  },
  {
    id: 'stage.exportPreview',
    name: 'stage_export_preview',    description:
      '导出导演台的白模预演：scope=shot 导出当前镜头，scope=program 导出整片并生成每镜片段；可选分镜图、鸟瞰、镜头表和脚本。回画布自动建视频/图片/文本节点。导出耗时较长，执行前需要用户确认。',
    profiles: ['canvas', 'stage'],
    readOnly: false,
    scope: 'stage',
    modes: ['current', 'full-access'],
    parameters: {
      type: 'object',
      properties: {
        nodeId: stageNodeIdParameter,
        scope: {
          type: 'string',
          enum: ['shot', 'program'],
          description: '默认 shot；program 导出整片和每镜片段'
        },
        shotId: {
          type: 'string',
          description: 'scope=shot 时必填；镜头 ID 来自 stage_get 的 shots'
        },
        resolution: { type: 'string', enum: ['720p', '1080p'] },
        fps: { type: 'number', enum: [24, 30] },
        startMs: {
          type: 'number',
          description:
            '可选，导出区间起点（毫秒）；scope=shot 时相对镜头起点，program 时相对成片时间线'
        },
        endMs: {
          type: 'number',
          description: '可选，导出区间终点（毫秒）；缺省到镜头或成片结尾'
        },
        items: {
          type: 'object',
          properties: {
            previs: { type: 'boolean' },
            clips: { type: 'boolean' },
            frames: { type: 'boolean' },
            overview: { type: 'boolean' },
            shotList: { type: 'boolean' },
            script: { type: 'boolean' }
          },
          additionalProperties: false,
          description: '缺省 previs/clips/frames/shotList=true，overview/script=false'
        },
        frameDensity: {
          type: 'string',
          enum: ['three', 'first-only'],
          description: '分镜图每镜三张或仅首帧'
        }
      },
      required: ['nodeId'],
      additionalProperties: false
    },
    replay: 'unsafe',
    mcp: {
      title: '导出预演',
      category: '导演台',
    },
    requiresConfirm: true
  },
  {
    id: 'stage.setActiveCamera',
    name: 'stage_set_active_camera',
    description: '切换导演台当前机位。cameraId 必须来自 stage_get。',
    profiles: ['canvas', 'stage'],
    readOnly: false,
    scope: 'stage',
    modes: ['current', 'full-access'],
    parameters: {
      type: 'object',
      properties: {
        nodeId: stageNodeIdParameter,
        cameraId: { type: 'string', description: '机位 ID' }
      },
      required: ['nodeId', 'cameraId'],
      additionalProperties: false
    },
    replay: 'safe',
    mcp: {
      title: '切换活动机位',
      category: '导演台',
    },
  },
  {
    id: 'stage.removeObject',
    name: 'stage_remove_object',
    description: '删除导演台场景中的一个对象及其动作轨。',
    profiles: ['canvas', 'stage'],
    readOnly: false,
    scope: 'stage',
    modes: ['current', 'full-access'],
    parameters: {
      type: 'object',
      properties: {
        nodeId: stageNodeIdParameter,
        objectId: { type: 'string', description: '对象 ID' }
      },
      required: ['nodeId', 'objectId'],
      additionalProperties: false
    },
    replay: 'unsafe',
    mcp: {
      title: '删除对象',
      category: '导演台',
      destructive: true,
    },
    requiresConfirm: true
  },
  {
    id: 'stage.setShotIntent',
    name: 'stage_set_shot_intent',
    description:
      '用语义描述设置镜头：主体、单/双/群构图、机位关系、景别、高度和瞄准。优先用它，不要直接猜相机坐标。',
    profiles: ['canvas', 'stage'],
    readOnly: false,
    scope: 'stage',
    modes: ['current', 'full-access'],
    parameters: {
      type: 'object',
      properties: {
        nodeId: stageNodeIdParameter,
        shotId: { type: 'string', description: '镜头 ID，来自 stage_get' },
        intent: {
          type: 'object',
          description:
            '语义镜头：{ version: 1, keys: [{ timeMs, subjectIds, framing, relation, side?, towardId?, distance?, height?, aim?, angleOffsetDeg?, fovDeg? }] }'
        }
      },
      required: ['nodeId', 'shotId', 'intent'],
      additionalProperties: false
    },
    replay: 'safe',
    mcp: {
      title: '设置镜头意图',
      category: '导演台',
    },
  },
  {
    id: 'stage.clearShotIntent',
    name: 'stage_clear_shot_intent',
    description: '把语义镜头转回手工关键帧，保留当前相机轨迹。',
    profiles: ['canvas', 'stage'],
    readOnly: false,
    scope: 'stage',
    modes: ['current', 'full-access'],
    parameters: {
      type: 'object',
      properties: {
        nodeId: stageNodeIdParameter,
        shotId: { type: 'string', description: '镜头 ID' }
      },
      required: ['nodeId', 'shotId'],
      additionalProperties: false
    },
    replay: 'safe',
    mcp: {
      title: '清除镜头意图',
      category: '导演台',
    },
  },
  {
    id: 'stage.autoCoverage',
    name: 'stage_auto_coverage',
    description:
      '按主体自动排一组分镜：单人全景/中景/近景，两人正反打，3-8 人群戏。只替换 source=auto 的镜头，手工镜头保留。',
    profiles: ['canvas', 'stage'],
    readOnly: false,
    scope: 'stage',
    modes: ['current', 'full-access'],
    parameters: {
      type: 'object',
      properties: {
        nodeId: stageNodeIdParameter,
        subjectIds: {
          type: 'array',
          items: { type: 'string' },
          minItems: 1,
          maxItems: 8,
          description: '主体对象 ID，来自 stage_get 的 objects'
        },
        mode: {
          type: 'string',
          enum: ['auto', 'single', 'dialogue', 'group']
        },
        pace: { type: 'number', minimum: 0.6, maximum: 1.6 },
        replace: {
          type: 'boolean',
          description: '默认 true；只替换自动分镜镜头'
        }
      },
      required: ['nodeId', 'subjectIds'],
      additionalProperties: false
    },
    replay: 'safe',
    mcp: {
      title: '自动分镜',
      category: '导演台',
    },
  },
  {
    id: 'stage.dialogueCoverage',
    name: 'stage_dialogue_coverage',
    description:
      '按「角色：台词」脚本切分镜：两人正反打、多人全景+说话人近景，台词写入字幕。只替换 source=auto 的镜头。',
    profiles: ['canvas', 'stage'],
    readOnly: false,
    scope: 'stage',
    modes: ['current', 'full-access'],
    parameters: {
      type: 'object',
      properties: {
        nodeId: stageNodeIdParameter,
        script: {
          type: 'string',
          description: '每行「角色：台词」，角色名与场景人物名一致'
        },
        pace: { type: 'number', minimum: 0.6, maximum: 1.6 }
      },
      required: ['nodeId', 'script'],
      additionalProperties: false
    },
    replay: 'safe',
    mcp: {
      title: '按对白分镜',
      category: '导演台',
    },
  },
  {
    id: 'stage.addObjects',
    name: 'stage_add_objects',
    description:
      '一次向导演台场景批量添加多个对象，按用户描述自由搭建具体场景。参数与 stage_add_object 一致，只是数组；用 box / sphere / plane 组合道具和建筑，用 human / crowd 摆放人物。单批建议 5-8 个对象，复杂场景分 2-3 批提交，避免单次输出超限。',
    profiles: ['canvas', 'stage'],
    readOnly: false,
    scope: 'stage',
    modes: ['current', 'full-access'],
    parameters: {
      type: 'object',
      properties: {
        nodeId: stageNodeIdParameter,
        objects: {
          type: 'array',
          minItems: 1,
          maxItems: 60,
          description: '要添加的对象列表；先规划完整布局，再一次性提交。',
          items: {
            type: 'object',
            properties: {
              type: { type: 'string', enum: STAGE_OBJECT_TYPES },
              name: { type: 'string' },
              position: stageVec3Parameter,
              rotation: stageVec3Parameter,
              scale: stageVec3Parameter,
              pose: { type: 'string', description: '人物姿态预设，可选' },
              color: {
                type: 'string',
                description: '十六进制颜色，如 #60a5fa'
              },
              count: {
                type: 'number',
                description: '群众数量 1-100，仅 crowd 使用'
              }
            },
            required: ['type'],
            additionalProperties: false
          }
        }
      },
      required: ['nodeId', 'objects'],
      additionalProperties: false
    },
    replay: 'safe',
    mcp: {
      title: '批量添加对象',
      category: '导演台',
    },
  },
  {
    id: 'stage.fromSceneImage',
    name: 'stage_from_scene_image',
    description:
      '根据上游参考图生成白膜场景：调用多模态模型解析场景图，写入物体和机位。',
    profiles: ['canvas', 'stage'],
    readOnly: false,
    scope: 'stage',
    modes: ['current', 'full-access'],
    parameters: {
      type: 'object',
      properties: {
        nodeId: stageNodeIdParameter,
        imagePath: { type: 'string', description: '图片相对路径' },
        imageScope: {
          type: 'string',
          enum: ['project', 'global'],
          description: '图片所在范围，缺省 project'
        },
        modelKey: {
          type: 'string',
          description: 'providerId/modelId；省略时自动选第一个文本模型'
        },
        prompt: {
          type: 'string',
          description: '一句话场景描述，与参考图一起解析；省略时只按图片解析'
        }
      },
      required: ['nodeId', 'imagePath'],
      additionalProperties: false
    },
    replay: 'safe',
    mcp: {
      title: '从场景图生成白膜',
      category: '导演台',
    },
  },
  {
    id: 'stage.setActionTrack',
    name: 'stage_set_action_track',
    description:
      '为镜头设置人物动作轨：按时间点给对象设置位置/旋转/姿势关键帧，让对话能编排人物怎么走。objectId 和 shotId 必须来自 stage_get。',
    profiles: ['stage'],
    readOnly: false,
    scope: 'stage',
    modes: ['current', 'full-access'],
    parameters: {
      type: 'object',
      properties: {
        nodeId: stageNodeIdParameter,
        shotId: { type: 'string', description: '镜头 ID，来自 stage_get' },
        objectId: { type: 'string', description: '对象 ID，来自 stage_get' },
        keys: {
          type: 'array',
          minItems: 1,
          maxItems: 500,
          description: '动作关键帧，按 timeMs 升序',
          items: {
            type: 'object',
            properties: {
              timeMs: { type: 'number', minimum: 0 },
              position: stageVec3Parameter,
              rotation: stageVec3Parameter,
              pose: { type: 'string', description: '人物姿势预设，可选' },
              easing: { type: 'string', enum: STAGE_EASINGS }
            },
            required: ['timeMs'],
            additionalProperties: false
          }
        }
      },
      required: ['nodeId', 'shotId', 'objectId', 'keys'],
      additionalProperties: false
    },
    replay: 'safe',
    mcp: { title: '设置动作轨', category: '导演台' }
  },
  {
    id: 'stage.previsPlan',
    name: 'stage_previs_plan',
    description:
      '批量预演前提交结构化工具计划，等待用户在界面确认；只有确认后才逐条执行。仅用于对话式预演 Skill 的批量流程，单工具调用不需要它。',
    profiles: ['stage'],
    readOnly: false,
    scope: 'stage',
    modes: ['current', 'full-access'],
    parameters: {
      type: 'object',
      properties: {
        nodeId: stageNodeIdParameter,
        summary: { type: 'string', description: '计划摘要，一句话说清要做什么' },
        steps: {
          type: 'array',
          minItems: 1,
          maxItems: 60,
          description: '将按顺序执行的工具调用列表',
          items: {
            type: 'object',
            properties: {
              name: { type: 'string', description: '工具名，如 stage_add_objects' },
              args: { type: 'object', description: '该工具的参数对象，含 nodeId' },
              reason: { type: 'string', description: '这一步要做什么' }
            },
            required: ['name', 'args'],
            additionalProperties: false
          }
        }
      },
      required: ['nodeId', 'summary', 'steps'],
      additionalProperties: false
    },
    replay: 'safe',
    mcp: { title: '预演计划确认', category: '导演台' }
  },
  {
    id: 'stage.capture',
    name: 'stage_capture',
    description:
      '把当前导演台视口截图并添加到画布，返回素材路径和新节点 ID。',
    profiles: ['canvas', 'stage'],
    readOnly: false,
    scope: 'stage',
    modes: ['current', 'full-access'],
    parameters: {
      type: 'object',
      properties: {
        nodeId: {
          type: 'string',
          description: '导演台画布节点 ID，必须来自 canvas_get'
        }
      },
      required: ['nodeId'],
      additionalProperties: false
    },
    replay: 'unsafe',
    requiresConfirm: true,
    mcp: { title: '截图到画布', category: '导演台' }
  },
  {
    id: 'stage.setProgram',
    name: 'stage_set_program',
    description:
      '设置成片编排顺序与重叠：entries 按顺序播放；startMs 缺省接上一条，front 越大重叠时越优先。传空数组恢复按镜头顺序串行。',
    profiles: ['canvas', 'stage'],
    readOnly: false,
    scope: 'stage',
    modes: ['current', 'full-access'],
    parameters: {
      type: 'object',
      properties: {
        nodeId: stageNodeIdParameter,
        entries: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              shotId: { type: 'string' },
              startMs: { type: 'number' },
              front: { type: 'number' }
            },
            required: ['shotId'],
            additionalProperties: false
          },
          description: '成片条目列表；空数组恢复默认顺序'
        }
      },
      required: ['nodeId', 'entries'],
      additionalProperties: false
    },
    replay: 'safe',
    mcp: { title: '成片编排', category: '导演台' }
  },
  {
    id: 'stage.addPath',
    name: 'stage_add_path',
    description:
      '为镜头添加手绘路径（camera 相机 / object 对象 / follow 跟随），点位单位米、时间为毫秒；可配合 stage_set_camera_track 或导演台路径面板生成轨迹。',
    profiles: ['canvas', 'stage'],
    readOnly: false,
    scope: 'stage',
    modes: ['current', 'full-access'],
    parameters: {
      type: 'object',
      properties: {
        nodeId: stageNodeIdParameter,
        shotId: { type: 'string' },
        path: {
          type: 'object',
          description:
            '路径对象：{ kind, points: [{ position: [x,y,z] }], name?, objectId?, smooth?, height?, targetMode?, lookAhead?, faceTangent?, rotationOffset?, timeKeys?, color?, visible? }'
        }
      },
      required: ['nodeId', 'shotId', 'path'],
      additionalProperties: false
    },
    replay: 'safe',
    mcp: { title: '添加路径', category: '导演台' }
  },
  {
    id: 'stage.updatePath',
    name: 'stage_update_path',
    description:
      '修改镜头路径（patch 合并）：名称、点位、平滑度、高度、时间关键帧、朝向、可见性等。',
    profiles: ['canvas', 'stage'],
    readOnly: false,
    scope: 'stage',
    modes: ['current', 'full-access'],
    parameters: {
      type: 'object',
      properties: {
        nodeId: stageNodeIdParameter,
        shotId: { type: 'string' },
        pathId: { type: 'string' },
        patch: { type: 'object', description: '路径字段补丁，如 { points, smooth, height }' }
      },
      required: ['nodeId', 'shotId', 'pathId', 'patch'],
      additionalProperties: false
    },
    replay: 'safe',
    mcp: { title: '修改路径', category: '导演台' }
  },
  {
    id: 'stage.removePath',
    name: 'stage_remove_path',
    description: '删除镜头中的指定路径。',
    profiles: ['canvas', 'stage'],
    readOnly: false,
    scope: 'stage',
    modes: ['current', 'full-access'],
    parameters: {
      type: 'object',
      properties: {
        nodeId: stageNodeIdParameter,
        shotId: { type: 'string' },
        pathId: { type: 'string' }
      },
      required: ['nodeId', 'shotId', 'pathId'],
      additionalProperties: false
    },
    replay: 'unsafe',
    mcp: {
      title: '删除路径',
      category: '导演台',
      destructive: true
    },
    requiresConfirm: true
  },
  {
    id: 'stage.setPathVisible',
    name: 'stage_set_path_visible',
    description: '显示或隐藏镜头中的路径。',
    profiles: ['canvas', 'stage'],
    readOnly: false,
    scope: 'stage',
    modes: ['current', 'full-access'],
    parameters: {
      type: 'object',
      properties: {
        nodeId: stageNodeIdParameter,
        shotId: { type: 'string' },
        pathId: { type: 'string' },
        visible: { type: 'boolean' }
      },
      required: ['nodeId', 'shotId', 'pathId', 'visible'],
      additionalProperties: false
    },
    replay: 'safe',
    mcp: { title: '路径显隐', category: '导演台' }
  },
  {
    id: 'stage.setLighting',
    name: 'stage_set_lighting',
    description:
      '设置手调光照覆盖（ambient/hemi/sun/fill/fog/exposure/background/weather 等字段）；传 {} 恢复默认光照。不影响独立灯光实体。',
    profiles: ['canvas', 'stage'],
    readOnly: false,
    scope: 'stage',
    modes: ['current', 'full-access'],
    parameters: {
      type: 'object',
      properties: {
        nodeId: stageNodeIdParameter,
        lighting: {
          type: 'object',
          description: '光照覆盖字段；传 {} 恢复默认光照',
          additionalProperties: true
        }
      },
      required: ['nodeId', 'lighting'],
      additionalProperties: false
    },
    replay: 'safe',
    mcp: { title: '设置光照', category: '导演台' }
  },
  {
    id: 'stage.addLight',
    name: 'stage_add_light',
    description:
      '添加独立灯光实体（point 点光 / spot 聚光 / directional 方向光），不影响全局光照预设。',
    profiles: ['canvas', 'stage'],
    readOnly: false,
    scope: 'stage',
    modes: ['current', 'full-access'],
    parameters: {
      type: 'object',
      properties: {
        nodeId: stageNodeIdParameter,
        kind: { type: 'string', enum: STAGE_LIGHT_KINDS },
        name: { type: 'string' },
        color: { type: 'string', description: '十六进制颜色，例如 #ffd9a0' },
        intensity: { type: 'number', description: '强度 0-100' },
        position: stageVec3Parameter,
        target: stageVec3Parameter,
        range: { type: 'number', description: '照射范围 0-500' },
        angle: { type: 'number', description: '聚光角度（弧度）' },
        penumbra: { type: 'number', description: '聚光边缘柔化 0-1' }
      },
      required: ['nodeId', 'kind'],
      additionalProperties: false
    },
    replay: 'safe',
    mcp: { title: '添加灯光', category: '导演台' }
  },
  {
    id: 'stage.updateLight',
    name: 'stage_update_light',
    description: '修改独立灯光实体（名称、类型、颜色、强度、位置、目标、范围、角度、可见性等）。',
    profiles: ['canvas', 'stage'],
    readOnly: false,
    scope: 'stage',
    modes: ['current', 'full-access'],
    parameters: {
      type: 'object',
      properties: {
        nodeId: stageNodeIdParameter,
        lightId: { type: 'string' },
        patch: { type: 'object', description: '灯光字段补丁', additionalProperties: true }
      },
      required: ['nodeId', 'lightId', 'patch'],
      additionalProperties: false
    },
    replay: 'safe',
    mcp: { title: '修改灯光', category: '导演台' }
  },
  {
    id: 'stage.removeLight',
    name: 'stage_remove_light',
    description: '删除导演台中的独立灯光实体（不影响全局光照预设）。',
    profiles: ['canvas', 'stage'],
    readOnly: false,
    scope: 'stage',
    modes: ['current', 'full-access'],
    parameters: {
      type: 'object',
      properties: {
        nodeId: stageNodeIdParameter,
        lightId: { type: 'string' }
      },
      required: ['nodeId', 'lightId'],
      additionalProperties: false
    },
    replay: 'unsafe',
    mcp: {
      title: '删除灯光',
      category: '导演台',
      destructive: true
    },
    requiresConfirm: true
  }
]

function isStageVec3(value: unknown): boolean {
  return (
    Array.isArray(value) &&
    value.length === 3 &&
    value.every(
      (item) => typeof item === 'number' && Number.isFinite(item)
    )
  )
}

function assertStageVec3(value: unknown, label: string): void {
  if (value !== undefined && !isStageVec3(value)) {
    throw new AgentToolError(
      'invalid_params',
      `${label} 必须是 3 个有限数字`
    )
  }
}

export function validateStageToolArgs(
  call: AgentToolCall,
  scope: AgentScope
): void {
  if (call.name === 'stage_capabilities') {
    return
  }

  if (call.name.startsWith('stage_')) {
    const nodeId = call.args.nodeId
    if (typeof nodeId !== 'string' || !nodeId.trim()) {
      throw new AgentToolError('invalid_params', 'nodeId 必须是非空字符串')
    }
    assertSelectedNode(scope, nodeId)

    if (call.name === 'stage_add_object') {
      const hasType =
        typeof call.args.type === 'string' && Boolean(call.args.type.trim())
      const hasPreset =
        typeof call.args.preset === 'string' && Boolean(call.args.preset.trim())
      if (!hasType && !hasPreset) {
        throw new AgentToolError('invalid_params', 'type 或 preset 至少提供一个')
      }
      if (
        hasType &&
        !STAGE_OBJECT_TYPES.includes(
          call.args.type as (typeof STAGE_OBJECT_TYPES)[number]
        )
      ) {
        throw new AgentToolError('invalid_params', '对象类型无效')
      }
      if (call.args.preset !== undefined && typeof call.args.preset !== 'string') {
        throw new AgentToolError('invalid_params', 'preset 必须是字符串')
      }
      if (
        call.args.name !== undefined &&
        (typeof call.args.name !== 'string' ||
          !call.args.name.trim() ||
          call.args.name.length > STAGE_LIMITS.maxNameLength)
      ) {
        throw new AgentToolError('invalid_params', 'name 无效')
      }
      assertStageVec3(call.args.position, 'position')
      assertStageVec3(call.args.rotation, 'rotation')
      assertStageVec3(call.args.scale, 'scale')
      if (
        call.args.pose !== undefined &&
        (typeof call.args.pose !== 'string' ||
          call.args.pose.length > STAGE_LIMITS.maxNameLength)
      ) {
        throw new AgentToolError('invalid_params', 'pose 无效')
      }
      if (
        call.args.color !== undefined &&
        (typeof call.args.color !== 'string' ||
          call.args.color.length > 40)
      ) {
        throw new AgentToolError('invalid_params', 'color 无效')
      }
      if (call.args.count !== undefined) {
        const count = call.args.count
        if (
          typeof count !== 'number' ||
          !Number.isInteger(count) ||
          count < 1 ||
          count > 100
        ) {
          throw new AgentToolError('invalid_params', 'count 必须是 1-100 的整数')
        }
      }
    }

    if (call.name === 'stage_transform_object') {
      if (typeof call.args.objectId !== 'string' || !call.args.objectId.trim()) {
        throw new AgentToolError('invalid_params', 'objectId 必须是非空字符串')
      }
      if (
        call.args.position === undefined &&
        call.args.rotation === undefined &&
        call.args.scale === undefined
      ) {
        throw new AgentToolError('invalid_params', '至少需要 position、rotation 或 scale')
      }
      assertStageVec3(call.args.position, 'position')
      assertStageVec3(call.args.rotation, 'rotation')
      assertStageVec3(call.args.scale, 'scale')
    }

    if (call.name === 'stage_add_camera') {
      if (
        call.args.name !== undefined &&
        (typeof call.args.name !== 'string' ||
          !call.args.name.trim() ||
          call.args.name.length > STAGE_LIMITS.maxNameLength)
      ) {
        throw new AgentToolError('invalid_params', 'name 无效')
      }
      assertStageVec3(call.args.position, 'position')
      assertStageVec3(call.args.target, 'target')
      if (call.args.fov !== undefined) {
        const fov = call.args.fov
        if (
          typeof fov !== 'number' ||
          !Number.isFinite(fov) ||
          fov < 10 ||
          fov > 120
        ) {
          throw new AgentToolError('invalid_params', 'fov 必须在 10-120 之间')
        }
      }
      if (
        call.args.aspect !== undefined &&
        !STAGE_ASPECTS.includes(call.args.aspect as (typeof STAGE_ASPECTS)[number])
      ) {
        throw new AgentToolError('invalid_params', 'aspect 无效')
      }
    }

    if (call.name === 'stage_transform_camera') {
      if (
        typeof call.args.cameraId !== 'string' ||
        !call.args.cameraId.trim()
      ) {
        throw new AgentToolError('invalid_params', 'cameraId 必须是非空字符串')
      }
      if (
        call.args.name === undefined &&
        call.args.position === undefined &&
        call.args.target === undefined &&
        call.args.fov === undefined &&
        call.args.aspect === undefined
      ) {
        throw new AgentToolError(
          'invalid_params',
          '至少需要 name、position、target、fov 或 aspect'
        )
      }
      if (
        call.args.name !== undefined &&
        (typeof call.args.name !== 'string' ||
          !call.args.name.trim() ||
          call.args.name.length > STAGE_LIMITS.maxNameLength)
      ) {
        throw new AgentToolError('invalid_params', 'name 无效')
      }
      assertStageVec3(call.args.position, 'position')
      assertStageVec3(call.args.target, 'target')
      if (call.args.fov !== undefined) {
        const fov = call.args.fov
        if (
          typeof fov !== 'number' ||
          !Number.isFinite(fov) ||
          fov < 10 ||
          fov > 120
        ) {
          throw new AgentToolError('invalid_params', 'fov 必须在 10-120 之间')
        }
      }
      if (
        call.args.aspect !== undefined &&
        !STAGE_ASPECTS.includes(call.args.aspect as (typeof STAGE_ASPECTS)[number])
      ) {
        throw new AgentToolError('invalid_params', 'aspect 无效')
      }
    }

    if (call.name === 'stage_add_shot') {
      if (
        typeof call.args.cameraId !== 'string' ||
        !call.args.cameraId.trim()
      ) {
        throw new AgentToolError('invalid_params', 'cameraId 必须是非空字符串')
      }
      if (
        typeof call.args.durationMs !== 'number' ||
        !Number.isFinite(call.args.durationMs) ||
        call.args.durationMs < 100 ||
        call.args.durationMs > 600_000
      ) {
        throw new AgentToolError(
          'invalid_params',
          'durationMs 必须在 100-600000 之间'
        )
      }
      if (!STAGE_ASPECTS.includes(call.args.aspect as (typeof STAGE_ASPECTS)[number])) {
        throw new AgentToolError('invalid_params', 'aspect 无效')
      }
      if (
        call.args.name !== undefined &&
        (typeof call.args.name !== 'string' ||
          !call.args.name.trim() ||
          call.args.name.length > STAGE_LIMITS.maxNameLength)
      ) {
        throw new AgentToolError('invalid_params', 'name 无效')
      }
    }

    if (call.name === 'stage_update_shot') {
      if (
        typeof call.args.shotId !== 'string' ||
        !call.args.shotId.trim()
      ) {
        throw new AgentToolError('invalid_params', 'shotId 必须是非空字符串')
      }
      if (
        call.args.name === undefined &&
        call.args.cameraId === undefined &&
        call.args.durationMs === undefined &&
        call.args.aspect === undefined
      ) {
        throw new AgentToolError(
          'invalid_params',
          '至少需要 name、cameraId、durationMs 或 aspect'
        )
      }
      if (
        call.args.name !== undefined &&
        (typeof call.args.name !== 'string' ||
          call.args.name.length > STAGE_LIMITS.maxNameLength)
      ) {
        throw new AgentToolError('invalid_params', 'name 无效')
      }
      if (
        call.args.cameraId !== undefined &&
        (typeof call.args.cameraId !== 'string' ||
          !call.args.cameraId.trim())
      ) {
        throw new AgentToolError('invalid_params', 'cameraId 无效')
      }
      if (
        call.args.durationMs !== undefined &&
        (typeof call.args.durationMs !== 'number' ||
          !Number.isFinite(call.args.durationMs) ||
          call.args.durationMs < 100 ||
          call.args.durationMs > 600_000)
      ) {
        throw new AgentToolError('invalid_params', 'durationMs 无效')
      }
      if (
        call.args.aspect !== undefined &&
        !STAGE_ASPECTS.includes(call.args.aspect as (typeof STAGE_ASPECTS)[number])
      ) {
        throw new AgentToolError('invalid_params', 'aspect 无效')
      }
    }

    if (call.name === 'stage_remove_shot') {
      if (
        typeof call.args.shotId !== 'string' ||
        !call.args.shotId.trim()
      ) {
        throw new AgentToolError('invalid_params', 'shotId 必须是非空字符串')
      }
    }

    if (call.name === 'stage_set_camera_track') {
      if (
        typeof call.args.shotId !== 'string' ||
        !call.args.shotId.trim()
      ) {
        throw new AgentToolError('invalid_params', 'shotId 必须是非空字符串')
      }
      const keyframes = call.args.keyframes
      if (
        !Array.isArray(keyframes) ||
        keyframes.length < 1 ||
        keyframes.length > 60
      ) {
        throw new AgentToolError(
          'invalid_params',
          'keyframes 需要 1-60 个关键帧'
        )
      }
      for (const frame of keyframes) {
        if (!frame || typeof frame !== 'object' || Array.isArray(frame)) {
          throw new AgentToolError('invalid_params', '关键帧格式无效')
        }
        const item = frame as Record<string, unknown>
        if (
          typeof item.timeMs !== 'number' ||
          !Number.isFinite(item.timeMs) ||
          item.timeMs < 0 ||
          item.timeMs > 600_000
        ) {
          throw new AgentToolError(
            'invalid_params',
            '关键帧 timeMs 必须在 0-600000 之间'
          )
        }
        assertStageVec3(item.position, 'position')
        assertStageVec3(item.target, 'target')
        if (
          typeof item.fov !== 'number' ||
          !Number.isFinite(item.fov) ||
          item.fov < 10 ||
          item.fov > 120
        ) {
          throw new AgentToolError(
            'invalid_params',
            '关键帧 fov 必须在 10-120 之间'
          )
        }
        if (
          item.easing !== undefined &&
          !STAGE_EASINGS.includes(
            item.easing as (typeof STAGE_EASINGS)[number]
          )
        ) {
          throw new AgentToolError('invalid_params', '关键帧 easing 无效')
        }
      }
    }

    if (call.name === 'stage_set_background') {
      if (!['color', 'panorama', 'model'].includes(String(call.args.kind))) {
        throw new AgentToolError('invalid_params', '背景 kind 无效')
      }
      if (
        typeof call.args.value !== 'string' ||
        !call.args.value.trim() ||
        call.args.value.length > 2000
      ) {
        throw new AgentToolError('invalid_params', '背景 value 无效')
      }
    }

    if (call.name === 'stage_update_object') {
      if (
        typeof call.args.objectId !== 'string' ||
        !call.args.objectId.trim()
      ) {
        throw new AgentToolError('invalid_params', 'objectId 必须是非空字符串')
      }
      if (
        call.args.pose === undefined &&
        call.args.color === undefined &&
        call.args.visible === undefined
      ) {
        throw new AgentToolError(
          'invalid_params',
          '至少需要 pose、color 或 visible'
        )
      }
      if (
        call.args.pose !== undefined &&
        (typeof call.args.pose !== 'string' ||
          call.args.pose.length > STAGE_LIMITS.maxNameLength)
      ) {
        throw new AgentToolError('invalid_params', 'pose 无效')
      }
      if (
        call.args.color !== undefined &&
        (typeof call.args.color !== 'string' ||
          call.args.color.length > 40)
      ) {
        throw new AgentToolError('invalid_params', 'color 无效')
      }
      if (
        call.args.visible !== undefined &&
        typeof call.args.visible !== 'boolean'
      ) {
        throw new AgentToolError('invalid_params', 'visible 必须是布尔值')
      }
    }

    if (call.name === 'stage_set_active_camera') {
      if (
        typeof call.args.cameraId !== 'string' ||
        !call.args.cameraId.trim()
      ) {
        throw new AgentToolError('invalid_params', 'cameraId 必须是非空字符串')
      }
    }

    if (call.name === 'stage_remove_object') {
      if (
        typeof call.args.objectId !== 'string' ||
        !call.args.objectId.trim()
      ) {
        throw new AgentToolError('invalid_params', 'objectId 必须是非空字符串')
      }
    }

    if (call.name === 'stage_export_preview') {
      const exportScope = call.args.scope === 'program' ? 'program' : 'shot'
      if (
        exportScope === 'shot' &&
        (typeof call.args.shotId !== 'string' || !call.args.shotId.trim())
      ) {
        throw new AgentToolError(
          'invalid_params',
          'scope=shot 时 shotId 必须是非空字符串'
        )
      }
      if (
        call.args.resolution !== undefined &&
        !['720p', '1080p'].includes(String(call.args.resolution))
      ) {
        throw new AgentToolError('invalid_params', 'resolution 无效')
      }
      if (
        call.args.fps !== undefined &&
        call.args.fps !== 24 &&
        call.args.fps !== 30
      ) {
        throw new AgentToolError('invalid_params', 'fps 只能是 24 或 30')
      }
    }

    if (call.name === 'stage_set_shot_intent') {
      if (
        typeof call.args.shotId !== 'string' ||
        !call.args.shotId.trim()
      ) {
        throw new AgentToolError('invalid_params', 'shotId 必须是非空字符串')
      }
      const intent = call.args.intent
      if (!intent || typeof intent !== 'object' || Array.isArray(intent)) {
        throw new AgentToolError('invalid_params', 'intent 必须是对象')
      }
      const keys = (intent as Record<string, unknown>).keys
      if (!Array.isArray(keys) || keys.length === 0) {
        throw new AgentToolError('invalid_params', 'intent.keys 不能为空')
      }
      const framings = ['single', 'two_shot', 'group']
      const relations = [
        'front',
        'front_side',
        'side',
        'back_side',
        'behind',
        'over_shoulder',
        'hold'
      ]
      keys.forEach((rawKey, index) => {
        const key = rawKey as Record<string, unknown>
        if (!key || typeof key !== 'object' || Array.isArray(key)) {
          throw new AgentToolError(
            'invalid_params',
            `intent.keys[${index}] 必须是对象`
          )
        }
        if (
          typeof key.timeMs !== 'number' ||
          !Number.isFinite(key.timeMs) ||
          key.timeMs < 0
        ) {
          throw new AgentToolError(
            'invalid_params',
            `intent.keys[${index}].timeMs 无效`
          )
        }
        if (
          !Array.isArray(key.subjectIds) ||
          key.subjectIds.length === 0 ||
          key.subjectIds.some((id) => typeof id !== 'string')
        ) {
          throw new AgentToolError(
            'invalid_params',
            `intent.keys[${index}].subjectIds 无效`
          )
        }
        if (!framings.includes(String(key.framing))) {
          throw new AgentToolError(
            'invalid_params',
            `intent.keys[${index}].framing 无效`
          )
        }
        if (!relations.includes(String(key.relation))) {
          throw new AgentToolError(
            'invalid_params',
            `intent.keys[${index}].relation 无效`
          )
        }
        if (
          key.side !== undefined &&
          key.side !== 'left' &&
          key.side !== 'right'
        ) {
          throw new AgentToolError(
            'invalid_params',
            `intent.keys[${index}].side 无效`
          )
        }
        if (
          key.towardId !== undefined &&
          typeof key.towardId !== 'string'
        ) {
          throw new AgentToolError(
            'invalid_params',
            `intent.keys[${index}].towardId 无效`
          )
        }
      })
    }

    if (call.name === 'stage_clear_shot_intent') {
      if (
        typeof call.args.shotId !== 'string' ||
        !call.args.shotId.trim()
      ) {
        throw new AgentToolError('invalid_params', 'shotId 必须是非空字符串')
      }
    }

    if (call.name === 'stage_add_objects') {
      const objects = call.args.objects
      if (!Array.isArray(objects) || objects.length === 0) {
        throw new AgentToolError('invalid_params', 'objects 必须是非空数组')
      }
      if (objects.length > 60) {
        throw new AgentToolError('invalid_params', 'objects 最多 60 个')
      }
      for (const entry of objects) {
        if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
          throw new AgentToolError('invalid_params', 'objects 的每一项必须是对象')
        }
        const item = entry as Record<string, unknown>
        if (
          typeof item.type !== 'string' ||
          !(STAGE_OBJECT_TYPES as readonly string[]).includes(item.type)
        ) {
          throw new AgentToolError(
            'invalid_params',
            '每个对象必须提供合法 type'
          )
        }
        assertStageVec3(item.position, 'position')
        assertStageVec3(item.rotation, 'rotation')
        assertStageVec3(item.scale, 'scale')
        if (
          item.count !== undefined &&
          (typeof item.count !== 'number' ||
            item.count < 1 ||
            item.count > 100)
        ) {
          throw new AgentToolError('invalid_params', 'count 必须是 1-100 的数字')
        }
      }
    }

    if (call.name === 'stage_from_scene_image') {
      if (
        typeof call.args.imagePath !== 'string' ||
        !call.args.imagePath.trim()
      ) {
        throw new AgentToolError('invalid_params', 'imagePath 必须是非空字符串')
      }
      if (
        call.args.imageScope !== undefined &&
        !['project', 'global'].includes(String(call.args.imageScope))
      ) {
        throw new AgentToolError('invalid_params', 'imageScope 无效')
      }
      if (
        call.args.seed !== undefined &&
        (typeof call.args.seed !== 'number' || !Number.isFinite(call.args.seed))
      ) {
        throw new AgentToolError('invalid_params', 'seed 必须是数字')
      }
      if (
        call.args.prompt !== undefined &&
        typeof call.args.prompt !== 'string'
      ) {
        throw new AgentToolError('invalid_params', 'prompt 必须是字符串')
      }
    }

    if (call.name === 'stage_set_action_track') {
      if (
        typeof call.args.shotId !== 'string' ||
        !call.args.shotId.trim()
      ) {
        throw new AgentToolError('invalid_params', 'shotId 必须是非空字符串')
      }
      if (
        typeof call.args.objectId !== 'string' ||
        !call.args.objectId.trim()
      ) {
        throw new AgentToolError('invalid_params', 'objectId 必须是非空字符串')
      }
      if (
        !Array.isArray(call.args.keys) ||
        call.args.keys.length === 0 ||
        call.args.keys.length > 500
      ) {
        throw new AgentToolError('invalid_params', 'keys 必须是 1-500 个关键帧')
      }
      for (const key of call.args.keys) {
        if (
          !key ||
          typeof key !== 'object' ||
          typeof key.timeMs !== 'number' ||
          !Number.isFinite(key.timeMs) ||
          key.timeMs < 0
        ) {
          throw new AgentToolError(
            'invalid_params',
            '动作关键帧的 timeMs 必须是非负数字'
          )
        }
      }
    }

    if (call.name === 'stage_previs_plan') {
      if (
        typeof call.args.summary !== 'string' ||
        !call.args.summary.trim()
      ) {
        throw new AgentToolError('invalid_params', 'summary 必须是非空字符串')
      }
      if (
        !Array.isArray(call.args.steps) ||
        call.args.steps.length === 0 ||
        call.args.steps.length > 60
      ) {
        throw new AgentToolError('invalid_params', 'steps 必须是 1-60 个步骤')
      }
      for (const step of call.args.steps) {
        if (
          !step ||
          typeof step !== 'object' ||
          typeof step.name !== 'string' ||
          !step.name.trim() ||
          !step.args ||
          typeof step.args !== 'object'
        ) {
          throw new AgentToolError(
            'invalid_params',
            '计划步骤必须包含 name 和 args 对象'
          )
        }
      }
    }

    if (call.name === 'stage_set_program') {
      if (!Array.isArray(call.args.entries)) {
        throw new AgentToolError('invalid_params', 'entries 必须是数组')
      }
      for (const entry of call.args.entries) {
        if (
          !entry ||
          typeof entry !== 'object' ||
          typeof (entry as Record<string, unknown>).shotId !== 'string'
        ) {
          throw new AgentToolError('invalid_params', 'entries 每项必须包含 shotId')
        }
      }
    }

    if (
      call.name === 'stage_add_path' ||
      call.name === 'stage_update_path' ||
      call.name === 'stage_remove_path' ||
      call.name === 'stage_set_path_visible'
    ) {
      if (typeof call.args.shotId !== 'string' || !call.args.shotId.trim()) {
        throw new AgentToolError('invalid_params', 'shotId 必须是非空字符串')
      }
      if (call.name === 'stage_add_path') {
        if (
          !call.args.path ||
          typeof call.args.path !== 'object' ||
          Array.isArray(call.args.path)
        ) {
          throw new AgentToolError('invalid_params', 'path 必须是对象')
        }
      } else if (
        typeof call.args.pathId !== 'string' ||
        !call.args.pathId.trim()
      ) {
        throw new AgentToolError('invalid_params', 'pathId 必须是非空字符串')
      }
      if (
        call.name === 'stage_update_path' &&
        (!call.args.patch ||
          typeof call.args.patch !== 'object' ||
          Array.isArray(call.args.patch))
      ) {
        throw new AgentToolError('invalid_params', 'patch 必须是对象')
      }
      if (
        call.name === 'stage_set_path_visible' &&
        typeof call.args.visible !== 'boolean'
      ) {
        throw new AgentToolError('invalid_params', 'visible 必须是布尔值')
      }
    }

    if (call.name === 'stage_set_lighting') {
      if (
        !call.args.lighting ||
        typeof call.args.lighting !== 'object' ||
        Array.isArray(call.args.lighting)
      ) {
        throw new AgentToolError('invalid_params', 'lighting 必须是对象')
      }
    }

    if (call.name === 'stage_add_light') {
      if (!(STAGE_LIGHT_KINDS as readonly string[]).includes(String(call.args.kind))) {
        throw new AgentToolError('invalid_params', 'kind 无效')
      }
      assertStageVec3(call.args.position, 'position')
      assertStageVec3(call.args.target, 'target')
    }

    if (call.name === 'stage_update_light') {
      if (typeof call.args.lightId !== 'string' || !call.args.lightId.trim()) {
        throw new AgentToolError('invalid_params', 'lightId 必须是非空字符串')
      }
      if (
        !call.args.patch ||
        typeof call.args.patch !== 'object' ||
        Array.isArray(call.args.patch)
      ) {
        throw new AgentToolError('invalid_params', 'patch 必须是对象')
      }
    }

    if (call.name === 'stage_remove_light') {
      if (typeof call.args.lightId !== 'string' || !call.args.lightId.trim()) {
        throw new AgentToolError('invalid_params', 'lightId 必须是非空字符串')
      }
    }
  }
}
