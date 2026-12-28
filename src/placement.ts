/** All positions and sizes are in Wall units. At full size, one unit is one CSS pixel. */
export const WALL_WIDTH = 1200

/** The width and the height of a Note. */
export const NOTE_SIZES = { small: 140, medium: 170, large: 230 }

export type NoteSize = keyof typeof NOTE_SIZES

/** The top left corner of a Note, before its tilt. */
export type Position = { x: number; y: number }

/** The place that a Note takes on the Wall. */
export type Space = Position & { size: NoteSize }

/** Six medium Notes fill one row exactly: 2 × 30 + 6 × 170 + 5 × 24 = 1200. */
const EDGE = 30
const GAP = 24

/** The entry form covers this place on a wide screen, so no Note goes there on any screen. */
export const ENTRY_POSITION: Position = { x: EDGE, y: EDGE }

/** The entry form is as large as a medium Note, and always stays that large. */
const ENTRY: Space = { ...ENTRY_POSITION, size: 'medium' }

/**
 * The first free space for a new Note, which is medium, from left to right and then down. The other Notes can be
 * anywhere on the Wall, so this looks for real gaps and not for free places in a grid.
 */
export function firstFreeSpace(notes: readonly Space[]): Position {
  const taken = [ENTRY, ...notes].sort((a, b) => a.x - b.x)
  /** From the start of a Note to the first free place after it. */
  const step = (size: NoteSize) => NOTE_SIZES[size] + GAP
  const added = step('medium')
  // The first free space touches the top edge or the bottom of something above it.
  const rows = [EDGE, ...taken.map((other) => other.y + step(other.size))].filter((y) => y >= EDGE)
  rows.sort((a, b) => a - b)

  for (const y of rows) {
    let x = EDGE
    for (const other of taken) {
      if (other.y >= y + added || y >= other.y + step(other.size)) continue
      if (other.x >= x + added) break
      x = Math.max(x, other.x + step(other.size))
    }
    if (x + NOTE_SIZES.medium <= WALL_WIDTH - EDGE) return { x, y }
  }
  throw new Error('Unreachable: the space below the lowest Note is always free.')
}

/**
 * The nearest place where the whole Note is inside the left, right, and top edges, with the corners
 * that its tilt turns outward. There is no bottom edge, because the Wall grows.
 */
export function insideEdges({ x, y }: Position, { size, tilt }: { size: NoteSize; tilt: number }): Position {
  const length = NOTE_SIZES[size]
  const angle = (Math.abs(tilt) * Math.PI) / 180
  const corner = Math.ceil((length / 2) * (Math.cos(angle) + Math.sin(angle) - 1))
  return {
    x: Math.max(corner, Math.min(x, WALL_WIDTH - length - corner)),
    y: Math.max(corner, y),
  }
}

/** The Wall ends below its lowest Note, or below the entry form if that is lower. */
export function wallHeight(notes: readonly Space[]): number {
  return Math.max(...[ENTRY, ...notes].map(({ y, size }) => y + NOTE_SIZES[size])) + EDGE
}
