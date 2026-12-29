import type { Mesh, Vec } from './mesh'

/** Builds shapes out of simple solids. Solids stay apart, even where they touch. */
export class Solids {
  readonly points: Vec[] = []
  readonly faces: number[] = []
  readonly pieces: number[] = []
  readonly names: string[] = ['']
  /** Moves what's added next to its place. */
  place: (p: Vec) => Vec = (p) => p

  /** What's added from here on is one part. */
  part(name: string) {
    this.names.push(name)
  }

  private add(points: Vec[], faces: number[][]) {
    const first = this.points.length
    this.points.push(...points.map(this.place))
    for (const face of faces) {
      for (let i = 2; i < face.length; i++) {
        this.faces.push(first + face[0], first + face[i - 1], first + face[i])
        this.pieces.push(this.names.length - 1)
      }
    }
  }

  box(x: number, y: number, z: number, w: number, d: number, h: number) {
    this.prism([[x, y], [x + w, y], [x + w, y + d], [x, y + d]], z, h)
  }

  /** An outline without dents, given anticlockwise and raised to a height. */
  prism(outline: [number, number][], z: number, h: number) {
    const n = outline.length
    const ring = outline.map((_, i) => i)
    this.add(
      [...outline.map(([x, y]): Vec => [x, y, z]), ...outline.map(([x, y]): Vec => [x, y, z + h])],
      [[...ring].reverse(), ring.map((i) => i + n), ...ring.map((i) => [i, (i + 1) % n, ((i + 1) % n) + n, i + n])],
    )
  }

  /** An outline of distances and heights turned round an upright axis, from the bottom up on the outside. */
  turn(x: number, y: number, profile: [number, number][], segments = 24, isClosed = false) {
    const points: Vec[] = []
    const rings = profile.map(([r, z]) => {
      if (r < 1e-9) return Array.from({ length: segments }, () => points.push([x, y, z]) - 1).fill(points.length - segments)
      return Array.from({ length: segments }, (_, i) => {
        const a = (i / segments) * Math.PI * 2
        return points.push([x + Math.cos(a) * r, y + Math.sin(a) * r, z]) - 1
      })
    })
    const faces: number[][] = []
    const count = isClosed ? rings.length : rings.length - 1
    for (let k = 0; k < count; k++) {
      const [low, high] = [rings[k], rings[(k + 1) % rings.length]]
      for (let i = 0; i < segments; i++) {
        const j = (i + 1) % segments
        if (low[i] !== low[j]) faces.push([low[i], low[j], high[j]])
        if (high[i] !== high[j]) faces.push([low[i], high[j], high[i]])
      }
    }
    this.add(points, faces)
  }

  cylinder(x: number, y: number, z: number, r: number, h: number, top = r, segments = 24) {
    this.turn(x, y, [[0, z], [r, z], [top, z + h], [0, z + h]], segments)
  }

  ball(x: number, y: number, z: number, r: number, stretch: Vec = [1, 1, 1], segments = 20) {
    const { place } = this
    this.place = ([a, b, c]) => place([x + a * stretch[0], y + b * stretch[1], z + c * stretch[2]])
    const rows = segments / 2
    this.turn(0, 0, Array.from({ length: rows + 1 }, (_, i) => [i % rows === 0 ? 0 : Math.sin((i / rows) * Math.PI) * r, -Math.cos((i / rows) * Math.PI) * r]), segments)
    this.place = place
  }

  /** Something flat, such as a leaf. */
  sheet(...points: Vec[]) {
    this.add(points, [points.map((_, i) => i)])
  }

  /** A line on a surface, as a triangle too thin to see. */
  line(a: Vec, b: Vec) {
    this.add([a, b, [b[0] + 1e-7, b[1] + 1e-7, b[2]]], [[0, 1, 2]])
  }

  mesh(): Mesh {
    return { points: this.points, faces: Uint32Array.from(this.faces), pieces: Uint32Array.from(this.pieces), names: this.names }
  }
}
