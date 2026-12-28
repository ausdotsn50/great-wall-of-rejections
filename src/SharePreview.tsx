import { useLayoutEffect, useRef, useState, useSyncExternalStore, type KeyboardEvent, type RefObject } from 'react'
import { flushSync } from 'react-dom'
import { useDrag, type Distance } from './dragging'
import { ADDRESS_HEIGHT, frameHeight, HEADING_HEIGHT, PICTURE_HEIGHTS, PICTURE_WIDTH, type Frame, type FrameShape } from './frame'
import { place } from './Note'
import { NOTE_SIZES, WALL_WIDTH, wallHeight } from './placement'
import { SnapshotItems, SnapshotSheet, type SnapshotChoice } from './snapshot'
import { backgroundOf, handwritingOf, spacesOf, type PlacedRejection, type Wall } from './wall'
import { useWidth } from './WallArea'
import { ARROW_KEYS } from './wallItem'

/** How far an arrow key moves the frame, in Wall units. */
const KEY_STEP = 20

/** The space around the Wall in the preview, in Wall units. The whole Wall has the same in its picture. */
const MARGIN = 20
const STAGE_WIDTH = WALL_WIDTH + 2 * MARGIN

/** On a low screen, the preview scrolls, so that a Note is not too small for a finger. */
const MIN_SCALE = 0.26

type Props = {
  wall: Wall
  choice: SnapshotChoice
  onFrameChange: (frame: Frame) => void
  onToggle: (id: string) => void
}

/**
 * Shows the same elements that the picture is painted from, so a change is visible at once. For a square
 * or a portrait, they are on top of the Wall, exactly over the part that they show.
 */
export function SharePreview({ wall, choice, onFrameChange, onToggle }: Props) {
  const area = useRef<HTMLDivElement>(null)
  const stage = useRef<HTMLDivElement>(null)
  const frameElement = useRef<HTMLDivElement>(null)
  const { shape, frame, hidden } = choice
  const width = useWidth(area)
  const windowHeight = useSyncExternalStore(subscribeToResize, () => window.innerHeight)
  const whole = useWholeSheet(stage, shape === 'whole')

  const [isMoving, setIsMoving] = useState(false)
  const start = useRef(frame)
  const moveBy = ({ x, y }: Distance) =>
    onFrameChange({ ...start.current, x: start.current.x + x, y: start.current.y + y })
  // Anywhere on the preview, because on a phone the frame itself can be very small.
  useDrag(
    stage,
    '.stage',
    shape === 'whole'
      ? undefined
      : {
          onPickUp: () => {
            start.current = frame
            setIsMoving(true)
          },
          onMove: moveBy,
          onDrop: (distance) => {
            moveBy(distance)
            setIsMoving(false)
          },
          onCancel: () => {
            onFrameChange(start.current)
            setIsMoving(false)
          },
        },
  )

  function moveWithKeys(event: KeyboardEvent) {
    const direction = ARROW_KEYS[event.key]
    if (!direction || event.altKey || event.ctrlKey || event.metaKey) return
    event.preventDefault()
    // The frame must be in its new place before it can scroll into view.
    flushSync(() =>
      onFrameChange({ ...frame, x: frame.x + direction.x * KEY_STEP, y: frame.y + direction.y * KEY_STEP }),
    )
    frameElement.current!.scrollIntoView({ block: 'nearest' })
  }

  const { top, height } = shape === 'whole' ? whole : framedStage(wall, shape, frame)
  const widthScale = Math.min(1, width / STAGE_WIDTH)
  // The largest frame fits in the preview.
  const scale =
    shape === 'whole'
      ? widthScale
      : Math.min(widthScale, Math.max(MIN_SCALE, (windowHeight * 0.55) / framedStage(null, shape, frame).height))
  const frameScale = frame.width / PICTURE_WIDTH

  return (
    <div className="preview">
      <div ref={area}>
        {/* A transform does not change the space that an element takes, so this has the scaled size. */}
        <div className="stage-space" style={{ width: STAGE_WIDTH * scale, height: height * scale }}>
          <div
            ref={stage}
            className={isMoving ? 'stage moving' : 'stage'}
            data-background={backgroundOf(wall)}
            data-handwriting={handwritingOf(wall)}
            style={{ width: STAGE_WIDTH, height, transform: `scale(${scale})` }}
          >
            {shape === 'whole' ? (
              <div aria-hidden>
                <SnapshotSheet wall={wall} choice={choice} />
              </div>
            ) : (
              <>
                <div aria-hidden className="behind" style={{ left: MARGIN, top }}>
                  <SnapshotItems wall={wall} hidden={hidden} />
                </div>
                <div className="shade" />
                <div
                  ref={frameElement}
                  className="frame"
                  // Otherwise a screen reader keeps the arrow keys for itself.
                  role="application"
                  aria-label="Area of the picture"
                  aria-description="Press an arrow key to move it."
                  tabIndex={0}
                  onKeyDown={moveWithKeys}
                  style={{
                    left: MARGIN + frame.x,
                    top: top + frame.y - HEADING_HEIGHT * frameScale,
                    scale: frameScale,
                    ['--zoom' as string]: scale * frameScale,
                  }}
                >
                  <div aria-hidden>
                    <SnapshotSheet wall={wall} choice={choice} />
                  </div>
                </div>
              </>
            )}
            <div className="toggles" style={{ left: MARGIN, top, ['--zoom' as string]: scale }}>
              {wall.rejections.map((rejection) => (
                <button
                  key={rejection.id}
                  className="toggle"
                  style={place(rejection)}
                  aria-label={
                    hidden.has(rejection.id)
                      ? `Show ${rejection.who}. Its text is hidden in the picture.`
                      : `Hide ${rejection.who}`
                  }
                  aria-description={
                    shape === 'whole' || isInFrame(rejection, shape, frame) ? undefined : 'Outside the area of the picture.'
                  }
                  onClick={() => onToggle(rejection.id)}
                />
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

/** The size of the preview of a square or portrait, in Wall units. Without a Wall, only the largest frame. */
function framedStage(wall: Wall | null, shape: FrameShape, frame: Frame) {
  const largest = WALL_WIDTH / PICTURE_WIDTH
  const top = MARGIN + HEADING_HEIGHT * largest
  const bottom = MARGIN + ADDRESS_HEIGHT * largest
  if (!wall) return { top, height: 2 * MARGIN + PICTURE_HEIGHTS[shape] * largest }
  return { top, height: top + Math.max(wallHeight(spacesOf(wall)), frame.y + frameHeight(shape, frame)) + bottom }
}

/** True if the picture shows at least a part of the Note. */
function isInFrame({ x, y, size }: PlacedRejection, shape: FrameShape, frame: Frame) {
  const overlaps = (from: number, start: number, length: number) =>
    from < start + length && from + NOTE_SIZES[size] > start
  return overlaps(x, frame.x, frame.width) && overlaps(y, frame.y, frameHeight(shape, frame))
}

/** Measures the picture of the whole Wall: its height, and the place where the Wall starts in it. */
function useWholeSheet(stage: RefObject<HTMLElement | null>, isShown: boolean) {
  const [size, setSize] = useState({ top: 0, height: 0 })
  useLayoutEffect(() => {
    if (!isShown) return
    const sheet = stage.current!.querySelector<HTMLElement>('.snapshot')!
    const wall = sheet.querySelector<HTMLElement>('.wall')!
    const measure = () => setSize({ top: wall.offsetTop, height: sheet.offsetHeight })
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(sheet)
    return () => observer.disconnect()
  }, [stage, isShown])
  return size
}

function subscribeToResize(listener: () => void) {
  window.addEventListener('resize', listener)
  return () => window.removeEventListener('resize', listener)
}
