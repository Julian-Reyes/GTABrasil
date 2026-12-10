import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { game } from '../game.js'
import { groundAt } from '../world/collide.js'
import { currentTarget, stopPoint } from './delivery.js'
import { HOLD_TIME } from './tuning.js'

// Three shadow-free draws: the stop ring, its hold fill, and a fading beam.
const PICKUP = new THREE.Color('#33e07a')
const DROPOFF = new THREE.Color('#3aa0ff')
const BEAM_VERT = `varying float vHeight;
void main() {
  vHeight = position.y / 40.0 + 0.5;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`
const BEAM_FRAG = `uniform vec3 uColor;
uniform float uOpacity;
varying float vHeight;
void main() {
  float fade = pow(1.0 - clamp(vHeight, 0.0, 1.0), 1.7);
  gl_FragColor = vec4(uColor, uOpacity * fade);
}`

export default function DeliveryMarkers() {
  const group = useRef()
  const ring = useRef()
  const fill = useRef()
  const beam = useRef()
  const ringGeo = useMemo(() => new THREE.RingGeometry(2.6, 3, 48).rotateX(-Math.PI / 2), [])
  const fillGeo = useMemo(() => new THREE.CircleGeometry(2.55, 48).rotateX(-Math.PI / 2), [])
  const beamGeo = useMemo(() => new THREE.CylinderGeometry(0.6, 0.6, 40, 16, 1, true), [])
  const beamMat = useMemo(() => new THREE.ShaderMaterial({
    uniforms: { uColor: { value: PICKUP.clone() }, uOpacity: { value: 0.8 } },
    vertexShader: BEAM_VERT, fragmentShader: BEAM_FRAG,
    transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide, forceSinglePass: true, toneMapped: false,
  }), [])

  useFrame((state) => {
    const target = game.mode === 'shift' && game.phase === 'riding' ? currentTarget(game.shift) : null
    if (!group.current) return
    group.current.visible = !!target && game.shift.phase !== 'result'
    if (!group.current.visible) return
    const color = target.kind === 'pickup' ? PICKUP : DROPOFF
    // at the counter inside a shop you can walk into (a small ring on its floor), else at the kerb
    const at = stopPoint(target)
    const y = (target.inside ? target.inside.y : groundAt(at.x, at.z)) + 0.05
    group.current.position.set(at.x, y, at.z)
    group.current.scale.setScalar(target.inside ? 0.37 : 1)
    ring.current.material.color.copy(color)
    ring.current.material.opacity = 0.55 + 0.25 * Math.sin(state.clock.elapsedTime * 3)
    const holding = game.shift.phase === 'loading' || game.shift.phase === 'handover'
    fill.current.visible = holding && game.shift.hold > 0
    fill.current.scale.setScalar(Math.max(0.001, game.shift.hold / HOLD_TIME))
    fill.current.material.color.copy(color)
    beamMat.uniforms.uColor.value.copy(color)
    const distance = Math.hypot(game.pos.x - at.x, game.pos.z - at.z)
    // Keep the beam a few pixels wide from several blocks away.
    const width = Math.min(3, Math.max(1, distance / 100))
    beam.current.scale.set(width, target.inside ? 2.7 : 1, width)
    beamMat.uniforms.uOpacity.value = 0.8 * Math.min(1, Math.max(0, (distance - 15) / 25))
  })

  return <group ref={group} visible={false}>
    <mesh ref={ring} geometry={ringGeo} renderOrder={4}>
      <meshBasicMaterial color="#33e07a" transparent opacity={0.7} blending={THREE.AdditiveBlending} depthWrite={false} toneMapped={false} side={THREE.DoubleSide} forceSinglePass />
    </mesh>
    <mesh ref={fill} geometry={fillGeo} position={[0, 0.02, 0]} renderOrder={4} visible={false}>
      <meshBasicMaterial color="#33e07a" transparent opacity={0.25} blending={THREE.AdditiveBlending} depthWrite={false} toneMapped={false} side={THREE.DoubleSide} forceSinglePass />
    </mesh>
    <mesh ref={beam} geometry={beamGeo} material={beamMat} position={[0, 20, 0]} renderOrder={4} />
  </group>
}
