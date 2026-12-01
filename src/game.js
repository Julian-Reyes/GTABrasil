import * as THREE from 'three'
import { coastZ } from './world/terrain.js'
import { resetTouchInput } from './input.js'
import { CAMERA_VIEWS } from './bike/chaseCamera.js'

// Spawn: on the Copacabana promenade, between the palms and the sand, riding
// east along the beach toward Pão de Açúcar.
const SPAWN_X = 300
const beachSlope = (coastZ(SPAWN_X + 1) - coastZ(SPAWN_X - 1)) / 2
export const SPAWN = { x: SPAWN_X, z: coastZ(SPAWN_X) - 64.5, heading: Math.atan2(1, beachSlope) }

const VIEW_KEY = 'groundrunner-camera-view'
function loadView() {
  try {
    const v = localStorage.getItem(VIEW_KEY)
    if (CAMERA_VIEWS.includes(v)) return v
  } catch (e) {}
  return 'far'
}

// One mutable object for everything per-frame; Bike.jsx writes the rider's
// state here after each frame and the HUD reads it on rAF.
export const game = {
  phase: 'title', // title | riding
  pos: new THREE.Vector3(SPAWN.x, 0, SPAWN.z),
  heading: SPAWN.heading,
  speed: 0, // m/s along the heading, negative while backing up
  rpm: 0,
  gear: 1,
  grounded: true,
  landmark: '',
  flash: 0,
  message: '',
  messageT: 0,
  muted: false,
  view: loadView(), // chase camera: far | near | first
  respawn: false, // set to put the rider back at the spawn on the next frame
  teleport: null, // (x, z, heading) => void, set by Bike.jsx; for the console
}

export function startRide() {
  resetTouchInput()
  game.phase = 'riding'
  game.respawn = true
  game.message = 'Free ride: explore the South Zone'
  game.messageT = 3.5
}

export function cycleView() {
  game.view = CAMERA_VIEWS[(CAMERA_VIEWS.indexOf(game.view) + 1) % CAMERA_VIEWS.length]
  try {
    localStorage.setItem(VIEW_KEY, game.view)
  } catch (e) {}
}

export const keys = new Set()
if (typeof window !== 'undefined') {
  window.addEventListener('keydown', (e) => {
    keys.add(e.code)
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault()
  })
  window.addEventListener('keyup', (e) => keys.delete(e.code))
  const releaseInput = () => { keys.clear(); resetTouchInput() }
  window.addEventListener('blur', releaseInput)
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) releaseInput()
  })
}

if (typeof window !== 'undefined') window.__game = game // handy for debugging in the console
