/** Squares are 0 to 63: a1 is 0, h1 is 7, a8 is 56. Pieces are letters, capitals for white. */
export type Move = { from: number; to: number; piece: string; isCapture: boolean; text: string }
export type Game = { tags: Record<string, string>; moves: Move[]; board: string[]; result: string }

const START = 'RNBQKBNRPPPPPPPP                                pppppppprnbqkbnr'
const STEPS: Record<string, number[][]> = {
  N: [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]],
  B: [[1, 1], [1, -1], [-1, 1], [-1, -1]],
  R: [[1, 0], [-1, 0], [0, 1], [0, -1]],
}
STEPS.Q = STEPS.K = [...STEPS.B, ...STEPS.R]

const isWhite = (piece: string) => piece !== ' ' && piece === piece.toUpperCase()

/** Whether a piece can get from one square to another, not minding its own king. */
function reaches(board: string[], from: number, to: number, enPassant: number): boolean {
  const piece = board[from]
  const kind = piece.toUpperCase()
  const [x, y, u, v] = [from % 8, from >> 3, to % 8, to >> 3]
  if (board[to] !== ' ' && isWhite(board[to]) === isWhite(piece)) return false
  if (kind === 'P') {
    const way = isWhite(piece) ? 1 : -1
    if (x !== u) return Math.abs(x - u) === 1 && v - y === way && (board[to] !== ' ' || to === enPassant)
    if (board[to] !== ' ') return false
    return v - y === way || (v - y === 2 * way && y === (way > 0 ? 1 : 6) && board[from + 8 * way] === ' ')
  }
  return STEPS[kind].some(([dx, dy]) => {
    const far = kind === 'N' || kind === 'K' ? 1 : 7
    for (let i = 1; i <= far; i++) {
      const [a, b] = [x + dx * i, y + dy * i]
      if (a < 0 || b < 0 || a > 7 || b > 7) return false
      if (b * 8 + a === to) return true
      if (board[b * 8 + a] !== ' ') return false
    }
    return false
  })
}

const isInCheck = (board: string[], white: boolean) => {
  const king = board.indexOf(white ? 'K' : 'k')
  return king >= 0 && board.some((piece, i) => piece !== ' ' && isWhite(piece) !== white && reaches(board, i, king, -1))
}

/** Plays through a game written the usual way (PGN), checking every move. */
export function readGame(text: string): Game {
  const tags = Object.fromEntries([...text.matchAll(/\[(\w+)\s+"([^"]*)"\]/g)].map(([, key, value]) => [key, value]))
  let body = text.replace(/\[\w+\s+"[^"]*"\]/g, ' ').replace(/\{[^}]*\}/g, ' ').replace(/;[^\n]*/g, ' ')
  // Side lines may hold side lines of their own.
  for (let before = ''; before !== body; ) {
    before = body
    body = body.replace(/\([^()]*\)/g, ' ')
  }
  const words = body.replace(/\d+\.+/g, ' ').replace(/\$\d+/g, ' ').split(/\s+/).filter(Boolean)
  const board = [...START]
  const moves: Move[] = []
  let result = tags.Result ?? ''
  let enPassant = -1
  for (const word of words) {
    if (/^(1-0|0-1|1\/2-1\/2|\*)$/.test(word)) {
      result = word
      break
    }
    const white = moves.length % 2 === 0
    const where = `Move ${Math.floor(moves.length / 2) + 1}${white ? '' : ' (black)'}: "${word}"`
    const clean = word.replace(/[+#!?]+$/, '')
    const own = (letter: string) => (white ? letter : letter.toLowerCase())
    if (/^[O0]-[O0](-[O0])?$/.test(clean)) {
      const home = white ? 0 : 56
      const isLong = clean.length > 3
      const [to, rook, rookTo] = isLong ? [home + 2, home, home + 3] : [home + 6, home + 7, home + 5]
      if (board[home + 4] !== own('K') || board[rook] !== own('R')) throw new Error(`${where} is not possible.`)
      board[home + 4] = board[rook] = ' '
      board[to] = own('K')
      board[rookTo] = own('R')
      moves.push({ from: home + 4, to, piece: own('K'), isCapture: false, text: word })
      enPassant = -1
      continue
    }
    const parts = /^([KQRBN])?([a-h])?([1-8])?x?([a-h])([1-8])(?:=?([QRBN]))?$/.exec(clean)
    if (!parts) throw new Error(`${where} is not a move.`)
    const [, kind = 'P', file, rank, toFile, toRank, promotion] = parts
    const to = 'abcdefgh'.indexOf(toFile) + (Number(toRank) - 1) * 8
    const from = board.findIndex((piece, i) => {
      if (piece !== own(kind)) return false
      if ((file && 'abcdefgh'[i % 8] !== file) || (rank && (i >> 3) + 1 !== Number(rank))) return false
      if (!reaches(board, i, to, enPassant)) return false
      // A piece that shields its king can't be the one that moved.
      const after = [...board]
      after[to] = piece
      after[i] = ' '
      if (kind === 'P' && to === enPassant) after[to + (white ? -8 : 8)] = ' '
      return !isInCheck(after, white)
    })
    if (from < 0) throw new Error(`${where} is not possible.`)
    const isPassing = kind === 'P' && to === enPassant
    moves.push({ from, to, piece: board[from], isCapture: board[to] !== ' ' || isPassing, text: word })
    if (isPassing) board[to + (white ? -8 : 8)] = ' '
    board[to] = promotion ? own(promotion) : board[from]
    board[from] = ' '
    enPassant = kind === 'P' && Math.abs(to - from) === 16 ? (to + from) / 2 : -1
  }
  return { tags, moves, board, result }
}
