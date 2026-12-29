import { type Mesh, meshFromTriangles, type ObjectStart, type Vec } from './mesh'
import { Solids } from './solids'

type Flange = { bore: number; hub: number; chamfer: number; rim: number; thickness: number; height: number }

/** A flange with six bolt holes and a hub, to try the tool without a file. */
export const sampleFlange = (): Mesh => meshFromTriangles(flange({ bore: 11, hub: 20, chamfer: 1.5, rim: 42, thickness: 10, height: 34 }))

/** The flange with what goes on it, for the exploded view. */
export function sampleAssembly(): Mesh {
  const corners: number[] = []
  const objects: ObjectStart[] = []
  const add = (name: string, more: number[], lift = 0) => {
    objects.push({ at: corners.length, name })
    more.forEach((c, i) => corners.push(i % 3 === 2 ? c + lift : c))
  }
  const solid = (name: string, build: (s: Solids) => void) => {
    const s = new Solids()
    build(s)
    add(name, s.faces.flatMap((id) => s.points[id]))
  }
  const hexagon = (x: number, y: number, r: number) => Array.from({ length: 6 }, (_, i): [number, number] => [x + r * Math.cos((i * Math.PI) / 3), y + r * Math.sin((i * Math.PI) / 3)])
  const bolts = Array.from({ length: 6 }, (_, i) => ((i + 0.5) * Math.PI) / 3).map((a) => [31 * Math.cos(a), 31 * Math.sin(a)])
  solid('Shaft', (s) => s.turn(0, 0, [[0, -10], [15, -10], [16, -9], [16, 0], [10.8, 0], [10.8, 34], [7.5, 34], [7.5, 46], [6.5, 47], [0, 47]], 48))
  add('Flange', flange({ bore: 11, hub: 20, chamfer: 1.5, rim: 42, thickness: 10, height: 34 }))
  add('Gasket', flange({ bore: 20.5, hub: 22, chamfer: 0, rim: 42, thickness: 1.5, height: 1.5 }), 10)
  solid('Ball bearing', (s) => s.turn(0, 0, [[20.2, 13], [23, 13], [23, 14], [25.5, 14], [25.5, 13], [28, 13], [28, 20], [25.5, 20], [25.5, 19], [23, 19], [23, 20], [20.2, 20]].map(([r, z]): [number, number] => [r - 0.1, z + 10.5]), 48, true))
  add('Cover', flange({ bore: 20.6, hub: 27, chamfer: 1, rim: 42, thickness: 6, height: 12 }), 11.5)
  for (const [x, y] of bolts) solid('Washer M6', (s) => s.turn(x, y, [[3.3, 17.5], [6.4, 17.5], [6.4, 18.7], [3.3, 18.7]], 24, true))
  for (const [x, y] of bolts) solid('Bolt M6 x 20', (s) => {
    s.turn(x, y, [[0, -1], [2.4, -1], [3, -0.4], [3, 18.7], [0, 18.7]], 20)
    s.prism(hexagon(x, y, 5.6), 18.7, 4)
  })
  solid('Washer M14', (s) => s.turn(0, 0, [[7.8, 34], [14, 34], [14, 36], [7.8, 36]], 40, true))
  solid('Nut M14', (s) => {
    s.prism(hexagon(0, 0, 12.5), 36, 7)
    s.turn(0, 0, [[7.5, 43.01], [7.5, 43.02]], 32)
  })
  return meshFromTriangles(corners, objects)
}

function flange({ bore, hub, chamfer, rim, thickness, height }: Flange): number[] {
  const [bolts, segments] = [6, 72]
  const [pitch, hole] = [31, 4]
  const corners: number[] = []
  const triangle = (...points: Vec[]) => corners.push(...points.flat())
  const at = (r: number, step: number, z: number): Vec => {
    const a = ((step % segments) / segments) * Math.PI * 2
    return [r * Math.cos(a), r * Math.sin(a), z]
  }

  // Walls and rings: turn the outline around the axis.
  const revolve = (from: [number, number], to: [number, number]) => {
    for (let i = 0; i < segments; i++) {
      const [a, b] = [at(from[0], i, from[1]), at(from[0], i + 1, from[1])]
      const [c, d] = [at(to[0], i, to[1]), at(to[0], i + 1, to[1])]
      triangle(a, b, d)
      triangle(a, d, c)
    }
  }
  revolve([rim, 0], [rim, thickness])
  revolve([hub, thickness], [hub, height - chamfer])
  revolve([hub, height - chamfer], [hub - chamfer, height])
  revolve([hub - chamfer, height], [bore, height])
  revolve([bore, height], [bore, 0])

  // Flat rings with holes, one slice per bolt.
  const perBolt = segments / bolts
  const drilled = (inner: number, z: number, isTop: boolean) => {
    for (let bolt = 0; bolt < bolts; bolt++) {
      const first = bolt * perBolt
      const angle = ((first + perBolt / 2) / segments) * Math.PI * 2
      const centre: Vec = [pitch * Math.cos(angle), pitch * Math.sin(angle), z]
      const edge: Vec[] = []
      const sides = [1, 2, 3, 4, 5].map((k) => rim + ((inner - rim) * k) / 6)
      for (let i = 0; i <= perBolt; i++) edge.push(at(rim, first + i, z))
      for (const r of sides) edge.push(at(r, first + perBolt, z))
      for (let i = perBolt; i >= 0; i--) edge.push(at(inner, first + i, z))
      for (const r of [...sides].reverse()) edge.push(at(r, first, z))
      const round = (k: number, level = z): Vec => {
        const a = (k / 24) * Math.PI * 2 + angle
        return [centre[0] + hole * Math.cos(a), centre[1] + hole * Math.sin(a), level]
      }
      const flat = (a: Vec, b: Vec, c: Vec) => (isTop ? triangle(a, b, c) : triangle(a, c, b))
      // Walk around both outlines together, always stepping on the one that's behind.
      const turn = (p: Vec) => {
        const a = Math.atan2(p[1] - centre[1], p[0] - centre[0]) - angle
        return ((a % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)
      }
      const start = edge.reduce((best, p, i) => (turn(p) < turn(edge[best]) ? i : best), 0)
      const loop = edge.map((_, i) => edge[(start + i) % edge.length])
      const angles = [...loop.map(turn), turn(loop[0]) + Math.PI * 2]
      for (let i = 0, k = 0; i < loop.length || k < 24; ) {
        const [outer, inside] = [loop[i % loop.length], round(k)]
        if (k >= 24 || (i < loop.length && angles[i + 1] <= ((k + 1) / 24) * Math.PI * 2)) {
          flat(inside, outer, loop[(i + 1) % loop.length])
          i++
        } else {
          flat(inside, outer, round(k + 1))
          k++
        }
      }
      if (isTop) {
        for (let k = 0; k < 24; k++) {
          const next = (k + 1) % 24
          triangle(round(k, 0), round(k, z), round(next, z))
          triangle(round(k, 0), round(next, z), round(next, 0))
        }
      }
    }
  }
  drilled(hub, thickness, true)
  drilled(bore, 0, false)
  return corners
}
