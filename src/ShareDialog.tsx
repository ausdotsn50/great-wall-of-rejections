import { useCallback, useEffect, useRef, useState } from 'react'
import { FULL_FRAME, MIN_FRAME_WIDTH, onWall, resized, type Frame } from './frame'
import { WALL_WIDTH, wallHeight } from './placement'
import { SharePreview } from './SharePreview'
import { drawSnapshot, type SnapshotChoice } from './snapshot'
import { spacesOf, type Wall } from './wall'

/** The picture is drawn when the choice stays the same for this many milliseconds, and not during a drag. */
const DRAWING_DELAY = 200

const SHAPES: { shape: SnapshotChoice['shape']; label: string }[] = [
  { shape: 'whole', label: 'Whole Wall' },
  { shape: 'square', label: 'Square' },
  { shape: 'portrait', label: 'Portrait' },
]

type Props = {
  /** The Wall at the moment of sharing. A later change to the Wall does not appear in the picture. */
  wall: Wall
  onClose: () => void
}

/** Shows a Snapshot of the Wall, and lets the person choose its area and hide text before the download. */
export function ShareDialog({ wall, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [choice, setChoice] = useState<SnapshotChoice>({ shape: 'whole', frame: FULL_FRAME, hidden: new Set() })
  const { picture, hasFailed } = usePicture(wall, choice)
  const { shape, frame, hidden } = choice

  // A Note fits its text when it appears, and nothing has a size in a closed dialog.
  const [isOpen, setIsOpen] = useState(false)
  const open = useCallback((element: HTMLDialogElement | null) => {
    dialog.current = element
    if (!element) return
    if (!element.open) element.showModal()
    setIsOpen(true)
  }, [])

  function changeFrame(next: Frame) {
    setChoice((current) => {
      if (current.shape === 'whole') return current
      const { x, y, width } = onWall(next, current.shape, wallHeight(spacesOf(wall)))
      const { frame } = current
      if (x === frame.x && y === frame.y && width === frame.width) return current
      return { ...current, frame: { x, y, width } }
    })
  }

  function changeShape(shape: SnapshotChoice['shape']) {
    setChoice((current) => ({
      ...current,
      shape,
      frame: shape === 'whole' ? current.frame : onWall(current.frame, shape, wallHeight(spacesOf(wall))),
    }))
  }

  function toggle(id: string) {
    setChoice((current) => {
      const hidden = new Set(current.hidden)
      if (!hidden.delete(id)) hidden.add(id)
      return { ...current, hidden }
    })
  }

  const isAllHidden = hidden.size > 0 && hidden.size === wall.rejections.length

  return (
    <dialog ref={open} className="share" aria-labelledby="share-title" onClose={onClose}>
      <h2 id="share-title">Share your Wall</h2>
      <div className="share-parts">
        <div className="choices">
          <fieldset>
            <legend>Shape of the picture</legend>
            {SHAPES.map(({ shape: value, label }) => (
              <label key={value}>
                <input type="radio" name="shape" checked={shape === value} onChange={() => changeShape(value)} />
                {label}
              </label>
            ))}
          </fieldset>
          {shape !== 'whole' && (
            <label className="size">
              Size of the area
              <input
                type="range"
                min={MIN_FRAME_WIDTH}
                max={WALL_WIDTH}
                step={20}
                value={frame.width}
                aria-valuetext={`${Math.round((frame.width / WALL_WIDTH) * 100)}% of the width of the Wall`}
                onChange={(event) => changeFrame(resized(frame, shape, Number(event.target.value)))}
              />
            </label>
          )}
          <label>
            <input
              type="checkbox"
              ref={(box) => {
                if (box) box.indeterminate = hidden.size > 0 && !isAllHidden
              }}
              checked={isAllHidden}
              disabled={wall.rejections.length === 0}
              onChange={() =>
                setChoice({ ...choice, hidden: new Set(isAllHidden ? [] : wall.rejections.map(({ id }) => id)) })
              }
            />
            Hide all names and Details
          </label>
          {wall.rejections.length > 0 && (
            <p>
              Tap a Note to hide or show only its text.
              {shape !== 'whole' && ' Drag to move the area. With a finger, press first, then drag.'}
            </p>
          )}
        </div>
        {isOpen && <SharePreview wall={wall} choice={choice} onFrameChange={changeFrame} onToggle={toggle} />}
        <div className="actions-part">
          {hasFailed ? (
            <p role="alert">
              The picture could not be made. Your Wall has not changed. Reload the page and try again.
            </p>
          ) : (
            <p role="status" className="share-status">
              {!picture && 'Making the picture…'}
            </p>
          )}
          <div className="actions">
            {!hasFailed && (
              // The same element while the picture is made, so that the keyboard focus stays on it.
              <a
                className="button"
                role="link"
                tabIndex={0}
                aria-disabled={!picture}
                href={picture ?? undefined}
                download="my-wall-of-rejections.png"
              >
                Download
              </a>
            )}
            <button className="button" onClick={() => dialog.current!.close()}>
              Close
            </button>
          </div>
        </div>
      </div>
    </dialog>
  )
}

/** Draws the picture again after each change. It never returns the picture of an earlier choice. */
function usePicture(wall: Wall, choice: SnapshotChoice) {
  /** `url` is null if the browser could not make the picture. */
  const [result, setResult] = useState<{ choice: SnapshotChoice; url: string | null } | null>(null)
  /** Only one picture is drawn at a time, because a large one needs much memory. */
  const lastDrawing = useRef(Promise.resolve())

  useEffect(() => {
    let isOld = false
    let url: string | undefined

    async function draw() {
      if (isOld) return
      try {
        const png = await drawSnapshot(wall, choice)
        if (isOld) return
        url = URL.createObjectURL(png)
        setResult({ choice, url })
      } catch (error) {
        console.error(error)
        if (!isOld) setResult({ choice, url: null })
      }
    }

    const timer = setTimeout(() => (lastDrawing.current = lastDrawing.current.then(draw)), DRAWING_DELAY)
    return () => {
      isOld = true
      clearTimeout(timer)
      if (url) URL.revokeObjectURL(url)
    }
  }, [wall, choice])

  const isLatest = result?.choice === choice
  return { picture: isLatest ? result.url : null, hasFailed: isLatest && result.url === null }
}
