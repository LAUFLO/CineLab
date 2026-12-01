import { useEffect, useMemo, useState, type RefObject } from 'react'
import { useTranslation } from 'react-i18next'
import type { OutputRef } from '@shared/canvas-schema'
import type { ReferenceInput } from '@shared/generation'
import { Button } from '../../components/ui'
import i18n from '../../i18n'
import { useSettingsStore } from '../../stores/settings'
import { useUIStore } from '../../stores/ui'
import { listImageModels, runImageOperation } from '../nodes/inline-generation'
import { NodeEditOverlayShell } from '../nodes/NodeEditOverlayShell'
import { paramsForReference } from '../nodes/reference-params'
import { EmotionPanel, type EmotionCharacter } from './EmotionPanel'
import { FaceBoxLayer } from './FaceBoxLayer'
import {
  detectCanvasFaces,
  type CanvasFaceBox
} from './face-detection'
import {
  neutralEmotionPreset,
  type CanvasEmotionPreset
} from './emotion-presets'

const ox = i18n.getFixedT(null, 'canvas-overlays') as unknown as (
  key: string,
  options?: Record<string, unknown>
) => string

interface EmotionOverlayProps {
  open: boolean
  nodeId: string
  current: OutputRef
  src: string
  cardRef: RefObject<HTMLDivElement | null>
  onClose: () => void
}

export function EmotionOverlay({
  open,
  nodeId,
  current,
  src,
  cardRef,
  onClose
}: EmotionOverlayProps) {
  const providers = useSettingsStore((state) => state.providers)
  const showToast = useUIStore((state) => state.showToast)
  const { t } = useTranslation('canvas-overlays')
  const models = useMemo(() => listImageModels(providers), [providers])
  const [faces, setFaces] = useState<CanvasFaceBox[]>([])
  const [characters, setCharacters] = useState<EmotionCharacter[]>([])
  const [activeCharacterId, setActiveCharacterId] = useState('')
  const [preset, setPreset] = useState<CanvasEmotionPreset>(
    neutralEmotionPreset
  )
  const [imageSize, setImageSize] = useState({ width: 1, height: 1 })
  const [manualMode, setManualMode] = useState(false)
  const [modelKey, setModelKey] = useState('')
  const [generating, setGenerating] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [detecting, setDetecting] = useState(false)

  const activeModel =
    models.find((item) => item.key === modelKey) ??
    models.find((item) => !item.disabled) ??
    models[0]

  useEffect(() => {
    if (!open) return
    setFaces([])
    setCharacters([])
    setActiveCharacterId('')
    setPreset(neutralEmotionPreset)
    setManualMode(false)
    setError(null)
    setModelKey('')
    setGenerating(false)
    setDetecting(true)
    const controller = new AbortController()
    detectCanvasFaces(src, controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return
        if (result.imageWidth && result.imageHeight) {
          setImageSize({
            width: result.imageWidth,
            height: result.imageHeight
          })
        }
        setFaces(result.faces)
        setCharacters([])
        setActiveCharacterId('')
        if (result.faces.length === 0) {
          setManualMode(true)
          setError(t('emotion.faceNotDetected'))
        } else {
          setError(null)
        }
        setDetecting(false)
      })
      .catch((reason) => {
        if (controller.signal.aborted) return
        setDetecting(false)
        setManualMode(true)
        setError(
          reason instanceof Error
            ? t('emotion.detectFailedHint', { message: reason.message })
            : t('emotion.faceDetectFailed')
        )
      })
    return () => controller.abort()
  }, [open, src])

  useEffect(() => {
    if (!open) return
    const first = models.find((item) => !item.disabled)?.key ?? models[0]?.key
    if (first) setModelKey(first)
  }, [open, models])

  const params = useMemo(
    () =>
      activeModel
        ? paramsForReference(activeModel.model, current)
        : ({} as Record<string, unknown>),
    [activeModel, current]
  )

  const activeCharacter =
    characters.find((item) => item.id === activeCharacterId) ?? characters[0]

  const faceNames = useMemo(() => {
    const names: Record<string, string> = {}
    const byFaceId = new Map(
      characters.map((character) => [character.faceBox.id, character.name])
    )
    faces.forEach((face, index) => {
      names[face.id] =
        byFaceId.get(face.id) ??
        t('emotion.characterName', { index: index + 1 })
    })
    return names
  }, [characters, faces, t])

  const addManualFace = (box: CanvasFaceBox): void => {
    const previousManual = [...characters]
      .reverse()
      .find((item) => item.faceBox.source === 'manual')
    if (previousManual) {
      setFaces((current) =>
        current.map((face) =>
          face.id === previousManual.faceBox.id ? box : face
        )
      )
      setCharacters((current) =>
        current.map((character) =>
          character.id === previousManual.id
            ? { ...character, faceBox: box }
            : character
        )
      )
      setActiveCharacterId(previousManual.id)
      setManualMode(false)
      setError(null)
      return
    }
    const character = {
      id: `character-${box.id}`,
      name: t('emotion.characterName', { index: faces.length + 1 }),
      faceBox: box
    }
    setFaces((current) => [...current, box])
    setCharacters((current) => [...current, character])
    setActiveCharacterId(character.id)
    setManualMode(false)
    setError(null)
  }

  const submit = async (): Promise<void> => {
    if (generating) return
    if (!activeCharacter) {
      setError(t('emotion.selectPersonFirst'))
      return
    }
    if (!activeModel || activeModel.disabled) {
      setError(t('common.noImageModel'))
      return
    }
    setError(null)
    setGenerating(true)
    try {
      const maskSupported = Boolean(
        activeModel.model.features?.includes('mask')
      )
      let mask: string | undefined
      let extraRefs: ReferenceInput[] | undefined
      let prompt: string
      if (maskSupported) {
        mask = await buildFaceMask(
          src,
          activeCharacter.faceBox,
          imageSize.width,
          imageSize.height
        )
        prompt = buildEmotionPrompt(activeCharacter, preset)
      } else {
        const cropped = await window.api.media.cropImageRect({
          path: current.path,
          x: Math.round(activeCharacter.faceBox.x),
          y: Math.round(activeCharacter.faceBox.y),
          width: Math.round(activeCharacter.faceBox.width),
          height: Math.round(activeCharacter.faceBox.height)
        })
        extraRefs = [{ path: cropped.asset.path, role: 'reference' }]
        prompt = buildLibTvEmotionPrompt(activeCharacter, preset)
      }
      const targetId = runImageOperation({
        nodeId,
        current,
        opId: 'emotion',
        label: `${activeCharacter.name} · ${preset.label}`,
        prompt,
        modelKey: activeModel.key,
        model: activeModel.model,
        mask,
        extraRefs,
        params,
        metadata: {
          emotionEdit: {
            sourceNodeId: nodeId,
            characterName: activeCharacter.name,
            presetId: preset.id,
            intimacy: preset.intimacy,
            arousal: preset.arousal,
            label: preset.label,
            faceBox: activeCharacter.faceBox,
            sourceWidth: imageSize.width,
            sourceHeight: imageSize.height,
            fullImage: true
          }
        }
      })
      if (!targetId) {
        setError(t('common.createNodeFailed'))
        return
      }
      showToast(t('emotion.submitted'))
      onClose()
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : t('emotion.generateFailed')
      )
    } finally {
      setGenerating(false)
    }
  }

  return (
    <NodeEditOverlayShell
      open={open}
      nodeId={nodeId}
      cardRef={cardRef}
      mode="emotion"
      title={t('emotion.title')}
      icon="target"
      onClose={onClose}
      panelWidth={480}
      panelHeight={420}
      toolbarActions={
        <Button
          type="button"
          variant="ghost"
          size="sm"
          aria-pressed={manualMode}
          className={`!h-7 !px-2 !text-[10.5px] ${
            manualMode ? 'bg-surface-hover text-fg' : 'text-fg-muted'
          }`}
          onClick={() => {
            setManualMode((value) => !value)
            setError(null)
          }}
        >
          {manualMode ? t('emotion.exitSelect') : t('emotion.manualSelect')}
        </Button>
      }
      overlay={
        <FaceBoxLayer
          src={src}
          imageWidth={imageSize.width}
          imageHeight={imageSize.height}
          faces={faces}
          faceNames={faceNames}
          activeId={activeCharacter?.faceBox.id ?? null}
          manualMode={manualMode}
          onSelect={(face, index) => {
            const character = characters.find(
              (item) => item.faceBox.id === face.id
            )
            if (character) {
              setActiveCharacterId(character.id)
              setError(null)
              return
            }
            const next: EmotionCharacter = {
              id: `character-${face.id}`,
              name:
                faceNames[face.id] ??
                t('emotion.characterName', { index: index + 1 }),
              faceBox: face
            }
            setCharacters((current) => [...current, next])
            setActiveCharacterId(next.id)
            setError(null)
          }}
          onManualBox={addManualFace}
          onImageSize={setImageSize}
        />
      }
      panel={
        <EmotionPanel
          characters={characters}
          activeCharacterId={activeCharacter?.id ?? ''}
          onSelectCharacter={setActiveCharacterId}
          preset={preset}
          onPresetChange={setPreset}
          models={models}
          modelKey={activeModel?.key ?? ''}
          onModelChange={setModelKey}
          onGenerate={() => void submit()}
          generating={generating || detecting}
          error={error}
        />
      }
    />
  )
}

function buildEmotionPrompt(
  character: EmotionCharacter,
  preset: CanvasEmotionPreset
): string {
  const box = character.faceBox
  return [
    `仅修改原图中“${character.name}”脸部的表情，其他像素保持源图一致。`,
    `目标情绪：${preset.label}；表情要求：${preset.prompt}。情绪强度通过眉眼、嘴角和脸颊的肌肉张力表达，不要通过夸大嘴巴或重绘整张脸表达。`,
    `目标人脸框（相对于原图）：x=${Math.round(box.x)}px，y=${Math.round(box.y)}px，width=${Math.round(box.width)}px，height=${Math.round(box.height)}px。`,
    '如果原图中出现其他人脸，其他人脸全部视为不可编辑背景；只允许修改目标人脸框及其邻近表情区域。',
    '只改变眉眼开合、眼角、嘴角、脸颊和口腔内部的表情细节；保持眼睛大小与方向、嘴裂宽度、牙齿数量大小排列、嘴唇厚度、下巴轮廓和脸型自然且与原图一致。',
    '严格保持人物身份、五官比例、肤色、发型、发丝、耳朵、配饰、服装、姿势、头部朝向、镜头、景深、光线、背景及画面其他人物不变；不要重绘眼镜、帽子或遮挡物。',
    '禁止夸张卡通笑、嘴巴过大或拉宽、牙齿像整齐白墙、露出不自然牙龈、眼睛变形或眯成线、脸颊鼓包、塑料磨皮、重复五官，以及任何身份漂移。'
  ].join('\n')
}

function buildLibTvEmotionPrompt(
  character: EmotionCharacter,
  preset: CanvasEmotionPreset
): string {
  const box = character.faceBox
  const coords = `[${Math.round(box.x)},${Math.round(box.y)},${Math.round(
    box.x + box.width
  )},${Math.round(box.y + box.height)}]`
  return [
    `以参考图一（原图）为主参考图，第2个人脸参考图的坐标是${coords}，设置成${preset.label}表情。`,
    `表情要求：${preset.prompt}。`,
    '只修改该人脸区域的表情，其他人脸和背景保持原图一致。',
    '严格保持人物身份、五官比例、肤色、发型、服装、姿势、构图、光线和背景不变；不要文字、水印或标志。'
  ].join('\n')
}

async function buildFaceMask(
  src: string,
  box: CanvasFaceBox,
  imageWidth: number,
  imageHeight: number
): Promise<string> {
  const image = new Image()
  image.src = src
  await image.decode()
  const width = imageWidth || image.naturalWidth || 1
  const height = imageHeight || image.naturalHeight || 1
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')
  if (!context) throw new Error(ox('emotion.maskCreateFailed'))
  context.fillStyle = '#ffffff'
  context.fillRect(0, 0, width, height)
  context.globalCompositeOperation = 'destination-out'
  const centerX = box.x + box.width / 2
  const centerY = box.y + box.height / 2
  const radiusX = Math.max(1, box.width * 0.72)
  const radiusY = Math.max(1, box.height * 0.74)
  context.save()
  context.translate(centerX, centerY)
  context.scale(radiusX, radiusY)
  const gradient = context.createRadialGradient(0, 0, 0.7, 0, 0, 1)
  gradient.addColorStop(0, 'rgba(0,0,0,1)')
  gradient.addColorStop(0.25, 'rgba(0,0,0,0.844)')
  gradient.addColorStop(0.5, 'rgba(0,0,0,0.5)')
  gradient.addColorStop(0.75, 'rgba(0,0,0,0.156)')
  gradient.addColorStop(1, 'rgba(0,0,0,0)')
  context.fillStyle = gradient
  context.beginPath()
  context.arc(0, 0, 1, 0, Math.PI * 2)
  context.fill()
  context.restore()
  return canvas.toDataURL('image/png')
}
