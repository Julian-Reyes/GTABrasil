import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { SUN_DIR, SUN_COLOR } from './env.js'
import { addSolid, resetSolids, groundAt } from './collide.js'
import { makeInstanced } from './instancing.js'
import { planCity, planDetails, BUILD_HALF, districtAt } from './buildings.js'
import { buildingMeshes } from './buildingMeshes.js'
import { planStreetProps } from './streetProps.js'
import StreetProps, { StreamedProps } from './StreetProps.jsx'
import { planStreets, CELL } from './streets.js'
import { planCoast } from './coast.js'
import { planSpots } from '../delivery/spots.js'
import { setDeliveryWorld } from '../delivery/deliveryWorld.js'
import { buildTrafficNet } from '../traffic/trafficNet.js'
import { Traffic } from '../traffic/traffic.js'
import { setTraffic } from '../traffic/trafficWorld.js'
import { buildFavelaWorld } from './favelas/favelaWorld.js'
import { favelaMeshes, planGuardWalls } from './favelas/favelaMeshes.js'
import { coastMeshes, coastStreamed } from './coastMeshes.js'
import { planParks } from './parks.js'
import { parkMeshes } from './parkMeshes.js'
import TreeField from './trees/TreeField.jsx'
import {
  heightAt, coastZ, lagoaShoreDist, fbm, mulberry32, FAVELAS,
  CITY, cityCols, cityTop, cityFoot, cityPlaza, JOCKEY, LAGOA,
} from './terrain.js'

const rand = mulberry32(42)
const pick = (arr) => arr[Math.floor(rand() * arr.length)]
// unit box with its base at y=0
const boxGeo = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0)
const flatMat = () => new THREE.MeshStandardMaterial({ flatShading: true, roughness: 0.9 })

// How far favela houses are sunk into the hillside, so the downhill wall still
// reaches the ground on steep slopes, and the steepest slope they are built on.
const FAVELA_SINK = 4
const FAVELA_MAX_SLOPE = 1.05

// Favela houses: stacked storeys in paint, bare brick or render, slab edges,
// small windows with the odd light on, and concrete or corrugated roofs.
const FAVELA_FACADE = /* glsl */ `
        float winMask = 0.0;
        float winGlint = 0.0;
        float h = vBoxPos.y - ${FAVELA_SINK.toFixed(1)}; // houses are sunk into the slope
        float floorH = 3.0;
        if (abs(vBoxNormal.y) > 0.5) {
          // roof: mostly bare concrete slabs with a low wall-coloured rim,
          // the rest corrugated sheet in grey-blue or rust
          vec2 edge = 0.5 * vBoxSize.xz - abs(vBoxPos.xz);
          float rim = 1.0 - smoothstep(0.3, 0.45, min(edge.x, edge.y));
          float kind = fract(vSeed * 5.0);
          vec3 slab = vec3(0.60, 0.58, 0.55) * (0.88 + 0.24 * fract(vSeed * 17.0));
          float ridge = vBoxPos.x * 2.2;
          float ridges = mix(0.9 + 0.1 * step(0.5, fract(ridge)), 0.95, smoothstep(0.3, 0.8, fwidth(ridge)));
          vec3 sheet = mix(vec3(0.52, 0.56, 0.60), vec3(0.50, 0.33, 0.24), step(0.5, fract(vSeed * 29.0))) * ridges;
          diffuseColor.rgb = kind < 0.62 ? mix(slab, diffuseColor.rgb * 0.9, rim) : sheet;
        } else {
          bool xFace = abs(vBoxNormal.x) > 0.5;
          float along = xFace ? vBoxPos.z : vBoxPos.x;
          float wallW = xFace ? vBoxSize.z : vBoxSize.x;
          float storey = floor(max(h, 0.0) / floorH);
          float floors = floor((vBoxSize.y - ${FAVELA_SINK.toFixed(1)}) / floorH + 0.01);

          // every storey was built at a different time: upper ones are often
          // still bare brick or grey render instead of the ground floor's paint
          float fr = towerHash(vec2(storey, vSeed * 53.0));
          vec3 wall = diffuseColor.rgb;
          if (storey > 0.5) {
            vec3 brick = vec3(0.62, 0.34, 0.22) * (0.85 + 0.3 * fract(fr * 7.0));
            wall = fr < 0.4 ? brick : (fr < 0.55 ? vec3(0.60, 0.58, 0.54) : wall);
          }
          // concrete slab edge between storeys
          float fy = h / floorH;
          float fwy = fwidth(fy);
          float slabEdge = (1.0 - smoothstep(0.08, 0.08 + fwy, fy - storey)) * step(0.5, storey) * (1.0 - smoothstep(0.25, 0.6, fwy));
          wall = mix(wall, vec3(0.66, 0.64, 0.60), slabEdge * 0.8);
          // exposed foundation on the downhill side
          if (h < 0.0) wall = vec3(0.42, 0.36, 0.32);
          wall *= mix(0.72, 1.0, smoothstep(0.0, 3.0, h));

          // small windows, not in every bay
          float bays = max(1.0, floor(wallW / 2.6));
          vec2 cell = vec2((along / wallW + 0.5) * bays, fy);
          vec2 id = floor(cell);
          vec2 f = cell - id;
          vec2 fw = fwidth(cell);
          float has = step(towerHash(id + vSeed * 71.0 + (xFace ? 3.0 : 0.0)), 0.72) * step(0.0, h) * step(id.y, floors - 1.0);
          float wx = smoothstep(0.28 - fw.x, 0.28 + fw.x, f.x) * (1.0 - smoothstep(0.72 - fw.x, 0.72 + fw.x, f.x));
          float wy = smoothstep(0.38 - fw.y, 0.38 + fw.y, f.y) * (1.0 - smoothstep(0.78 - fw.y, 0.78 + fw.y, f.y));
          float distFade = smoothstep(0.3, 0.8, max(fw.x, fw.y));
          winMask = has * mix(wx * wy, 0.18, distFade);
          diffuseColor.rgb = mix(wall, vec3(0.07, 0.08, 0.11), winMask);

          // a few lights already on at dusk
          winGlint = winMask * mix(step(0.92, towerHash(id.yx + vSeed * 19.0)), 0.08, distFade) * 0.6;
        }
`

// Shared plumbing for box facades drawn in the fragment shader. `facade` is
// GLSL that runs after the instance colour is read; it edits diffuseColor and
// sets winMask (glass, 0-1) and winGlint (glowing glass, 0-1). It can use
// vBoxPos (metres from the box's base centre), vBoxSize, vBoxNormal (object
// space) and vSeed (0-1, one value per building).
function facadeMat(key, facade) {
  const mat = flatMat()
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uSunDir = { value: SUN_DIR }
    shader.uniforms.uSunColor = { value: SUN_COLOR }
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', /* glsl */ `#include <common>
        varying vec3 vBoxPos;
        varying vec3 vBoxSize;
        varying vec3 vBoxNormal;
        varying float vSeed;`)
      .replace('#include <begin_vertex>', /* glsl */ `#include <begin_vertex>
        vBoxSize = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
        vBoxPos = position * vBoxSize;
        vBoxNormal = normal;
        vSeed = fract(sin(dot(instanceMatrix[3].xz, vec2(12.9898, 78.233))) * 43758.5453);`)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', /* glsl */ `#include <common>
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        varying vec3 vBoxPos;
        varying vec3 vBoxSize;
        varying vec3 vBoxNormal;
        varying float vSeed;
        float towerHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }`)
      .replace('#include <color_fragment>', '#include <color_fragment>\n' + facade)
      .replace('#include <roughnessmap_fragment>', /* glsl */ `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, 0.5, winMask);`)
      .replace('#include <emissivemap_fragment>', /* glsl */ `#include <emissivemap_fragment>
        totalEmissiveRadiance += uSunColor * winGlint * 1.8;`)
  }
  mat.customProgramCacheKey = () => key
  return mat
}

const FAVELA_COLORS = ['#b5532d', '#c9713f', '#d9894f', '#a8462a', '#e3a0a4', '#e8c547', '#3fa7a0', '#4a78c2', '#ece3d3', '#7fb069', '#d65f5f', '#c2b280']

// The first tower layout drew this many numbers from the shared `rand` stream.
// The buildings now use their own per-block streams (so editing the terrain
// can't reshuffle them); burning the old count keeps the scenery built later
// (umbrellas, palms, clouds, boats) exactly where it was.
const LEGACY_CITY_RAND_CALLS = 4465

// The city blocks, lined wall to wall with buildings (see buildings.js for the
// plan and buildingMeshes.js for how they are drawn). Also fills the city grid
// the ground shader reads, and registers every building as a solid. Returns
// the meshes and the sidewalk props (drawn near the rider by StreetProps.jsx).
function buildCity() {
  for (let i = 0; i < LEGACY_CITY_RAND_CALLS; i++) rand()
  const plan = planCity()
  for (const i of plan.plazas) cityPlaza[i] = CELL.square
  for (const i of plan.forecourts) cityPlaza[i] = CELL.forecourt
  for (const { i, top } of plan.blocks) {
    cityTop[i] = top
    cityFoot[i] = BUILD_HALF * 2
  }
  // the rider meets the ground floor, which is set back under the floors above on shopping streets
  for (const b of plan.buildings) addSolid(b.groundBox.x, b.groundBox.z, b.groundBox.sx, b.groundBox.sz, b.ry || 0, b.floorY + b.height, 'building')
  const details = planDetails(plan.buildings)
  for (const s of details.solids) addSolid(s.x, s.z, s.sx, s.sz, s.ry || 0, s.top, 'fence') // lobby fences and planters
  const streets = planStreets(cityTop, cityPlaza)
  const props = planStreetProps(plan, details, streets)
  for (const s of props.solids) addSolid(s.x, s.z, s.sx, s.sz, s.ry, s.top, 'prop') // kiosks, parked bikes and cars, crates, street trees and lights
  // the seafront: its kerbs open where the streets reach it, so it needs them first
  const coast = planCoast(streets)
  for (const s of coast.solids) addSolid(s.x, s.z, s.sx, s.sz, s.ry, s.top, 'prop') // its signal posts too
  // the favelas with streets (Vidigal, with Avenida Niemeyer, and Cantagalo): their roads, ground and houses
  const favelas = buildFavelaWorld(cityTop, streets)
  if (import.meta.env.DEV) window.__favelas = favelas
  const spots = planSpots({ details, streets, districtAt, solids: [...props.solids, ...coast.solids] })
  spots.dropoffs.push(...favelas.spots) // house doors up Vidigal's and Cantagalo's streets
  setDeliveryWorld({ ...spots, streets })
  if (import.meta.env.DEV) console.info(`Delivery spots: ${spots.pickups.length} pickups, ${spots.dropoffs.length} drop-offs`)
  // the moving traffic, on the same streets and the avenue, stopping at the same lights
  const traffic = new Traffic(buildTrafficNet(streets, coast), { seed: 11, ground: (x, z) => groundAt(x, z) })
  setTraffic(traffic)
  if (import.meta.env.DEV) window.__traffic = traffic
  // the avenue's traffic lights stream and run with the streets'
  for (const k of ['lightPoles', 'arms', 'heads', 'signs']) if (props[k]) props[k].push(...coast.signals[k])
  return { meshes: [...buildingMeshes(plan, details), ...coastMeshes(coast), ...favelaMeshes(favelas)], props, beach: coastStreamed(coast), coast, favelas }
}

// Every tree, as data for TreeField (trees/: drawn by level of detail round
// the rider): the lagoon's park, the squares (parks.js, which also places
// their benches, lamps and fountains), the seafront's palms and median, and
// the street trees (streetProps.js).
const LAGOON_TREES = ['amendoeira', 'sibipiruna', 'sibipiruna', 'flamboyant', 'ipe']
function buildTrees(coast, props) {
  const tr = mulberry32(77)
  const trees = []
  // lagoon: jittered grid over its bounding box, kept where it falls in the tree band
  const STEP = 10
  for (let z = LAGOA.z - LAGOA.b - 60; z < LAGOA.z + LAGOA.b + 60; z += STEP) {
    for (let x = LAGOA.x - LAGOA.a - 60; x < LAGOA.x + LAGOA.a + 60; x += STEP) {
      const px = x + (tr() - 0.5) * STEP, pz = z + (tr() - 0.5) * STEP
      const d = lagoaShoreDist(px, pz)
      if (d < 15 || d > 25 || tr() < 0.3 || heightAt(px, pz) > 4) continue
      const h = heightAt(px, pz)
      trees.push({ x: px, y: h, z: pz, ry: tr() * 6.28, s: 0.85 + tr() * 0.35, species: LAGOON_TREES[Math.floor(tr() * LAGOON_TREES.length)] })
      addSolid(px, pz, 0.6, 0.6, 0, h + 3, 'tree')
    }
  }
  const squares = []
  for (let i = 0; i < cityPlaza.length; i++) if (cityPlaza[i] === CELL.square) squares.push(i)
  const parks = planParks(squares)
  for (const s of parks.solids) addSolid(s.x, s.z, s.sx, s.sz, s.ry, s.top, 'tree')
  trees.push(...parks.trees, ...coast.props.trees, ...(props.trees || []))
  return { meshes: parkMeshes(parks), trees }
}

// The scattered favela layout this replaced drew this many numbers from the
// shared `rand` stream. Burning the same amount keeps everything built after
// the favelas (umbrellas, palms, clouds, boats) exactly where it was.
const LEGACY_FAVELA_RAND_CALLS = 58764

function buildFavelas(favelas) {
  for (let i = 0; i < LEGACY_FAVELA_RAND_CALLS; i++) rand()
  const houses = []
  const tanks = []
  // Houses sit on a jittered grid a little tighter than a house is wide, so
  // they touch and overlap wall to wall, and each one is turned to face
  // downhill so rows follow the contours like terraces. Each favela draws
  // from its own stream; the ones with streets are planned in favelaHouses.js.
  const STEP = 6.6
  for (const [k, f] of FAVELAS.entries()) {
    if (f.streets) continue
    const fr = mulberry32(101 + k * 7919)
    for (let gz = -f.r; gz <= f.r; gz += STEP) {
      for (let gx = -f.r; gx <= f.r; gx += STEP) {
        const x = f.x + gx + (fr() - 0.5) * STEP * 0.5
        const z = f.z + gz + (fr() - 0.5) * STEP * 0.5
        // ragged outline instead of a clean circle, plus the odd gap for alleys
        const edge = Math.hypot(x - f.x, z - f.z) / f.r + fbm(x * 0.012, z * 0.012, 2) * 0.22
        if (edge > 0.93 || fr() < 0.06) continue
        const h = heightAt(x, z)
        if (h < f.hMin || h > f.hMax) continue
        const e = 4
        const sx = (heightAt(x + e, z) - heightAt(x - e, z)) / (2 * e)
        const sz = (heightAt(x, z + e) - heightAt(x, z - e)) / (2 * e)
        const slope = Math.hypot(sx, sz)
        if (slope > FAVELA_MAX_SLOPE) continue // bare rock stays bare
        const w = 5 + fr() * 3.5
        const d = w * (0.75 + fr() * 0.4)
        const floors = Math.min(4, 1 + Math.floor(fr() * fr() * 4.5))
        const height = floors * 3 + 0.6
        // local +z points downhill; on flat ground fall back to the street grid
        const ry = (slope > 0.06 ? Math.atan2(-sx, -sz) : Math.round(fr() * 4) * (Math.PI / 2)) + (fr() - 0.5) * 0.3
        const c = () => FAVELA_COLORS[Math.floor(fr() * FAVELA_COLORS.length)]
        houses.push({ x, y: h - FAVELA_SINK, z, ry, sx: w, sy: height + FAVELA_SINK, sz: d, c: c() })
        addSolid(x, z, w, d, ry, h + height, 'house')
        // "puxadinho": a smaller room added on the roof later, in its own colour.
        // Like the houses it is sunk (into the house below) so the shader's
        // storey maths is the same for both.
        let tx = x, tz = z, ty = h + height
        if (fr() < 0.4) {
          const aw = w * (0.5 + fr() * 0.3), ad = d * (0.5 + fr() * 0.3)
          const ox = (fr() - 0.5) * (w - aw), oz = (fr() - 0.5) * (d - ad)
          tx = x + Math.cos(ry) * ox + Math.sin(ry) * oz
          tz = z - Math.sin(ry) * ox + Math.cos(ry) * oz
          houses.push({ x: tx, y: ty - FAVELA_SINK, z: tz, ry, sx: aw, sy: 3.6 + FAVELA_SINK, sz: ad, c: c() })
          addSolid(tx, tz, aw, ad, ry, ty + 3.6, 'house')
          ty += 3.6
        }
        if (fr() < 0.35) tanks.push({ x: tx + (fr() - 0.5), y: ty, z: tz + (fr() - 0.5), sx: 1.1, sy: 1.3, sz: 1.1, c: '#2f6fd0' })
      }
    }
  }
  // Vidigal's and Cantagalo's, along their streets
  const own = favelas.houses
  houses.push(...own.houses)
  tanks.push(...own.tanks)
  for (const s of own.solids) addSolid(s.x, s.z, s.sx, s.sz, s.ry, s.top, 'house')
  const walls = planGuardWalls(favelas.plan.roads, favelas.ground)
  for (const w of walls) addSolid(w.x, w.z, w.sx, w.sz, w.ry, w.y + w.sy, 'wall')
  const tankGeo = new THREE.CylinderGeometry(1, 1, 1, 6).translate(0, 0.5, 0)
  return [
    makeInstanced(boxGeo, facadeMat('favela-facade', FAVELA_FACADE), houses),
    makeInstanced(tankGeo, flatMat(), tanks, { cast: false }),
    makeInstanced(boxGeo, flatMat(), [...own.foundations, ...walls]),
  ]
}

// The beach, its avenue and everything on them are planned in coast.js and drawn
// by coastMeshes.js. The palms and umbrellas that used to stand here drew this
// many numbers from the shared `rand` stream; burning the same count keeps the
// clouds and boats (built afterwards) exactly where they were, whatever the
// terrain does.
const LEGACY_BEACH_RAND_CALLS = 3070
function burnLegacyBeachRand() {
  for (let i = 0; i < LEGACY_BEACH_RAND_CALLS; i++) rand()
}

function buildClouds() {
  const puffs = []
  for (let i = 0; i < 38; i++) {
    const cx = -3300 + rand() * 6600
    const cz = -3300 + rand() * 5200
    const cy = 780 + rand() * 520
    const n = 4 + Math.floor(rand() * 5)
    for (let k = 0; k < n; k++) {
      const s = 45 + rand() * 70
      puffs.push({ x: cx + (rand() - 0.5) * 240, y: cy + rand() * 40, z: cz + (rand() - 0.5) * 120, ry: rand() * 6, sx: s * 1.4, sy: s * 0.7, sz: s, c: '#ffffff' })
    }
  }
  // a wisp wrapped around Corcovado
  for (let k = 0; k < 7; k++) {
    const a = (k / 7) * Math.PI * 1.4
    puffs.push({ x: 340 + Math.cos(a) * 170, y: 560 + rand() * 30, z: -1480 + Math.sin(a) * 170, sx: 70, sy: 30, sz: 55, c: '#ffffff' })
  }
  const geo = new THREE.IcosahedronGeometry(1, 0)
  const mat = new THREE.MeshStandardMaterial({ flatShading: true, roughness: 1, emissive: new THREE.Color('#ffb98a'), emissiveIntensity: 0.25, transparent: true, opacity: 0.93 })
  return makeInstanced(geo, mat, puffs, { cast: false, receive: false })
}

function buildBoats() {
  const hulls = [], sails = []
  for (let i = 0; i < 26; i++) {
    const x = -2600 + rand() * 5000
    const z = 250 + rand() * 1600
    if (heightAt(x, z) > -3) continue
    const ry = rand() * 6
    hulls.push({ x, y: 0.2, z, ry, sx: 3, sy: 1.4, sz: 9, c: '#f4f1ea' })
    if (rand() < 0.6) sails.push({ x, y: 1.4, z, ry, sx: 0.2, sy: 11, sz: 4.5, c: '#fffaf0' })
  }
  const sailGeo = new THREE.ConeGeometry(1, 1, 3).translate(0, 0.5, 0)
  return [makeInstanced(boxGeo, flatMat(), hulls), makeInstanced(sailGeo, flatMat(), sails)]
}

function CableCar() {
  const car1 = useRef(), car2 = useRef()
  const pts = useMemo(() => {
    const p = (x, z, o) => new THREE.Vector3(x, heightAt(x, z) + o, z)
    return [p(1600, -250, 12), p(1790, -150, 8), p(2050, -72, 10)]
  }, [])
  const line = useMemo(() => {
    const g = new THREE.BufferGeometry().setFromPoints(pts)
    return new THREE.Line(g, new THREE.LineBasicMaterial({ color: '#222' }))
  }, [pts])
  useFrame(({ clock }) => {
    const t = clock.elapsedTime
    const k1 = 0.5 + 0.5 * Math.sin(t * 0.12)
    const k2 = 0.5 + 0.5 * Math.sin(t * 0.1 + 2)
    car1.current.position.lerpVectors(pts[0], pts[1], k1).y -= 3
    car2.current.position.lerpVectors(pts[1], pts[2], k2).y -= 3
  })
  return (
    <group>
      <primitive object={line} />
      {[car1, car2].map((r, i) => (
        <mesh key={i} ref={r}>
          <boxGeometry args={[5, 4, 7]} />
          <meshStandardMaterial color="#e84a2a" flatShading />
        </mesh>
      ))}
    </group>
  )
}

function HangGliders() {
  const ref = useRef()
  const gliders = useMemo(
    () => Array.from({ length: 6 }, (_, i) => ({ r: 120 + i * 45, h: 420 + i * 55, s: 0.12 + rand() * 0.1, p: rand() * 6, c: pick(['#f2c230', '#e84a4a', '#2f9de0', '#e05aa0', '#1f9d55', '#ffffff']) })),
    []
  )
  useFrame(({ clock }) => {
    const t = clock.elapsedTime
    ref.current.children.forEach((m, i) => {
      const g = gliders[i]
      const a = t * g.s + g.p
      m.position.set(-2620 + Math.cos(a) * g.r, g.h - (Math.sin(t * 0.05 + i) * 40), -520 + Math.sin(a) * g.r * 0.7)
      m.rotation.set(0, -a, 0.35)
    })
  })
  return (
    <group ref={ref}>
      {gliders.map((g, i) => (
        <mesh key={i}>
          <coneGeometry args={[5, 1.2, 3]} />
          <meshStandardMaterial color={g.c} flatShading />
        </mesh>
      ))}
    </group>
  )
}

function CristoRedentor() {
  // Christ the Redeemer on the Corcovado summit: a few flat-shaded primitives,
  // arms spread north-south, facing east toward Pão de Açúcar. Drawn at about
  // twice true size so it reads from across the city; the top is ~55 m above the
  // summit, and the Corcovado ring in game.js (88 m up, radius 20) clears it.
  const y = heightAt(340, -1480)
  return (
    <group position={[340, y, -1480]} rotation={[0, Math.PI / 2, 0]}>
      {/* lookout platform, sunk into the peak so its rim never floats */}
      <mesh position={[0, -1, 0]} castShadow>
        <cylinderGeometry args={[7, 9, 14, 8]} />
        <meshStandardMaterial color="#ddd6c8" flatShading />
      </mesh>
      {/* pedestal + figure, scaled up from the platform top (y = 6) */}
      <group position={[0, 6, 0]} scale={1.9}>
      <group position={[0, -6, 0]}>
      <mesh position={[0, 9, 0]} castShadow>
        <cylinderGeometry args={[2.6, 3.4, 6, 6]} />
        <meshStandardMaterial color="#cfc8ba" flatShading />
      </mesh>
        {/* robe */}
        <mesh position={[0, 20.5, 0]} castShadow>
          <cylinderGeometry args={[1.5, 2.7, 17, 6]} />
          <meshStandardMaterial color="#f1ede2" emissive="#ffd9a8" emissiveIntensity={0.3} flatShading />
        </mesh>
        {/* outstretched arms */}
        <mesh position={[0, 26.4, 0]} castShadow>
          <boxGeometry args={[21, 1.5, 1.6]} />
          <meshStandardMaterial color="#f1ede2" emissive="#ffd9a8" emissiveIntensity={0.3} flatShading />
        </mesh>
        {/* head */}
        <mesh position={[0, 30.4, 0.1]} castShadow>
          <icosahedronGeometry args={[1.35, 0]} />
          <meshStandardMaterial color="#f1ede2" emissive="#ffd9a8" emissiveIntensity={0.3} flatShading />
        </mesh>
      </group>
      </group>
    </group>
  )
}

// grandstands along the south straight of the racetrack, facing the course
const STANDS_Z = JOCKEY.z + JOCKEY.b + 20
function addStandSolids() {
  for (const dx of [-48, 48]) {
    const x = JOCKEY.x + dx
    const y = heightAt(x, STANDS_Z)
    addSolid(x, STANDS_Z + 2, 80, 12, 0, y + 11, 'wall')
    addSolid(x, STANDS_Z - 8, 80, 8, 0, y + 6, 'wall')
  }
}

function JockeyStands() {
  const z = STANDS_Z
  return (
    <group>
      {[-48, 48].map((dx) => {
        const x = JOCKEY.x + dx
        const y = heightAt(x, z)
        return (
          <group key={dx} position={[x, y, z]}>
            <mesh position={[0, 5, 2]} castShadow>
              <boxGeometry args={[80, 12, 12]} />
              <meshStandardMaterial color="#e9e2d2" flatShading />
            </mesh>
            {/* tiered seating stepping down toward the track */}
            <mesh position={[0, 2.5, -8]} castShadow>
              <boxGeometry args={[80, 7, 8]} />
              <meshStandardMaterial color="#cfc6b4" flatShading />
            </mesh>
            {/* roof canopy */}
            <mesh position={[0, 12.5, -2]} castShadow>
              <boxGeometry args={[82, 0.8, 18]} />
              <meshStandardMaterial color="#8f9a8c" flatShading />
            </mesh>
          </group>
        )
      })}
    </group>
  )
}

export default function City() {
  const { objects, props, beach, trees } = useMemo(() => {
    resetSolids() // the builders below register what the rider collides with
    addStandSolids()
    const city = buildCity()
    const objects = [...city.meshes, ...buildFavelas(city.favelas), ...(burnLegacyBeachRand(), []), buildClouds(), ...buildBoats()]
    const greenery = buildTrees(city.coast, city.props)
    objects.push(...greenery.meshes)
    return { objects, props: city.props, beach: city.beach, trees: greenery.trees }
  }, [])
  return (
    <group>
      {objects.map((o, i) => (
        <primitive key={i} object={o} />
      ))}
      <StreetProps props={props} />
      <StreamedProps kinds={beach} />
      <TreeField trees={trees} />
      <CableCar />
      <HangGliders />
      <CristoRedentor />
      <JockeyStands />
    </group>
  )
}
