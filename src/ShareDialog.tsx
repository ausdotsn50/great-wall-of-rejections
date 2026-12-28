import { useEffect, useRef, useState } from 'react'
import { drawSnapshot } from './snapshot'
import type { Wall } from './wall'

type Props = {
  /** The Wall at the moment of sharing. A later change to the Wall does not appear in the picture. */
  wall: Wall
  onClose: () => void
}

/** Shows a Snapshot of the Wall before the person downloads it. */
export function ShareDialog({ wall, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [picture, setPicture] = useState<string | null>(null)
  const [hasFailed, setHasFailed] = useState(false)

  useEffect(() => dialog.current!.showModal(), [])

  useEffect(() => {
    let isClosed = false
    let url: string | undefined
    drawSnapshot(wall).then(
      (png) => {
        if (isClosed) return
        url = URL.createObjectURL(png)
        setPicture(url)
      },
      (error: unknown) => {
        console.error(error)
        if (!isClosed) setHasFailed(true)
      },
    )
    return () => {
      isClosed = true
      if (url) URL.revokeObjectURL(url)
    }
  }, [wall])

  return (
    <dialog ref={dialog} className="share" aria-labelledby="share-title" onClose={onClose}>
      <h2 id="share-title">Share your Wall</h2>
      {picture && <img src={picture} alt="Snapshot of your Wall" />}
      {!picture && !hasFailed && <p role="status">Making the picture…</p>}
      {hasFailed && (
        <p role="alert">
          The picture could not be made. Your Wall has not changed. Reload the page and try again.
        </p>
      )}
      <div className="actions">
        {picture && (
          <a className="button" href={picture} download="my-wall-of-rejections.png">
            Download
          </a>
        )}
        <button className="button" onClick={() => dialog.current!.close()}>
          Close
        </button>
      </div>
    </dialog>
  )
}
