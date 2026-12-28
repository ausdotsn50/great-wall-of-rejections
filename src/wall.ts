import { firstFreeSpace, insideEdges, type Position, type Space } from './placement'

export const WHO_LIMIT = 60
export const DETAIL_LIMIT = 90
export const TITLE_LIMIT = 60

export const DEFAULT_TITLE = 'My wall of rejections'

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

/** White is only a choice of the person. */
export type NoteColor = (typeof NEW_NOTE_COLORS)[number] | 'white'

/** How the Note of a Rejection hangs on the Wall. */
export type Placement = Space & {
  /** In degrees, clockwise. */
  tilt: number
  color: NoteColor
}

export type PlacedRejection = Rejection & Placement

export type Background = 'cork' | 'brick' | 'chalkboard' | 'paper'

export type Wall = {
  version: 1
  /** The stacking order: a later Note covers an earlier one. */
  rejections: PlacedRejection[]
  /** True after the first deletion. A Wall that is empty again is not new, see `isNew`. */
  hasDeletions?: true
  /** Missing or empty until the person writes one, see `titleOf`. */
  title?: string
  /** Missing until the person picks one, see `backgroundOf`. */
  background?: Background
}

/** Returns a new Wall and does not change the given one. The store can run it more than once, on different Walls. */
export type WallChange = (wall: Wall) => Wall

export const emptyWall: Wall = { version: 1, rejections: [] }

/** True until the person adds the first Rejection. */
export function isNew(wall: Wall): boolean {
  return wall.rejections.length === 0 && !wall.hasDeletions
}

export function titleOf(wall: Wall): string {
  return wall.title || DEFAULT_TITLE
}

export function backgroundOf(wall: Wall): Background {
  return wall.background ?? 'cork'
}

/** What a person can change in the Wall itself, apart from its Notes. */
export type WallEdit = Pick<Wall, 'title' | 'background'>

/** Give only the parts that the person changed, so that a change to another part in another tab stays. */
export function editWall(edit: WallEdit): WallChange {
  return (wall) => ({
    ...wall,
    title: edit.title?.trim() ?? wall.title,
    background: edit.background ?? wall.background,
  })
}

/**
 * Chooses the place inside the change, so that it is free on the Wall that is saved at that moment.
 * The new Note also stays away from the places in `keepFree`.
 */
export function addRejection(rejection: Rejection, keepFree: readonly Space[] = []): WallChange {
  return (wall) => ({
    ...wall,
    rejections: [...wall.rejections, { ...rejection, ...newPlacement(wall.rejections, keepFree) }],
  })
}

/** What a person can change in the look of a Note. */
export type NoteLook = Pick<Placement, 'color' | 'size'>

/** The parts of a Rejection that a person can change. A part that is not given stays as it is. */
export type RejectionEdit = Partial<Omit<Rejection, 'id'> & NoteLook>

/**
 * Give only the parts that the person changed, so that a change to another part in another tab stays.
 * If the Rejection is deleted in the meantime, the edit does not bring it back.
 */
export function editRejection(id: string, edit: RejectionEdit): WallChange {
  return (wall) => ({
    ...wall,
    rejections: wall.rejections.map((rejection) => {
      if (rejection.id !== id) return rejection
      const edited = {
        ...rejection,
        who: edit.who?.trim() || rejection.who,
        detail: edit.detail?.trim() ?? rejection.detail,
        date: edit.date || rejection.date,
        color: edit.color ?? rejection.color,
        size: edit.size ?? rejection.size,
      }
      // The top left corner stays in its place, except where a bigger Note does not fit there.
      return { ...edited, ...insideEdges(edited, edited) }
    }),
  })
}

/** Moves a Note as near to the position as the edges allow, and brings it to the front. */
export function moveRejection(id: string, position: Position): WallChange {
  return moveToFront(id, () => position)
}

/** Like `moveRejection`, from the saved position at that moment. So moves in two tabs add up. */
export function moveRejectionBy(id: string, distance: Position): WallChange {
  return moveToFront(id, ({ x, y }) => ({ x: x + distance.x, y: y + distance.y }))
}

/** If the Rejection is deleted in the meantime, the move does not bring it back. */
function moveToFront(id: string, target: (current: Position) => Position): WallChange {
  return (wall) => {
    const moved = wall.rejections.find((rejection) => rejection.id === id)
    if (!moved) return wall
    const others = wall.rejections.filter((rejection) => rejection !== moved)
    return { ...wall, rejections: [...others, { ...moved, ...insideEdges(target(moved), moved) }] }
  }
}

/** A deletion of one Rejection, and the change that brings it back. */
export type Deletion = { remove: WallChange; undo: WallChange }

/**
 * `undo` brings back what the last run of `remove` took away, and not what the page showed: another
 * tab can edit the same Rejection just before the deletion is saved.
 */
export function deletionOf(id: string): Deletion {
  let removed: { rejection: PlacedRejection; below: Set<string>; above: Set<string> } | undefined
  return {
    remove(wall) {
      const index = wall.rejections.findIndex((rejection) => rejection.id === id)
      if (index < 0) return wall
      const order = wall.rejections.map((rejection) => rejection.id)
      removed = {
        rejection: wall.rejections[index]!,
        below: new Set(order.slice(0, index)),
        above: new Set(order.slice(index + 1)),
      }
      return { ...wall, hasDeletions: true, rejections: wall.rejections.toSpliced(index, 1) }
    },
    undo(wall) {
      if (!removed || wall.rejections.some((rejection) => rejection.id === id)) return wall
      const { rejection, below, above } = removed
      // Just below the lowest Note that covered it, or else just above the Notes that it covered.
      const firstAbove = wall.rejections.findIndex((other) => above.has(other.id))
      const index =
        firstAbove >= 0 ? firstAbove : wall.rejections.findLastIndex((other) => below.has(other.id)) + 1
      return { ...wall, rejections: wall.rejections.toSpliced(index, 0, rejection) }
    },
  }
}

/** Not random: a change can run more than once, and the Note must look the same each time. */
export function newPlacement(
  rejections: readonly PlacedRejection[],
  keepFree: readonly Space[] = [],
): Placement {
  const count = rejections.length
  return {
    size: 'medium',
    ...firstFreeSpace([...rejections, ...keepFree]),
    tilt: (((count * 37) % 9) - 4) * 0.9,
    color: NEW_NOTE_COLORS[count % NEW_NOTE_COLORS.length]!,
  }
}
