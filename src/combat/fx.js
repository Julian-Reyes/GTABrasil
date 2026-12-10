import * as THREE from 'three'
import { solidTopAt } from '../world/collide.js'

// What gunfire looks like (drawn by CombatFX.jsx, which mounts `fx.group` and
// calls fx.update() every frame): the muzzle flash (a burning star along the
// barrel, a disc facing out of it, and a flash of light on everything round),
// tracers streaking from the muzzle to where the bullet went, brass casings
// thrown out of the ejection port, bouncing and lying where they land, and at
// the far end: dust and chips off walls and the ground, sparks off metal, a
// splash on the water, a burst of blood off people; bullet holes left in walls
// and the ground, and blood spreading under the dead. Cosmetic: all per frame,
// pooled, nothing allocated while shooting.

const TRACER_MAX = 48
const FLASH_MAX = 4
const PARTICLE_MAX = 700
const HOLE_MAX = 320
const POOL_MAX = 32
const CASING_MAX = 80

const TRACER = { speed: 420, length: 7, width: 0.022, chance: 1 }
const CASING = { life: 14, gravity: 9.8, bounce: 0.35, friction: 0.55 }
const HOLE = { life: 120, fade: 10 }
const BLOOD = { grow: 7, size: 1.45, life: 150 }

const rnd = Math.random
const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3()
const q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), e1 = new THREE.Euler()
const m4 = new THREE.Matrix4()
const Z = new THREE.Vector3(0, 0, 1), Y = new THREE.Vector3(0, 1, 0)
const HIDDEN = new THREE.Matrix4().makeScale(0, 0, 0)

function canvasTexture(size, draw) {
  if (typeof document === 'undefined') return null
  const c = document.createElement('canvas')
  c.width = c.height = size
  draw(c.getContext('2d'), size)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

/** The flash's star: a hot core and spikes. */
const flashTexture = () => canvasTexture(128, (g, n) => {
  const c = n / 2
  const glow = g.createRadialGradient(c, c, 0, c, c, c)
  glow.addColorStop(0, 'rgba(255,255,240,1)')
  glow.addColorStop(0.18, 'rgba(255,220,140,0.95)')
  glow.addColorStop(0.45, 'rgba(255,140,40,0.35)')
  glow.addColorStop(1, 'rgba(255,90,0,0)')
  g.fillStyle = glow
  g.fillRect(0, 0, n, n)
  g.globalCompositeOperation = 'lighter'
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2 + rnd() * 0.4
    const len = c * (0.55 + rnd() * 0.45)
    g.save()
    g.translate(c, c)
    g.rotate(a)
    const sp = g.createLinearGradient(0, 0, len, 0)
    sp.addColorStop(0, 'rgba(255,240,200,0.9)')
    sp.addColorStop(1, 'rgba(255,120,20,0)')
    g.fillStyle = sp
    g.beginPath()
    g.moveTo(0, -n * 0.035)
    g.lineTo(len, 0)
    g.lineTo(0, n * 0.035)
    g.fill()
    g.restore()
  }
})

/** Along the barrel: a flame tapering out of the muzzle (u along it, from the left edge). */
const flameTexture = () => canvasTexture(128, (g, n) => {
  const img = g.createImageData(n, n)
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const u = x / n, w = Math.abs(y / n - 0.5) * 2
    const width = 0.85 * (1 - u) ** 0.7 * (0.75 + 0.25 * Math.sin(u * 20 + y * 0.1))
    const a = Math.max(0, 1 - w / Math.max(0.01, width)) * (1 - u) ** 1.2
    const i = (y * n + x) * 4
    img.data[i] = 255
    img.data[i + 1] = 200 - 110 * u
    img.data[i + 2] = 110 - 100 * u
    img.data[i + 3] = 255 * Math.min(1, a * 1.6)
  }
  g.putImageData(img, 0, 0)
})

/** A bullet hole: a dark hole in a ring of chipped, paler surface. */
const holeTexture = () => canvasTexture(64, (g, n) => {
  const c = n / 2
  const chip = g.createRadialGradient(c, c, 0, c, c, c)
  chip.addColorStop(0, 'rgba(20,18,16,1)')
  chip.addColorStop(0.22, 'rgba(30,27,24,1)')
  chip.addColorStop(0.32, 'rgba(120,112,100,0.85)')
  chip.addColorStop(0.62, 'rgba(160,150,135,0.35)')
  chip.addColorStop(1, 'rgba(160,150,135,0)')
  g.fillStyle = chip
  g.beginPath()
  for (let i = 0; i <= 16; i++) {
    const a = (i / 16) * Math.PI * 2, r = c * (0.75 + rnd() * 0.25)
    g.lineTo(c + Math.cos(a) * r, c + Math.sin(a) * r)
  }
  g.fill()
})

/** Blood on the ground: an uneven dark pool. */
const poolTexture = () => canvasTexture(128, (g, n) => {
  const c = n / 2
  g.fillStyle = 'rgba(70,4,6,0.92)'
  for (let k = 0; k < 9; k++) {
    const a = rnd() * Math.PI * 2, d = k === 0 ? 0 : c * (0.15 + rnd() * 0.35), r = c * (k === 0 ? 0.55 : 0.18 + rnd() * 0.25)
    g.beginPath()
    g.arc(c + Math.cos(a) * d, c + Math.sin(a) * d, r, 0, Math.PI * 2)
    g.fill()
  }
  const sheen = g.createRadialGradient(c * 0.85, c * 0.8, 0, c, c, c * 0.6)
  sheen.addColorStop(0, 'rgba(140,20,20,0.35)')
  sheen.addColorStop(1, 'rgba(140,20,20,0)')
  g.globalCompositeOperation = 'source-atop'
  g.fillStyle = sheen
  g.fillRect(0, 0, n, n)
})

const PARTICLE_VERT = /* glsl */ `
  attribute vec3 aColor;
  attribute vec2 aSizeAlpha;
  uniform float uScale;
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    vColor = aColor;
    vAlpha = aSizeAlpha.y;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = max(1.0, aSizeAlpha.x * uScale / max(0.05, -mv.z));
  }
`
const PARTICLE_FRAG = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;
  uniform float uSoft;
  void main() {
    vec2 p = gl_PointCoord * 2.0 - 1.0;
    float d = dot(p, p);
    if (d > 1.0) discard;
    float a = vAlpha * mix(1.0, 1.0 - d, uSoft);
    gl_FragColor = vec4(vColor, a);
  }
`

/** A pool of point particles: sparks (added, glowing) or dust and blood (blended). */
class Particles {
  constructor(max, additive) {
    this.max = max
    this.n = 0
    this.pos = new Float32Array(max * 3)
    this.col = new Float32Array(max * 3)
    this.sa = new Float32Array(max * 2)
    this.vel = new Float32Array(max * 3)
    this.life = new Float32Array(max)
    this.age = new Float32Array(max)
    this.size0 = new Float32Array(max)
    this.grow = new Float32Array(max)
    this.alpha0 = new Float32Array(max)
    this.grav = new Float32Array(max)
    this.drag = new Float32Array(max)
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage))
    g.setAttribute('aColor', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage))
    g.setAttribute('aSizeAlpha', new THREE.BufferAttribute(this.sa, 2).setUsage(THREE.DynamicDrawUsage))
    this.uniforms = { uScale: { value: 600 }, uSoft: { value: additive ? 0.6 : 0.85 } }
    this.points = new THREE.Points(g, new THREE.ShaderMaterial({
      vertexShader: PARTICLE_VERT, fragmentShader: PARTICLE_FRAG, uniforms: this.uniforms,
      transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      toneMapped: false,
    }))
    this.points.frustumCulled = false
    this.points.renderOrder = 5
  }

  /** One particle. Colour r, g, b (above 1 glows, added), size and growth in metres, life in seconds. */
  add(x, y, z, vx, vy, vz, r, g, b, size, grow, alpha, life, grav, drag) {
    let i = this.n
    if (i >= this.max) {
      // full: take the oldest-looking one
      i = Math.floor(rnd() * this.max)
    } else this.n++
    this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z
    this.vel[i * 3] = vx; this.vel[i * 3 + 1] = vy; this.vel[i * 3 + 2] = vz
    this.col[i * 3] = r; this.col[i * 3 + 1] = g; this.col[i * 3 + 2] = b
    this.size0[i] = size; this.grow[i] = grow; this.alpha0[i] = alpha
    this.life[i] = life; this.age[i] = 0; this.grav[i] = grav; this.drag[i] = drag
  }

  update(dt) {
    let i = 0
    while (i < this.n) {
      this.age[i] += dt
      if (this.age[i] >= this.life[i]) {
        // swap the last one in
        const j = --this.n
        if (j !== i) {
          for (const [arr, k] of [[this.pos, 3], [this.vel, 3], [this.col, 3]]) for (let c = 0; c < k; c++) arr[i * k + c] = arr[j * k + c]
          this.size0[i] = this.size0[j]; this.grow[i] = this.grow[j]; this.alpha0[i] = this.alpha0[j]
          this.life[i] = this.life[j]; this.age[i] = this.age[j]; this.grav[i] = this.grav[j]; this.drag[i] = this.drag[j]
        }
        continue
      }
      const k = Math.max(0, 1 - this.drag[i] * dt)
      this.vel[i * 3] *= k; this.vel[i * 3 + 2] *= k
      this.vel[i * 3 + 1] = this.vel[i * 3 + 1] * k - this.grav[i] * dt
      this.pos[i * 3] += this.vel[i * 3] * dt
      this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt
      this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt
      const u = this.age[i] / this.life[i]
      this.sa[i * 2] = this.size0[i] + this.grow[i] * this.age[i]
      this.sa[i * 2 + 1] = this.alpha0[i] * (1 - u) * (1 - u)
      i++
    }
    const g = this.points.geometry
    g.setDrawRange(0, this.n)
    for (const name of ['position', 'aColor', 'aSizeAlpha']) g.attributes[name].needsUpdate = true
  }
}

/** A ring of instanced quads laid on surfaces (bullet holes, blood pools), the oldest replaced first. */
class Decals {
  constructor(max, texture, { opacity = 1, offset = -4, order = 3 } = {}) {
    this.max = max
    this.next = 0
    this.items = []
    const geo = new THREE.PlaneGeometry(1, 1)
    this.material = new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false, opacity, polygonOffset: true, polygonOffsetFactor: offset, polygonOffsetUnits: offset, fog: true })
    this.mesh = new THREE.InstancedMesh(geo, this.material, max)
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = order
    this.mesh.count = 0
  }

  /** Lay one at (x, y, z) facing the normal, `size` across, turned `spin` about the normal. Returns its index. */
  add(x, y, z, nx, ny, nz, size, spin, extra = {}) {
    const i = this.next
    this.next = (this.next + 1) % this.max
    this.mesh.count = Math.max(this.mesh.count, i + 1)
    const it = this.items[i] || (this.items[i] = { x: 0, y: 0, z: 0, q: new THREE.Quaternion(), size: 0, age: 0 })
    it.x = x + nx * 0.012; it.y = y + ny * 0.012; it.z = z + nz * 0.012
    v1.set(nx, ny, nz).normalize()
    it.q.setFromUnitVectors(Z, v1).multiply(q2.setFromAxisAngle(Z, spin))
    it.size = size
    it.age = 0
    Object.assign(it, extra)
    this.write(i, size)
    return i
  }

  write(i, size) {
    const it = this.items[i]
    m4.compose(v2.set(it.x, it.y, it.z), it.q, v3.set(size, size, size))
    this.mesh.setMatrixAt(i, m4)
    this.mesh.instanceMatrix.needsUpdate = true
  }
}

class Effects {
  constructor() {
    this.group = new THREE.Group()
    this.ready = false
  }

  /** Build the meshes (in the browser, once). */
  init() {
    if (this.ready) return
    this.ready = true
    // tracers: thin glowing rods, streaking down the bullet's path
    const rod = new THREE.BoxGeometry(1, 1, 1).translate(0, 0, 0.5)
    this.tracerMesh = new THREE.InstancedMesh(rod, new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 2.4, 1.2), transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }), TRACER_MAX)
    this.tracerMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    this.tracerMesh.frustumCulled = false
    this.tracerMesh.renderOrder = 6
    this.tracers = Array.from({ length: TRACER_MAX }, () => ({ live: false, from: new THREE.Vector3(), dir: new THREE.Vector3(), dist: 0, t: 0 }))
    for (let i = 0; i < TRACER_MAX; i++) this.tracerMesh.setMatrixAt(i, HIDDEN)
    this.group.add(this.tracerMesh)

    // muzzle flashes: three crossed flames along the barrel and a star facing out of it
    const flameMat = new THREE.MeshBasicMaterial({ map: flameTexture(), color: new THREE.Color(2.6, 2.0, 1.4), transparent: true, forceSinglePass: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false })
    const starMat = new THREE.MeshBasicMaterial({ map: flashTexture(), color: new THREE.Color(3, 2.4, 1.6), transparent: true, forceSinglePass: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false })
    this.flashes = []
    for (let i = 0; i < FLASH_MAX; i++) {
      const f = new THREE.Group()
      for (let k = 0; k < 3; k++) {
        const quad = new THREE.Mesh(new THREE.PlaneGeometry(1, 0.5).translate(0.5, 0, 0).rotateY(-Math.PI / 2), flameMat)
        quad.rotation.z = (k / 3) * Math.PI
        f.add(quad)
      }
      const star = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), starMat)
      f.add(star)
      f.userData = { star, life: 0, age: 1 }
      f.visible = false
      f.renderOrder = 6
      this.flashes.push(f)
      this.group.add(f)
    }
    this.flashNext = 0
    this.lightVel = new THREE.Vector3()
    // the flash of light (always there, so turning it on and off recompiles nothing)
    this.light = new THREE.PointLight('#ffb35a', 0, 9, 1.6)
    this.lightT = 0
    this.group.add(this.light)

    this.sparks = new Particles(PARTICLE_MAX / 2, true)
    this.dust = new Particles(PARTICLE_MAX / 2, false)
    this.group.add(this.sparks.points, this.dust.points)

    this.holes = new Decals(HOLE_MAX, holeTexture(), { opacity: 0.95 })
    this.pools = new Decals(POOL_MAX, poolTexture(), { opacity: 0.95, offset: -2, order: 2 })
    this.group.add(this.holes.mesh, this.pools.mesh)

    // brass
    const shell = new THREE.CylinderGeometry(0.0055, 0.0055, 0.022, 6).rotateX(Math.PI / 2)
    this.casingMesh = new THREE.InstancedMesh(shell, new THREE.MeshStandardMaterial({ color: 0xc89b3c, metalness: 0.85, roughness: 0.3, flatShading: true }), CASING_MAX)
    this.casingMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    this.casingMesh.frustumCulled = false
    this.casings = Array.from({ length: CASING_MAX }, () => ({ live: false, p: new THREE.Vector3(), v: new THREE.Vector3(), q: new THREE.Quaternion(), spin: new THREE.Vector3(), age: 0, rest: false, scale: 1 }))
    for (let i = 0; i < CASING_MAX; i++) this.casingMesh.setMatrixAt(i, HIDDEN)
    this.casingNext = 0
    this.group.add(this.casingMesh)
    /** Called with (x, y, z) when a casing first hits the ground (the tinkle). */
    this.onCasing = null
  }

  /**
   * A shot leaves the muzzle at `m` along the unit `d`; `scale` the flash's size (the rifle's is biggest).
   * `eject` / `right`: the ejection port and the gun's right, for the casing. `vel` (optional): the shooter's
   * velocity, which the flash, the smoke and the brass carry on with (a shot from a moving bike).
   */
  muzzle(m, d, scale, eject, right, vel = null) {
    if (!this.ready) return
    const f = this.flashes[this.flashNext]
    this.flashNext = (this.flashNext + 1) % FLASH_MAX
    f.visible = true
    f.position.copy(m)
    f.quaternion.setFromUnitVectors(Z, v1.copy(d).normalize())
    f.rotateZ(rnd() * Math.PI)
    const s = scale * (0.8 + rnd() * 0.45)
    f.scale.set(s * 0.55, s * 0.55, s * (0.9 + rnd() * 0.5))
    f.userData.star.scale.setScalar(0.75 + rnd() * 0.3)
    f.userData.age = 0
    f.userData.life = 0.035 + rnd() * 0.02
    f.userData.vel = (f.userData.vel || new THREE.Vector3()).set(vel ? vel.x : 0, vel ? vel.y : 0, vel ? vel.z : 0)
    this.light.position.copy(m).addScaledVector(d, 0.3)
    this.lightVel.set(vel ? vel.x : 0, vel ? vel.y : 0, vel ? vel.z : 0)
    this.light.intensity = 9 * scale
    this.lightT = 0.05
    // a whiff of smoke out of the muzzle
    const vx = vel ? vel.x * 0.85 : 0, vy = vel ? vel.y * 0.85 : 0, vz = vel ? vel.z * 0.85 : 0
    for (let k = 0; k < 2; k++) this.dust.add(m.x, m.y, m.z, vx + d.x * 1.2 + (rnd() - 0.5) * 0.3, vy + d.y * 1.2 + 0.3, vz + d.z * 1.2 + (rnd() - 0.5) * 0.3, 0.75, 0.74, 0.72, 0.06, 0.5, 0.18, 0.7 + rnd() * 0.5, -0.4, 2.2)
    if (eject) this.casing(eject, right, vel)
  }

  casing(at, right, vel = null) {
    const c = this.casings[this.casingNext]
    this.casingNext = (this.casingNext + 1) % CASING_MAX
    c.live = true
    c.rest = false
    c.age = 0
    c.p.copy(at)
    c.v.copy(right).multiplyScalar(2.2 + rnd() * 1.4)
    c.v.y += 1.8 + rnd() * 1.2
    c.v.x += (rnd() - 0.5) * 0.6
    c.v.z += (rnd() - 0.5) * 0.6
    if (vel) c.v.add(vel)
    c.q.random()
    c.spin.set((rnd() - 0.5) * 40, (rnd() - 0.5) * 40, (rnd() - 0.5) * 40)
  }

  /** A tracer from `a` to `b`. */
  tracer(a, b) {
    if (!this.ready || rnd() > TRACER.chance) return
    const t = this.tracers.find((x) => !x.live)
    if (!t) return
    t.live = true
    t.from.copy(a)
    t.dir.subVectors(b, a)
    t.dist = t.dir.length()
    if (t.dist < 0.5) { t.live = false; return }
    t.dir.divideScalar(t.dist)
    t.t = -rnd() * 0.004
  }

  /** Where a bullet ended: `hit` as castShot fills it; `d` the bullet's direction. */
  impact(hit, d) {
    if (!this.ready || hit.kind === 'none') return
    const { x, y, z, nx, ny, nz } = hit
    // a bounce direction off the surface, for the debris
    const dot = d.x * nx + d.y * ny + d.z * nz
    const rx = d.x - 2 * dot * nx, ry = d.y - 2 * dot * ny, rz = d.z - 2 * dot * nz
    const spray = (n, speed, cone) => {
      const k = rnd() * speed
      return [(nx * 0.7 + rx * 0.3 + (rnd() - 0.5) * cone) * k, (ny * 0.7 + ry * 0.3 + (rnd() - 0.5) * cone) * k + 0.6, (nz * 0.7 + rz * 0.3 + (rnd() - 0.5) * cone) * k]
    }
    if (hit.surface === 'flesh') {
      for (let k = 0; k < 14; k++) {
        const [vx, vy, vz] = spray(0, 2.8, 1.6)
        this.dust.add(x, y, z, vx - d.x * 1.5 * rnd(), vy, vz - d.z * 1.5 * rnd(), 0.42, 0.02, 0.03, 0.035 + rnd() * 0.04, 0.12, 0.95, 0.35 + rnd() * 0.3, 7, 1.5)
      }
      for (let k = 0; k < 6; k++) this.dust.add(x + d.x * 0.3, y, z + d.z * 0.3, d.x * 2 * rnd(), rnd() * 0.8, d.z * 2 * rnd(), 0.35, 0.02, 0.02, 0.05, 0.35, 0.6, 0.5, 2, 3)
      return
    }
    if (hit.surface === 'water') {
      for (let k = 0; k < 16; k++) {
        const a = rnd() * Math.PI * 2, s = rnd() * 0.9
        this.dust.add(x, y, z, Math.cos(a) * s, 2.5 + rnd() * 2.5, Math.sin(a) * s, 0.92, 0.95, 0.97, 0.04 + rnd() * 0.04, 0.05, 0.85, 0.45 + rnd() * 0.3, 9.8, 0.5)
      }
      return
    }
    const metal = hit.surface === 'metal'
    // sparks: always off metal, sometimes off concrete
    const nSparks = metal ? 9 : rnd() < 0.45 ? 3 : 0
    for (let k = 0; k < nSparks; k++) {
      const [vx, vy, vz] = spray(0, metal ? 7 : 5, 1.2)
      this.sparks.add(x, y, z, vx, vy, vz, 3.5, 2.4, 1.1, 0.018, 0, 1, 0.12 + rnd() * 0.22, 9.8, 0.6)
    }
    if (metal) return
    // dust and chips: pale off walls and paving, earthier off the ground
    const ground = hit.surface === 'ground'
    const [cr, cg, cb] = ground ? [0.55, 0.47, 0.36] : [0.72, 0.69, 0.64]
    for (let k = 0; k < 7; k++) {
      const [vx, vy, vz] = spray(0, 2.2, 1)
      this.dust.add(x, y, z, vx, vy, vz, cr, cg, cb, 0.05 + rnd() * 0.05, 0.6 + rnd() * 0.4, 0.55, 0.5 + rnd() * 0.6, 0.6, 2.5)
    }
    for (let k = 0; k < 5; k++) {
      const [vx, vy, vz] = spray(0, 4, 1.4)
      this.dust.add(x, y, z, vx, vy, vz, cr * 0.6, cg * 0.6, cb * 0.6, 0.018, 0, 1, 0.5 + rnd() * 0.4, 9.8, 0.3)
    }
    this.holes.add(x, y, z, nx, ny, nz, 0.075 + rnd() * 0.04, rnd() * Math.PI * 2)
  }

  /** A puff of smoke rising from a damaged engine (`dark` 0 grey steam .. 1 black, a dying one), carried by (vx, vz). */
  smoke(x, y, z, dark, vx = 0, vz = 0) {
    if (!this.ready) return
    const c = 0.62 - dark * 0.5
    this.dust.add(x + (rnd() - 0.5) * 0.4, y, z + (rnd() - 0.5) * 0.4, vx * 0.5 + (rnd() - 0.5) * 0.4, 0.9 + rnd() * 0.6, vz * 0.5 + (rnd() - 0.5) * 0.4,
      c, c * 0.98, c * 0.96, 0.25 + rnd() * 0.15, 1.6, 0.35 + dark * 0.25, 1.4 + rnd() * 0.8, -0.6, 1.2)
  }

  /** Blood spreading on the ground under someone shot dead, starting after `delay` seconds (once they're down). */
  bloodPool(x, y, z, delay = 0) {
    if (!this.ready) return
    this.pools.add(x, y + 0.01, z, 0, 1, 0, 0.001, rnd() * Math.PI * 2, { delay, full: BLOOD.size * (0.8 + rnd() * 0.4) })
  }

  update(dt, camera, viewHeight) {
    if (!this.ready) return
    // tracers
    let any = false
    for (let i = 0; i < TRACER_MAX; i++) {
      const t = this.tracers[i]
      if (!t.live) continue
      t.t += dt
      const run = t.t * TRACER.speed, head = Math.min(t.dist, run), tail = Math.max(0, run - TRACER.length)
      if (tail >= t.dist || head <= 0) {
        if (tail >= t.dist) t.live = false
        this.tracerMesh.setMatrixAt(i, HIDDEN)
        any = true
        continue
      }
      // thicker the further it is, so it reads at a distance
      const mid = (head + tail) / 2
      v1.copy(t.from).addScaledVector(t.dir, mid).sub(camera.position)
      const w = TRACER.width * Math.max(1, v1.length() / 12)
      q1.setFromUnitVectors(Z, t.dir)
      m4.compose(v2.copy(t.from).addScaledVector(t.dir, tail), q1, v3.set(w, w, head - tail))
      this.tracerMesh.setMatrixAt(i, m4)
      any = true
    }
    if (any) this.tracerMesh.instanceMatrix.needsUpdate = true

    for (const f of this.flashes) {
      if (!f.visible) continue
      if (f.userData.vel) f.position.addScaledVector(f.userData.vel, dt)
      f.userData.age += dt
      if (f.userData.age > f.userData.life) f.visible = false
    }
    this.lightT -= dt
    if (this.lightT > 0) this.light.position.addScaledVector(this.lightVel, dt)
    this.light.intensity = this.lightT > 0 ? this.light.intensity * Math.max(0, 1 - dt * 30) : 0

    const scale = viewHeight / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2)) * (camera.zoom || 1)
    this.sparks.uniforms.uScale.value = this.dust.uniforms.uScale.value = scale
    this.sparks.update(dt)
    this.dust.update(dt)

    // casings: tumbling, bouncing, then lying still
    let moved = false
    for (let i = 0; i < CASING_MAX; i++) {
      const c = this.casings[i]
      if (!c.live) continue
      c.age += dt
      if (c.age > CASING.life) {
        c.live = false
        this.casingMesh.setMatrixAt(i, HIDDEN)
        moved = true
        continue
      }
      if (!c.rest) {
        c.v.y -= CASING.gravity * dt
        const nx = c.p.x + c.v.x * dt, ny = c.p.y + c.v.y * dt, nz = c.p.z + c.v.z * dt
        const floor = solidTopAt(nx, nz, c.p.y + 0.05)
        if (floor > c.p.y + 0.05) {
          // into a wall: back off it
          c.v.x *= -0.4; c.v.z *= -0.4
        } else if (ny <= floor + 0.006) {
          c.p.set(nx, floor + 0.006, nz)
          if (c.v.y < -0.6 && this.onCasing && c.age < 2) this.onCasing(c.p.x, c.p.y, c.p.z, -c.v.y)
          c.v.y = -c.v.y * CASING.bounce
          c.v.x *= CASING.friction; c.v.z *= CASING.friction
          c.spin.multiplyScalar(0.5)
          if (Math.abs(c.v.y) < 0.4) {
            // settled: on its side
            c.rest = true
            c.q.setFromAxisAngle(Y, rnd() * Math.PI * 2)
          }
        } else c.p.set(nx, ny, nz)
        if (!c.rest) {
          q1.setFromEuler(e1.set(c.spin.x * dt, c.spin.y * dt, c.spin.z * dt))
          c.q.multiply(q1)
        }
        m4.compose(c.p, c.q, v3.set(1, 1, 1))
        this.casingMesh.setMatrixAt(i, m4)
        moved = true
      }
    }
    if (moved) this.casingMesh.instanceMatrix.needsUpdate = true

    // bullet holes fade away after a while; blood pools spread, then fade
    for (let i = 0; i < this.holes.mesh.count; i++) {
      const it = this.holes.items[i]
      if (!it || it.age > HOLE.life + HOLE.fade) continue
      it.age += dt
      if (it.age > HOLE.life) this.holes.write(i, it.size * Math.max(0, 1 - (it.age - HOLE.life) / HOLE.fade))
    }
    for (let i = 0; i < this.pools.mesh.count; i++) {
      const it = this.pools.items[i]
      if (!it || it.age > BLOOD.life) continue
      it.age += dt
      const k = Math.max(0, it.age - it.delay) / BLOOD.grow
      const grown = it.full * Math.sqrt(Math.min(1, k)) * (it.age > BLOOD.life - 5 ? Math.max(0, (BLOOD.life - it.age) / 5) : 1)
      this.pools.write(i, Math.max(0.001, grown))
    }
  }
}

export const fx = new Effects()
