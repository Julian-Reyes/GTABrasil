import { useMemo } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { fx } from './fx.js'

// Mounts the gunfire's effects (fx.js) and runs them every frame.
const size = new THREE.Vector2()
export default function CombatFX() {
  const { gl } = useThree()
  const group = useMemo(() => {
    fx.init()
    return fx.group
  }, [])
  useFrame((state, dt) => {
    gl.getDrawingBufferSize(size)
    fx.update(Math.min(dt, 0.1), state.camera, size.y)
  })
  return <primitive object={group} />
}
