import { describe, expect, it } from 'vitest'
import { BoxGeometry, Box3, Color, Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, Texture } from 'three'
import { batchStatic } from '../batch'

const box = (color: string, x: number, extra: object = {}) => {
  const m = new Mesh(new BoxGeometry(1, 1, 1), new MeshStandardMaterial({ color, ...extra }))
  m.position.x = x
  return m
}
const drawn = (g: Group) => {
  const out: Mesh[] = []
  g.traverseVisible((o) => (o as Mesh).isMesh && out.push(o as Mesh))
  return out
}

describe('batchStatic', () => {
  it('draws differently coloured solid meshes as one, in the same place', () => {
    const g = new Group()
    g.position.set(5, 0, 0)
    g.add(box('#ff0000', -3, { roughness: 0.2 }), box('#00ff00', 3, { roughness: 0.9 }))
    const before = new Box3().setFromObject(g)
    const undo = batchStatic(g)
    const [one, ...rest] = drawn(g)
    expect(rest).toHaveLength(0)
    expect(new Box3().setFromObject(one!).equals(before)).toBe(true)
    const c = one!.geometry.attributes.color!
    expect([c.getX(0), c.getY(0)]).toEqual([1, 0])
    expect(one!.geometry.attributes.aSurface!.getX(0)).toBeCloseTo(0.2)
    undo()
    expect(drawn(g)).toHaveLength(2)
  })

  it('leaves moving, see-through and differently textured meshes alone', () => {
    const g = new Group()
    const moving = new Group()
    moving.userData.moves = true
    moving.add(box('#fff', 0), box('#fff', 1))
    g.add(moving, box('#fff', 2, { transparent: true }), box('#fff', 3, { transparent: true }), box('#fff', 4, { map: new Texture() }), box('#fff', 5, { map: new Texture() }))
    batchStatic(g)
    expect(drawn(g)).toHaveLength(6)
  })

  it('keeps shadow settings apart', () => {
    const g = new Group()
    const a = box('#fff', 0), b = box('#fff', 1), c = box('#fff', 2)
    a.castShadow = b.castShadow = true
    g.add(a, b, c)
    batchStatic(g)
    expect(drawn(g).map((m) => m.castShadow).sort()).toEqual([false, true])
  })

  it('unrolls small instanced meshes with their own colours, brighter than white too', () => {
    const g = new Group()
    const im = new InstancedMesh(new BoxGeometry(), new MeshBasicMaterial({ color: new Color(2, 2, 2) }), 2)
    im.setMatrixAt(0, new Matrix4().makeTranslation(0, 0, 0))
    im.setMatrixAt(1, new Matrix4().makeTranslation(4, 0, 0))
    im.setColorAt(0, new Color(1, 0, 0))
    im.setColorAt(1, new Color(0, 1, 0))
    g.add(im, new Mesh(new BoxGeometry(), new MeshBasicMaterial()))
    batchStatic(g)
    const all = drawn(g)
    expect(all).toHaveLength(1)
    all[0]!.geometry.computeBoundingBox()
    expect(all[0]!.geometry.boundingBox!.max.x).toBeCloseTo(4.5)
    expect(all[0]!.geometry.attributes.color!.getX(0)).toBe(2)
  })
})
