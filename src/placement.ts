/** All positions and sizes are in Wall units. At full size, one unit is one CSS pixel. */
export const WALL_WIDTH = 1200

/** The width and the height of a Note. */
export const NOTE_SIZES = { small: 140, medium: 170, large: 230 }

export type NoteSize = keyof typeof NOTE_SIZES

/** The width and the height of every sticker. */
export const STICKER_SIZE = 110

const SIZES = { ...NOTE_SIZES, sticker: STICKER_SIZE }

/** The top left corner of a Note or a sticker, before its tilt. */
export type Position = { x: number; y: number }

/** The place that a Note or a sticker takes on the Wall. */
export type Space = Position & { size: keyof typeof SIZES }

/** What holds a Note on the Wall, apart from its own glue. */
export type Attachment = 'none' | 'pin' | 'tape'

/** What decides how much room a Note or a sticker needs at an edge. */
export type Footprint = { size: Space['size']; tilt: number; attachment?: Attachment }

/** Six medium Notes fill one row exactly: 2 × 30 + 6 × 170 + 5 × 24 = 1200. */
const EDGE = 30
const GAP = 24

/** The entry form covers this place on a wide screen, so no Note goes there on any screen. */
export const ENTRY_POSITION: Position = { x: EDGE, y: EDGE }

/** The entry form is as large as a medium Note, and always stays that large. */
const ENTRY: Space = { ...ENTRY_POSITION, size: 'medium' }

/**
 * The first free space for a new Note, which is medium, from left to right and then down. The other Notes and
 * the stickers can be anywhere on the Wall, so this looks for real gaps and not for free places in a grid.
 */
export function firstFreeSpace(spaces: readonly Space[]): Position {
  const taken = [ENTRY, ...spaces].sort((a, b) => a.x - b.x)
  /** From the start of a Note or a sticker to the first free place after it. */
  const step = (size: Space['size']) => SIZES[size] + GAP
  const added = step('medium')
  // The first free space touches the top edge or the bottom of something above it.
  const bottoms = taken.map((other) => other.y + step(other.size)).filter((y) => y > EDGE)
  // Many Notes end at the same height, and one look at each row is enough.
  const rows = [EDGE, ...new Set(bottoms)].sort((a, b) => a - b)

  for (const y of rows) {
    let x = EDGE
    for (const other of taken) {
      if (other.y >= y + added || y >= other.y + step(other.size)) continue
      if (other.x >= x + added) break
      x = Math.max(x, other.x + step(other.size))
    }
    if (x + NOTE_SIZES.medium <= WALL_WIDTH - EDGE) return { x, y }
  }
  throw new Error('Unreachable: the space below the lowest Note or sticker is always free.')
}

/**
 * More than 1000 rows of Notes. The Wall grows, so a person never reaches it, but a backup file can say anything,
 * and a browser cannot show a page of any height.
 */
const LOWEST_EDGE = 200_000

/** A pin and tape stick out above their Note by less than this, also with a tilt. */
const ATTACHMENT_OVERHANG = 12

/**
 * The nearest place where the whole Note or sticker is inside the edges, with its pin or
 * tape and the corners that its tilt turns outward. The Wall grows, so the bottom edge is very far down.
 */
export function insideEdges({ x, y }: Position, { size, tilt, attachment = 'none' }: Footprint): Position {
  const length = SIZES[size]
  const angle = (Math.abs(tilt) * Math.PI) / 180
  const corner = Math.ceil((length / 2) * (Math.cos(angle) + Math.sin(angle) - 1))
  return {
    x: Math.max(corner, Math.min(x, WALL_WIDTH - length - corner)),
    y: Math.max(corner, attachment === 'none' ? 0 : ATTACHMENT_OVERHANG, Math.min(y, LOWEST_EDGE - length - corner)),
  }
}

/** A part of the Wall. */
export type Area = Position & { width: number; height: number }

/** The free space that a new sticker keeps beside the others, if there is room. */
const STICKER_GAP = 10
/** The distance between two places that a new sticker tries. */
const STICKER_STEP = 20

/**
 * The place for a new sticker in the part of the Wall that the person sees: near the middle, but beside
 * the other stickers and the entry form. If the part is full, it covers as little of them as possible.
 * It can cover a Note.
 */
export function spaceForSticker(visible: Area, stickers: readonly Position[]): Position {
  const taken: Space[] = [ENTRY, ...stickers.map(({ x, y }) => ({ x, y, size: 'sticker' as const }))]
  let best = { x: 0, y: 0, room: -Infinity, way: Infinity }
  for (const x of tries(visible.x, visible.width)) {
    for (const y of tries(visible.y, visible.height)) {
      const gaps = taken.map((other) =>
        Math.max(
          other.x - x - STICKER_SIZE,
          x - other.x - SIZES[other.size],
          other.y - y - STICKER_SIZE,
          y - other.y - SIZES[other.size],
        ),
      )
      const room = Math.min(STICKER_GAP, ...gaps)
      const way = Math.hypot(x - middle(visible.x, visible.width), y - middle(visible.y, visible.height))
      if (room > best.room || (room === best.room && way < best.way)) best = { x, y, room, way }
    }
  }
  return insideEdges(best, { size: 'sticker', tilt: 0 })
}

/** Where a sticker starts if its center is in the middle. */
function middle(start: number, length: number) {
  return Math.round(start + (length - STICKER_SIZE) / 2)
}

/** The middle, and the places on both sides of it where the whole sticker still fits. */
function tries(start: number, length: number): number[] {
  const steps = Math.max(0, Math.floor((length - STICKER_SIZE) / 2 / STICKER_STEP))
  return Array.from({ length: 2 * steps + 1 }, (_, index) => middle(start, length) + (index - steps) * STICKER_STEP)
}

/** The Wall ends below its lowest Note or sticker, or below the entry form if that is lower. */
export function wallHeight(spaces: readonly Space[]): number {
  return Math.max(...[ENTRY, ...spaces].map(({ y, size }) => y + SIZES[size])) + EDGE
}
