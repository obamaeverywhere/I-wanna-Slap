import { expect, it } from 'vitest'
import { isStrongGpu } from '../gpu'

it('gives the extras to separate cards and Apple M chips only', () => {
  for (const n of ['NVIDIA GeForce RTX 3060/PCIe/SSE2', 'GeForce GTX 980, or similar', 'ANGLE (AMD, AMD Radeon RX 6600 Direct3D11)', 'ANGLE (Apple, ANGLE Metal Renderer: Apple M2, Unspecified Version)']) expect(isStrongGpu(n), n).toBe(true)
  for (const n of ['Mesa Intel(R) Graphics (ADL GT2)', 'Intel(R) HD Graphics, or similar', 'Mesa Intel(R) Arc(tm) Graphics (MTL)', 'AMD Radeon Graphics (radeonsi, renoir)', 'Adreno (TM) 640', 'Mali-G78', 'llvmpipe', '']) expect(isStrongGpu(n), n).toBe(false)
})
