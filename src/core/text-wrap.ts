/** Where one character sits on its own, before any line breaking. */
export type CharBox = {
  char: string
  /** Where its ink begins and ends, from the pen position. */
  inkStart: number
  inkEnd: number
  /** How far the next character moves along. */
  advance: number
}

/**
 * Splits text into lines of character positions. Breaks at spaces where possible,
 * and inside a word only when the word alone is wider than the box.
 */
export function wrapLines(chars: CharBox[], maxWidth = Infinity): number[][] {
  const lines: number[][] = []
  let line: number[] = []
  let start = 0
  let x = 0
  let i = 0

  const finish = (next: number) => {
    lines.push(line)
    line = []
    start = next
    x = 0
    i = next
  }
  while (i < chars.length) {
    const box = chars[i]
    if (box.char === '\n') {
      finish(i + 1)
      continue
    }
    const isSpace = /\s/.test(box.char)
    const width = x + box.inkEnd - (chars[start]?.inkStart ?? 0)
    if (!isSpace && i > start && width > maxWidth + 0.01) {
      let breakAt = i
      while (breakAt > start && !/\s/.test(chars[breakAt - 1].char)) breakAt--
      // No space to break at: split the word here instead.
      if (chars.slice(start, breakAt).every((c) => /\s/.test(c.char))) breakAt = i
      line = line.filter((index) => index < breakAt)
      while (line.length > 0 && /\s/.test(chars[line[line.length - 1]].char)) line.pop()
      finish(breakAt)
      continue
    }
    line.push(i)
    x += box.advance
    i++
  }
  lines.push(line)
  return lines
}
