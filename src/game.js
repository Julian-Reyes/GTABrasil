import * as THREE from 'three'
import { spawnPoint } from './world/coast.js'
import { resetTouchInput } from './input.js'
import { CAMERA_VIEWS } from './bike/chaseCamera.js'
import { createShift, summarizeShift } from './delivery/delivery.js'
import { loadProgress, saveProgress, syncProgress } from './delivery/progress.js'
import { awardResult } from './delivery/levels.js'

// Spawn: in the ocean-side lanes of Vieira Souto in Ipanema, riding east along
// the beach toward Arpoador.
export const SPAWN = spawnPoint()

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
  phase: 'title', // title | select (choosing a bike) | riding
  bike: 'cg', // the bike being ridden (bikes.js)
  selectBike: 'cg', // the bike shown on the selection screen
  pendingMode: 'free', // what the selection screen starts: free | shift
  mode: 'free', // free | shift
  shift: null,
  summary: null,
  progress: loadProgress(),
  savedShift: { earnings: 0, deliveries: 0, failed: 0 },
  lastShiftEventId: 0,
  rewards: [], // banners for the HUD: { kind: 'achievement' | 'level' | 'unlock', title, text, xp, at }
  rewardId: 0,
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
  travel: null, // { x, z, heading, name }: put the rider (on the bike) there on the next frame (the Go to panel)
  onFoot: false, // off the bike, walking (Bike.jsx)
  footToggle: false, // set (F, or the touch button) to get off or back on next frame
  nearBike: false, // on foot and close enough to get back on
  bikePos: { x: SPAWN.x, z: SPAWN.z }, // where the bike is (left standing, while on foot)
  teleport: null, // (x, z, heading) => void, set by Bike.jsx; for the console
}

/** Start shift / Free ride: choose a bike first. The CG is shown first. */
export function chooseBike(mode) {
  if (mode === 'free' && game.shift) return false
  resetTouchInput()
  game.pendingMode = mode
  game.selectBike = 'cg'
  game.summary = null
  game.phase = 'select'
  return true
}

/** Ride the bike on the selection screen, if it's unlocked: start the shift or the free ride. */
export function rideSelected() {
  if (!game.progress.unlocked.bikes.includes(game.selectBike)) return false
  game.bike = game.selectBike
  return game.pendingMode === 'shift' ? (startShift(), true) : startRide()
}

export function startRide() {
  if (game.shift) return false
  resetTouchInput()
  game.mode = 'free'
  game.phase = 'riding'
  game.respawn = true
  game.message = 'Free ride: explore the South Zone'
  game.messageT = 3.5
  return true
}

/** Ride to a place from the pause screen's Go to panel (not during a shift): a free ride, starting there. */
export function travelTo(spot) {
  if (game.shift) return false
  if (game.phase !== 'riding' || game.mode !== 'free') startRide()
  game.travel = spot
  game.phase = 'riding'
  game.message = spot.name
  game.messageT = 2.5
  return true
}

export function startShift() {
  resetTouchInput()
  const params = typeof window === 'undefined' ? null : new URLSearchParams(window.location.search)
  const seed = params?.has('seed') ? Number(params.get('seed')) >>> 0 : Date.now() >>> 0
  game.mode = 'shift'
  game.shift = createShift(seed, game.progress.ratings)
  game.messageT = 0
  game.summary = null
  game.lastShiftEventId = 0
  game.savedShift = { earnings: 0, deliveries: 0, failed: 0 }
  game.phase = 'riding'
  game.respawn = true
}

export function resumeShift() {
  if (!game.shift) return false
  game.mode = 'shift'
  game.phase = 'riding'
  return true
}

export function endShift() {
  if (!game.shift) return false
  syncProgress(game.progress, game.shift, game.savedShift)
  game.progress.shifts++
  saveProgress(game.progress)
  game.summary = { ...summarizeShift(game.shift), xp: game.shift.xp || 0 }
  game.shift = null
  game.mode = 'free'
  game.phase = 'title'
  return true
}

export function saveShiftResult() {
  if (!game.shift) return
  syncProgress(game.progress, game.shift, game.savedShift)
  // a finished order counts toward the courier's level, once
  const result = game.shift.result
  if (result && !result.award) {
    const award = result.award = awardResult(game.progress, result, game.shift)
    game.shift.xp = (game.shift.xp || 0) + award.xp + award.bonus
    for (const a of award.achievements) reward('achievement', a.title, a.text, a.xp)
    if (award.level > award.levelBefore) reward('level', `Level ${award.level}`, 'Level up!', 0)
    if (award.unlocks.includes('sport')) reward('unlock', 'Sport bike unlocked', 'A faster bike, yours from level 5', 0)
  }
  saveProgress(game.progress)
}

function reward(kind, title, text, xp) {
  game.rewards.push({ id: ++game.rewardId, kind, title, text, xp, at: performance.now() })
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
