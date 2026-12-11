import * as THREE from 'three'

// The light: golden hour (the sun setting in the west behind Dois Irmãos, the
// classic Arpoador view) or night (a moon over the sea to the south-east, a
// dark blue sky full of stars, the city's lights on). The exported colours and
// directions are shared objects: shaders hold them as uniforms, so
// setTimeOfDay() changes them in place and everything follows. NIGHT is a
// shader uniform too (0 by day, 1 at night) for the things that light up:
// windows, lamps, light pools, the floodlit Christ.
export const SUN_DIR = new THREE.Vector3()
export const SUN_COLOR = new THREE.Color()
export const FOG_COLOR = new THREE.Color()
export const HORIZON = new THREE.Color()
export const ZENITH = new THREE.Color()
export const NIGHT = { value: 0 }
export const WET = { value: 0 } // uWet, the strength of the damp ground at night

export const TIMES = {
  day: {
    label: 'Golden hour',
    // a low sun much stronger than the sky (as a real golden hour), so shadows read on the ground: at 11°
    // up a horizontal surface takes a fifth of it, and at 3.2 the sky light washed every shadow out
    sun: [-1, 0.2, 0.32], sunColor: '#ffc58a', sunIntensity: 6,
    fog: '#e9b98f', horizon: '#f2c29a', zenith: '#3f6fb0', fogNear: 1100, fogFar: 6500,
    // sky light (Rio-Revamp.md P2): the painted sky (skyEnvironment.js) as scene.environment at
    // `env`, which lights every standard material with the sky above and the warm ground below and
    // gives them reflections; the hemisphere light is only what the sky can't reach
    hemi: ['#c4d8ff', '#9a7a5a', 0.3], ambient: 0.05, env: 0.6,
    // colour grading (post/grade.js): warm light, cooler shade leaning teal, a touch more saturation
    grade: { saturation: 1.12, contrast: 0.22, balance: -0.05, shadows: [0.95, 1.0, 1.05], highlights: [1.05, 1.0, 0.93], gain: [1.02, 1.0, 0.98] },
  },
  night: {
    label: 'Night',
    sun: [0.42, 0.5, 0.75], sunColor: '#8ea4d6', sunIntensity: 0.4,
    fog: '#151c30', horizon: '#1b2238', zenith: '#03060f', fogNear: 450, fogFar: 4200,
    hemi: ['#4a5a88', '#3a2a1c', 0.34], ambient: 0.05, env: 0.7,
    grade: { saturation: 1.05, contrast: 0.25, balance: 0.0, shadows: [0.9, 0.97, 1.12], highlights: [1.06, 1.0, 0.9], gain: [1, 1, 1] },
  },
}
export const TIME_CHOICES = ['day', 'night']

/** The fog's range now (Lights.jsx sets the scene's fog from it). */
export const FOG = { near: 1100, far: 6500 }
export let timeOfDay = 'day'

const listeners = new Set()
/** Call fn(time, preset) now and whenever the time of day changes; returns an unsubscribe. */
export function onTimeChange(fn) {
  listeners.add(fn)
  fn(timeOfDay, TIMES[timeOfDay])
  return () => listeners.delete(fn)
}

export function setTimeOfDay(time) {
  const t = TIMES[time] ? time : 'day'
  const p = TIMES[t]
  timeOfDay = t
  SUN_DIR.set(...p.sun).normalize()
  SUN_COLOR.set(p.sunColor)
  FOG_COLOR.set(p.fog)
  HORIZON.set(p.horizon)
  ZENITH.set(p.zenith)
  FOG.near = p.fogNear
  FOG.far = p.fogFar
  NIGHT.value = t === 'night' ? 1 : 0
  WET.value = NIGHT.value
  for (const fn of listeners) fn(t, p)
}

const STORE = 'gtabrasil-time'
export function loadTimeOfDay() {
  try { return TIMES[localStorage.getItem(STORE)] ? localStorage.getItem(STORE) : 'day' } catch { return 'day' }
}
export function saveTimeOfDay(time) {
  try { localStorage.setItem(STORE, time) } catch { /* private mode */ }
}

setTimeOfDay(typeof localStorage !== 'undefined' ? loadTimeOfDay() : 'day')
