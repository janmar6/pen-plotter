import { type Mesh, meshFromTriangles, type Vec } from './mesh'

/** A flange with six bolt holes and a hub, to try the tool without a file. */
export function sampleFlange(): Mesh {
  const [bolts, segments] = [6, 72]
  const [bore, hub, chamfer, rim, pitch, hole] = [11, 20, 1.5, 42, 31, 4]
  const [thickness, height] = [10, 34]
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
  return meshFromTriangles(corners)
}
