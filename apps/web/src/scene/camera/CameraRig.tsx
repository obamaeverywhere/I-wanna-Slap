import { useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { MathUtils, PerspectiveCamera, Vector3 } from 'three'
import { useGameStore } from '../../state/gameStore'
import { fighterX, fighterY, useMatchView } from '../../game/matchView'
import { CREATOR_SHOT, FOCUS_FRAMING, MATCH_FRAMING, MENU_ORBIT } from './shots'
import { getCameraFocus, getCameraShake, updateCameraFx } from './cameraFx'

const tmpPos = new Vector3()
const tmpTarget = new Vector3()

/**
 * Cinematic camera director (owned by integration).
 * - menu / lobby: slow low-angle orbit, frame shifted so UI panels never cover the fighters
 * - creator: framed on the preview character
 * - match: tracks the fighters' midpoint; cameraFx can request a close-up (focus) and add shake
 */
export function CameraRig() {
  const camera = useThree((s) => s.camera) as PerspectiveCamera
  const size = useThree((s) => s.size)
  const lookAt = useRef(new Vector3(...MENU_ORBIT.target))
  const shift = useRef({ x: 0, y: 0 })
  const initialised = useRef(false)
  const lastShake = useRef({ x: 0, y: 0, z: 0 })

  useFrame(({ clock }, rawDt) => {
    const dt = Math.min(rawDt, 0.1)
    const t = clock.elapsedTime
    const { phase } = useGameStore.getState()
    const match = useMatchView.getState().state
    updateCameraFx(dt)
    // Remove last frame's shake so damping works on the clean pose.
    camera.position.x -= lastShake.current.x
    camera.position.y -= lastShake.current.y
    camera.position.z -= lastShake.current.z

    const portrait = size.width < size.height
    const aspect = size.width / size.height
    // Narrow screens get a wider vertical FOV (applied below) so both fighters stay in frame.
    const widen = aspect < 1.2 ? Math.min(2, 1.2 / aspect) : 1
    let fov: number
    let shiftX = 0
    let shiftY = 0
    let k = 2.2

    if (phase === 'creator') {
      tmpPos.set(...CREATOR_SHOT.position)
      tmpTarget.set(...CREATOR_SHOT.target)
      fov = CREATOR_SHOT.fov
      if (portrait) shiftY = 0.22
      else shiftX = 0.2
    } else if (phase === 'match' && match) {
      const ax = fighterX(0) ?? 0
      const bx = fighterX(1) ?? 0
      const focus = getCameraFocus()
      if (focus !== null) {
        const fx = focus === 0 ? ax : bx
        tmpPos.set(fx + match.fighters[focus].facing * FOCUS_FRAMING.side, FOCUS_FRAMING.height, FOCUS_FRAMING.depth)
        tmpTarget.set(fx, FOCUS_FRAMING.targetY, 0)
        fov = FOCUS_FRAMING.fov
        k = 3
      } else {
        const mid = (ax + bx) / 2
        const sep = Math.abs(bx - ax)
        const halfWidth = Math.tan(MathUtils.degToRad(MATCH_FRAMING.fov / 2)) * widen * aspect // per unit of distance
        const fit = (sep / 2 + MATCH_FRAMING.sideMargin) / halfWidth
        tmpPos.set(mid * 0.85, MATCH_FRAMING.height, Math.max(fit, MATCH_FRAMING.baseDistance + sep * MATCH_FRAMING.distancePerSeparation))
        // Jumps: follow part of the height and back off a little so heads stay in frame.
        const lift = Math.max(fighterY(0), fighterY(1))
        tmpPos.y += lift * 0.25
        tmpPos.z += lift * 1.1
        k = 3.2
        tmpTarget.set(mid, MATCH_FRAMING.targetY + lift * 0.42, 0)
        fov = MATCH_FRAMING.fov
        // Phones held sideways: the clock takes a big part of the height, so the fighters stand lower.
        if (size.height < 500 && !portrait) shiftY = -0.06
      }
    } else {
      // menu, lobby, or match before the first state arrives
      const a = Math.sin(t * MENU_ORBIT.speed * Math.PI) * MENU_ORBIT.sweep
      tmpPos.set(Math.sin(a) * MENU_ORBIT.radius, MENU_ORBIT.height, Math.cos(a) * MENU_ORBIT.radius)
      tmpTarget.set(...MENU_ORBIT.target)
      fov = MENU_ORBIT.fov
      k = 1.2
      if (phase !== 'match') {
        if (portrait) shiftY = 0.2
        else shiftX = 0.17
      }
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

    camera.position.x = MathUtils.damp(camera.position.x, tmpPos.x, k, dt)
    camera.position.y = MathUtils.damp(camera.position.y, tmpPos.y, k, dt)
    camera.position.z = MathUtils.damp(camera.position.z, tmpPos.z, k, dt)
    lookAt.current.x = MathUtils.damp(lookAt.current.x, tmpTarget.x, k * 1.3, dt)
    lookAt.current.y = MathUtils.damp(lookAt.current.y, tmpTarget.y, k * 1.3, dt)
    lookAt.current.z = MathUtils.damp(lookAt.current.z, tmpTarget.z, k * 1.3, dt)

    // Shake rides on top of the damped pose; last frame's offset is removed first (see top of frame).
    const shake = getCameraShake()
    camera.position.x += shake.x
    camera.position.y += shake.y
    camera.position.z += shake.z
    lastShake.current.x = shake.x
    lastShake.current.y = shake.y
    lastShake.current.z = shake.z
    camera.lookAt(lookAt.current)
    camera.rotation.z += shake.roll

    if (widen > 1) {
      fov = MathUtils.radToDeg(2 * Math.atan(Math.tan(MathUtils.degToRad(fov / 2)) * widen))
    }
    const newFov = MathUtils.damp(camera.fov, fov, k, dt)
    shift.current.x = MathUtils.damp(shift.current.x, shiftX, 2, dt)
    shift.current.y = MathUtils.damp(shift.current.y, shiftY, 2, dt)
    const fovChanged = Math.abs(newFov - camera.fov) > 1e-4
    camera.fov = newFov
    if (Math.abs(shift.current.x) > 1e-4 || Math.abs(shift.current.y) > 1e-4) {
      camera.setViewOffset(size.width, size.height, -shift.current.x * size.width, shift.current.y * size.height, size.width, size.height)
    } else if (camera.view?.enabled) {
      camera.clearViewOffset()
    } else if (fovChanged) {
      camera.updateProjectionMatrix()
    }
  })

  return null
}
