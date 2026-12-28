import { WALL_WIDTH } from './placement'

/** A shape with a fixed size in pixels, which shows a part of the Wall. */
export type FrameShape = 'square' | 'portrait'

/**
 * The parts of a framed picture in CSS pixels, from top to bottom: the title with the total count, the
 * window that shows a part of the Wall, and the site address.
 */
export const PICTURE_WIDTH = 720
export const PICTURE_HEIGHTS: Record<FrameShape, number> = { square: 720, portrait: 900 }
export const HEADING_HEIGHT = 98
export const ADDRESS_HEIGHT = 34

/** 720 × 1.5 = 1080 pixels. */
export const PICTURE_SCALE = 1.5

/** The part of the Wall that the window shows, in Wall units. Its height follows from the shape. */
export type Frame = { x: number; y: number; width: number }

/** One medium Note with some space around it. */
export const MIN_FRAME_WIDTH = 240

export const FULL_FRAME: Frame = { x: 0, y: 0, width: WALL_WIDTH }

export function windowHeight(shape: FrameShape): number {
  return PICTURE_HEIGHTS[shape] - HEADING_HEIGHT - ADDRESS_HEIGHT
}

/** The height of the frame on the Wall, in Wall units. */
export function frameHeight(shape: FrameShape, { width }: Frame): number {
  return (windowHeight(shape) * width) / PICTURE_WIDTH
}

/**
 * The nearest place on a Wall of this height. If the frame is taller than the Wall, it starts at the
 * top of the Wall, and the background fills the rest.
 */
export function onWall(frame: Frame, shape: FrameShape, wallHeight: number): Frame {
  const within = (value: number, max: number) => Math.round(Math.max(0, Math.min(value, max)))
  return {
    x: within(frame.x, WALL_WIDTH - frame.width),
    y: within(frame.y, wallHeight - frameHeight(shape, frame)),
    width: frame.width,
  }
}

/** Changes the size around the center. */
export function resized(frame: Frame, shape: FrameShape, width: number): Frame {
  const next = { ...frame, width }
  return {
    x: frame.x + (frame.width - width) / 2,
    y: frame.y + (frameHeight(shape, frame) - frameHeight(shape, next)) / 2,
    width,
  }
}
