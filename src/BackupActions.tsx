import { useCallback, useRef, useState, type ChangeEvent } from 'react'
import { readBackup, type Refusal } from './backup'
import { stickersOf, type Wall } from './wall'
import type { WallStore } from './wallStore'

const MESSAGES: Record<Refusal | 'loaded', string> = {
  damaged: 'This file is damaged, or it is not a backup of a Wall. Your Wall has not changed.',
  newer:
    'This backup is from a newer version of this site. Reload the page, and then try again. Your Wall has not changed.',
  loaded: 'The backup is loaded.',
}

type Props = {
  store: WallStore
  /** The Wall as it is now, also while the question is open. */
  wall: Wall
  onDownload: () => void
  /** Replaces the Wall. */
  onLoad: (backup: Wall) => void
}

/** The two actions for a backup. They are below the Wall, because they do not change its look. */
export function BackupActions({ store, wall, onDownload, onLoad }: Props) {
  const picker = useRef<HTMLInputElement>(null)
  const loadButton = useRef<HTMLButtonElement>(null)
  const [message, setMessage] = useState<keyof typeof MESSAGES | null>(null)
  /** The Wall from the file, while the person must confirm. */
  const [backup, setBackup] = useState<Wall | null>(null)

  function load(backup: Wall) {
    onLoad(backup)
    setMessage('loaded')
  }

  async function open({ currentTarget: input }: ChangeEvent<HTMLInputElement>) {
    const file = input.files?.[0]
    // Otherwise the browser says nothing when the person picks the same file again.
    input.value = ''
    if (!file) return
    setMessage(null)
    const result = await readBackup(file)
    if ('refusal' in result) return setMessage(result.refusal)
    // Not `wall`: it can change while the file is read.
    const current = store.getSnapshot().wall!
    if (current.rejections.length || stickersOf(current).length) setBackup(result.wall)
    else load(result.wall)
  }

  return (
    <div className="backup" role="group" aria-label="Backup">
      <div className="backup-actions">
        <button
          className="button"
          onClick={() => {
            setMessage(null)
            onDownload()
          }}
        >
          Download backup
        </button>
        <button ref={loadButton} className="button" onClick={() => picker.current!.click()}>
          Load backup
        </button>
        <input ref={picker} type="file" accept=".json,application/json" hidden onChange={(event) => void open(event)} />
      </div>
      {message && (
        <p className="backup-message" role={message === 'loaded' ? 'status' : 'alert'}>
          {MESSAGES[message]}
        </p>
      )}
      {backup && (
        <LoadQuestion
          wall={wall}
          backup={backup}
          onReplace={() => load(backup)}
          onClose={() => {
            setBackup(null)
            // Safari does not give a button the focus when a person clicks it, so the dialog cannot give it back.
            loadButton.current!.focus({ preventScroll: true })
          }}
        />
      )}
    </div>
  )
}

type QuestionProps = {
  wall: Wall
  backup: Wall
  onReplace: () => void
  /** After either answer. */
  onClose: () => void
}

/** Says what the person loses, and asks. The numbers follow the Wall if another tab changes it. */
function LoadQuestion({ wall, backup, onReplace, onClose }: QuestionProps) {
  const dialog = useRef<HTMLDialogElement>(null)
  const open = useCallback((element: HTMLDialogElement | null) => {
    dialog.current = element
    if (element && !element.open) element.showModal()
  }, [])
  const items = [count(wall.rejections.length, 'Note'), count(stickersOf(wall).length, 'sticker')]
    .filter(Boolean)
    .join(' and ')

  return (
    <dialog ref={open} className="question" aria-labelledby="question-title" aria-describedby="question-text" onClose={onClose}>
      <h2 id="question-title">Load this backup?</h2>
      <div id="question-text">
        <p>It replaces {items && `${items}, and also `}the title and the look of your Wall. You cannot undo this.</p>
        <p>The backup has {count(backup.rejections.length, 'Note') || 'no Notes'}.</p>
      </div>
      <div className="backup-actions">
        {/* First, so that it has the focus when the dialog opens. */}
        <button className="button" onClick={() => dialog.current!.close()}>
          Cancel
        </button>
        <button
          className="button"
          onClick={() => {
            onReplace()
            dialog.current!.close()
          }}
        >
          Replace
        </button>
      </div>
    </dialog>
  )
}

/** Empty for zero. */
function count(number: number, what: string) {
  return number === 0 ? '' : `${number} ${what}${number === 1 ? '' : 's'}`
}
