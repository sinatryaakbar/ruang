import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import type { Vec3 } from '../office3d-layout.ts'
import { FOOTBALL_FRAME_MS, FOOTBALL_HEIGHT, FOOTBALL_WIDTH, drawFootballFrame, footballFrame } from './football-loop.ts'
import { RBox } from './props.tsx'

function createScreen() {
  if (typeof document === 'undefined') return null
  const canvas = document.createElement('canvas')
  canvas.width = FOOTBALL_WIDTH
  canvas.height = FOOTBALL_HEIGHT
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  drawFootballFrame(ctx, footballFrame(0))
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.magFilter = THREE.NearestFilter
  texture.minFilter = THREE.NearestFilter
  texture.generateMipmaps = false
  texture.needsUpdate = true
  return { ctx, texture }
}

/** Wall-mounted Nobar television: a frame and a live, throttled original pixel football screen.
 * The canvas is redrawn at 10 fps with nearest filtering and its texture is disposed on unmount. */
export function FootballTV({ position, rotation = 0 }: { position: Vec3; rotation?: number }) {
  const screen = useMemo(createScreen, [])
  const tick = useRef(0)
  const last = useRef(-Infinity)
  useEffect(() => () => { screen?.texture.dispose() }, [screen])
  useFrame(({ clock }) => {
    if (!screen) return
    const now = clock.elapsedTime * 1000
    if (now - last.current < FOOTBALL_FRAME_MS) return
    last.current = now
    tick.current += 1
    drawFootballFrame(screen.ctx, footballFrame(tick.current))
    screen.texture.needsUpdate = true
  })
  return <group position={position} rotation={[0, rotation, 0]}>
    <RBox position={[0, 0, 0]} size={[2.12, 1.24, 0.08]} radius={0.03} color="#111416" roughness={0.3}/>
    <RBox position={[0, 0.66, 0.02]} size={[1.1, 0.05, 0.1]} radius={0.01} color="#2a2f33"/>
    {screen && <mesh name="nobar-screen" position={[0, 0, 0.045]}>
      <planeGeometry args={[1.94, 1.08]}/>
      <meshBasicMaterial map={screen.texture} toneMapped={false}/>
    </mesh>}
    <mesh position={[0.98, -0.54, 0.05]}>
      <circleGeometry args={[0.018, 8]}/>
      <meshStandardMaterial color="#6cf08a" emissive="#4be07a" emissiveIntensity={1.4}/>
    </mesh>
  </group>
}
