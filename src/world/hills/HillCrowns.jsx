import { useLayoutEffect, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { favelaWorld } from '../favelas/favelaWorld.js'
import { hillCrownField } from './hillCrownMeshes.js'

export default function HillCrowns() {
  const group = useRef(null)
  const field = useRef(null)
  useLayoutEffect(() => {
    const ground = favelaWorld()?.ground
    if (!ground) return
    const parent = group.current
    const crowns = hillCrownField(ground)
    field.current = crowns
    parent.add(crowns.mesh)
    return () => {
      field.current = null
      parent.remove(crowns.mesh)
      crowns.dispose()
    }
  }, [])
  useFrame(({ camera }) => field.current?.update(camera))
  return <group ref={group} />
}
