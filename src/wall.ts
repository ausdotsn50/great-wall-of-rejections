import {
  firstFreeSpace,
  insideEdges,
  spaceForSticker,
  type Area,
  type Attachment,
  type Footprint,
  type NoteSize,
  type Position,
  type Space,
} from './placement'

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
export type Placement = Position & {
  size: NoteSize
  /** In degrees, clockwise. */
  tilt: number
  color: NoteColor
  /** Missing until the person picks one, see `attachmentOf`. */
  attachment?: Attachment
}

export type PlacedRejection = Rejection & Placement

export type StickerKind =
  | 'star'
  | 'heart'
  | 'flame'
  | 'trophy'
  | 'medal'
  | 'flexed-arm'
  | 'coffee-cup'
  | 'broken-pencil'
  | 'paper-plane'
  | 'crying-face'
  | 'party-hat'
  | 'nope-stamp'

/** A decoration that belongs to the Wall, and not to a Note. It is not a Rejection. */
export type Sticker = Position & { id: string; kind: StickerKind }

/** What a person can move and delete on the Wall. The ids of Notes and stickers never repeat. */
export type WallItem = PlacedRejection | Sticker

export type Background = 'cork' | 'brick' | 'chalkboard' | 'paper'

/** The font of the title and of each Note. */
export type Handwriting = 'gochi-hand' | 'patrick-hand' | 'caveat'

export type Wall = {
  version: 1
  /** The stacking order: a later Note covers an earlier one. */
  rejections: PlacedRejection[]
  /** In their own stacking order, and all above every Note. Missing until the person adds one, see `stickersOf`. */
  stickers?: Sticker[]
  /** True after the first deletion of a Note. A Wall that is empty again is not new, see `isNew`. */
  hasDeletions?: true
  /** Missing or empty until the person writes one, see `titleOf`. */
  title?: string
  /** Missing until the person picks one, see `backgroundOf`. */
  background?: Background
  /** Missing until the person picks one, see `handwritingOf`. */
  handwriting?: Handwriting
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

export function attachmentOf({ attachment }: Pick<Placement, 'attachment'>): Attachment {
  return attachment ?? 'none'
}

export function stickersOf(wall: Wall): Sticker[] {
  return wall.stickers ?? []
}

/** All Notes and stickers, in the stacking order. */
export function itemsOf(wall: Wall): WallItem[] {
  return [...wall.rejections, ...stickersOf(wall)]
}

export function isSticker(item: WallItem): item is Sticker {
  return 'kind' in item
}

export function footprintOf(item: WallItem): Footprint & Space {
  return isSticker(item) ? { x: item.x, y: item.y, size: 'sticker', tilt: 0 } : item
}

/** The places of everything on the Wall. */
export function spacesOf(wall: Wall): Space[] {
  return itemsOf(wall).map(footprintOf)
}

export function handwritingOf(wall: Wall): Handwriting {
  return wall.handwriting ?? 'gochi-hand'
}

/** For a Wall from a backup. */
export function replaceWall(loaded: Wall): WallChange {
  return () => loaded
}

/** What a person can change in the Wall itself, apart from its Notes and stickers. */
export type WallEdit = Pick<Wall, 'title' | 'background' | 'handwriting'>

/** Give only the parts that the person changed, so that a change to another part in another tab stays. */
export function editWall(edit: WallEdit): WallChange {
  return (wall) => ({
    ...wall,
    title: edit.title?.trim() ?? wall.title,
    background: edit.background ?? wall.background,
    handwriting: edit.handwriting ?? wall.handwriting,
  })
}

/**
 * Chooses the place inside the change, so that it is free on the Wall that is saved at that moment.
 * The new Note also stays away from the places of the items in `keepFree`.
 */
export function addRejection(rejection: Rejection, keepFree: readonly WallItem[] = []): WallChange {
  return (wall) => ({
    ...wall,
    rejections: [...wall.rejections, { ...rejection, ...newPlacement(wall, keepFree) }],
  })
}

/** What a person can change in the look of a Note. */
export type NoteLook = Pick<Placement, 'color' | 'size' | 'attachment'>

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
        attachment: edit.attachment ?? rejection.attachment,
      }
      // The top left corner stays in its place, except where a bigger Note or its pin does not fit there.
      return { ...edited, ...insideEdges(edited, edited) }
    }),
  })
}

/**
 * Chooses the place inside the change, like `addRejection`. `visible` is the part of the Wall that the
 * person sees.
 */
export function addSticker(id: string, kind: StickerKind, visible: Area): WallChange {
  return (wall) => {
    const stickers = stickersOf(wall)
    return { ...wall, stickers: [...stickers, { id, kind, ...spaceForSticker(visible, stickers) }] }
  }
}

/** One of the two lists of the Wall. */
type List<Item extends WallItem> = {
  read: (wall: Wall) => Item[]
  write: (wall: Wall, items: Item[]) => Wall
}

const NOTES: List<PlacedRejection> = {
  read: (wall) => wall.rejections,
  write: (wall, rejections) => ({ ...wall, rejections }),
}

const STICKERS: List<Sticker> = {
  read: stickersOf,
  write: (wall, stickers) => ({ ...wall, stickers }),
}

/** Changes the list that has the Note or the sticker. If it is deleted in the meantime, nothing changes. */
function changeListOf(
  id: string,
  change: <Item extends WallItem>(items: Item[], index: number, list: List<Item>) => Item[],
): WallChange {
  return (wall) => {
    const run = <Item extends WallItem>(list: List<Item>) => {
      const items = list.read(wall)
      const index = items.findIndex((item) => item.id === id)
      return index < 0 ? undefined : list.write(wall, change(items, index, list))
    }
    return run(NOTES) ?? run(STICKERS) ?? wall
  }
}

/** Moves a Note or a sticker as near to the position as the edges allow, and to the front of its own kind. */
export function moveItem(id: string, position: Position): WallChange {
  return moveToFront(id, () => position)
}

/** Like `moveItem`, from the saved position at that moment. So moves in two tabs add up. */
export function moveItemBy(id: string, distance: Position): WallChange {
  return moveToFront(id, ({ x, y }) => ({ x: x + distance.x, y: y + distance.y }))
}

function moveToFront(id: string, target: (current: Position) => Position): WallChange {
  return changeListOf(id, (items, index) => {
    const moved = items[index]!
    return [...items.toSpliced(index, 1), { ...moved, ...insideEdges(target(moved), footprintOf(moved)) }]
  })
}

/** A deletion of one Note or sticker, and the change that brings it back. */
export type Deletion = { remove: WallChange; undo: WallChange }

/**
 * `undo` brings back what the last run of `remove` took away, and not what the page showed: another
 * tab can edit the same Rejection just before the deletion is saved.
 */
export function deletionOf(id: string): Deletion {
  let bringBack: WallChange | undefined
  const removeItem = changeListOf(id, (items, index, list) => {
    bringBack = insertion(items, index, list)
    return items.toSpliced(index, 1)
  })
  return {
    remove(wall) {
      const isNote = wall.rejections.some((rejection) => rejection.id === id)
      return { ...removeItem(wall), ...(isNote && { hasDeletions: true }) }
    },
    undo: (wall) => bringBack?.(wall) ?? wall,
  }
}

/** Puts an item back between the same neighbors in the stacking order, if it is not there. */
function insertion<Item extends WallItem>(before: Item[], index: number, list: List<Item>): WallChange {
  const removed = before[index]!
  const below = new Set(before.slice(0, index).map(({ id }) => id))
  const above = new Set(before.slice(index + 1).map(({ id }) => id))
  return (wall) => {
    const items = list.read(wall)
    if (items.some(({ id }) => id === removed.id)) return wall
    // Just below the lowest one that covered it, or else just above those that it covered.
    const firstAbove = items.findIndex(({ id }) => above.has(id))
    const place = firstAbove >= 0 ? firstAbove : items.findLastIndex(({ id }) => below.has(id)) + 1
    return list.write(wall, items.toSpliced(place, 0, removed))
  }
}

/** Not random: a change can run more than once, and the Note must look the same each time. */
export function newPlacement(wall: Wall, keepFree: readonly WallItem[] = []): Placement {
  const count = wall.rejections.length
  return {
    size: 'medium',
    ...firstFreeSpace([...spacesOf(wall), ...keepFree.map(footprintOf)]),
    tilt: (((count * 37) % 9) - 4) * 0.9,
    color: NEW_NOTE_COLORS[count % NEW_NOTE_COLORS.length]!,
  }
}
