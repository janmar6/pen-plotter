import { describe, expect, it } from 'vitest'
import { readGame } from '../chess-game'
import { defaultPattern } from '../generative-patterns'

const show = (board: string[]) => [7, 6, 5, 4, 3, 2, 1, 0].map((r) => board.slice(r * 8, r * 8 + 8).join('').replaceAll(' ', '.'))

describe('chess games', () => {
  it('plays the Opera Game to its famous mate', () => {
    const { board, moves, result, tags } = readGame(defaultPattern('chess', 1).texts!.pgn)
    expect(moves).toHaveLength(33)
    expect(result).toBe('1-0')
    expect(tags.White).toBe('Paul Morphy')
    expect(show(board)).toEqual(['.n.Rkb.r', 'p....ppp', '....q...', '....p.B.', '....P...', '........', 'PPP..PPP', '..K.....'])
  })

  it('handles castling, passing pawns, promotion, comments and side lines', () => {
    const { board, moves } = readGame('1. e4 {best (by test)} a6 2. e5 d5 3. exd6 (3. d4 e6 (3... c5)) 3... Nf6 $1 4. dxc7 Nd5 5. cxb8=Q Rxb8 6. Nf3 g6 7. Be2 Bg7 8. O-O O-O *')
    expect(moves[4].isCapture).toBe(true)
    expect(show(board)).toEqual(['.rbq.rk.', '.p..ppbp', 'p.....p.', '...n....', '........', '.....N..', 'PPPPBPPP', 'RNBQ.RK.'])
  })

  it('knows that a pinned piece cannot be the one that moved', () => {
    // The knight on c3 is pinned by the bishop, so Ne2 means the other one.
    const { moves } = readGame('1. d4 e6 2. Nc3 Bb4 3. e4 a6 4. Ne2')
    expect(moves[6].from).toBe(6)
  })

  it('says which move is wrong', () => {
    expect(() => readGame('1. e4 e5 2. Bb6')).toThrow('Move 2: "Bb6" is not possible.')
    expect(() => readGame('hello')).toThrow('is not a move')
  })
})
