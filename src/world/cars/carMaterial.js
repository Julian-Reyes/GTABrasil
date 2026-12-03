// The one material every parked car is drawn with: physically based, with a
// clearcoat, reflecting the painted sky (skyEnvironment.js). What each pixel
// is made of comes from the atlas's params texture (carTextures.js): R
// clearcoat, G roughness, B metalness, the three.js map conventions, and A how
// much the instance colour (the car's paint) tints it. Vertex colours carry
// the baked ambient occlusion. Plus the soft contact shadow under each car.
import * as THREE from 'three'
import { carTextures } from './carTextures.js'
import { skyEnvironment } from '../skyEnvironment.js'

let material = null
export function carMaterial() {
  if (material) return material
  const { albedo, params } = carTextures()
  material = new THREE.MeshPhysicalMaterial({
    map: albedo,
    roughnessMap: params,
    metalnessMap: params,
    clearcoatMap: params,
    roughness: 1,
    metalness: 1,
    clearcoat: 1,
    clearcoatRoughness: 0.04,
    envMap: skyEnvironment(),
    envMapIntensity: 1.1,
    vertexColors: true,
  })
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vPaint;')
      // the vertex colour is occlusion only; the instance colour goes to the paint
      .replace('#include <color_vertex>', /* glsl */ `
        #ifdef USE_COLOR
          vColor = color;
        #endif
        #ifdef USE_INSTANCING_COLOR
          vPaint = instanceColor.rgb;
        #else
          vPaint = vec3(1.0);
        #endif`)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vPaint;')
      .replace('#include <map_fragment>', /* glsl */ `#include <map_fragment>
        diffuseColor.rgb *= mix(vec3(1.0), vPaint, texture2D(roughnessMap, vRoughnessMapUv).a);`)
  }
  material.customProgramCacheKey = () => 'parked-car'
  return material
}

let shadow = null
/** The soft dark patch under a car: a unit quad on the ground, scaled per car to its footprint. */
export function carShadow() {
  if (shadow) return shadow
  const S = 64, T = 128
  const data = new Uint8Array(S * T * 4)
  for (let j = 0; j < T; j++) {
    for (let i = 0; i < S; i++) {
      // a rounded rectangle, darkest under the body, fading out past its edges
      const x = Math.abs((i + 0.5) / S - 0.5) * 2, y = Math.abs((j + 0.5) / T - 0.5) * 2
      const qx = Math.max(0, x - 0.55) / 0.45, qy = Math.max(0, y - 0.75) / 0.25
      const d = Math.hypot(qx, qy)
      const a = Math.max(0, 1 - d) ** 1.6
      const v = Math.round(a * 255)
      data.set([v, v, v, 255], (j * S + i) * 4) // alphaMap reads green
    }
  }
  const tex = new THREE.DataTexture(data, S, T, THREE.RGBAFormat)
  tex.magFilter = tex.minFilter = THREE.LinearFilter
  tex.needsUpdate = true
  const geometry = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2)
  const mat = new THREE.MeshBasicMaterial({ color: 0x000000, alphaMap: tex, transparent: true, opacity: 0.62, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 })
  shadow = { geometry, material: mat }
  return shadow
}
