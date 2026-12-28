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

export type Wall = {
  version: 1
  /** Oldest entry first. */
  rejections: Rejection[]
}

/** A pure function: the store can run it more than once, on different Walls. */
export type WallChange = (wall: Wall) => Wall

export const emptyWall: Wall = { version: 1, rejections: [] }

export function addRejection(rejection: Rejection): WallChange {
  return (wall) => ({ ...wall, rejections: [...wall.rejections, rejection] })
}
