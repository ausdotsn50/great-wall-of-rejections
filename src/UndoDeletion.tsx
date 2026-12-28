import { useEffect, useRef } from 'react'

const TIME_TO_UNDO = 10_000

type Props = {
  /** What was deleted. */
  what: 'Note' | 'Sticker'
  onUndo: () => void
  /** The time is over. `hadFocus` is true if the focus was on "Undo", which now goes away. */
  onExpire: (hadFocus: boolean) => void
}

/** Offers to bring back the Note or sticker that was just deleted. Use a new `key` for each deletion. */
export function UndoDeletion({ what, onUndo, onExpire }: Props) {
  const button = useRef<HTMLButtonElement>(null)
  const expire = useRef(onExpire)
  useEffect(() => {
    expire.current = onExpire
  })

  useEffect(() => {
    button.current!.focus({ preventScroll: true })
    const timer = setTimeout(
      () => expire.current(document.activeElement === button.current),
      TIME_TO_UNDO,
    )
    return () => clearTimeout(timer)
  }, [])

  return (
    <div className="undo" role="group" aria-label={`${what} deleted`}>
      {what} deleted
      <button ref={button} className="button" onClick={onUndo}>
        Undo
      </button>
    </div>
  )
}
