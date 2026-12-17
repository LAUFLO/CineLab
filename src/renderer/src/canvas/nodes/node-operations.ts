import type { ProviderConfig } from '@shared/provider-schema'
import {
  buildErasePrompt,
  buildElementEditPrompt,
  buildRepaintPrompt,
  PANORAMA_PROMPT,
  TIME_PROMPTS
} from '@shared/image-edit-prompt'
import { isModelAllowed, modelNotAllowedReason } from '@shared/operation-model-guard'
import type { NodeKind } from '@shared/canvas-schema'
import type { ModelModeId } from '@shared/model-modes'
import {
  nodeOperationOutputTarget,
  type NodeOperationOutputTarget
} from '@shared/node-operation-specs'
import { OUTPAINT_RATIOS } from '@shared/outpaint'
import type { IconName } from '../../components/Icon'

export interface OperationContext {
  kind: NodeKind
  hasOutput: boolean
  /** 视频是否带音轨；元数据未接入前为 undefined，此时不禁用 */
  hasAudio?: boolean
  /** 节点当前选择的模型，用于严格置灰 */
  modelKey?: string
}

export interface OperationMenuItem {
  id: string
  label: string
  /** 界面语言 key；比例等无需翻译的项不设 key，回退 label */
  labelKey?: string
  hint?: string
  hintKey?: string
  disabled?: boolean
}

export type OperationRequirementType =
  'image-model' | 'video-model' | 'video-edit-model' | 'vision-component'

export interface OperationRequires {
  type: OperationRequirementType
  label: string
  labelKey?: string
  panel?: 'models' | 'components'
}

export type OperationSection = 'generate' | 'stage' | 'edit' | 'video' | 'audio'

/** 生成结果写回当前节点版本栈，还是新建节点并连线 */
export type NodeOutputTarget = NodeOperationOutputTarget

export interface NodeOperation {
  id: string
  label: string
  /** 界面语言 key；label 保留为回退，P5 后删除 */
  labelKey: string
  icon: IconName
  kinds: NodeKind[]
  /** 默认固定到一级工具栏 */
  defaultPrimary?: boolean
  /** 已实现的操作可直接执行 */
  implemented?: boolean
  /** 默认 version；派生新素材的操作使用 new-node */
  outputTarget?: NodeOutputTarget
  /** 未实现时说明缺少的模型或组件 */
  requires?: OperationRequires
  /** 需要先进入蒙版编辑器 */
  mask?: boolean
  /** 操作依赖的模型模式；用于过滤可用模型 */
  modelMode?: ModelModeId
  menu?: OperationMenuItem[]
  /** 仅作为二级菜单项存在，不在工具栏/更多菜单单独展示 */
  uiHidden?: boolean
  section?: OperationSection
  /** 按节点类型覆盖显示标签/菜单/分区；用于同一个操作在视频和音频节点上的不同语义。 */
  labelByKind?: Partial<Record<NodeKind, string>>
  labelKeyByKind?: Partial<Record<NodeKind, string>>
  menuByKind?: Partial<Record<NodeKind, OperationMenuItem[]>>
  sectionByKind?: Partial<Record<NodeKind, OperationSection>>
  hint?: string
  hintKey?: string
  prompt?: string
  promptByItem?: Record<string, string>
  /** 返回 null 表示可用；返回字符串为禁用原因 */
  disabledReason?: (ctx: OperationContext) => string | null
  /** 禁用原因的界面语言 key；缺失时回退 disabledReason 的返回值 */
  disabledReasonKey?: string
}

function currentProviders(): ProviderConfig[] {
  const host = globalThis as unknown as {
    __settingsStore?: { getState: () => { providers: ProviderConfig[] } }
  }
  return host.__settingsStore?.getState().providers ?? []
}

export const OPERATION_SECTION_KEYS: Record<OperationSection, string> = {
  generate: 'section.generate',
  stage: 'section.stage',
  edit: 'section.edit',
  video: 'section.video',
  audio: 'section.audio'
}

const PROMPT_GRID_MULTI =
  '基于参考图生成一张 3×3 多机位九宫格分镜图。保持同一角色、同一服装、同一场景、同一光线和同一画风；九个格子分别展示：正面全景、左前 45°、右前 45°、左侧面、右侧面、背面、高机位俯视、低机位仰视、面部特写。每格独立完整，格与格之间用细白线分隔，不要文字、不要水印、不要拼贴边框。'

const PROMPT_GRID_STORY =
  '基于参考图生成一张 2×2 剧情推演四宫格。保持同一角色身份、服装、场景和画风；四格依次展示接下来四个连续时刻的动作与表情变化，形成连贯的小叙事。每格独立完整，细白线分隔，不要文字、不要水印。'

const PROMPT_CHARACTER_SHEET =
  '基于参考图生成同一角色的四视图设定图，横向并排四个视角：全身正面、全身侧面、全身背面、面部正面特写。四个视角保持五官、发型、服装、体型和比例完全一致；白色纯色背景，全身完整，面部特写清晰，画面干净，不要文字、不要水印。'

const PROMPT_TIME_AFTER = TIME_PROMPTS.after

const PROMPT_TIME_BEFORE = TIME_PROMPTS.before

const PROMPT_COLOR_GRADE =
  '对参考图进行电影级光影校正。保持人物身份、构图、服装和场景不变；重新平衡主光、辅光、轮廓光和色温，增加电影感的明暗层次、体积光和景深，肤色自然真实，不要文字、不要水印。'

const PROMPT_CUTOUT =
  '去除参考图背景，完整保留主体，输出透明背景 PNG；主体边缘干净自然，保留发丝和半透明细节，不要阴影、不要文字、不要水印。若模型不支持透明通道，请输出纯白背景的干净抠图。'

const PROMPT_PANORAMA = PANORAMA_PROMPT

const PROMPT_OUTPAINT =
  '将参考图向外自然扩展，补全画面外缺失的环境。保持原图主体、构图中心、光线方向、透视和画风不变，扩图区域与原图边缘自然衔接，不要出现明显接缝、复制痕迹、文字或水印。'

const PROMPT_INPAINT = buildRepaintPrompt()

const PROMPT_ERASE = buildErasePrompt()

const PROMPT_ELEMENT_EDIT = buildElementEditPrompt()

const PROMPT_SHOT_RETAKE =
  '重拍当前视频片段。保持人物身份、服装、场景、镜头角度、光线和画风一致，只重新生成动作与表演，让动作自然连贯；不要改变构图，不要文字、不要水印。'

const PROMPT_EXTEND =
  '延续当前视频的镜头运动、人物动作、节奏和光线，向后自然延长一段。保持同一场景、同一角色和同一画风，不要出现跳切、重复帧、文字或水印。'

const PROMPT_RELIGHT_PREFIX =
  '保持画面内容、人物身份、服装和构图不变，只重新打光：'

const PROMPT_RELIGHT: Record<string, string> = {
  top:
    PROMPT_RELIGHT_PREFIX +
    '主光从正上方打下，眉骨、鼻梁和肩部形成清晰高光，眼窝和下颌有自然阴影，背景适当压暗。',
  left:
    PROMPT_RELIGHT_PREFIX +
    '主光从画面左侧 45° 打入，右侧形成柔和阴影，左侧发丝和肩线有轮廓光。',
  right:
    PROMPT_RELIGHT_PREFIX +
    '主光从画面右侧 45° 打入，左侧形成柔和阴影，右侧发丝和肩线有轮廓光。',
  back:
    PROMPT_RELIGHT_PREFIX +
    '主光改为逆光，人物边缘出现明亮轮廓光，正面保留柔和补光，背景有空气感。',
  golden:
    PROMPT_RELIGHT_PREFIX +
    '改为黄金时刻光线，低角度暖色阳光从侧后方照入，皮肤呈暖金色，阴影绵长，整体氛围温暖电影感。',
  blue:
    PROMPT_RELIGHT_PREFIX +
    '改为蓝调时刻光线，冷蓝色环境光与少量暖色实用光形成对比，氛围安静克制，电影感强。'
}

const PROMPT_REVERSE =
  '分析这张图的画面逻辑，不单是描述内容，而是从主体设定、人物或物体动作、镜头视角、构图方式、光线方向、色彩体系、材质细节、背景氛围、画面风格九个维度进行拆解。基于拆解结果，反推出一段可以直接用于生成相似画面的完整中文提示词，并补充推荐比例、清晰度、风格词和避坑词。'

const PROMPT_ANGLE_PREFIX =
  '保持同一角色、服装、发型、场景、光线和画风不变，只改变机位：'

const PROMPT_ANGLE: Record<string, string> = {
  front: PROMPT_ANGLE_PREFIX + '正面平视机位，人物正对镜头，视线自然。',
  left:
    PROMPT_ANGLE_PREFIX + '机位移动到人物左前方 45°，保持人物身份和场景一致。',
  right:
    PROMPT_ANGLE_PREFIX + '机位移动到人物右前方 45°，保持人物身份和场景一致。',
  high: PROMPT_ANGLE_PREFIX + '高机位俯视，摄影机从上向下拍摄，空间关系自然。',
  low: PROMPT_ANGLE_PREFIX + '低机位仰视，摄影机从下向上拍摄，人物更有压迫感。',
  back:
    PROMPT_ANGLE_PREFIX + '机位绕到人物背面，展示背影和所处环境，保持同一场景。'
}

const GRID_MENU: OperationMenuItem[] = [
  {
    id: '2x2',
    label: '4 宫格（2×2）',
    labelKey: 'op.gridSplit.menu.fourPanels'
  },
  {
    id: '3x3',
    label: '9 宫格（3×3）',
    labelKey: 'op.gridSplit.menu.ninePanels'
  },
  {
    id: '4x4',
    label: '16 宫格（4×4）',
    labelKey: 'op.gridSplit.menu.sixteenPanels'
  },
  {
    id: '5x5',
    label: '25 宫格（5×5）',
    labelKey: 'op.gridSplit.menu.twentyFivePanels'
  },
  {
    id: 'custom',
    label: '自定义',
    labelKey: 'op.gridSplit.menu.custom',
    hint: '行列数',
    hintKey: 'op.gridSplit.menu.customHint'
  }
]

const CROP_MENU: OperationMenuItem[] = [
  { id: '1:1', label: '1:1' },
  { id: '16:9', label: '16:9' },
  { id: '9:16', label: '9:16' },
  { id: '4:3', label: '4:3' },
  { id: '3:4', label: '3:4' },
  { id: 'free', label: '自由裁剪', labelKey: 'op.crop.menu.free' }
]

const FRAME_MENU: OperationMenuItem[] = [
  { id: 'first', label: '首帧', labelKey: 'op.frameStudy.menu.first' },
  { id: 'last', label: '尾帧', labelKey: 'op.frameStudy.menu.last' },
  {
    id: 'current',
    label: '当前帧',
    labelKey: 'op.frameStudy.menu.current',
    hint: '播放头位置',
    hintKey: 'op.frameStudy.menu.currentHint'
  }
]

const CUTOUT_MENU: OperationMenuItem[] = [
  {
    id: 'auto',
    label: '自动抠图',
    labelKey: 'op.cutout.menu.auto',
    hint: '识别主体',
    hintKey: 'op.cutout.menu.autoHint'
  },
  {
    id: 'box',
    label: '框选抠图',
    labelKey: 'op.cutout.menu.box',
    hint: '指定物体',
    hintKey: 'op.cutout.menu.boxHint'
  }
]

const VIDEO_CROP_MENU: OperationMenuItem[] = [
  ...OUTPAINT_RATIOS.map((ratio) => ({ id: ratio, label: ratio })),
  { id: 'custom', label: '自定义…', labelKey: 'op.videoCrop.menu.custom' }
]

const SUBTITLE_MENU: OperationMenuItem[] = [
  { id: 'smart', label: '智能去字幕', labelKey: 'op.subtitle.menu.smart' },
  { id: 'box', label: '框选去字幕', labelKey: 'op.subtitle.menu.box' }
]

const SPLIT_AV_MENU: OperationMenuItem[] = [
  { id: 'av', label: '分离音视频', labelKey: 'op.splitAv.menu.av' },
  { id: 'vocal', label: '人声提取', labelKey: 'op.splitAv.menu.vocal' },
  { id: 'background', label: '背景音提取', labelKey: 'op.splitAv.menu.background' }
]

export const NODE_OPERATIONS: NodeOperation[] = [
  // ---------- P0：图片 ----------
  {
    id: 'grid-split',
    label: '宫格切分',
    labelKey: 'op.gridSplit.label',
    icon: 'grid',
    kinds: ['image'],
    defaultPrimary: true,
    implemented: true,
    section: 'edit',
    menu: GRID_MENU
  },
  {
    id: 'crop',
    label: '裁剪',
    labelKey: 'op.crop.label',
    icon: 'crop',
    kinds: ['image'],
    implemented: true,
    section: 'edit',
    menu: CROP_MENU
  },

  // ---------- P0：视频 ----------
  {
    id: 'motion-capture',
    label: '深度动作捕捉',
    labelKey: 'op.motionCapture.label',
    icon: 'video',
    kinds: ['video'],
    implemented: true,
    section: 'video'
  },
  {
    id: 'clip-trim',
    label: '片段截取',
    labelKey: 'op.clipTrim.label',
    icon: 'scissors',
    kinds: ['video'],
    defaultPrimary: true,
    implemented: true,
    section: 'video'
  },
  {
    id: 'split-av',
    label: '分离音视频',
    labelKey: 'op.splitAv.label',
    labelByKind: { audio: '音频分离' },
    labelKeyByKind: { audio: 'op.splitAv.labelByKind.audio' },
    icon: 'audio',
    kinds: ['video', 'audio'],
    defaultPrimary: true,
    implemented: true,
    section: 'video',
    sectionByKind: { audio: 'audio' },
    menu: SPLIT_AV_MENU,
    menuByKind: {
      audio: SPLIT_AV_MENU.filter((item) => item.id !== 'av')
    },
    disabledReasonKey: 'op.splitAv.noAudio',
    disabledReason: (ctx) =>
      ctx.kind === 'video' && ctx.hasAudio === false
        ? '当前视频无音轨，无法分离音视频'
        : null
  },
  {
    id: 'frame-study',
    label: '抽帧',
    labelKey: 'op.frameStudy.label',
    icon: 'film',
    kinds: ['video'],
    defaultPrimary: true,
    implemented: true,
    section: 'video',
    menu: FRAME_MENU
  },
  {
    id: 'film-study',
    label: '逐帧拉片',
    labelKey: 'op.filmStudy.label',
    icon: 'film',
    kinds: ['video'],
    implemented: true,
    section: 'video',
    hint: '生成拉片节点',
    hintKey: 'op.filmStudy.hint'
  },
  {
    id: 'video-crop',
    label: '画面裁切',
    labelKey: 'op.videoCrop.label',
    icon: 'crop',
    kinds: ['video'],
    implemented: true,
    section: 'video',
    menu: VIDEO_CROP_MENU
  },

  // ---------- 图片：更多 ----------
  {
    id: 'grid-generate',
    label: '九宫格',
    labelKey: 'op.gridGenerate.label',
    icon: 'grid',
    kinds: ['image'],
    implemented: true,
    section: 'generate',
    hint: '多机位 / 剧情推演',
    hintKey: 'op.gridGenerate.hint',
    menu: [
      {
        id: 'multi',
        label: '多机位九宫格',
        labelKey: 'op.gridGenerate.menu.multiCamera'
      },
      {
        id: 'story',
        label: '剧情推演四宫格',
        labelKey: 'op.gridGenerate.menu.story'
      }
    ],
    promptByItem: {
      multi: PROMPT_GRID_MULTI,
      story: PROMPT_GRID_STORY
    }
  },
  {
    id: 'character-sheet',
    label: '角色四视图',
    labelKey: 'op.characterSheet.label',
    icon: 'image',
    kinds: ['image'],
    implemented: true,
    section: 'generate',
    hint: '正 / 侧 / 背 + 面部特写',
    hintKey: 'op.characterSheet.hint',
    prompt: PROMPT_CHARACTER_SHEET
  },
  {
    id: 'time-shift',
    label: '画面推演',
    labelKey: 'op.timeShift.label',
    icon: 'history',
    kinds: ['image'],
    implemented: true,
    section: 'generate',
    menu: [
      { id: 'after', label: '3 秒后', labelKey: 'op.timeShift.menu.after' },
      { id: 'before', label: '5 秒前', labelKey: 'op.timeShift.menu.before' }
    ],
    promptByItem: {
      after: PROMPT_TIME_AFTER,
      before: PROMPT_TIME_BEFORE
    }
 ,
    disabledReason: (ctx) =>
      isModelAllowed('time-shift', ctx.modelKey, currentProviders())
        ? null
        : modelNotAllowedReason('time-shift')
  },
  {
    id: 'multi-angle',
    label: '多角度',
    labelKey: 'op.multiAngle.label',
    icon: 'target',
    kinds: ['image'],
    defaultPrimary: true,
    implemented: true,
    section: 'generate',
    hint: '预设机位',
    hintKey: 'op.multiAngle.hint',
    menu: [
      {
        id: 'front',
        label: '正面',
        labelKey: 'op.multiAngle.menu.front'
      },
      {
        id: 'left',
        label: '左前 45°',
        labelKey: 'op.multiAngle.menu.left'
      },
      {
        id: 'right',
        label: '右前 45°',
        labelKey: 'op.multiAngle.menu.right'
      },
      {
        id: 'high',
        label: '高机位俯视',
        labelKey: 'op.multiAngle.menu.high'
      },
      {
        id: 'low',
        label: '低机位仰视',
        labelKey: 'op.multiAngle.menu.low'
      },
      {
        id: 'back',
        label: '背面',
        labelKey: 'op.multiAngle.menu.back'
      },
      {
        id: 'custom',
        label: '自定义机位…',
        labelKey: 'op.multiAngle.menu.custom'
      }
    ],
    promptByItem: PROMPT_ANGLE
  },
  {
    id: 'panorama',
    label: '720 度全景图',
    labelKey: 'op.panorama.label',
    icon: 'expand',
    kinds: ['image'],
    implemented: true,
    section: 'generate',
    prompt: PROMPT_PANORAMA,
    hint: '生成 21:9 全景',
    hintKey: 'op.panorama.hint',
    disabledReason: (ctx) =>
      isModelAllowed('panorama', ctx.modelKey, currentProviders())
        ? null
        : modelNotAllowedReason('panorama')
  },
  {
    id: 'image-to-3d',
    label: '转 3D 模型',
    labelKey: 'op.imageTo3d.label',
    icon: 'model3d',
    kinds: ['image'],
    implemented: true,
    section: 'generate',
    hint: '新建 3D 模型节点并连线',
    hintKey: 'op.imageTo3d.hint',
    outputTarget: 'new-node'
  },
  {
    id: 'model3d-capture',
    label: '截图当前视角',
    labelKey: 'op.model3dCapture.label',
    icon: 'image',
    kinds: ['model3d'],
    defaultPrimary: true,
    implemented: true,
    section: 'generate',
    hint: '选择背景并生成图片节点',
    hintKey: 'op.model3dCapture.hint',
    outputTarget: 'new-node',
    menu: [
      { id: 'transparent', label: '透明 PNG', labelKey: 'op.model3dBg.menu.transparent', hint: '透明背景素材', hintKey: 'op.model3dBg.menu.transparentHint' },
      { id: 'white', label: '纯白底', labelKey: 'op.model3dBg.menu.white', hint: '纯白背景', hintKey: 'op.model3dBg.menu.whiteHint' },
      { id: 'dark', label: '深色底', labelKey: 'op.model3dBg.menu.dark', hint: '深灰纯色背景', hintKey: 'op.model3dBg.menu.darkHint' }
    ]
  },
  {
    id: 'model3d-orbit',
    label: '环拍 6 视角',
    labelKey: 'op.model3dOrbit.label',
    icon: 'orbit',
    kinds: ['model3d'],
    defaultPrimary: true,
    implemented: true,
    section: 'generate',
    hint: '生成多视角分组组图',
    hintKey: 'op.model3dOrbit.hint',
    outputTarget: 'new-node'
  },
  {
    id: 'model3d-retexture',
    label: '重贴图',
    labelKey: 'op.model3dRetexture.label',
    icon: 'texture',
    kinds: ['model3d'],
    implemented: true,
    section: 'generate',
    hint: '保留几何只重绘贴图',
    hintKey: 'op.model3dRetexture.hint'
  },
  {
    id: 'model3d-stage-camera',
    label: '添加导演台机位',
    labelKey: 'op.model3dStageCamera.label',
    icon: 'camera-plus',
    kinds: ['model3d'],
    implemented: true,
    section: 'stage',
    hint: '连线模型并加入导演台 + 当前视角建机位',
    hintKey: 'op.model3dStageCamera.hint'
  },
  {
    id: 'model3d-reset-view',
    label: '重置视角',
    labelKey: 'op.model3dResetView.label',
    icon: 'refresh',
    kinds: ['model3d'],
    implemented: true,
    section: 'edit'
  },
  {
    id: 'color-grade',
    label: '电影级光影校正',
    labelKey: 'op.colorGrade.label',
    icon: 'sun',
    kinds: ['image'],
    implemented: true,
    section: 'edit',
    prompt: PROMPT_COLOR_GRADE
  },
  {
    id: 'relight',
    label: '打光',
    labelKey: 'op.relight.label',
    icon: 'sun',
    kinds: ['image'],
    implemented: true,
    section: 'edit',
    hint: '预设光位',
    hintKey: 'op.relight.hint',
    menu: [
      {
        id: 'top',
        label: '顶光',
        labelKey: 'op.relight.menu.top'
      },
      {
        id: 'left',
        label: '左侧光',
        labelKey: 'op.relight.menu.left'
      },
      {
        id: 'right',
        label: '右侧光',
        labelKey: 'op.relight.menu.right'
      },
      {
        id: 'back',
        label: '逆光',
        labelKey: 'op.relight.menu.back'
      },
      {
        id: 'golden',
        label: '黄金时刻',
        labelKey: 'op.relight.menu.golden'
      },
      {
        id: 'blue',
        label: '蓝调时刻',
        labelKey: 'op.relight.menu.blue'
      },
      {
        id: 'custom',
        label: '自定义光位…',
        labelKey: 'op.relight.menu.custom'
      }
    ],
    promptByItem: PROMPT_RELIGHT
  },
  {
    id: 'portrait-texture',
    label: '人像质感调节',
    labelKey: 'op.portraitTexture.label',
    icon: 'sparkles',
    kinds: ['image'],
    implemented: true,
    section: 'edit',
    menu: [
      {
        id: 'portrait',
        label: '人像调节',
        labelKey: 'op.portraitTexture.menu.portrait',
        hint: '五组质感参数',
        hintKey: 'op.portraitTexture.menu.portraitHint'
      },
      {
        id: 'emotion',
        label: '表情调整',
        labelKey: 'op.portraitTexture.menu.emotion',
        hint: '5×5 情绪',
        hintKey: 'op.portraitTexture.menu.emotionHint'
      }
    ]
  },
  {
    id: 'portrait',
    label: '人像调节',
    labelKey: 'op.portrait.label',
    icon: 'sparkles',
    kinds: ['image'],
    implemented: true,
    uiHidden: true,
    section: 'edit',
    hint: '五组质感参数',
    hintKey: 'op.portrait.hint',
    prompt:
      '提升人像质感，保持人物身份、五官、发型、服装、姿势、构图和场景不变；不要文字、水印或标志。'
  },
  {
    id: 'emotion',
    label: '表情调整',
    labelKey: 'op.emotion.label',
    icon: 'target',
    kinds: ['image'],
    implemented: true,
    uiHidden: true,
    section: 'edit',
    hint: '5×5 情绪',
    hintKey: 'op.emotion.hint',
    prompt:
      '调整人物表情，保持人物身份、五官、发型、服装、姿势、构图和场景不变；不要文字、水印或标志。'
  },
  {
    id: 'outpaint',
    label: '扩图',
    labelKey: 'op.outpaint.label',
    icon: 'expand',
    kinds: ['image'],
    defaultPrimary: true,
    implemented: true,
    section: 'edit',
    prompt: PROMPT_OUTPAINT,
    hint: '向四周扩展',
    hintKey: 'op.outpaint.hint',
    menu: OUTPAINT_RATIOS.map((ratio) => ({
      id: ratio,
      label: `扩成 ${ratio}`,
      labelKey: 'op.outpaint.menu.ratio'
    }))
  },
  {
    id: 'cutout',
    label: '抠图',
    labelKey: 'op.cutout.label',
    icon: 'image',
    kinds: ['image'],
    defaultPrimary: true,
    implemented: true,
    section: 'edit',
    prompt: PROMPT_CUTOUT,
    menu: CUTOUT_MENU
  },
  {
    id: 'image-element-edit',
    label: '元素编辑',
    labelKey: 'op.imageElementEdit.label',
    icon: 'cursor',
    kinds: ['image'],
    defaultPrimary: true,
    implemented: true,
    section: 'edit',
    hint: '云端图片编辑',
    hintKey: 'op.imageElementEdit.hint',
    menu: [
      {
        id: 'replace',
        label: '元素替换',
        labelKey: 'op.imageElementEdit.menu.replace',
        hint: '用参考图替换主体',
        hintKey: 'op.imageElementEdit.menu.replaceHint'
      },
      {
        id: 'remove',
        label: '元素消除',
        labelKey: 'op.imageElementEdit.menu.remove',
        hint: '移除主体并融合背景',
        hintKey: 'op.imageElementEdit.menu.removeHint'
      },
      {
        id: 'modify',
        label: '元素修改',
        labelKey: 'op.imageElementEdit.menu.modify',
        hint: '按描述修改主体',
        hintKey: 'op.imageElementEdit.menu.modifyHint'
      }
    ],
    disabledReason: (ctx) =>
      isModelAllowed('image-element-edit', ctx.modelKey, currentProviders())
        ? null
        : modelNotAllowedReason('image-element-edit')
  },

  {
    id: 'inpaint',
    uiHidden: true,
    label: '重绘',
    labelKey: 'op.inpaint.label',
    icon: 'droplet',
    kinds: ['image'],
    implemented: true,
    mask: true,
    section: 'edit',
    prompt: PROMPT_INPAINT,
    hint: '涂抹后改内容',
    hintKey: 'op.inpaint.hint'
  },
  {
    id: 'erase',
    uiHidden: true,
    label: '擦除',
    labelKey: 'op.erase.label',
    icon: 'close',
    kinds: ['image'],
    implemented: true,
    mask: true,
    section: 'edit',
    prompt: PROMPT_ERASE,
    hint: '涂抹后移除',
    hintKey: 'op.erase.hint'
  },
  {
    id: 'element-edit',
    uiHidden: true,
    label: '元素编辑',
    labelKey: 'op.elementEdit.label',
    icon: 'cursor',
    kinds: ['image'],
    implemented: true,
    mask: true,
    section: 'edit',
    prompt: PROMPT_ELEMENT_EDIT,
    hint: '框选局部修改',
    hintKey: 'op.elementEdit.hint'
  },
  {
    id: 'layer-split',
    label: '图层分离',
    labelKey: 'op.layerSplit.label',
    icon: 'layers',
    kinds: ['image'],
    defaultPrimary: true,
    implemented: true,
    section: 'edit',
    modelMode: 'layer'
  },
  {
    id: 'reverse-prompt',
    label: '反推提示词',
    labelKey: 'op.reversePrompt.label',
    icon: 'text',
    kinds: ['image'],
    implemented: true,
    section: 'generate',
    prompt: PROMPT_REVERSE,
    hint: '生成文本节点',
    hintKey: 'op.reversePrompt.hint'
  },

  // ---------- 视频：更多 ----------
  {
    id: 'subtitle',
    label: '去字幕',
    labelKey: 'op.subtitle.label',
    icon: 'text',
    kinds: ['video'],
    implemented: true,
    section: 'video',
    menu: SUBTITLE_MENU
  },
  {
    id: 'shot-retake',
    label: '片段重拍',
    labelKey: 'op.shotRetake.label',
    icon: 'history',
    kinds: ['video'],
    defaultPrimary: true,
    implemented: true,
    section: 'video',
    prompt: PROMPT_SHOT_RETAKE,
    hint: '专用接口',
    hintKey: 'op.shotRetake.hint'
  },
  {
    id: 'object-remove',
    label: '元素编辑',
    labelKey: 'op.objectRemove.label',
    icon: 'target',
    kinds: ['video'],
    defaultPrimary: true,
    implemented: true,
    section: 'video',
    hint: '云端视频编辑',
    hintKey: 'op.objectRemove.hint',
    menu: [
      {
        id: 'replace',
        label: '元素替换',
        labelKey: 'op.objectRemove.menu.replace',
        hint: '用参考图替换主体',
        hintKey: 'op.objectRemove.menu.replaceHint'
      },
      {
        id: 'remove',
        label: '元素消除',
        labelKey: 'op.objectRemove.menu.remove',
        hint: '移除主体并融合背景',
        hintKey: 'op.objectRemove.menu.removeHint'
      },
      {
        id: 'modify',
        label: '元素修改',
        labelKey: 'op.objectRemove.menu.modify',
        hint: '按描述修改主体',
        hintKey: 'op.objectRemove.menu.modifyHint'
      }
    ]
  },
  {
    id: 'matting',
    label: '智能抠像',
    labelKey: 'op.matting.label',
    icon: 'image',
    kinds: ['video'],
    implemented: true,
    section: 'video',
    requires: {
      type: 'vision-component',
      label: '需要安装视觉组件（批次 2）',
      labelKey: 'requires.visionComponents',
      panel: 'components'
    }
  },
  {
    id: 'extend',
    label: '智能续写',
    labelKey: 'op.extend.label',
    icon: 'arrow-up',
    kinds: ['video'],
    defaultPrimary: true,
    implemented: true,
    section: 'generate',
    prompt: PROMPT_EXTEND,
    hint: '专用接口',
    hintKey: 'op.extend.hint'
  }
]

export function buildOperationPrompt(
  op: NodeOperation,
  item?: OperationMenuItem
): string {
  if (item && op.promptByItem?.[item.id]) return op.promptByItem[item.id]
  return op.prompt ?? ''
}

export function operationsForKind(kind: NodeKind): NodeOperation[] {
  return NODE_OPERATIONS.filter((op) => op.kinds.includes(kind)).map((op) => {
    const menu = op.menuByKind?.[kind] ?? op.menu
    return {
      ...op,
      label: op.labelByKind?.[kind] ?? op.label,
      labelKey: op.labelKeyByKind?.[kind] ?? op.labelKey,
      ...(menu ? { menu } : { menu: undefined }),
      section: op.sectionByKind?.[kind] ?? op.section,
      outputTarget: nodeOperationOutputTarget(op.id)
    }
  })
}

export function defaultPrimaryForKind(kind: NodeKind): string[] {
  return operationsForKind(kind)
    .filter((op) => op.defaultPrimary)
    .map((op) => op.id)
}

