import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js'
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import type * as THREE from 'three'

/**
 * 通用 glTF 加载器：支持 Meshopt / Draco 压缩网格与 KTX2(Basis) 贴图。
 * 传入 WebGLRenderer 时启用 KTX2 转码器（需渲染器探测格式支持）。
 */
export function createRobustGltfLoader(renderer?: THREE.WebGLRenderer): GLTFLoader {
  const loader = new GLTFLoader()
  loader.setMeshoptDecoder(MeshoptDecoder)
  const draco = new DRACOLoader()
  draco.setDecoderPath('./three/draco/')
  loader.setDRACOLoader(draco)
  if (renderer) {
    try {
      loader.setKTX2Loader(
        new KTX2Loader()
          .setTranscoderPath('./three/basis/')
          .detectSupport(renderer)
      )
    } catch {
      // KTX2 探测失败时保留其余解码能力
    }
  }
  return loader
}
