import { firstFreeSpace, type Position } from './placement'

export const WHO_LIMIT = 60
export const DETAIL_LIMIT = 90

export type Rejection = {
  id: string
  who: string
  /** Empty when the person gave no Detail. */
  detail: string
  /** A calendar day in local time, as YYYY-MM-DD. */
  date: string
}

/** The colors that a new Note gets, in turn. */
const NEW_NOTE_COLORS = ['yellow', 'pink', 'green', 'blue', 'orange'] as const

export type NoteColor = (typeof NEW_NOTE_COLORS)[number]

/** How the Note of a Rejection hangs on the Wall. */
export type Placement = Position & {
  /** In degrees, clockwise. */
  tilt: number
  color: NoteColor
}

export type PlacedRejection = Rejection & Placement

export type Wall = {
  version: 1
  /** Oldest entry first. */
  rejections: PlacedRejection[]
}

/** A pure function: the store can run it more than once, on different Walls. */
export type WallChange = (wall: Wall) => Wall

export const emptyWall: Wall = { version: 1, rejections: [] }

/** Chooses the place inside the change, so that it is free on the Wall that is saved at that moment. */
export function addRejection(rejection: Rejection): WallChange {
  return (wall) => ({
    ...wall,
    rejections: [...wall.rejections, { ...rejection, ...newPlacement(wall.rejections) }],
  })
}

/** Not random: a change can run more than once, and the Note must look the same each time. */
export function newPlacement(rejections: readonly PlacedRejection[]): Placement {
  const count = rejections.length
  return {
    ...firstFreeSpace(rejections),
    tilt: (((count * 37) % 9) - 4) * 0.9,
    color: NEW_NOTE_COLORS[count % NEW_NOTE_COLORS.length]!,
  }
}
