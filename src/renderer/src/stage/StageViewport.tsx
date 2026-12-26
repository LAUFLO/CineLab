import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { Line2 } from 'three/examples/jsm/lines/Line2.js'
import { LineGeometry } from 'three/examples/jsm/lines/LineGeometry.js'
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js'
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js'
import {
  stageAspectRatio,
  type DirectorStageDoc,
  type StageAspect,
  type StageCamera,
  type StageObject,
  type StageShot
} from '@shared/stage-schema'
import { resolveStageCaptureAspect, stageCaptureSize } from '@shared/stage-preview'
import {
  sampleActionTrack,
  sampleCameraTrack
} from '@shared/stage-timeline'
import { buildProgramTimeline, programAt } from '@shared/stage-program'
import { resolveStageLighting } from '@shared/stage-lighting'
import { createStageWeather, type StageWeather } from './stage-weather'
import { applyStageFigurePose } from './stage-figure'
import {
  createStageObject,
  disposeObject3D as disposeObject
} from './stage-scene'
import { createStageGround, type StageGround } from './stage-ground'
import {
  createStageLightHelper,
  createStageLightRig
} from './stage-lights'
import { createStageRenderScheduler } from './stageViewportLoop'
import { useStageStore } from './stageStore'
import {
  pathColor,
  positionAtT,
  simplifyPathPoints,
  smoothPathPoints
} from '@shared/stage-paths'
import { registerStagePathProjector } from './stage-path-bridge'
import { assetUrl } from '../lib/asset-url'
import { isMobileWeb } from '../lib/mobile-web'
import i18n from '../i18n'
import { useUIStore } from '../stores/ui'

const SELECTED_COLOR = '#4ade80'
const FALLBACK_ASPECT = 16 / 9
const st = i18n.getFixedT(null, 'stage') as unknown as (
  key: string,
  options?: Record<string, unknown>
) => string

/** 仅 transform/visible/name 变化时可原地更新，无需重建 three 对象 */
function needsObjectRebuild(prev: StageObject, next: StageObject): boolean {
  return (
    prev.type !== next.type ||
    prev.pose !== next.pose ||
    prev.color !== next.color ||
    prev.assetPath !== next.assetPath ||
    prev.count !== next.count ||
    prev.parentId !== next.parentId
  )
}

function findUserData(
  object: THREE.Object3D,
  key: 'stageObjectId' | 'stageCameraId'
): string | null {
  let current: THREE.Object3D | null = object
  while (current) {
    const value = current.userData[key]
    if (typeof value === 'string') return value
    current = current.parent
  }
  return null
}

function createCameraMarker(
  camera: StageCamera,
  selected: boolean
): THREE.Group {
  const group = new THREE.Group()
  group.userData.stageCameraId = camera.id
  group.position.fromArray(camera.position)

  const target = new THREE.Vector3(...camera.target)
  const position = new THREE.Vector3(...camera.position)
  const distance = Math.max(target.distanceTo(position), 0.001)

  const color = selected ? SELECTED_COLOR : '#f59e0b'
  const material = new THREE.MeshStandardMaterial({
    color,
    roughness: 0.5,
    metalness: 0.12,
    emissive: color,
    emissiveIntensity: selected ? 0.3 : 0.1
  })

  // 简化的机身 + 镜头 + 取景器；普通 Object3D 的 +Z 朝向 lookAt 目标
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.2, 0.24), material)
  group.add(body)
  const lens = new THREE.Mesh(
    new THREE.CylinderGeometry(0.1, 0.12, 0.18, 12),
    material
  )
  lens.rotation.x = Math.PI / 2
  lens.position.z = 0.2
  group.add(lens)
  const viewfinder = new THREE.Mesh(
    new THREE.BoxGeometry(0.1, 0.06, 0.12),
    material
  )
  viewfinder.position.set(0.06, 0.13, 0)
  group.add(viewfinder)
  group.lookAt(target)

  // 视锥线框：远端矩形按 FOV 展开，直观表达朝向与视野
  const fov = THREE.MathUtils.clamp(camera.fov, 10, 120)
  const aspect = stageAspectRatio(camera.aspect)
  const far = Math.max(0.6, Math.min(distance, 2.4))
  const halfHeight = Math.tan(THREE.MathUtils.degToRad(fov / 2)) * far
  const halfWidth = halfHeight * aspect
  const corners = [
    new THREE.Vector3(-halfWidth, -halfHeight, far),
    new THREE.Vector3(halfWidth, -halfHeight, far),
    new THREE.Vector3(halfWidth, halfHeight, far),
    new THREE.Vector3(-halfWidth, halfHeight, far)
  ]
  const points: number[] = []
  for (const corner of corners) {
    points.push(0, 0, 0, corner.x, corner.y, corner.z)
  }
  for (let index = 0; index < corners.length; index += 1) {
    const next = corners[(index + 1) % corners.length]!
    points.push(
      corners[index]!.x,
      corners[index]!.y,
      corners[index]!.z,
      next.x,
      next.y,
      next.z
    )
  }
  const frustumGeometry = new THREE.BufferGeometry()
  frustumGeometry.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(points, 3)
  )
  group.add(
    new THREE.LineSegments(
      frustumGeometry,
      new THREE.LineBasicMaterial({
        color,
        transparent: true,
        opacity: selected ? 0.75 : 0.35
      })
    )
  )

  // 中心视线用局部坐标，修正旧版世界坐标叠加造成的偏移
  const sight = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, 0, distance)
    ]),
    new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.5 })
  )
  group.add(sight)

  return group
}

export function StageViewport() {
  const mobile = isMobileWeb()
  const hostRef = useRef<HTMLDivElement>(null)
  const doc = useStageStore((state) => state.doc)
  const viewMode = useStageStore((state) => state.viewMode)
  const transformMode = useStageStore((state) => state.transformMode)
  const playing = useStageStore((state) => state.playing)
  const selectedObjectId = useStageStore((state) => state.selectedObjectId)
  const selectedCameraId = useStageStore((state) => state.selectedCameraId)
  const selectedShotId = useStageStore((state) => state.selectedShotId)
  const selectedPathId = useStageStore((state) => state.selectedPathId)
  const selectedShotPaths = useMemo(
    () => doc?.shots.find((item) => item.id === selectedShotId)?.paths,
    [doc, selectedShotId]
  )

  const sceneRef = useRef<THREE.Scene | null>(null)
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null)
  const directorCameraRef = useRef<THREE.PerspectiveCamera | null>(null)
  const shotCameraRef = useRef<THREE.PerspectiveCamera | null>(null)
  const activeCameraRef = useRef<THREE.PerspectiveCamera | null>(null)
  const ambientRef = useRef<THREE.AmbientLight | null>(null)
  const hemiRef = useRef<THREE.HemisphereLight | null>(null)
  const sunRef = useRef<THREE.DirectionalLight | null>(null)
  const fillRef = useRef<THREE.DirectionalLight | null>(null)
  const controlsRef = useRef<OrbitControls | null>(null)
  const transformRef = useRef<TransformControls | null>(null)
  const transformHelperRef = useRef<THREE.Object3D | null>(null)
  const objectsGroupRef = useRef<THREE.Group | null>(null)
  const lightsGroupRef = useRef<THREE.Group | null>(null)
  const lightHelpersGroupRef = useRef<THREE.Group | null>(null)
  const groundRef = useRef<StageGround | null>(null)
  const cameraGroupRef = useRef<THREE.Group | null>(null)
  const selectionRef = useRef<THREE.BoxHelper | null>(null)
  const panoramaRef = useRef<THREE.Mesh | null>(null)
  const weatherRef = useRef<StageWeather | null>(null)
  const pathsGroupRef = useRef<THREE.Group | null>(null)
  const pathControlGroupRef = useRef<THREE.Group | null>(null)
  const pathMaterialsRef = useRef<LineMaterial[]>([])
  const warnedModelAssetsRef = useRef<Set<string>>(new Set())
  const invalidateRef = useRef<(() => void) | null>(null)
  const objectEntriesRef = useRef<
    Map<string, { source: StageObject; group: THREE.Group }>
  >(new Map())
  const timelineCacheRef = useRef<{
    doc: DirectorStageDoc | null
    timeline: ReturnType<typeof buildProgramTimeline> | null
  }>({ doc: null, timeline: null })
  const lookTargetRef = useRef(new THREE.Vector3())
  const weatherFocusRef = useRef(new THREE.Vector3())
  const weatherKindRef = useRef<'rain' | 'snow' | null>(null)
  const pathDragRef = useRef<{
    pathId: string
    pointIndex: number
    planeY: number
    mode: 'plane' | 'height'
    startY: number
    startClientY: number
    worldPerPixel: number
    object: THREE.Object3D
    last: THREE.Vector3 | null
  } | null>(null)
  const cameraTargetDragRef = useRef<{
    cameraId: string
    planeY: number
    mode: 'plane' | 'height'
    startY: number
    startClientY: number
    worldPerPixel: number
    object: THREE.Object3D
    last: THREE.Vector3 | null
  } | null>(null)
  const aspectRef = useRef(FALLBACK_ASPECT)
  const viewModeRef = useRef(viewMode)
  const selectedCameraRef = useRef<string | null>(selectedCameraId)

  viewModeRef.current = viewMode
  selectedCameraRef.current = selectedCameraId

  const updateSize = (): void => {
    const host = hostRef.current
    const renderer = rendererRef.current
    const director = directorCameraRef.current
    if (!host || !renderer || !director) return

    const width = host.clientWidth
    const height = host.clientHeight
    if (width === 0 || height === 0) return

    const aspect = width / height
    aspectRef.current = aspect
    renderer.setSize(width, height, false)
    for (const material of pathMaterialsRef.current) {
      material.resolution.set(width, height)
    }
    director.aspect = aspect
    director.updateProjectionMatrix()
    invalidateRef.current?.()
  }

  useEffect(() => {
    const host = hostRef.current
    if (!host) return

    const scene = new THREE.Scene()
    const lighting = resolveStageLighting(
      useStageStore.getState().doc ?? { lighting: undefined }
    )
    scene.background = new THREE.Color(lighting.background)
    sceneRef.current = scene

    const director = new THREE.PerspectiveCamera(50, FALLBACK_ASPECT, 0.1, 300)
    director.position.set(7, 6, 11)
    directorCameraRef.current = director
    activeCameraRef.current = director

    const shot = new THREE.PerspectiveCamera(50, FALLBACK_ASPECT, 0.1, 300)
    shotCameraRef.current = shot

    const renderer = new THREE.WebGLRenderer({
      antialias: !mobile,
      preserveDrawingBuffer: true
    })
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, mobile ? 1.5 : 2))
    renderer.outputColorSpace = THREE.SRGBColorSpace
    renderer.domElement.className = 'block h-full w-full touch-none'
    renderer.domElement.style.touchAction = 'none'
    host.appendChild(renderer.domElement)
    rendererRef.current = renderer

    const controls = new OrbitControls(director, renderer.domElement)
    controls.target.set(0, 1, 0)
    controls.enableDamping = true
    controls.dampingFactor = 0.08
    controls.minDistance = 1.5
    controls.maxDistance = 80
    controls.maxPolarAngle = Math.PI / 2 - 0.03
    // 触控：单指旋转视角、双指缩放与平移（三.js OrbitControls 默认触摸手势显式固定）
    controls.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN }
    controlsRef.current = controls

    const transform = new TransformControls(director, renderer.domElement)
    transform.setMode('translate')
    transform.setSize(mobile ? 1.15 : 0.75)
    const transformHelper = transform.getHelper()
    transformHelper.visible = false
    scene.add(transformHelper)
    transformRef.current = transform
    transformHelperRef.current = transformHelper

    const onTransformDragging = (event: unknown): void => {
      const dragging = Boolean((event as { value?: boolean }).value)
      controls.enabled = !dragging
      invalidateRef.current?.()
      if (dragging) return

      const object = transform.object
      if (!object) return
      const cameraId = object.userData.stageCameraId
      if (typeof cameraId === 'string') {
        useStageStore.getState().updateCamera(cameraId, {
          position: [object.position.x, object.position.y, object.position.z]
        })
        return
      }
      const objectId = object.userData.stageObjectId
      if (typeof objectId !== 'string') return
      useStageStore.getState().applyCommands([
        {
          type: 'transformObject',
          objectId,
          transform: {
            position: [
              object.position.x,
              object.position.y,
              object.position.z
            ],
            rotation: [
              object.rotation.x,
              object.rotation.y,
              object.rotation.z
            ],
            scale: [object.scale.x, object.scale.y, object.scale.z]
          }
        }
      ])
    }
    transform.addEventListener('dragging-changed', onTransformDragging)

    const onTransformChange = (): void => {
      selectionRef.current?.update()
      invalidateRef.current?.()
    }
    transform.addEventListener('objectChange', onTransformChange)
    transform.addEventListener('change', onTransformChange)

    const ambient = new THREE.AmbientLight(
      lighting.ambient.color,
      lighting.ambient.intensity
    )
    scene.add(ambient)
    ambientRef.current = ambient
    const hemi = new THREE.HemisphereLight(
      lighting.hemi.sky,
      lighting.hemi.ground,
      lighting.hemi.intensity
    )
    scene.add(hemi)
    hemiRef.current = hemi
    const directional = new THREE.DirectionalLight(
      lighting.sun.color,
      lighting.sun.intensity
    )
    directional.position.set(...lighting.sun.position)
    scene.add(directional)
    sunRef.current = directional
    const fill = new THREE.DirectionalLight(
      lighting.fill?.color ?? '#ffffff',
      lighting.fill?.intensity ?? 0
    )
    if (lighting.fill) fill.position.set(...lighting.fill.position)
    scene.add(fill)
    fillRef.current = fill
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.toneMappingExposure = lighting.exposure

    const ground = createStageGround(lighting.background)
    scene.add(ground.mesh)
    groundRef.current = ground

    const objectsGroup = new THREE.Group()
    const cameraGroup = new THREE.Group()
    const lightsGroup = new THREE.Group()
    const lightHelpersGroup = new THREE.Group()
    scene.add(objectsGroup, cameraGroup, lightsGroup, lightHelpersGroup)
    objectsGroupRef.current = objectsGroup
    cameraGroupRef.current = cameraGroup
    lightsGroupRef.current = lightsGroup
    lightHelpersGroupRef.current = lightHelpersGroup

    const pathsGroup = new THREE.Group()
    pathsGroup.name = 'stage-paths'
    scene.add(pathsGroup)
    pathsGroupRef.current = pathsGroup

    const raycaster = new THREE.Raycaster()
    const pointer = new THREE.Vector2()
    let downX = 0
    let downY = 0
    const activePointers = new Set<number>()
    let multiTouch = false
    const clickThreshold = mobile ? 10 : 5

    registerStagePathProjector((clientX, clientY, planeY) => {
      const camera = activeCameraRef.current
      if (!camera) return null
      const rect = renderer.domElement.getBoundingClientRect()
      if (rect.width === 0 || rect.height === 0) return null
      pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1
      pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1
      raycaster.setFromCamera(pointer, camera)
      if (Math.abs(raycaster.ray.direction.y) < 0.12) return null
      const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -planeY)
      const hit = new THREE.Vector3()
      if (!raycaster.ray.intersectPlane(plane, hit)) return null
      return [hit.x, hit.y, hit.z]
    })

    const pathPointAt = (
      event: PointerEvent
    ): { object: THREE.Object3D; pathId: string; pointIndex: number } | null => {
      const controlsGroup = pathControlGroupRef.current
      if (!controlsGroup || viewModeRef.current !== 'director') return null
      const rect = renderer.domElement.getBoundingClientRect()
      if (rect.width === 0 || rect.height === 0) return null
      pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1
      pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1
      raycaster.setFromCamera(pointer, activeCameraRef.current ?? director)
      const hits = raycaster.intersectObjects(controlsGroup.children, false)
      for (const hit of hits) {
        const pathId = hit.object.userData.stagePathId
        const pointIndex = hit.object.userData.stagePathPointIndex
        if (typeof pathId === 'string' && typeof pointIndex === 'number') {
          return { object: hit.object, pathId, pointIndex }
        }
      }
      return null
    }

    const cameraTargetAt = (
      event: PointerEvent
    ): { object: THREE.Object3D; cameraId: string } | null => {
      const controlsGroup = pathControlGroupRef.current
      if (!controlsGroup || viewModeRef.current !== 'director') return null
      const rect = renderer.domElement.getBoundingClientRect()
      if (rect.width === 0 || rect.height === 0) return null
      pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1
      pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1
      raycaster.setFromCamera(pointer, activeCameraRef.current ?? director)
      const hits = raycaster.intersectObjects(controlsGroup.children, false)
      for (const hit of hits) {
        const cameraId = hit.object.userData.stageCameraId
        if (
          typeof cameraId === 'string' &&
          hit.object.userData.stageCameraTarget === true
        ) {
          return { object: hit.object, cameraId }
        }
      }
      return null
    }

    const onPointerDown = (event: PointerEvent): void => {
      downX = event.clientX
      downY = event.clientY
      activePointers.add(event.pointerId)
      if (activePointers.size > 1) multiTouch = true
      if (event.button !== 0) return
      const heightMode = mobile
        ? useStageStore.getState().pathDragHeightMode
        : event.altKey
      const control = pathPointAt(event)
      if (control) {
        const camera = activeCameraRef.current ?? director
        const distance = camera.position.distanceTo(control.object.position)
        const worldPerPixel =
          (2 *
            distance *
            Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2)) /
          Math.max(1, renderer.domElement.clientHeight)
        pathDragRef.current = {
          pathId: control.pathId,
          pointIndex: control.pointIndex,
          planeY: control.object.position.y,
          mode: heightMode ? 'height' : 'plane',
          startY: control.object.position.y,
          startClientY: event.clientY,
          worldPerPixel,
          object: control.object,
          last: null
        }
        useStageStore.getState().selectPath(control.pathId)
        controls.enabled = false
      }
      const targetHandle = cameraTargetAt(event)
      if (targetHandle) {
        const state = useStageStore.getState()
        const camera = state.doc?.cameras.find(
          (item) => item.id === targetHandle.cameraId
        )
        if (!camera) return
        const viewCamera = activeCameraRef.current ?? director
        const distance = new THREE.Vector3(...camera.position).distanceTo(
          targetHandle.object.position
        )
        const worldPerPixel =
          (2 *
            distance *
            Math.tan(THREE.MathUtils.degToRad(viewCamera.fov) / 2)) /
          Math.max(1, renderer.domElement.clientHeight)
        cameraTargetDragRef.current = {
          cameraId: targetHandle.cameraId,
          planeY: targetHandle.object.position.y,
          mode: heightMode ? 'height' : 'plane',
          startY: targetHandle.object.position.y,
          startClientY: event.clientY,
          worldPerPixel,
          object: targetHandle.object,
          last: null
        }
        controls.enabled = false
      }
    }

    const onPointerMove = (event: PointerEvent): void => {
      const targetDrag = cameraTargetDragRef.current
      if (targetDrag) {
        if (targetDrag.mode === 'height') {
          const y =
            targetDrag.startY -
            (event.clientY - targetDrag.startClientY) * targetDrag.worldPerPixel
          targetDrag.object.position.y = y
          targetDrag.last = new THREE.Vector3(
            targetDrag.object.position.x,
            y,
            targetDrag.object.position.z
          )
          invalidateRef.current?.()
          return
        }
        pointer.x =
          ((event.clientX - renderer.domElement.getBoundingClientRect().left) /
            renderer.domElement.getBoundingClientRect().width) *
            2 -
          1
        pointer.y =
          -((event.clientY - renderer.domElement.getBoundingClientRect().top) /
            renderer.domElement.getBoundingClientRect().height) *
            2 +
          1
        raycaster.setFromCamera(pointer, activeCameraRef.current ?? director)
        const targetPlane = new THREE.Plane(
          new THREE.Vector3(0, 1, 0),
          -targetDrag.planeY
        )
        const targetHit = new THREE.Vector3()
        if (!raycaster.ray.intersectPlane(targetPlane, targetHit)) return
        targetDrag.object.position.copy(targetHit)
        targetDrag.last = targetHit.clone()
        invalidateRef.current?.()
        return
      }
      const drag = pathDragRef.current
      if (!drag) return
      if (drag.mode === 'height') {
        const y =
          drag.startY -
          (event.clientY - drag.startClientY) * drag.worldPerPixel
        drag.object.position.y = y
        drag.last = new THREE.Vector3(
          drag.object.position.x,
          y,
          drag.object.position.z
        )
        invalidateRef.current?.()
        return
      }
      pointer.x =
        ((event.clientX - renderer.domElement.getBoundingClientRect().left) /
          renderer.domElement.getBoundingClientRect().width) *
          2 -
        1
      pointer.y =
        -((event.clientY - renderer.domElement.getBoundingClientRect().top) /
          renderer.domElement.getBoundingClientRect().height) *
          2 +
        1
      raycaster.setFromCamera(pointer, activeCameraRef.current ?? director)
      const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -drag.planeY)
      const hit = new THREE.Vector3()
      if (!raycaster.ray.intersectPlane(plane, hit)) return
      drag.object.position.copy(hit)
      drag.last = hit.clone()
      invalidateRef.current?.()
    }

    const onPointerUp = (event: PointerEvent): void => {
      activePointers.delete(event.pointerId)
      const wasMulti = multiTouch || activePointers.size > 0
      if (activePointers.size === 0) multiTouch = false
      const drag = pathDragRef.current
      if (drag) {
        pathDragRef.current = null
        controls.enabled = true
        const state = useStageStore.getState()
        const shot = state.doc?.shots.find(
          (item) => item.id === state.selectedShotId
        )
        const path = shot?.paths?.find((item) => item.id === drag.pathId)
        if (drag.last && state.selectedShotId && path) {
          useStageStore.getState().updatePathPoint(
            state.selectedShotId,
            drag.pathId,
            drag.pointIndex,
            [
              drag.last.x,
              drag.last.y - (path.height ?? 0),
              drag.last.z
            ]
          )
        }
        return
      }
      const targetDrag = cameraTargetDragRef.current
      if (targetDrag) {
        cameraTargetDragRef.current = null
        controls.enabled = true
        if (
          targetDrag.last &&
          useStageStore
            .getState()
            .doc?.cameras.some((item) => item.id === targetDrag.cameraId)
        ) {
          useStageStore.getState().updateCamera(targetDrag.cameraId, {
            target: [targetDrag.last.x, targetDrag.last.y, targetDrag.last.z]
          })
        }
        return
      }
      if (wasMulti) return
      if (Math.abs(event.clientX - downX) > clickThreshold) return
      if (Math.abs(event.clientY - downY) > clickThreshold) return
      if (viewModeRef.current === 'camera') return
      if (
        (transformRef.current as unknown as { dragging?: boolean } | null)
          ?.dragging
      ) {
        return
      }

      const rect = renderer.domElement.getBoundingClientRect()
      if (rect.width === 0 || rect.height === 0) return
      pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1
      pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1
      raycaster.setFromCamera(pointer, director)

      const targets = [objectsGroup, cameraGroup]
      const hits = raycaster.intersectObjects(targets, true)
      for (const hit of hits) {
        const cameraId = findUserData(hit.object, 'stageCameraId')
        if (cameraId) {
          useStageStore.getState().selectCamera(cameraId)
          return
        }
        const objectId = findUserData(hit.object, 'stageObjectId')
        if (objectId) {
          useStageStore.getState().selectObject(objectId)
          return
        }
      }
      useStageStore.getState().selectObject(null)
    }

    const onPointerCancel = (event: PointerEvent): void => {
      activePointers.delete(event.pointerId)
      if (activePointers.size === 0) multiTouch = false
    }

    renderer.domElement.addEventListener('pointerdown', onPointerDown)
    renderer.domElement.addEventListener('pointermove', onPointerMove)
    renderer.domElement.addEventListener('pointerup', onPointerUp)
    renderer.domElement.addEventListener('pointercancel', onPointerCancel)

    const observer = new ResizeObserver(updateSize)
    observer.observe(host)
    updateSize()

    const getTimeline = (
      current: DirectorStageDoc
    ): ReturnType<typeof buildProgramTimeline> => {
      if (
        timelineCacheRef.current.doc !== current ||
        !timelineCacheRef.current.timeline
      ) {
        timelineCacheRef.current = {
          doc: current,
          timeline: buildProgramTimeline(current)
        }
      }
      return timelineCacheRef.current.timeline!
    }

    let lastPlaybackAt = 0
    let scheduler: ReturnType<typeof createStageRenderScheduler> | null = null

    /** 当前画面应使用的画幅：播放/机位视角按镜头或机位画幅，导演视角用容器比例 */
    const viewAspectFor = (
      state: ReturnType<typeof useStageStore.getState>,
      activeShot?: StageShot
    ): number | null => {
      if (activeShot) return stageAspectRatio(activeShot.aspect)
      if (state.viewMode !== 'camera' || !state.doc) return null
      const cameraId =
        state.selectedCameraId ??
        state.doc.activeCameraId ??
        state.doc.cameras[0]?.id
      const source = state.doc.cameras.find((item) => item.id === cameraId)
      if (!source) return null
      const selectedShot = state.doc.shots.find(
        (item) => item.id === state.selectedShotId && item.cameraId === source.id
      )
      return stageAspectRatio(source.aspect ?? selectedShot?.aspect)
    }

    /** 按目标画幅渲染：画幅与容器不一致时居中显示并加黑边（letterbox / pillarbox） */
    const renderWithAspect = (
      renderCamera: THREE.PerspectiveCamera,
      aspect: number | null
    ): void => {
      const host = hostRef.current
      if (!host) return
      const width = host.clientWidth
      const height = host.clientHeight
      if (width === 0 || height === 0) return
      const containerAspect = width / height
      const targetAspect = aspect ?? containerAspect
      renderer.setScissorTest(false)
      renderer.setViewport(0, 0, width, height)
      renderCamera.aspect = targetAspect
      renderCamera.updateProjectionMatrix()
      if (Math.abs(targetAspect - containerAspect) < 0.001) {
        renderer.render(scene, renderCamera)
        return
      }
      let viewWidth = width
      let viewHeight = height
      if (containerAspect > targetAspect) {
        viewWidth = height * targetAspect
      } else {
        viewHeight = width / targetAspect
      }
      const viewX = (width - viewWidth) / 2
      const viewY = (height - viewHeight) / 2
      renderer.setClearColor(0x000000, 1)
      renderer.clear()
      renderer.setViewport(viewX, viewY, viewWidth, viewHeight)
      renderer.setScissor(viewX, viewY, viewWidth, viewHeight)
      renderer.setScissorTest(true)
      renderer.render(scene, renderCamera)
      renderer.setScissorTest(false)
      renderer.setViewport(0, 0, width, height)
    }

    /**
     * 截图到画布：按目标画幅的 720p 尺寸临时重设绘制缓冲渲染（无黑边），
     * 取图后同步恢复原像素比/视口尺寸并重绘当前帧，避免可见画布闪烁。
     */
    const captureAtAspect = (
      targetCamera: THREE.PerspectiveCamera,
      aspectKey: StageAspect
    ): string => {
      const size = stageCaptureSize(aspectKey)
      const prevAspect = targetCamera.aspect
      const prevPixelRatio = renderer.getPixelRatio()
      try {
        renderer.setScissorTest(false)
        renderer.setPixelRatio(1)
        renderer.setSize(size.width, size.height, false)
        renderer.setViewport(0, 0, size.width, size.height)
        for (const material of pathMaterialsRef.current) {
          material.resolution.set(size.width, size.height)
        }
        targetCamera.aspect = stageAspectRatio(aspectKey)
        targetCamera.updateProjectionMatrix()
        renderer.render(scene, targetCamera)
        return renderer.domElement.toDataURL('image/png')
      } finally {
        targetCamera.aspect = prevAspect
        targetCamera.updateProjectionMatrix()
        renderer.setPixelRatio(prevPixelRatio)
        updateSize()
        const liveState = useStageStore.getState()
        const liveCamera = activeCameraRef.current
        if (liveCamera) {
          renderWithAspect(
            liveCamera,
            liveCamera === shotCameraRef.current
              ? viewAspectFor(liveState)
              : null
          )
        }
      }
    }

    const renderFrame = (now: number): boolean => {
      const state = useStageStore.getState()
      let shot: StageShot | undefined
      let shotTimeMs = state.playbackMs

      if (state.playing) {
        const delta =
          lastPlaybackAt > 0
            ? Math.min(100, Math.max(0, now - lastPlaybackAt))
            : 0
        lastPlaybackAt = now
        if (state.playbackScope === 'program' && state.doc) {
          const timeline = getTimeline(state.doc)
          if (timeline.durationMs <= 0) {
            state.pause()
          } else {
            const next = state.programMs + delta
            if (next >= timeline.durationMs) {
              state.seekProgram(timeline.durationMs)
              state.pause()
            } else {
              state.seekProgram(next)
            }
            const live = useStageStore.getState()
            const segment = programAt(timeline, live.programMs)
            if (segment) {
              shot = live.doc?.shots.find((item) => item.id === segment.shotId)
              shotTimeMs = Math.max(0, live.programMs - segment.startMs)
            }
          }
        } else if (state.selectedShotId) {
          const currentShot = state.doc?.shots.find(
            (item) => item.id === state.selectedShotId
          )
          if (!currentShot) {
            state.pause()
          } else {
            const next = state.playbackMs + delta
            if (next >= currentShot.durationMs) {
              state.seek(currentShot.durationMs)
              state.pause()
            } else {
              state.seek(next)
            }
            const live = useStageStore.getState()
            shot = currentShot
            shotTimeMs = live.playbackMs
          }
        } else {
          state.pause()
        }
      } else {
        lastPlaybackAt = 0
      }

      if (shot && state.doc) {
        const entries = objectEntriesRef.current
        for (const object of state.doc.objects) {
          const group = entries.get(object.id)?.group
          if (group) {
            group.position.fromArray(object.transform.position)
            group.rotation.fromArray(object.transform.rotation)
          }
        }
        for (const track of shot.actionTracks ?? []) {
          const group = entries.get(track.objectId)?.group
          if (!group) continue
          const sample = sampleActionTrack(track, shotTimeMs)
          if (!sample) continue
          if (sample.position) group.position.fromArray(sample.position)
          if (sample.rotation) group.rotation.fromArray(sample.rotation)
          if (sample.pose) {
            const figure = group.children.find(
              (child) => child.name === 'stageFigure'
            )
            if (figure instanceof THREE.Group) {
              applyStageFigurePose(figure, sample.pose, sample.poseTimeMs)
            }
          }
        }
      }

      const shotSource =
        shot && state.doc
          ? state.doc.cameras.find((camera) => camera.id === shot.cameraId)
          : undefined

      if (shot && shotSource && shotCameraRef.current) {
        const shotCamera = shotCameraRef.current
        const sample = sampleCameraTrack(shotSource, shot, shotTimeMs)
        shotCamera.position.fromArray(sample.position)
        shotCamera.fov = sample.fov
        lookTargetRef.current.set(
          sample.target[0],
          sample.target[1],
          sample.target[2]
        )
        shotCamera.lookAt(lookTargetRef.current)
        shotCamera.updateProjectionMatrix()
        activeCameraRef.current = shotCamera
        if (cameraGroupRef.current) cameraGroupRef.current.visible = false
        if (selectionRef.current) selectionRef.current.visible = false
        if (transformHelperRef.current) transformHelperRef.current.visible = false
      } else {
        controls.update()
      }

      const camera = activeCameraRef.current
      if (camera) {
        groundRef.current?.setCameraPosition(camera.position)
        let weatherFocus = controls.target
        if (shot && shotSource) {
          weatherFocus = lookTargetRef.current
        } else if (camera === shotCameraRef.current) {
          const live = useStageStore.getState()
          const camId =
            live.selectedCameraId ??
            live.doc?.activeCameraId ??
            live.doc?.cameras[0]?.id
          const activeShotCamera = live.doc?.cameras.find(
            (item) => item.id === camId
          )
          if (activeShotCamera) {
            weatherFocusRef.current.set(
              activeShotCamera.target[0],
              activeShotCamera.target[1],
              activeShotCamera.target[2]
            )
            weatherFocus = weatherFocusRef.current
          }
        }
        weatherRef.current?.update(now, {
          position: camera.position,
          focus: weatherFocus,
          distance: camera.position.distanceTo(weatherFocus)
        })
        renderWithAspect(camera, viewAspectFor(state, shot))
      }

      const live = useStageStore.getState()
      const weatherActive = weatherRef.current !== null
      scheduler?.setFrameInterval(live.playing ? 0 : 33)
      return live.playing || weatherActive
    }

    scheduler = createStageRenderScheduler(renderFrame)
    const invalidate = (): void => scheduler?.invalidate()
    invalidateRef.current = invalidate

    controls.addEventListener('change', invalidate)

    const unsubscribe = useStageStore.subscribe((state, previous) => {
      if (
        state.doc !== previous.doc ||
        state.selectedObjectId !== previous.selectedObjectId ||
        state.selectedCameraId !== previous.selectedCameraId ||
        state.selectedShotId !== previous.selectedShotId ||
        state.selectedPathId !== previous.selectedPathId ||
        state.selectedKeyframeIndex !== previous.selectedKeyframeIndex ||
        state.viewMode !== previous.viewMode ||
        state.transformMode !== previous.transformMode ||
        state.drawMode !== previous.drawMode ||
        state.playing !== previous.playing ||
        state.playbackMs !== previous.playbackMs ||
        state.programMs !== previous.programMs ||
        state.playbackScope !== previous.playbackScope
      ) {
        invalidate()
      }
    })

    invalidate()

    useStageStore.getState().registerCapture(() => {
      const camera = activeCameraRef.current
      if (!camera) return null
      const state = useStageStore.getState()
      const aspect = resolveStageCaptureAspect(
        state.doc,
        state.selectedCameraId,
        state.selectedShotId
      )
      if (aspect) return captureAtAspect(camera, aspect)
      renderWithAspect(
        camera,
        camera === shotCameraRef.current ? viewAspectFor(state) : null
      )
      return renderer.domElement.toDataURL('image/png')
    })

    useStageStore.getState().registerViewCapture(() => {
      const state = useStageStore.getState()
      if (state.viewMode === 'camera' && shotCameraRef.current) {
        const shotCamera = shotCameraRef.current
        const direction = new THREE.Vector3()
        shotCamera.getWorldDirection(direction)
        const target = shotCamera.position
          .clone()
          .add(direction.multiplyScalar(6))
        return {
          position: [
            shotCamera.position.x,
            shotCamera.position.y,
            shotCamera.position.z
          ],
          target: [target.x, target.y, target.z],
          fov: shotCamera.fov
        }
      }

      const director = directorCameraRef.current
      const controls = controlsRef.current
      if (!director || !controls) return null
      return {
        position: [director.position.x, director.position.y, director.position.z],
        target: [controls.target.x, controls.target.y, controls.target.z],
        fov: director.fov
      }
    })

    useStageStore.getState().registerFocus(() => {
      const director = directorCameraRef.current
      const controls = controlsRef.current
      if (!director || !controls) return
      const state = useStageStore.getState()
      const target = state.selectedObjectId
        ? objectEntriesRef.current.get(state.selectedObjectId)?.group
        : undefined
      if (target) {
        const box = new THREE.Box3().setFromObject(target)
        const center = box.getCenter(new THREE.Vector3())
        const size = box.getSize(new THREE.Vector3())
        const radius = Math.max(1, size.length() / 2)
        const direction = director.position
          .clone()
          .sub(controls.target)
          .normalize()
        if (direction.lengthSq() < 0.0001) direction.set(1, 0.6, 1).normalize()
        controls.target.copy(center)
        director.position
          .copy(center)
          .add(direction.multiplyScalar(radius * 3.2))
        controls.update()
        invalidateRef.current?.()
        return
      }
      const camera = state.doc?.cameras.find(
        (item) => item.id === state.selectedCameraId
      )
      if (camera) {
        const targetVec = new THREE.Vector3(...camera.target)
        const posVec = new THREE.Vector3(...camera.position)
        const dir = posVec.clone().sub(targetVec)
        if (dir.lengthSq() < 0.0001) dir.set(0, 1, 5)
        dir.normalize()
        controls.target.copy(targetVec)
        director.position
          .copy(targetVec)
          .add(
            dir.multiplyScalar(Math.max(3, posVec.distanceTo(targetVec) * 1.6))
          )
        controls.update()
        invalidateRef.current?.()
      }
    })

    return () => {
      useStageStore.getState().registerCapture(null)
      useStageStore.getState().registerViewCapture(null)
      useStageStore.getState().registerFocus(null)
      observer.disconnect()
      unsubscribe()
      scheduler?.dispose()
      scheduler = null
      invalidateRef.current = null
      controls.removeEventListener('change', invalidate)
      renderer.domElement.removeEventListener('pointerdown', onPointerDown)
      renderer.domElement.removeEventListener('pointermove', onPointerMove)
      renderer.domElement.removeEventListener('pointerup', onPointerUp)
      renderer.domElement.removeEventListener('pointercancel', onPointerCancel)
      registerStagePathProjector(null)
      transform.removeEventListener('dragging-changed', onTransformDragging)
      transform.removeEventListener('objectChange', onTransformChange)
      transform.removeEventListener('change', onTransformChange)
      transform.detach()
      transform.dispose()
      scene.remove(transformHelper)
      controls.dispose()
      groundRef.current?.dispose()
      groundRef.current = null
      disposeObject(objectsGroup)
      disposeObject(cameraGroup)
      if (lightsGroupRef.current) disposeObject(lightsGroupRef.current)
      if (lightHelpersGroupRef.current) disposeObject(lightHelpersGroupRef.current)
      lightsGroupRef.current = null
      lightHelpersGroupRef.current = null
      objectEntriesRef.current.clear()
      timelineCacheRef.current = { doc: null, timeline: null }
      weatherKindRef.current = null
      renderer.dispose()
      renderer.domElement.remove()
      sceneRef.current = null
      rendererRef.current = null
      directorCameraRef.current = null
      shotCameraRef.current = null
      activeCameraRef.current = null
      controlsRef.current = null
      transformRef.current = null
      transformHelperRef.current = null
      objectsGroupRef.current = null
      cameraGroupRef.current = null
      selectionRef.current = null
      if (pathsGroupRef.current) {
        disposePathObject(pathsGroupRef.current)
        scene.remove(pathsGroupRef.current)
      }
      pathsGroupRef.current = null
      pathControlGroupRef.current = null
      pathMaterialsRef.current = []
    }
  }, [])

  // 背景与全景图同步（仅在背景/光照变化时执行）
  useEffect(() => {
    const scene = sceneRef.current
    if (!scene || !doc) return

    const lighting = resolveStageLighting(doc)
    const isPanorama =
      doc.background.kind === 'panorama' && Boolean(doc.background.value.trim())
    const background =
      doc.background.kind === 'color' && doc.background.value
        ? doc.background.value
        : lighting.background
    scene.background = isPanorama ? null : new THREE.Color(background)
    groundRef.current?.setBackground(background)

    if (panoramaRef.current) {
      scene.remove(panoramaRef.current)
      const old = panoramaRef.current
      old.geometry.dispose()
      const mat = old.material as THREE.MeshBasicMaterial
      if (mat.map) mat.map.dispose()
      mat.dispose()
      panoramaRef.current = null
    }
    if (isPanorama) {
      const geometry = new THREE.SphereGeometry(500, 64, 40)
      const material = new THREE.MeshBasicMaterial({ side: THREE.BackSide })
      const mesh = new THREE.Mesh(geometry, material)
      new THREE.TextureLoader().load(
        assetUrl(doc.background.value, 'project'),
        (texture) => {
          texture.colorSpace = THREE.SRGBColorSpace
          texture.minFilter = THREE.LinearFilter
          texture.generateMipmaps = false
          material.map = texture
          material.needsUpdate = true
          invalidateRef.current?.()
        },
        undefined,
        () => undefined
      )
      scene.add(mesh)
      panoramaRef.current = mesh
    }
    invalidateRef.current?.()
  }, [doc?.background, doc?.lighting])

  // 独立灯光实体：实际光源 + 视口辅助可视化
  useEffect(() => {
    const lightsGroup = lightsGroupRef.current
    const helpersGroup = lightHelpersGroupRef.current
    if (!lightsGroup || !helpersGroup) return
    disposeObject(lightsGroup)
    lightsGroup.clear()
    disposeObject(helpersGroup)
    helpersGroup.clear()
    for (const light of doc?.lights ?? []) {
      const rig = createStageLightRig(light)
      if (rig) lightsGroup.add(rig)
      helpersGroup.add(createStageLightHelper(light))
    }
    invalidateRef.current?.()
  }, [doc?.lights])

  // 场景对象同步：未变对象复用，仅 transform/visible 变化就地更新
  useEffect(() => {
    const scene = sceneRef.current
    const objectsGroup = objectsGroupRef.current
    if (!scene || !objectsGroup || !doc) return

    const entries = objectEntriesRef.current
    const nextIds = new Set(doc.objects.map((object) => object.id))
    for (const [id, entry] of [...entries]) {
      if (!nextIds.has(id)) {
        objectsGroup.remove(entry.group)
        disposeObject(entry.group)
        entries.delete(id)
      }
    }

    for (const object of doc.objects) {
      const existing = entries.get(object.id)
      if (existing && !needsObjectRebuild(existing.source, object)) {
        existing.group.position.fromArray(object.transform.position)
        existing.group.rotation.fromArray(object.transform.rotation)
        existing.group.scale.fromArray(object.transform.scale)
        existing.group.visible = object.visible !== false
        existing.source = object
        objectsGroup.add(existing.group)
        continue
      }
      if (existing) {
        objectsGroup.remove(existing.group)
        disposeObject(existing.group)
        entries.delete(object.id)
      }
      const group = createStageObject(object, {
        renderer: rendererRef.current ?? undefined,
        onError: (failedObject, error) => {
          const key = failedObject.assetPath ?? failedObject.id
          if (warnedModelAssetsRef.current.has(key)) return
          warnedModelAssetsRef.current.add(key)
          console.warn(
            '[stage] glTF 加载失败，回退占位人形：',
            failedObject.assetPath,
            error
          )
          useUIStore
            .getState()
            .showToast(
              st('window.errorModelLoadFallback', { name: failedObject.name }),
              'error'
            )
        }
      })
      objectsGroup.add(group)
      if (group instanceof THREE.Group) {
        entries.set(object.id, { source: object, group })
      }
    }

    updateSelectionHelper()
    syncTransformControls()
    syncShotCamera()
    invalidateRef.current?.()
  }, [doc?.objects])

  const updateSelectionHelper = (): void => {
    const scene = sceneRef.current
    const objectsGroup = objectsGroupRef.current
    if (!scene || !objectsGroup) return

    if (selectionRef.current) {
      scene.remove(selectionRef.current)
      selectionRef.current.geometry.dispose()
      ;(selectionRef.current.material as THREE.Material).dispose()
      selectionRef.current = null
    }

    const selectedId = useStageStore.getState().selectedObjectId
    if (!selectedId) return
    const target = objectEntriesRef.current.get(selectedId)?.group
    if (!target) return

    const helper = new THREE.BoxHelper(target, SELECTED_COLOR)
    helper.visible = viewModeRef.current === 'director'
    scene.add(helper)
    selectionRef.current = helper
    invalidateRef.current?.()
  }

  const syncTransformControls = (): void => {
    const transform = transformRef.current
    const helper = transformHelperRef.current
    const objectsGroup = objectsGroupRef.current
    const cameraGroup = cameraGroupRef.current
    if (!transform || !helper || !objectsGroup) return

    const state = useStageStore.getState()
    if (state.viewMode !== 'director') {
      transform.detach()
      helper.visible = false
      return
    }

    const objectTarget = state.selectedObjectId
      ? objectEntriesRef.current.get(state.selectedObjectId)?.group
      : undefined
    const cameraTarget = state.selectedCameraId
      ? cameraGroup?.children.find(
          (child) => child.userData.stageCameraId === state.selectedCameraId
        )
      : undefined
    const target = objectTarget ?? cameraTarget
    if (!target) {
      transform.detach()
      helper.visible = false
      return
    }

    transform.attach(target)
    transform.setMode(objectTarget ? state.transformMode : 'translate')
    helper.visible = true
  }

  const syncShotCamera = (): void => {
    const shot = shotCameraRef.current
    const currentDoc = useStageStore.getState().doc
    if (!shot || !currentDoc) return

    const cameraId =
      selectedCameraRef.current ??
      currentDoc.activeCameraId ??
      currentDoc.cameras[0]?.id
    const source = currentDoc.cameras.find((camera) => camera.id === cameraId)
    if (!source) return

    shot.position.fromArray(source.position)
    shot.fov = source.fov
    const live = useStageStore.getState()
    const selectedShot = currentDoc.shots.find(
      (item) =>
        item.id === live.selectedShotId && item.cameraId === source.id
    )
    shot.aspect = stageAspectRatio(source.aspect ?? selectedShot?.aspect)
    lookTargetRef.current.set(
      source.target[0],
      source.target[1],
      source.target[2]
    )
    shot.lookAt(lookTargetRef.current)
    shot.updateProjectionMatrix()
  }

  // 选中对象高亮与变换控件
  useEffect(() => {
    updateSelectionHelper()
    syncTransformControls()
    invalidateRef.current?.()
  }, [selectedObjectId, selectedCameraId])

  // 变换模式
  useEffect(() => {
    transformRef.current?.setMode(transformMode)
    invalidateRef.current?.()
  }, [transformMode])

  // 播放开始时隐藏编辑辅助；停止后恢复当前视角
  useEffect(() => {
    const director = directorCameraRef.current
    const shot = shotCameraRef.current
    const controls = controlsRef.current
    if (!director || !shot || !controls) return

    if (playing) {
      controls.enabled = false
      transformRef.current?.detach()
      if (transformHelperRef.current) transformHelperRef.current.visible = false
      if (cameraGroupRef.current) cameraGroupRef.current.visible = false
      if (selectionRef.current) selectionRef.current.visible = false
      return
    }

    const state = useStageStore.getState()
    const hasCamera = Boolean(
      state.doc?.cameras.some(
        (camera) => camera.id === (state.selectedCameraId ?? state.doc?.activeCameraId)
      )
    )
    const cameraMode = state.viewMode === 'camera' && hasCamera
    activeCameraRef.current = cameraMode ? shot : director
    controls.enabled = !cameraMode
    if (cameraGroupRef.current) cameraGroupRef.current.visible = !cameraMode
    syncTransformControls()
    syncShotCamera()
    invalidateRef.current?.()
  }, [playing])

  // 机位标记选中色与当前相机
  useEffect(() => {
    const scene = sceneRef.current
    const cameraGroup = cameraGroupRef.current
    if (!scene || !cameraGroup || !doc) return

    disposeObject(cameraGroup)
    cameraGroup.clear()
    for (const camera of doc.cameras) {
      cameraGroup.add(
        createCameraMarker(
          camera,
          camera.id === (selectedCameraId ?? doc.activeCameraId)
        )
      )
    }
    syncShotCamera()
    invalidateRef.current?.()
  }, [selectedCameraId, doc?.cameras, doc?.activeCameraId])

  // 视角切换
  useEffect(() => {
    const director = directorCameraRef.current
    const shot = shotCameraRef.current
    const controls = controlsRef.current
    const cameraGroup = cameraGroupRef.current
    if (!director || !shot || !controls) return

    const hasCamera = Boolean(
      doc?.cameras.some(
        (camera) =>
          camera.id === (selectedCameraId ?? doc.activeCameraId)
      )
    )
    const cameraMode = viewMode === 'camera' && hasCamera

    activeCameraRef.current = cameraMode ? shot : director
    controls.enabled = !cameraMode
    if (!cameraMode) {
      director.aspect = aspectRef.current
      director.updateProjectionMatrix()
    }
    if (cameraGroup) cameraGroup.visible = !cameraMode
    if (selectionRef.current) {
      selectionRef.current.visible = !cameraMode
    }
    syncTransformControls()
    syncShotCamera()
    invalidateRef.current?.()
  }, [viewMode, selectedCameraId, doc?.cameras, doc?.activeCameraId])

  useEffect(() => {
    if (!doc) return
    const lighting = resolveStageLighting(doc)
    if (ambientRef.current) {
      ambientRef.current.color.set(lighting.ambient.color)
      ambientRef.current.intensity = lighting.ambient.intensity
    }
    if (hemiRef.current) {
      hemiRef.current.color.set(lighting.hemi.sky)
      hemiRef.current.groundColor.set(lighting.hemi.ground)
      hemiRef.current.intensity = lighting.hemi.intensity
    }
    if (sunRef.current) {
      sunRef.current.color.set(lighting.sun.color)
      sunRef.current.intensity = lighting.sun.intensity
      sunRef.current.position.set(...lighting.sun.position)
    }
    if (fillRef.current) {
      if (lighting.fill) {
        fillRef.current.color.set(lighting.fill.color)
        fillRef.current.intensity = lighting.fill.intensity
        fillRef.current.position.set(...lighting.fill.position)
      } else {
        fillRef.current.intensity = 0
      }
    }
    if (rendererRef.current) {
      rendererRef.current.toneMappingExposure = lighting.exposure
    }
    if (sceneRef.current && !panoramaRef.current) {
      sceneRef.current.background = new THREE.Color(lighting.background)
    }
    const nextWeather = lighting.weather ?? null
    if (sceneRef.current && weatherKindRef.current !== nextWeather) {
      if (weatherRef.current) {
        sceneRef.current.remove(weatherRef.current.object)
        weatherRef.current.dispose()
        weatherRef.current = null
      }
      if (nextWeather) {
        const weather = createStageWeather(nextWeather)
        weatherRef.current = weather
        sceneRef.current.add(weather.object)
      }
      weatherKindRef.current = nextWeather
    }
    invalidateRef.current?.()
  }, [doc?.lighting, doc?.background])

  const disposePathObject = (object: THREE.Object3D): void => {
    object.traverse((child) => {
      const mesh = child as THREE.Mesh
      mesh.geometry?.dispose()
      const material = mesh.material
      if (Array.isArray(material)) {
        for (const item of material) item.dispose()
      } else {
        material?.dispose()
      }
    })
  }

  const syncPaths = (): void => {
    const group = pathsGroupRef.current
    if (!group) return
    for (const child of [...group.children]) {
      group.remove(child)
      disposePathObject(child)
    }
    pathMaterialsRef.current = []
    pathControlGroupRef.current = null

    const state = useStageStore.getState()
    const shot = state.doc?.shots.find(
      (item) => item.id === state.selectedShotId
    )
    const paths = shot?.paths ?? []
    const selectedId = state.selectedPathId

    const controlsGroup = new THREE.Group()
    controlsGroup.name = 'stage-path-controls'
    group.add(controlsGroup)
    pathControlGroupRef.current = controlsGroup

    for (const path of paths) {
      if (path.visible === false) continue
      const points = smoothPathPoints(path)
      if (points.length < 2) continue

      const geometry = new LineGeometry()
      geometry.setPositions(points.flat())
      const material = new LineMaterial({
        color: new THREE.Color(path.color ?? pathColor(path.kind)),
        linewidth: 3,
        transparent: true,
        opacity: selectedId === path.id ? 1 : 0.55,
        depthTest: false,
        depthWrite: false
      })
      material.resolution.set(
        hostRef.current?.clientWidth ?? 1,
        hostRef.current?.clientHeight ?? 1
      )
      const line = new Line2(geometry, material)
      line.computeLineDistances()
      line.frustumCulled = false
      line.renderOrder = 10
      line.userData.stagePathId = path.id
      group.add(line)
      pathMaterialsRef.current.push(material)

      if (selectedId === path.id) {
        const height = path.height ?? 0
        for (const point of simplifyPathPoints(points, 16)) {
          let nearest = 0
          let best = Infinity
          path.points.forEach((candidate, index) => {
            const distance = Math.hypot(
              candidate.position[0] - point[0],
              candidate.position[1] + height - point[1],
              candidate.position[2] - point[2]
            )
            if (distance < best) {
              best = distance
              nearest = index
            }
          })
          const sphere = new THREE.Mesh(
            new THREE.SphereGeometry(mobile ? 0.14 : 0.07, 10, 8),
            new THREE.MeshBasicMaterial({
              color: material.color,
              depthTest: false,
              depthWrite: false,
              transparent: true,
              opacity: 0.95
            })
          )
          sphere.position.fromArray(point)
          sphere.renderOrder = 11
          sphere.userData.stagePathId = path.id
          sphere.userData.stagePathPointIndex = nearest
          controlsGroup.add(sphere)
        }

        const timeKeys = path.timeKeys?.length
          ? path.timeKeys
          : [
              { at: 0 },
              { at: 1 }
            ]
        for (const key of timeKeys) {
          const node = new THREE.Mesh(
            new THREE.OctahedronGeometry(mobile ? 0.1 : 0.06),
            new THREE.MeshBasicMaterial({
              color: '#fbbf24',
              depthTest: false,
              depthWrite: false,
              transparent: true,
              opacity: 0.95
            })
          )
          node.position.fromArray(positionAtT(points, key.at))
          node.renderOrder = 12
          node.userData.stagePathId = path.id
          controlsGroup.add(node)
        }
      }
    }

    const selectedCamera = state.doc?.cameras.find(
      (item) => item.id === state.selectedCameraId
    )
    if (selectedCamera && state.viewMode === 'director') {
      const handle = new THREE.Mesh(
        new THREE.SphereGeometry(mobile ? 0.18 : 0.09, 12, 10),
        new THREE.MeshBasicMaterial({
          color: SELECTED_COLOR,
          depthTest: false,
          depthWrite: false,
          transparent: true,
          opacity: 0.95
        })
      )
      handle.position.fromArray(selectedCamera.target)
      handle.renderOrder = 13
      handle.userData.stageCameraId = selectedCamera.id
      handle.userData.stageCameraTarget = true
      controlsGroup.add(handle)
    }

    group.visible = !state.playing && state.viewMode === 'director'
  }

  useEffect(() => {
    syncPaths()
    invalidateRef.current?.()
  }, [
    selectedShotPaths,
    selectedPathId,
    selectedCameraId,
    viewMode,
    playing,
    doc?.cameras
  ])

  return <div ref={hostRef} className="absolute inset-0" />
}
