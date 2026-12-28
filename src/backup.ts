import { isDay } from './day'
import { insideEdges, type Footprint, type Position } from './placement'
import {
  DETAIL_LIMIT,
  emptyWall,
  footprintOf,
  stickersOf,
  TITLE_LIMIT,
  WHO_LIMIT,
  type PlacedRejection,
  type Sticker,
  type Wall,
} from './wall'

/** It tells a backup apart from any other JSON file, which can have a version too. */
const NAME = 'great-wall-of-rejections'

/** In bytes. The largest Wall that `ITEM_LIMIT` allows still fits, with the longest texts in any language. */
const SIZE_LIMIT = 5_000_000

/** Notes and stickers together. Far more than a person adds one by one, but the page can still show them. */
const ITEM_LIMIT = 3000

/** In degrees. A new Note has less, and no person can change it. */
const TILT_LIMIT = 10

/**
 * - `damaged`: the file is not a backup, or a part of it is wrong.
 * - `newer`: a later version of the site made the backup.
 */
export type Refusal = 'damaged' | 'newer'

/** The backup is one JSON object: the parts of the Wall, with its version, and the name of the site. */
export function writeBackup(wall: Wall): Blob {
  return new Blob([JSON.stringify({ backup: NAME, ...wall })], { type: 'application/json' })
}

/** Trusts nothing in the file. The Wall that it returns has only known parts, each with a value that the app can make. */
export async function readBackup(file: Blob): Promise<{ wall: Wall } | { refusal: Refusal }> {
  try {
    if (file.size > SIZE_LIMIT) return { refusal: 'damaged' }
    // Unlike `file.text()`, this does not replace damaged letters without a word.
    const data: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer()))
    const { backup, version } = fieldsOf(data)
    if (backup !== NAME) return { refusal: 'damaged' }
    if (Number.isInteger(version) && (version as number) > emptyWall.version) return { refusal: 'newer' }
    return { wall: checkWall(data) }
  } catch {
    return { refusal: 'damaged' }
  }
}

/** Returns the value if it is right, and throws if it is wrong. */
type Check<Value> = (value: unknown) => Value

/** The type check fails when a part of the Wall has no check here, so a backup cannot lose a new part. */
type Checks<Whole> = { [Part in keyof Whole]-?: Check<Whole[Part]> }

function must(isRight: boolean): asserts isRight {
  if (!isRight) throw new Error('This part of the backup is wrong.')
}

function fieldsOf(value: unknown): Record<string, unknown> {
  must(typeof value === 'object' && value !== null && !Array.isArray(value))
  return value as Record<string, unknown>
}

/** Copies only the parts that have a check. */
function whole<Whole>(checks: Checks<Whole>): Check<Whole> {
  return (value) => {
    const fields = fieldsOf(value)
    const parts = (Object.keys(checks) as (keyof Whole & string)[]).map((part) => {
      return [part, checks[part](Object.hasOwn(fields, part) ? fields[part] : undefined)] as const
    })
    return Object.fromEntries(parts.filter(([, checked]) => checked !== undefined)) as Whole
  }
}

function optional<Value>(check: Check<Value>): Check<Value | undefined> {
  return (value) => (value === undefined ? undefined : check(value))
}

/** The record makes the type check fail when a value is missing. */
function oneOf<Value extends string>(values: Record<Value, true>): Check<Value> {
  return (value) => {
    must(typeof value === 'string' && Object.hasOwn(values, value))
    return value as Value
  }
}

function text(limit: number): Check<string> {
  return (value) => {
    must(typeof value === 'string' && value.length <= limit)
    return value
  }
}

function list<Item>(check: Check<Item>): Check<Item[]> {
  return (value) => {
    must(Array.isArray(value) && value.length <= ITEM_LIMIT)
    return value.map(check)
  }
}

const finite: Check<number> = (value) => {
  must(Number.isFinite(value))
  return value as number
}

/** An id becomes the id of an element. In this form, it can never be the id of another part of the page. */
const id: Check<string> = (value) => {
  must(typeof value === 'string' && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(value))
  return value
}

const noteFields = whole<PlacedRejection>({
  id,
  who(value) {
    const who = text(WHO_LIMIT)(value)
    must(who.trim() !== '')
    return who
  },
  detail: text(DETAIL_LIMIT),
  date(value) {
    must(typeof value === 'string' && isDay(value))
    return value
  },
  x: finite,
  y: finite,
  size: oneOf({ small: true, medium: true, large: true }),
  tilt(value) {
    const tilt = finite(value)
    must(Math.abs(tilt) <= TILT_LIMIT)
    return tilt
  },
  color: oneOf({ yellow: true, pink: true, green: true, blue: true, orange: true, white: true }),
  attachment: optional(oneOf({ none: true, pin: true, tape: true })),
})

const stickerFields = whole<Sticker>({
  id,
  kind: oneOf({
    star: true,
    heart: true,
    flame: true,
    trophy: true,
    medal: true,
    'flexed-arm': true,
    'coffee-cup': true,
    'broken-pencil': true,
    'paper-plane': true,
    'crying-face': true,
    'party-hat': true,
    'nope-stamp': true,
  }),
  x: finite,
  y: finite,
})

const wallFields = whole<Wall>({
  version(value) {
    must(value === emptyWall.version)
    return emptyWall.version
  },
  rejections: list(noteFields),
  stickers: optional(list(stickerFields)),
  hasDeletions: optional((value) => {
    must(value === true)
    return value
  }),
  title: optional(text(TITLE_LIMIT)),
  background: optional(oneOf({ cork: true, brick: true, chalkboard: true, paper: true })),
  handwriting: optional(oneOf({ 'gochi-hand': true, 'patrick-hand': true, caveat: true })),
})

/** Also checks what the parts have to do with each other. */
function checkWall(data: unknown): Wall {
  const wall = wallFields(data)
  const items = [...wall.rejections, ...stickersOf(wall)]
  must(items.length <= ITEM_LIMIT)
  must(new Set(items.map((item) => item.id)).size === items.length)
  must(items.every((item) => isInsideEdges(item, footprintOf(item))))
  return wall
}

/** The app itself puts every Note and sticker where `insideEdges` does not move it. */
function isInsideEdges({ x, y }: Position, footprint: Footprint): boolean {
  const nearest = insideEdges({ x, y }, footprint)
  return nearest.x === x && nearest.y === y
}
