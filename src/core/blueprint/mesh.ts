export type Vec = [number, number, number]

/** A shape made of triangles, with every corner stored once. */
export type Mesh = {
  points: Vec[]
  /** Three point numbers per triangle. */
  faces: Uint32Array
  /** Which part of the file each triangle belongs to, when it says so, and what the parts are called. */
  pieces?: Uint32Array
  names?: string[]
}

const MAX_TRIANGLES = 1_500_000

/** Where in a file's list of numbers each of its objects starts. */
export type ObjectStart = { at: number; name: string }

/** Joins the loose triangles of a file into one shape. Objects are kept apart, even where they touch. */
export function meshFromTriangles(corners: Float64Array | number[], objects: ObjectStart[] = []): Mesh {
  if (corners.length === 0) throw new Error('There is no 3D shape in this file.')
  if (corners.length / 9 > MAX_TRIANGLES) {
    throw new Error('This model has too many triangles. Export it with a coarser mesh.')
  }
  const [min, max]: Vec[] = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]]
  for (let i = 0; i < corners.length; i++) {
    const c = corners[i]
    if (!Number.isFinite(c)) throw new Error('This file is damaged.')
    if (c < min[i % 3]) min[i % 3] = c
    if (c > max[i % 3]) max[i % 3] = c
  }
  const tolerance = Math.max(max[0] - min[0], max[1] - min[1], max[2] - min[2], 1e-9) / 100_000
  const seen = new Map<number, number>()
  const points: Vec[] = []
  const faces: number[] = []
  const pieces: number[] = []
  let object = -1
  for (let i = 0; i < corners.length; i += 9) {
    while (object + 1 < objects.length && objects[object + 1].at <= i) {
      object++
      seen.clear()
    }
    const ids = [0, 3, 6].map((k) => {
      const p: Vec = [corners[i + k], corners[i + k + 1], corners[i + k + 2]]
      const [a, b, c] = p.map((value, axis) => Math.round((value - min[axis]) / tolerance))
      const key = a + b * 131072 + c * 17179869184
      let id = seen.get(key)
      if (id === undefined) {
        id = points.length
        seen.set(key, id)
        points.push(p)
      }
      return id
    })
    if (ids[0] !== ids[1] && ids[1] !== ids[2] && ids[2] !== ids[0]) {
      faces.push(...ids)
      pieces.push(object)
    }
  }
  const mesh = { points, faces: Uint32Array.from(faces) }
  if (objects.length < 2) return mesh
  return { ...mesh, pieces: Uint32Array.from(pieces), names: objects.map(({ name }) => name) }
}

export const boundsOf = ({ points }: Mesh): { min: Vec; max: Vec } => {
  const [min, max]: Vec[] = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]]
  for (const p of points) {
    for (let axis = 0; axis < 3; axis++) {
      min[axis] = Math.min(min[axis], p[axis])
      max[axis] = Math.max(max[axis], p[axis])
    }
  }
  return { min, max }
}

/** Volume in mm³ and surface in mm². The volume is null when the shape has gaps. */
export function measure({ points, faces }: Mesh): { volume: number | null; surface: number } {
  let volume = 0
  let surface = 0
  const uses = new Map<number, number>()
  const origin = points[0]
  for (let i = 0; i < faces.length; i += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => points[faces[i + k]].map((x, axis) => x - origin[axis]) as Vec)
    const n = cross(minus(b, a), minus(c, a))
    surface += Math.hypot(...n) / 2
    volume += dot(a, n) / 6
    for (let k = 0; k < 3; k++) {
      const [p, q] = [faces[i + k], faces[i + ((k + 1) % 3)]]
      const key = Math.min(p, q) * points.length + Math.max(p, q)
      uses.set(key, (uses.get(key) ?? 0) + (p < q ? 1 : -1))
    }
  }
  const isClosed = [...uses.values()].every((n) => n === 0)
  return { volume: isClosed ? Math.abs(volume) : null, surface }
}

/** Turns the shape in quarter steps: first on its feet, then tipped over. */
export function turnMesh({ points, ...rest }: Mesh, turns: number, tips: number): Mesh {
  const turned = points.map((p): Vec => {
    let [x, y, z] = p
    for (let i = 0; i < tips; i++) [y, z] = [-z, y]
    for (let i = 0; i < turns; i++) [x, y] = [-y, x]
    return [x, y, z]
  })
  return { points: turned, ...rest }
}

export const minus = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
export const dot = (a: Vec, b: Vec): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
export const cross = (a: Vec, b: Vec): Vec => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
]
