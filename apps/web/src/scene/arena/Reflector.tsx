/**
 * drei's MeshReflectorMaterial, with its buffers freed when it goes away. drei leaves its render
 * targets on the GPU, which adds up as players switch arenas.
 */
import { useEffect, useRef, type ComponentProps } from 'react'
import { MeshReflectorMaterial } from '@react-three/drei'
import { BlurPass } from '@react-three/drei/materials/BlurPass'
import type { Texture, WebGLRenderTarget } from 'three'

// The blur pass is private to drei's component: remember which one wrote into each target, to free it later.
const blurOf = new WeakMap<WebGLRenderTarget, BlurPass>()
const render = BlurPass.prototype.render
BlurPass.prototype.render = function (this: BlurPass, ...args: Parameters<typeof render>) {
  blurOf.set(args[2], this)
  return render.apply(this, args)
}

const targetOf = (t: Texture | null | undefined) => (t as { renderTarget?: WebGLRenderTarget | null } | null | undefined)?.renderTarget

export function Reflector(props: ComponentProps<typeof MeshReflectorMaterial>) {
  const ref = useRef<{ tDiffuse: Texture | null; tDiffuseBlur: Texture | null }>(null)
  useEffect(() => {
    const m = ref.current
    const targets = [targetOf(m?.tDiffuse), targetOf(m?.tDiffuseBlur)]
    return () => {
      for (const t of targets) {
        if (!t) continue
        const blur = blurOf.get(t)
        blur?.renderTargetA.dispose()
        blur?.renderTargetB.dispose()
        blur?.screen.geometry.dispose()
        blur?.convolutionMaterial.dispose()
        t.depthTexture?.dispose()
        t.dispose()
      }
    }
  }, [])
  return <MeshReflectorMaterial ref={ref as never} {...props} />
}
