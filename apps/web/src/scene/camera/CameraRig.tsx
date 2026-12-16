import { useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { MathUtils, PerspectiveCamera, Vector3 } from 'three'
import { useGameStore } from '../../state/gameStore'
import { ARENA_SHOTS, MENU_ORBIT } from './shots'

const tmpPos = new Vector3()
const tmpTarget = new Vector3()

/**
 * Cinematic camera director.
 * - Menu: a slow, low-angle orbit, with the frame shifted (right on landscape, up on portrait) so the menu never covers the fighters.
 * - Arena: named shots ('wide', 'p1', 'p2'); the camera dollies between them with exponential damping.
 * - A subtle hand-held drift on top keeps the frame alive.
 */
export function CameraRig() {
  const camera = useThree((s) => s.camera) as PerspectiveCamera
  const size = useThree((s) => s.size)
  const lookAt = useRef(new Vector3(...MENU_ORBIT.target))
  const shift = useRef({ x: 0, y: 0 })
  const initialised = useRef(false)

  useFrame(({ clock }, rawDt) => {
    const dt = Math.min(rawDt, 0.1)
    const t = clock.elapsedTime
    const { phase, cameraShot } = useGameStore.getState()

    const portrait = size.width < size.height
    let fov: number
    let shiftX = 0
    let shiftY = 0
    if (phase === 'menu') {
      const a = Math.sin(t * MENU_ORBIT.speed * Math.PI) * MENU_ORBIT.sweep
      tmpPos.set(Math.sin(a) * MENU_ORBIT.radius, MENU_ORBIT.height, Math.cos(a) * MENU_ORBIT.radius)
      tmpTarget.set(...MENU_ORBIT.target)
      fov = MENU_ORBIT.fov
      // Landscape: push the fighters into the right ~60% of the screen (menu sits left).
      // Portrait: push them up, above the bottom-docked menu.
      if (portrait) shiftY = 0.2
      else shiftX = 0.17
    } else {
      const shot = ARENA_SHOTS[cameraShot]
      tmpPos.set(...shot.position)
      tmpTarget.set(...shot.target)
      fov = shot.fov
    }

    // Hand-held drift.
    tmpPos.x += Math.sin(t * 0.37) * 0.05
    tmpPos.y += Math.sin(t * 0.51 + 1) * 0.035

    if (!initialised.current) {
      camera.position.copy(tmpPos)
      lookAt.current.copy(tmpTarget)
      shift.current = { x: shiftX, y: shiftY }
      initialised.current = true
    }

    const k = phase === 'menu' ? 1.2 : 2.2
    camera.position.x = MathUtils.damp(camera.position.x, tmpPos.x, k, dt)
    camera.position.y = MathUtils.damp(camera.position.y, tmpPos.y, k, dt)
    camera.position.z = MathUtils.damp(camera.position.z, tmpPos.z, k, dt)
    lookAt.current.x = MathUtils.damp(lookAt.current.x, tmpTarget.x, k * 1.3, dt)
    lookAt.current.y = MathUtils.damp(lookAt.current.y, tmpTarget.y, k * 1.3, dt)
    lookAt.current.z = MathUtils.damp(lookAt.current.z, tmpTarget.z, k * 1.3, dt)
    camera.lookAt(lookAt.current)

    // Narrow screens: widen the vertical FOV so both fighters stay in frame horizontally.
    const aspect = size.width / size.height
    if (aspect < 1.2) {
      const widen = Math.min(2, 1.2 / aspect)
      fov = MathUtils.radToDeg(2 * Math.atan(Math.tan(MathUtils.degToRad(fov / 2)) * widen))
    }
    const newFov = MathUtils.damp(camera.fov, fov, k, dt)
    shift.current.x = MathUtils.damp(shift.current.x, shiftX, 2, dt)
    shift.current.y = MathUtils.damp(shift.current.y, shiftY, 2, dt)
    // Off-centre framing via a view offset: renders the frame shifted without moving the camera.
    const fovChanged = Math.abs(newFov - camera.fov) > 1e-4
    camera.fov = newFov
    if (Math.abs(shift.current.x) > 1e-4 || Math.abs(shift.current.y) > 1e-4) {
      // setViewOffset also refreshes the projection matrix.
      camera.setViewOffset(size.width, size.height, -shift.current.x * size.width, shift.current.y * size.height, size.width, size.height)
    } else if (camera.view?.enabled) {
      camera.clearViewOffset()
    } else if (fovChanged) {
      camera.updateProjectionMatrix()
    }
  })

  return null
}
