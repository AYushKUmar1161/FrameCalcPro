import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

const IDENTITY = new THREE.Matrix4()

/** Meshes can share one draw call when material, shadow flags and vertex layout all agree. */
function batchKey(mesh: THREE.Mesh, material: THREE.Material): string {
  const { attributes, index } = mesh.geometry
  const layout = Object.keys(attributes)
    .sort()
    .map((name) => {
      const a = attributes[name]
      return `${name}:${a.itemSize}:${a.normalized}:${a.array.constructor.name}`
    })
  return [material.uuid, mesh.castShadow, mesh.receiveShadow, mesh.renderOrder, index !== null, ...layout].join('|')
}

/**
 * Joins the house's many meshes into one per material. The story never selects, hides or
 * explodes parts (each vertex carries its own build time), so separate meshes would only
 * cost draw calls. Meshes that cannot be joined are cloned as they are.
 */
export function mergeHouseForStory(root: THREE.Object3D): { group: THREE.Group; dispose: () => void } {
  root.updateMatrixWorld(true)
  const batches = new Map<string, THREE.Mesh[]>()
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh
    if (!mesh.isMesh) return
    const joinable = !Array.isArray(mesh.material) && mesh.matrixWorld.equals(IDENTITY)
    const key = joinable ? batchKey(mesh, mesh.material as THREE.Material) : mesh.uuid
    const batch = batches.get(key)
    if (batch) batch.push(mesh)
    else batches.set(key, [mesh])
  })

  const group = new THREE.Group()
  group.name = 'StoryHouse'
  const owned: THREE.BufferGeometry[] = []
  for (const batch of batches.values()) {
    const merged = batch.length > 1 ? mergeGeometries(batch.map((m) => m.geometry)) : null
    if (merged) owned.push(merged)
    for (const source of merged ? [batch[0]] : batch) {
      const mesh = new THREE.Mesh(merged ?? source.geometry, source.material)
      mesh.castShadow = source.castShadow
      mesh.receiveShadow = source.receiveShadow
      mesh.renderOrder = source.renderOrder
      mesh.matrixAutoUpdate = false
      mesh.matrix.copy(source.matrixWorld)
      group.add(mesh)
    }
  }
  return { group, dispose: () => owned.forEach((g) => g.dispose()) }
}
