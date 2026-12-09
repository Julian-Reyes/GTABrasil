import { game } from '../game.js'

// The mouse while riding: a click on the game captures it (pointer lock), and
// from then on it looks around on foot (src/combat/, the orbit camera), the
// right button aims, the left fires and the wheel changes weapon. Esc (which
// the browser uses to let the mouse go) pauses, as Esc does anyway. Menus let
// it go. Movement and the wheel are summed between frames and taken by the
// frame (take()); the buttons are held states.

export const MOUSE = {
  sensitivity: 0.0022, // radians per pixel
  aimSensitivity: 0.0012, // aimed in close over the shoulder
  /** Scroll (px) for one step through the weapons: a mouse notch is ~100, a trackpad sends many small deltas. */
  scrollStep: 90,
  /** A pause this long (s) in the scrolling ends a gesture; each gesture steps once at most. */
  scrollPause: 0.12,
}

export const mouse = {
  locked: false,
  dx: 0,
  dy: 0,
  wheel: 0,
  left: false,
  right: false,
  /** The weapon wheel (WeaponWheel.jsx) takes the movement while it's open. */
  wheelOpen: false,
  wx: 0,
  wy: 0,
}

/** Movement since the last call: { dx, dy, wheel } (and zeroed). */
const taken = { dx: 0, dy: 0, wheel: 0 }
export function take() {
  taken.dx = mouse.dx
  taken.dy = mouse.dy
  taken.wheel = mouse.wheel
  mouse.dx = mouse.dy = mouse.wheel = 0
  return taken
}

let canvas = null
let releasing = false

/** Let the mouse go (a menu opened). */
export function releaseMouse() {
  mouse.left = mouse.right = false
  if (typeof document !== 'undefined' && document.pointerLockElement) {
    releasing = true
    document.exitPointerLock()
  }
}

/** Capture the mouse on `element` (the game's canvas) when the game is clicked while riding. */
export function attachMouse(element) {
  canvas = element
  const touchOnly = () => window.matchMedia('(any-pointer: coarse)').matches && !window.matchMedia('(any-pointer: fine)').matches
  // mousedown, not pointerdown: a second button pressed while one is held (fire while aiming) fires no pointerdown
  const onDown = (e) => {
    if (game.phase !== 'riding' || e.sourceCapabilities?.firesTouchEvents) return
    if (!mouse.locked) {
      // a click on the game itself (not the HUD's buttons) takes the mouse; it doesn't fire
      if (e.target === canvas || e.target.closest?.('.hud') && !e.target.closest('button, a, input, .phone, .menu')) {
        if (!touchOnly()) canvas.requestPointerLock?.()?.catch?.(() => {})
      }
      return
    }
    if (e.defaultPrevented) return // taken by the weapon wheel (a click there picks a slot, it doesn't fire)
    if (e.button === 0) mouse.left = true
    if (e.button === 2) mouse.right = true
  }
  const onUp = (e) => {
    if (e.button === 0) mouse.left = false
    if (e.button === 2) mouse.right = false
  }
  const onMove = (e) => {
    if (!mouse.locked) return
    // a stray huge jump (some browsers, on lock) is dropped
    if (Math.abs(e.movementX) > 400 || Math.abs(e.movementY) > 400) return
    if (mouse.wheelOpen) {
      mouse.wx += e.movementX
      mouse.wy += e.movementY
    } else {
      mouse.dx += e.movementX
      mouse.dy += e.movementY
    }
  }
  // one weapon per gesture: a trackpad flick and its momentum are one stream of events with no pause in it, so
  // after a step nothing more counts until the scrolling has stopped for a moment (a mouse's notches have gaps)
  let scrolled = 0, lastEvent = 0, ready = true
  const onWheel = (e) => {
    if (!mouse.locked || mouse.wheelOpen) return
    const now = performance.now() / 1000
    if (now - lastEvent > MOUSE.scrollPause) { scrolled = 0; ready = true }
    lastEvent = now
    if (!ready) return
    scrolled += e.deltaMode === 1 ? e.deltaY * 33 : e.deltaMode === 2 ? e.deltaY * 400 : e.deltaY
    if (Math.abs(scrolled) >= MOUSE.scrollStep) {
      mouse.wheel += Math.sign(scrolled)
      scrolled = 0
      ready = false
    }
  }
  const onLock = () => {
    mouse.locked = document.pointerLockElement === canvas
    if (!mouse.locked) {
      mouse.left = mouse.right = false
      // let go by the browser (Esc) rather than by us: pause, as Esc does
      if (!releasing && game.phase === 'riding') game.pauseRequest = true
      releasing = false
    }
  }
  const noMenu = (e) => { if (mouse.locked || e.target === canvas) e.preventDefault() }
  window.addEventListener('mousedown', onDown)
  window.addEventListener('mouseup', onUp)
  window.addEventListener('mousemove', onMove)
  window.addEventListener('wheel', onWheel, { passive: true })
  window.addEventListener('contextmenu', noMenu)
  document.addEventListener('pointerlockchange', onLock)
  return () => {
    window.removeEventListener('mousedown', onDown)
    window.removeEventListener('mouseup', onUp)
    window.removeEventListener('mousemove', onMove)
    window.removeEventListener('wheel', onWheel)
    window.removeEventListener('contextmenu', noMenu)
    document.removeEventListener('pointerlockchange', onLock)
  }
}
