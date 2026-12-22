import * as THREE from 'three'
import type { StageLight } from '@shared/stage-schema'

/** 创建实际参与渲染的灯光 rig（光源 + 目标），视口与导出渲染共用 */
export function createStageLightRig(light: StageLight): THREE.Object3D | null {
  if (light.visible === false) return null
  const group = new THREE.Group()
  group.userData.stageLightId = light.id
  const color = new THREE.Color(light.color)

  if (light.kind === 'point') {
    const point = new THREE.PointLight(
      color,
      light.intensity,
      light.range ?? 0,
      2
    )
    point.position.fromArray(light.position)
    group.add(point)
    return group
  }

  if (light.kind === 'spot') {
    const spot = new THREE.SpotLight(
      color,
      light.intensity,
      light.range ?? 0,
      light.angle ?? Math.PI / 6,
      light.penumbra ?? 0.3,
      2
    )
    spot.position.fromArray(light.position)
    spot.target.position.fromArray(light.target ?? [0, 0, 0])
    group.add(spot, spot.target)
    return group
  }

  const directional = new THREE.DirectionalLight(color, light.intensity)
  directional.position.fromArray(light.position)
  directional.target.position.fromArray(light.target ?? [0, 0, 0])
  group.add(directional, directional.target)
  return group
}

/** 视口内的灯光可视化辅助：色点 + 朝向连线（不参与导出渲染） */
export function createStageLightHelper(light: StageLight): THREE.Object3D {
  const group = new THREE.Group()
  group.userData.stageLightId = light.id
  const color = new THREE.Color(light.color)
  const position = new THREE.Vector3(...light.position)

  const marker = new THREE.Mesh(
    new THREE.SphereGeometry(0.12, 12, 10),
    new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.9,
      depthTest: false
    })
  )
  marker.position.copy(position)
  marker.renderOrder = 20
  group.add(marker)

  if (light.kind !== 'point') {
    const target = new THREE.Vector3(...(light.target ?? [0, 0, 0]))
    const line = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([position, target]),
      new THREE.LineBasicMaterial({
        color,
        transparent: true,
        opacity: 0.5,
        depthTest: false
      })
    )
    line.renderOrder = 19
    group.add(line)
  }

  group.visible = light.visible !== false
  return group
}
