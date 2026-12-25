/**
 * Merges scenery that never moves into a few big meshes. Arenas are written as many small meshes, which is
 * easy to edit but costs a draw call each, and on laptops those calls eat the same power budget as the GPU.
 * The look is unchanged: colour, roughness and metalness move into vertex attributes, everything else must match.
 */
import {
  BufferAttribute,
  BufferGeometry,
  Color,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  type Object3D,
} from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

type Flat = MeshBasicMaterial | MeshStandardMaterial

/** Instanced meshes with more vertices than this are already the cheaper way to draw them. */
const MAX_INSTANCED_VERTS = 12000

const isStandard = (m: Flat): m is MeshStandardMaterial => m.constructor === MeshStandardMaterial

/** Only plain, solid, unmodified materials can share a draw call. */
function mergeable(o: Object3D): o is Mesh<BufferGeometry, Flat> {
  const mesh = o as Mesh<BufferGeometry, Flat>
  if (!mesh.isMesh || (mesh as unknown as { isSkinnedMesh?: boolean }).isSkinnedMesh || !mesh.visible || mesh.renderOrder !== 0) return false
  const m = mesh.material
  if (Array.isArray(m) || (m.constructor !== MeshBasicMaterial && m.constructor !== MeshStandardMaterial)) return false
  if (m.transparent || !m.depthWrite || m.vertexColors || m.alphaTest > 0 || Object.hasOwn(m, 'onBeforeCompile')) return false
  if (isStandard(m) && (m.normalMap || m.roughnessMap || m.metalnessMap || m.bumpMap || m.aoMap || m.flatShading)) return false
  const g = mesh.geometry
  if (!g.attributes.position || !g.attributes.normal || !g.attributes.uv) return false
  if ((mesh as unknown as InstancedMesh).isInstancedMesh) return g.attributes.position.count * (mesh as unknown as InstancedMesh).count <= MAX_INSTANCED_VERTS
  return true
}

function signature(mesh: Mesh<BufferGeometry, Flat>): string {
  const m = mesh.material
  const base: unknown[] = [m.type, m.map?.uuid ?? '-', m.side, m.toneMapped, m.fog, mesh.castShadow, mesh.receiveShadow]
  if (isStandard(m)) base.push(m.emissive.getHexString(), m.emissiveIntensity, m.emissiveMap?.uuid ?? '-', m.envMapIntensity)
  return base.join('|')
}

/** One copy of the mesh's geometry in the root's space, with its material numbers written per vertex. */
function bake(mesh: Mesh<BufferGeometry, Flat>, toRoot: Matrix4, tint: Color | null): BufferGeometry {
  const src = mesh.geometry
  const m = mesh.material
  const g = new BufferGeometry()
  for (const name of ['position', 'normal', 'uv'] as const) g.setAttribute(name, src.attributes[name]!.clone())
  const n = src.attributes.position!.count
  g.setIndex(src.index ? src.index.clone() : [...Array(n).keys()])
  g.applyMatrix4(toRoot)
  // A mirrored mesh would turn inside out once its matrix is baked in.
  if (toRoot.determinant() < 0) {
    const ix = g.index!
    for (let i = 0; i < ix.count; i += 3) {
      const a = ix.getX(i)
      ix.setX(i, ix.getX(i + 1))
      ix.setX(i + 1, a)
    }
  }
  const c = tint ? m.color.clone().multiply(tint) : m.color
  const colors = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) colors.set([c.r, c.g, c.b], i * 3)
  g.setAttribute('color', new BufferAttribute(colors, 3))
  if (isStandard(m)) {
    const surface = new Float32Array(n * 2)
    for (let i = 0; i < n; i++) surface.set([m.roughness, m.metalness], i * 2)
    g.setAttribute('aSurface', new BufferAttribute(surface, 2))
  }
  return g
}

function sharedMaterial(m: Flat): Flat {
  const out = m.clone() as Flat
  out.color.set(1, 1, 1)
  out.vertexColors = true
  if (isStandard(out)) {
    out.roughness = 1
    out.metalness = 1
    out.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec2 aSurface; varying vec2 vSurface;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSurface = aSurface;')
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec2 vSurface;')
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor *= vSurface.x;')
        .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor *= vSurface.y;')
    }
    out.customProgramCacheKey = () => 'static-batch'
  }
  return out
}

/** Anything under an object with `userData.moves` keeps its own mesh. */
function collect(o: Object3D, out: Object3D[]) {
  for (const c of o.children) {
    if (c.userData.moves) continue
    out.push(c)
    collect(c, out)
  }
}

/** Merges what it can under `root`, adds the result to it and hides the originals. Returns the undo. */
export function batchStatic(root: Object3D): () => void {
  root.updateWorldMatrix(true, true)
  const inverse = root.matrixWorld.clone().invert()
  const all: Object3D[] = []
  collect(root, all)
  const groups = new Map<string, Mesh<BufferGeometry, Flat>[]>()
  for (const o of all) {
    if (!mergeable(o)) continue
    const key = signature(o)
    groups.get(key)?.push(o) ?? groups.set(key, [o])
  }

  const made: Mesh<BufferGeometry, Flat>[] = []
  const hidden: Object3D[] = []
  const local = new Matrix4()
  const inst = new Matrix4()
  for (const meshes of groups.values()) {
    if (meshes.length < 2) continue
    const parts: BufferGeometry[] = []
    for (const mesh of meshes) {
      local.multiplyMatrices(inverse, mesh.matrixWorld)
      const im = mesh as unknown as InstancedMesh
      if (im.isInstancedMesh) {
        for (let i = 0; i < im.count; i++) {
          im.getMatrixAt(i, inst)
          const tint = im.instanceColor ? new Color().fromBufferAttribute(im.instanceColor, i) : null
          parts.push(bake(mesh, inst.premultiply(local), tint))
        }
      } else parts.push(bake(mesh, local, null))
    }
    const geometry = mergeGeometries(parts)
    parts.forEach((p) => p.dispose())
    if (!geometry) continue
    const merged = new Mesh(geometry, sharedMaterial(meshes[0]!.material))
    merged.castShadow = meshes[0]!.castShadow
    merged.receiveShadow = meshes[0]!.receiveShadow
    merged.matrixAutoUpdate = false
    merged.matrixWorldNeedsUpdate = true
    made.push(merged)
    for (const mesh of meshes) {
      mesh.visible = false
      hidden.push(mesh)
    }
  }
  if (made.length) root.add(...made)
  // Their matrices are final: no need to rebuild them every frame.
  const frozen = all.filter((o) => o.matrixAutoUpdate)
  for (const o of frozen) o.matrixAutoUpdate = false

  return () => {
    for (const o of hidden) o.visible = true
    for (const o of frozen) o.matrixAutoUpdate = true
    for (const m of made) {
      root.remove(m)
      m.geometry.dispose()
      m.material.dispose()
    }
  }
}
