/** One kind of block, such as an oak stair facing north. */
export type BlockState = { id: string; props: Record<string, string> }

export const AIR: BlockState = { id: 'air', props: {} }
export const isAir = (state: BlockState) => /^(cave_|void_)?air$/.test(state.id)
export const block = (id: string, props: Record<string, string> = {}): BlockState => ({ id, props })

/** Reads "minecraft:oak_stairs[facing=east,half=bottom]". */
export function parseState(text: string): BlockState {
  const [, id, list] = /^(?:minecraft:)?([^[]+)(?:\[(.*)\])?$/.exec(text) ?? [null, 'air', '']
  return { id, props: Object.fromEntries((list ?? '').split(',').filter(Boolean).map((p) => p.split('='))) }
}

const COMPASS = ['north', 'east', 'south', 'west']
/** Turns a direction clockwise by quarter turns; up and down stay. */
export const turnDirection = (direction: string, turns: number) => {
  const i = COMPASS.indexOf(direction)
  return i < 0 ? direction : COMPASS[(i + turns) % 4]
}
export const turnOrientation = (orientation: string, turns: number) =>
  orientation.split('_').map((d) => turnDirection(d, turns)).join('_')

/** Turns a position clockwise around the corner block. */
export function turnPosition(x: number, z: number, turns: number): [number, number] {
  for (let i = 0; i < turns; i++) [x, z] = [-z, x]
  return [x + 0, z + 0]
}

const turned = [1, 2, 3].map(() => new WeakMap<BlockState, BlockState>())

export function turnState(state: BlockState, turns: number): BlockState {
  if (turns % 4 === 0) return state
  const known = turned[(turns % 4) - 1]
  let result = known.get(state)
  if (!result) {
    const props: Record<string, string> = {}
    for (const [key, value] of Object.entries(state.props)) {
      if (key === 'axis') props.axis = turns % 2 && value !== 'y' ? (value === 'x' ? 'z' : 'x') : value
      else if (key === 'orientation') props.orientation = turnOrientation(value, turns)
      else props[turnDirection(key, turns)] = turnDirection(value, turns)
    }
    result = { id: state.id, props }
    known.set(state, result)
  }
  return result
}

/** A line between two points in blocks, seen only from the side it faces (always, if it has none). */
export type Wire = { points: [number, number, number][]; facing?: string }

/** A sparse world: x runs east, y up and z south, as in the game. */
export class Model {
  private readonly cells = new Map<number, BlockState>()
  /** Thin things you can look through, such as the bars of a cage. */
  readonly wires: Wire[] = []

  private static key = (x: number, y: number, z: number) => ((x + 1024) * 2048 + z + 1024) * 1024 + y + 512

  get(x: number, y: number, z: number): BlockState | undefined {
    return this.cells.get(Model.key(x, y, z))
  }

  set(x: number, y: number, z: number, state: BlockState) {
    if (isAir(state)) this.cells.delete(Model.key(x, y, z))
    else this.cells.set(Model.key(x, y, z), state)
  }

  get count() {
    return this.cells.size
  }

  forEach(visit: (x: number, y: number, z: number, state: BlockState) => void) {
    for (const [key, state] of this.cells) {
      const rest = Math.floor(key / 1024)
      visit(Math.floor(rest / 2048) - 1024, (key % 1024) - 512, (rest % 2048) - 1024, state)
    }
  }
}
