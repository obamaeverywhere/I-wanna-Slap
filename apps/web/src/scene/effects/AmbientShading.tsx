/**
 * Soft shading in corners, creases and where feet meet the floor (N8AO, at half resolution).
 * Same as N8AO from @react-three/postprocessing, but that library is a single file, so using theirs
 * would put 87 KB in everyone's download. Only computers with the extras on load this one (PostFX.tsx).
 */
import { useContext, useEffect, useMemo } from 'react'
import { EffectComposerContext, groupPasses } from '@react-three/postprocessing'
import { N8AOPostPass } from 'n8ao'
import { Color } from 'three'

export function AmbientShading() {
  const { scene, camera } = useContext(EffectComposerContext)
  const pass = useMemo(() => {
    const p = new N8AOPostPass(scene, camera)
    p.setQualityMode('Performance')
    Object.assign(p.configuration, { halfRes: true, aoRadius: 0.45, distanceFalloff: 0.6, intensity: 2.4, color: new Color('#1a0a20') })
    groupPasses.add(p)
    return p
  }, [scene, camera])
  useEffect(() => () => pass.dispose(), [pass])
  return <primitive object={pass} dispose={null} />
}
