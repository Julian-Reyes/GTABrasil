import * as THREE from 'three'
import { SMAAPreset } from 'postprocessing'

// Graphics quality levels. The player picks one on the title screen (or leaves
// it on Auto); App.jsx turns the active level into renderer settings.
//   maxDpr     – cap on device pixel ratio (the biggest GPU cost by far)
//   shadowMap  – sun shadow map size in texels
//   shadowType – per-pixel shadow filtering (Basic = 1 lookup, PCFSoft = ~18)
//   smaa       – anti-aliasing search quality
//   ao         – screen-space ambient occlusion (N8AO, half resolution): walls darken at the ground,
//                under balconies and between parked cars (Rio-Revamp.md P2); High only: on the P0
//                MacBook it costs 3-5 ms at DPR 1.5
export const QUALITY_LEVELS = {
  low: { label: 'Low', maxDpr: 1, shadowMap: 2048, shadowType: THREE.PCFShadowMap, smaa: SMAAPreset.LOW, ao: false, hillDetail: 0, wetReflections: false },
  medium: { label: 'Medium', maxDpr: 1.25, shadowMap: 2048, shadowType: THREE.PCFSoftShadowMap, smaa: SMAAPreset.MEDIUM, ao: false, hillDetail: 1, wetReflections: true },
  // High stops at 1.5: at 2 the main pass took 38.6 ms of a 52 ms GPU frame on the P0 MacBook (Rio-Revamp.md P0b)
  high: { label: 'High', maxDpr: 1.5, shadowMap: 4096, shadowType: THREE.PCFSoftShadowMap, smaa: SMAAPreset.HIGH, ao: true, hillDetail: 1, wetReflections: true },
}

// QualitySync already applies the active preset's shadow filter and recompiles
// materials when it changes, including when Auto drops to Low.
const wetShadowTypes = new Set(Object.values(QUALITY_LEVELS).filter((q) => q.wetReflections).map((q) => q.shadowType))
export const wetReflectionsEnabled = (renderer) => wetShadowTypes.has(renderer.shadowMap.type)

// 'auto' starts at medium and drops to low if the frame rate stays under ~30 fps.
// It never moves up to high on its own.
export const QUALITY_CHOICES = ['auto', 'low', 'medium', 'high']
export const AUTO_START = 'medium'
export const AUTO_FALLBACK = 'low'

const KEY = 'ceu-do-rio-quality'

export function loadQuality() {
  try {
    const v = localStorage.getItem(KEY)
    if (QUALITY_CHOICES.includes(v)) return v
  } catch (e) {}
  return 'auto'
}

export function saveQuality(choice) {
  try {
    localStorage.setItem(KEY, choice)
  } catch (e) {}
}
