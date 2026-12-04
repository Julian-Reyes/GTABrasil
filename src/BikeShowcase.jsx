import { useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { game, SPAWN } from './game.js'
import { BikeModel } from './bike/bikeModel.js'
import { BIKE_SCALE } from './bike/tuning.js'
import { groundAt } from './world/collide.js'

// The bike selection screen's 3D half: the bike on show (game.selectBike),
// without its rider, turning slowly on the spot where the ride starts (the
// seafront at Ipanema, so the city around it is already streamed in), with the
// camera on it. Switching bikes pops the new one in. The HUD draws the rest.

const TURN = 0.32 // radians per second
const DIST = 3.7
const HEIGHT = 1.05
/** Where the camera stands, as a bearing from the bike: inland, looking out over the beach and the sea. */
const CAM_BEARING = Math.PI + 0.55

/** A soft dark disc for under the bike: the shadow map doesn't hold moving things. */
function contactShadow() {
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const ctx = c.getContext('2d')
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64)
  g.addColorStop(0, 'rgba(0,0,0,0.55)')
  g.addColorStop(0.55, 'rgba(0,0,0,0.3)')
  g.addColorStop(1, 'rgba(0,0,0,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 128, 128)
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false }),
  )
  mesh.scale.set(1.0, 1, 1.9)
  mesh.position.y = 0.02
  mesh.renderOrder = 2
  return mesh
}

export default function BikeShowcase() {
  const { camera } = useThree()
  const models = useRef({})
  const view = useRef({ id: null, spin: 0.6, pop: 1 })
  const group = useMemo(() => new THREE.Group(), [])
  const turntable = useMemo(() => {
    const t = new THREE.Group()
    group.add(t)
    return t
  }, [group])
  const shadow = useMemo(() => {
    const s = contactShadow()
    turntable.add(s)
    return s
  }, [turntable])

  useFrame((state, rawDt) => {
    const dt = Math.min(rawDt, 0.1)
    const v = view.current
    if (game.phase !== 'select') {
      group.visible = false
      v.id = null
      return
    }
    group.visible = true
    if (v.id !== game.selectBike) {
      if (v.id && models.current[v.id]) turntable.remove(models.current[v.id].object)
      v.id = game.selectBike
      let model = models.current[v.id]
      if (!model) {
        model = models.current[v.id] = new BikeModel(v.id, { rider: false })
        model.object.scale.setScalar(BIKE_SCALE)
        model.update(0, 0, 0, null)
      }
      turntable.add(model.object)
      v.pop = 0
    }
    // pop in: a quick swell, and a spin that settles to the slow turn
    v.pop = Math.min(1, v.pop + dt / 0.45)
    const e = 1 - (1 - v.pop) ** 3
    turntable.scale.setScalar(0.88 + 0.12 * e)
    v.spin += dt * (TURN + (1 - e) * 2.4)
    turntable.rotation.y = v.spin

    const y = groundAt(SPAWN.x, SPAWN.z)
    group.position.set(SPAWN.x, y, SPAWN.z)
    // keep the world (shadows, streamed props) centred here while choosing
    game.pos.set(SPAWN.x, y, SPAWN.z)
    camera.position.set(SPAWN.x + Math.sin(CAM_BEARING) * DIST, y + HEIGHT, SPAWN.z + Math.cos(CAM_BEARING) * DIST)
    camera.up.set(0, 1, 0)
    camera.lookAt(SPAWN.x, y + 0.12, SPAWN.z) // below the bike, so it sits above the card
    if (camera.fov !== 42 || camera.near !== 0.1) {
      camera.fov = 42
      camera.near = 0.1
      camera.updateProjectionMatrix()
    }
    shadow.visible = true
  })

  return <primitive object={group} />
}
