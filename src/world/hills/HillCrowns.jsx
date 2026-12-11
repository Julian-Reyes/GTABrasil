import { useLayoutEffect, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { favelaWorld } from '../favelas/favelaWorld.js'
import { hillCrownField } from './hillCrownMeshes.js'
import { HILL_DETAIL } from './hillShader.js'

export default function HillCrowns() {
  const group = useRef(null)
  const field = useRef(null)
  useLayoutEffect(() => {
    const parent = group.current
    return () => {
      const crowns = field.current
      field.current = null
      if (!crowns) return
      parent.remove(crowns.mesh)
      crowns.dispose()
    }
  }, [])
  useFrame(({ camera }) => {
    if (HILL_DETAIL.value <= 0) {
      if (field.current) field.current.mesh.visible = false
      return
    }
    if (!field.current) {
      const ground = favelaWorld()?.ground
      if (!ground) return
      field.current = hillCrownField(ground)
      group.current.add(field.current.mesh)
    }
    field.current.mesh.visible = true
    field.current.update(camera)
  })
  return <group ref={group} />
}
