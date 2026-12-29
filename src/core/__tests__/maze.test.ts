import { describe, expect, it } from 'vitest'
import { planMaze, solveMaze } from '../pattern-maze'
import { createRandom } from '../pattern-tools'

describe('maze', () => {
  it('has exactly one way through, whatever its shape', () => {
    for (let seed = 0; seed < 10; seed++) {
      // A ring with a hole, and a loose corner that can't be reached.
      const isIn = (x: number, y: number) => (Math.hypot(x - 15, y - 15) < 14 && Math.hypot(x - 15, y - 15) > 4) || (x < 2 && y < 2)
      const maze = planMaze(31, 31, isIn, createRandom(seed))
      const squares = Array.from({ length: 31 * 31 }, (_, i) => [i % 31, Math.floor(i / 31)] as const).filter(([x, y]) => maze.isIn(x, y))
      expect(maze.isIn(0, 0)).toBe(false)
      // As many openings as squares less one, and all joined: no loops, no islands.
      const inside = [...maze.open].filter((side) => maze.isIn(Number(side.split(',')[0]), Number(side.split(',')[1])))
      expect(inside).toHaveLength(squares.length - 1)
      for (const end of squares) expect(solveMaze({ ...maze, end: [...end] })[0]).toEqual(maze.start)
      const path = solveMaze(maze)
      expect(path.length).toBeGreaterThan(20)
      path.slice(1).forEach(([x, y], i) => expect(Math.abs(x - path[i][0]) + Math.abs(y - path[i][1])).toBe(1))
    }
  })
})
