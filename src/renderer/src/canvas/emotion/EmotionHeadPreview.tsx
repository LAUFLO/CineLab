import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  ACESFilmicToneMapping,
  AmbientLight,
  Box3,
  Color,
  DirectionalLight,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  Scene,
  Vector3,
  WebGLRenderer
} from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import facecapUrl from './assets/facecap.glb?url'
import type { CanvasEmotionPreset } from './emotion-presets'

interface EmotionHeadPreviewProps {
  preset: CanvasEmotionPreset
}

type BlendshapeMap = Record<string, number>

export function EmotionHeadPreview({ preset }: EmotionHeadPreviewProps) {
  const { t } = useTranslation('canvas-overlays')
  const hostRef = useRef<HTMLDivElement>(null)
  const [loadError, setLoadError] = useState('')
  const rendererRef = useRef<{
    renderer: WebGLRenderer
    scene: Scene
    camera: PerspectiveCamera
    meshes: Mesh[]
  } | null>(null)

  useEffect(() => {
    const host = hostRef.current
    if (!host) return
    const scene = new Scene()
    const camera = new PerspectiveCamera(38, 1, 0.1, 20)
    camera.position.set(0, 0, 3.55)
    const renderer = new WebGLRenderer({ antialias: true, alpha: false })
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    renderer.setSize(210, 210)
    renderer.setClearColor(new Color('#26272a'), 1)
    renderer.toneMapping = ACESFilmicToneMapping
    renderer.toneMappingExposure = 1.05
    host.appendChild(renderer.domElement)
    renderer.render(scene, camera)
    setLoadError('')

    scene.add(new AmbientLight(0xffffff, 0.45))
    const key = new DirectionalLight(0xfff3e6, 2.2)
    key.position.set(-2.6, 3.6, 3.4)
    scene.add(key)
    const fill = new DirectionalLight(0xbfd0e6, 0.55)
    fill.position.set(3.2, 1.2, 2.2)
    scene.add(fill)
    const rim = new DirectionalLight(0xffffff, 0.9)
    rim.position.set(0.5, 2.8, -3.4)
    scene.add(rim)

    let disposed = false
    const meshes: Mesh[] = []
    const loader = new GLTFLoader()
    loader.setMeshoptDecoder(MeshoptDecoder)
    try {
      loader.setKTX2Loader(
        new KTX2Loader()
          .setTranscoderPath('./three/basis/')
          .detectSupport(renderer)
      )
    } catch (error) {
      setLoadError(
        error instanceof Error
          ? t('emotion.ktx2FailedWithReason', { message: error.message })
          : t('emotion.ktx2Failed')
      )
    }
    loader.load(
      facecapUrl,
      (gltf) => {
        if (disposed) return
        const model = gltf.scene
        model.traverse((object) => {
          if (!(object instanceof Mesh)) return
          if (!object.material) {
            object.material = new MeshStandardMaterial({
              color: new Color('#aaacae'),
              roughness: 0.62,
              metalness: 0
            })
          } else {
            const materials = Array.isArray(object.material)
              ? object.material
              : [object.material]
            for (const material of materials) {
              if (!(material instanceof MeshStandardMaterial)) continue
              material.roughness = 0.62
              material.metalness = 0
              material.needsUpdate = true
            }
          }
          if (object.morphTargetInfluences) meshes.push(object)
        })
        const bounds = new Box3().setFromObject(model)
        const size = bounds.getSize(new Vector3())
        const isBust = Boolean(model.getObjectByName('Head_1'))
        const targetHeight = isBust ? 3.35 : 2.35
        model.scale.multiplyScalar(targetHeight / Math.max(size.y, 0.001))
        const normalized = new Box3().setFromObject(model)
        model.position.sub(normalized.getCenter(new Vector3()))
        scene.add(model)
        rendererRef.current = { renderer, scene, camera, meshes }
        applyPreset(meshes, preset)
        renderer.render(scene, camera)
      },
      undefined,
      (error) => {
        console.error('[emotion-head] load error', error)
        if (disposed) return
        setLoadError(
          error instanceof Error
            ? error.message
            : t('emotion.headLoadFailed')
        )
        renderer.render(scene, camera)
      }
    )

    return () => {
      disposed = true
      rendererRef.current = null
      renderer.dispose()
      host.removeChild(renderer.domElement)
      scene.traverse((object) => {
        if (object instanceof Mesh) {
          object.geometry.dispose()
          const material = object.material
          if (Array.isArray(material)) material.forEach((item) => item.dispose())
          else material.dispose()
        }
      })
    }
  }, [])

  useEffect(() => {
    const current = rendererRef.current
    if (!current) return
    applyPreset(current.meshes, preset)
    current.renderer.render(current.scene, current.camera)
  }, [preset])

  return (
    <div className="relative h-[210px] w-[210px] shrink-0 overflow-hidden rounded-card border border-border bg-surface">
      <div ref={hostRef} className="h-full w-full" />
      {loadError ? (
        <span className="pointer-events-none absolute inset-x-2 bottom-2 rounded-md bg-media-control-bg px-2 py-1 text-[10px] text-danger">
          {loadError}
        </span>
      ) : null}
    </div>
  )
}

function applyPreset(meshes: Mesh[], preset: CanvasEmotionPreset): void {
  const targets = blendshapesFor(preset)
  meshes.forEach((mesh) => {
    const dictionary = mesh.morphTargetDictionary
    const influences = mesh.morphTargetInfluences
    if (!dictionary || !influences) return
    Object.entries(dictionary).forEach(([name, index]) => {
      influences[index] = lookupTarget(targets, name)
    })
    mesh.morphTargetInfluences = influences
  })
}

function blendshapesFor(preset: CanvasEmotionPreset): BlendshapeMap {
  if (preset.intimacy === 0 && preset.arousal === 0) return {}
  const warmth = Math.max(0, preset.intimacy / 2)
  const distance = Math.max(0, -preset.intimacy / 2)
  const activation = Math.max(0, preset.arousal / 2)
  const calm = Math.max(0, -preset.arousal / 2)
  const surprise = activation * (1 - Math.abs(preset.intimacy) / 3)
  const sadness = calm * (0.35 + distance * 0.65)
  const smile = warmth * (0.24 + activation * 0.48 + calm * 0.12)
  const tension = distance * (0.16 + activation * 0.46 + calm * 0.22)

  return {
    browInnerUp: clamp01(surprise * 0.58 + sadness * 0.42),
    browDown_L: clamp01(tension * 0.7),
    browDown_R: clamp01(tension * 0.7),
    browOuterUp_L: clamp01(activation * 0.22 + surprise * 0.32),
    browOuterUp_R: clamp01(activation * 0.22 + surprise * 0.32),
    eyeBlink_L: clamp01(calm * 0.28),
    eyeBlink_R: clamp01(calm * 0.28),
    eyeSquint_L: clamp01(smile * 0.34 + tension * 0.28),
    eyeSquint_R: clamp01(smile * 0.34 + tension * 0.28),
    eyeWide_L: clamp01(activation * (0.16 + surprise * 0.48 + distance * 0.18)),
    eyeWide_R: clamp01(activation * (0.16 + surprise * 0.48 + distance * 0.18)),
    cheekSquint_L: clamp01(smile * 0.42),
    cheekSquint_R: clamp01(smile * 0.42),
    noseSneer_L: clamp01(tension * activation * 0.35),
    noseSneer_R: clamp01(tension * activation * 0.35),
    jawOpen: clamp01(activation * (0.06 + surprise * 0.34)),
    mouthClose: clamp01(calm * 0.18 + tension * 0.2),
    mouthSmile_L: clamp01(smile),
    mouthSmile_R: clamp01(smile),
    mouthFrown_L: clamp01(sadness * 0.54 + distance * calm * 0.14),
    mouthFrown_R: clamp01(sadness * 0.54 + distance * calm * 0.14),
    mouthDimple_L: clamp01(warmth * 0.22),
    mouthDimple_R: clamp01(warmth * 0.22),
    mouthShrugUpper: clamp01(sadness * 0.18),
    mouthPress_L: clamp01(tension * 0.48 + calm * distance * 0.18),
    mouthPress_R: clamp01(tension * 0.48 + calm * distance * 0.18),
    mouthStretch_L: clamp01(activation * distance * 0.24),
    mouthStretch_R: clamp01(activation * distance * 0.24)
  }
}

function lookupTarget(
  targets: BlendshapeMap,
  name: string
): number {
  if (name in targets) return targets[name]
  const arkit = name.replace(/_L$/, 'Left').replace(/_R$/, 'Right')
  if (arkit in targets) return targets[arkit]
  const underscored = name
    .replace(/Left$/, '_L')
    .replace(/Right$/, '_R')
  return targets[underscored] ?? 0
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value))
}
