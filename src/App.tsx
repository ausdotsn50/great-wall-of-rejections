import { useCallback, useLayoutEffect, useRef, useState, useSyncExternalStore, type MouseEvent } from 'react'
import { flushSync } from 'react-dom'
import { CustomizePanel } from './CustomizePanel'
import { emptyDraft, EntryForm } from './EntryForm'
import { useMovingNote } from './movingNote'
import { NoteControls } from './NoteControls'
import { ShareDialog } from './ShareDialog'
import { UndoDeletion } from './UndoDeletion'
import {
  addRejection,
  backgroundOf,
  DEFAULT_TITLE,
  deletionOf,
  editRejection,
  editWall,
  titleOf,
  type Deletion,
  type PlacedRejection,
  type Rejection,
  type RejectionEdit,
  type Wall,
} from './wall'
import { WallArea } from './WallArea'
import { WallHeading } from './WallHeading'
import type { WallProblem, WallStore } from './wallStore'

const PROBLEM_MESSAGES: Record<WallProblem, string> = {
  'not-saved':
    'Your Wall is not saved. The browser could not store your latest changes. If you close this page, you lose them.',
  'not-opened':
    'Your saved Wall could not be opened. New Notes on this page are not saved.',
}

/** The selected Note, and what the person typed in its controls and did not save yet. */
type Selection = { id: string; edit: RejectionEdit }

/** The latest deletion, while "Undo" is possible. */
type LatestDeletion = Deletion & {
  /** Another one for each deletion, also of the same Note. */
  key: string
  rejection: PlacedRejection
  /** The Note that gets the focus if "Undo" goes away. */
  neighborId: string | undefined
}

export function App({ store }: { store: WallStore }) {
  const { wall, problem, isSaved } = useSyncExternalStore(store.subscribe, store.getSnapshot)
  const isWide = useIsWide()
  // The form moves to another place in the page when the window crosses 700 pixels, for example when
  // a phone turns. The draft is kept here so that this does not lose it.
  const [draft, setDraft] = useState(emptyDraft)
  const [addedId, setAddedId] = useState<string | null>(null)
  const [isCustomizing, setIsCustomizing] = useState(false)
  const customizeButton = useRef<HTMLButtonElement>(null)
  const [sharedWall, setSharedWall] = useState<Wall | null>(null)

  const background = wall ? backgroundOf(wall) : undefined
  // On the body, because the background fills the whole window.
  useLayoutEffect(() => {
    if (background) document.body.dataset.background = background
  }, [background])

  const { moving, moves } = useMovingNote(store)
  const [selection, setSelection] = useState<Selection | null>(null)
  const [deletion, setDeletion] = useState<LatestDeletion | null>(null)
  const selected = wall?.rejections.find(({ id }) => id === selection?.id)
  // Another tab deleted the selected Note. If "Undo" there brings it back, it is not selected.
  if (selection && !selected) setSelection(null)

  const select = useCallback((id: string) => {
    // A second click on the selected Note keeps what the person typed.
    setSelection((current) => (current?.id === id ? current : { id, edit: {} }))
  }, [])

  async function add(rejection: Rejection) {
    // "Undo" can still bring a Note back to its old place, so a new Note does not cover that place.
    await store.change(addRejection(rejection, deletion ? [deletion.rejection] : []))
    // Only now is the place final: another tab can add a Note at the same time.
    setAddedId(rejection.id)
  }

  function save({ id, edit }: Selection) {
    if (Object.keys(edit).length) void store.change(editRejection(id, edit))
    setSelection(null)
  }

  function remove(rejection: PlacedRejection) {
    const rejections = wall!.rejections
    const index = rejections.indexOf(rejection)
    const latest = deletionOf(rejection.id)
    void store.change(latest.remove)
    setSelection(null)
    setDeletion({
      ...latest,
      key: crypto.randomUUID(),
      rejection,
      neighborId: (rejections[index + 1] ?? rejections[index - 1])?.id,
    })
  }

  function undo({ undo, rejection }: LatestDeletion) {
    // The Note must be on the page before it can get the focus.
    flushSync(() => {
      void store.change(undo)
      setDeletion(null)
    })
    focusNote(rejection.id)
  }

  function closePanel() {
    setIsCustomizing(false)
    // The button can be out of view, and the person stays at the same part of the Wall.
    customizeButton.current?.focus({ preventScroll: true })
  }

  /** Where the person pressed the mouse button. */
  const pressed = useRef<EventTarget>(null)

  /** Runs before the click has its own effect, so "Share", for example, shows the changed Note. */
  function closeControls(event: MouseEvent) {
    if (!selection) return
    // A person can select text in a field and release the button outside the controls. A click from
    // the keyboard has no detail and no press.
    const start = (event.detail ? pressed.current : null) ?? event.target
    if (!(start as Element).closest('.controls, .selected')) save(selection)
  }

  const entryForm = (
    <EntryForm
      draft={draft}
      onDraftChange={setDraft}
      onAdd={(rejection) => void add(rejection)}
      isOnWall={isWide}
    />
  )

  return (
    // The browser tests wait for `data-saved` before they reload the page.
    <main
      data-saved={isSaved}
      onPointerDownCapture={(event) => (pressed.current = event.target)}
      onClickCapture={closeControls}
    >
      <WallHeading
        title={wall ? titleOf(wall) : problem ? DEFAULT_TITLE : undefined}
        count={wall?.rejections.length}
      />
      {wall && (
        <div className="wall-actions">
          <button
            ref={customizeButton}
            className="button customize-button"
            aria-expanded={isCustomizing}
            onClick={() => (isCustomizing ? closePanel() : setIsCustomizing(true))}
          >
            Customize
          </button>
          <button className="button share-button" onClick={() => setSharedWall(store.getSnapshot().wall)}>
            Share
          </button>
        </div>
      )}
      {wall && isCustomizing && (
        <CustomizePanel wall={wall} onEdit={(edit) => void store.change(editWall(edit))} onClose={closePanel} />
      )}
      {problem && (
        <p className="problem" role="alert">
          {PROBLEM_MESSAGES[problem]}
        </p>
      )}
      {!isWide && entryForm}
      <WallArea
        wall={wall}
        addedId={addedId}
        entryForm={isWide && entryForm}
        selectedId={selected?.id ?? null}
        onSelect={select}
        moving={moving}
        moves={moves}
      />
      {deletion && (
        <UndoDeletion
          key={deletion.key}
          onUndo={() => undo(deletion)}
          onExpire={(hadFocus) => {
            if (hadFocus) focusNote(deletion.neighborId, { preventScroll: true })
            setDeletion(null)
          }}
        />
      )}
      {/* After "Undo", so that the controls are in front of it. */}
      {selection && selected && (
        <NoteControls
          key={selected.id}
          rejection={selected}
          edit={selection.edit}
          onEdit={(edit) => setSelection({ ...selection, edit: { ...selection.edit, ...edit } })}
          onLookChange={(look) => void store.change(editRejection(selected.id, look))}
          onSave={() => {
            focusNote(selected.id)
            save(selection)
          }}
          onCancel={() => setSelection(null)}
          onDelete={() => remove(selected)}
          onFocusLost={() => focusNote(undefined)}
        />
      )}
      {sharedWall && <ShareDialog wall={sharedWall} onClose={() => setSharedWall(null)} />}
    </main>
  )
}

/** Moves the focus to a Note, or to the Wall if the Note is not there. */
function focusNote(id: string | undefined, options?: FocusOptions) {
  const note = id === undefined ? null : document.getElementById(id)
  if (note) note.focus(options)
  else document.querySelector<HTMLElement>('.wall-area')?.focus({ preventScroll: true })
}

const wideScreen = matchMedia('(width >= 700px)')

function subscribeToWidth(listener: () => void) {
  wideScreen.addEventListener('change', listener)
  return () => wideScreen.removeEventListener('change', listener)
}

/** True if the entry form fits on the Wall. A narrower screen shows it above the Wall. */
function useIsWide(): boolean {
  return useSyncExternalStore(subscribeToWidth, () => wideScreen.matches)
}
