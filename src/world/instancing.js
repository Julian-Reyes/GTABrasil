import * as THREE from 'three'

const dummy = new THREE.Object3D()
const col = new THREE.Color()

/**
 * One InstancedMesh for a list of items { x, y, z, sx, sy, sz, rx?, ry?, rz?, c }.
 * `attributes` adds per-instance data for custom shaders:
 * { aName: [itemSize, (item) => number | number[]] }.
 */
export function makeInstanced(geometry, material, items, { cast = true, receive = true, attributes = {} } = {}) {
  const mesh = new THREE.InstancedMesh(geometry, material, items.length)
  items.forEach((it, i) => {
    dummy.position.set(it.x, it.y, it.z)
    dummy.rotation.set(it.rx || 0, it.ry || 0, it.rz || 0)
    dummy.scale.set(it.sx, it.sy, it.sz)
    dummy.updateMatrix()
    mesh.setMatrixAt(i, dummy.matrix)
    mesh.setColorAt(i, col.set(it.c))
  })
  for (const [name, [size, get]] of Object.entries(attributes)) {
    const data = new Float32Array(items.length * size)
    items.forEach((it, i) => {
      const v = get(it)
      if (size === 1) data[i] = v
      else for (let k = 0; k < size; k++) data[i * size + k] = v[k]
    })
    geometry.setAttribute(name, new THREE.InstancedBufferAttribute(data, size))
  }
  mesh.instanceMatrix.needsUpdate = true
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
  mesh.castShadow = cast
  mesh.receiveShadow = receive
  mesh.computeBoundingSphere()
  return mesh
}
