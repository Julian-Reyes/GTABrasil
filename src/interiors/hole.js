import * as THREE from 'three'

// While a shop's room is real (Interiors.jsx), the storefront panel that draws
// its fake room is hidden and the building's facade is opened where the shop's
// opening is, so the real room shows through. Shared uniforms, held by the
// storefront and facade shaders (buildingMeshes.js).
export const HOLE = {
  hide: { value: new THREE.Vector4(0, 0, 0, 0) }, // the hidden storefront's centre x, z; z: 1 while hidden
  at: { value: new THREE.Vector4(0, 0, 0, 0) }, // the opening's left edge at the floor (x, y, z); w: 1 while open
  axes: { value: new THREE.Vector4(1, 0, 0, 0) }, // its direction across (x, z), its width and height
  // the room's floor (centre x, z, half sizes) and its turn (cos, sin): the terrain is cut away there, where it
  // would show through the floor (Terrain.jsx)
  floor: { value: new THREE.Vector4(0, 0, 0, 0) },
  floorTurn: { value: new THREE.Vector4(1, 0, 0, 0) },
  /** Set by Terrain.jsx: call with the room's floor box { x, z, hx, hz, c, s } (or null) to cut the terrain there. */
  cutTerrain: null,
}
