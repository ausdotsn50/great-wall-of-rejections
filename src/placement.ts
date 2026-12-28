/** All positions and sizes are in Wall units. At full size, one unit is one CSS pixel. */
export const WALL_WIDTH = 1200
export const NOTE_SIZE = 170

/** The top left corner of a Note, before its tilt. */
export type Position = { x: number; y: number }

/** Six Notes fill one row exactly: 2 × 30 + 6 × 170 + 5 × 24 = 1200. */
const EDGE = 30
const GAP = 24

/** The entry form covers this place on a wide screen, so no Note goes there on any screen. */
export const ENTRY_POSITION: Position = { x: EDGE, y: EDGE }

/**
 * The first free space for a new Note, from left to right and then down. The other Notes can be
 * anywhere on the Wall, so this looks for real gaps and not for free places in a grid.
 */
export function firstFreeSpace(notes: readonly Position[]): Position {
  const taken = [ENTRY_POSITION, ...notes].sort((a, b) => a.x - b.x)
  const step = NOTE_SIZE + GAP
  // The first free space touches the top edge or the bottom of something above it.
  const rows = [EDGE, ...taken.map((other) => other.y + step)].filter((y) => y >= EDGE)
  rows.sort((a, b) => a - b)

  for (const y of rows) {
    let x = EDGE
    for (const other of taken) {
      if (Math.abs(other.y - y) >= step) continue
      if (other.x >= x + step) break
      x = Math.max(x, other.x + step)
    }
    if (x + NOTE_SIZE <= WALL_WIDTH - EDGE) return { x, y }
  }
  throw new Error('Unreachable: the space below the lowest Note is always free.')
}

/**
 * The nearest place where the whole Note is inside the left, right, and top edges, with the corners
 * that its tilt turns outward. There is no bottom edge, because the Wall grows.
 */
export function insideEdges({ x, y }: Position, tilt: number): Position {
  const angle = (Math.abs(tilt) * Math.PI) / 180
  const corner = Math.ceil((NOTE_SIZE / 2) * (Math.cos(angle) + Math.sin(angle) - 1))
  return {
    x: Math.max(corner, Math.min(x, WALL_WIDTH - NOTE_SIZE - corner)),
    y: Math.max(corner, y),
  }
}

/** The Wall ends below its lowest Note, or below the entry form if that is lower. */
export function wallHeight(notes: readonly Position[]): number {
  return Math.max(ENTRY_POSITION.y, ...notes.map((note) => note.y)) + NOTE_SIZE + EDGE
}
