/** True for separate graphics cards and Apple M chips. Browsers may blur the name ("GeForce GTX 980, or similar"), which is still enough. */
export const isStrongGpu = (name: string) => /nvidia|geforce|quadro|radeon (rx|pro)|apple m\d/i.test(name)

/** The graphics chip's name as the browser reports it, or '' when it won't say. */
export function gpuName(): string {
  try {
    const gl = document.createElement('canvas').getContext('webgl2')
    if (!gl) return ''
    const info = gl.getExtension('WEBGL_debug_renderer_info')
    const name = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER))
    gl.getExtension('WEBGL_lose_context')?.loseContext()
    return name
  } catch {
    return ''
  }
}
