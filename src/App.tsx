import { useCallback, useLayoutEffect, useRef, useState, useSyncExternalStore, type MouseEvent } from 'react'
import { flushSync } from 'react-dom'
import { writeBackup } from './backup'
import { BackupActions } from './BackupActions'
import { countLoad, countNote, isBackupDue, settle, type HistoryChange } from './backupHistory'
import { BackupReminder } from './BackupReminder'
import { CustomizePanel } from './CustomizePanel'
import { today } from './day'
import { emptyDraft, EntryForm } from './EntryForm'
import { askToKeepData } from './keepData'
import { useMovingItem } from './movingNote'
import { NoteControls } from './NoteControls'
import { ShareDialog } from './ShareDialog'
import { StickerControls } from './StickerControls'
import { UndoDeletion } from './UndoDeletion'
import {
  addRejection,
  addSticker,
  backgroundOf,
  DEFAULT_TITLE,
  deletionOf,
  editRejection,
  editWall,
  emptyWall,
  handwritingOf,
  isNew,
  replaceWall,
  stickersOf,
  titleOf,
  type Deletion,
  type Rejection,
  type RejectionEdit,
  type StickerKind,
  type Wall,
  type WallChange,
  type WallItem,
} from './wall'
import { visiblePart, WallArea } from './WallArea'
import { WallHeading } from './WallHeading'
import type { WallProblem, WallStore } from './wallStore'

const PROBLEM_MESSAGES: Record<WallProblem, string> = {
  'not-saved':
    'Your Wall is not saved. The browser could not store your latest changes. If you close this page, you lose them.',
  'not-opened':
    'Your saved Wall could not be opened. New Notes on this page are not saved.',
}

/** The selected Note or sticker, and what the person typed in the controls of the Note and did not save yet. */
type Selection = { id: string; edit: RejectionEdit }

/** The latest deletion, while "Undo" is possible. */
type LatestDeletion = Deletion & {
  /** Another one for each deletion, also of the same Note or sticker. */
  key: string
  item: WallItem
  /** The Note or sticker that gets the focus if "Undo" goes away. */
  neighborId: string | undefined
}

export function App({ store }: { store: WallStore }) {
  const { wall, history, problem, isSaved } = useSyncExternalStore(store.subscribe, store.getSnapshot)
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

  const handwriting = handwritingOf(wall ?? emptyWall)

  const { moving, moves } = useMovingItem(store)
  const [selection, setSelection] = useState<Selection | null>(null)
  const [deletion, setDeletion] = useState<LatestDeletion | null>(null)
  const selected = wall?.rejections.find(({ id }) => id === selection?.id)
  const selectedSticker = wall && stickersOf(wall).find(({ id }) => id === selection?.id)
  // Another tab deleted what is selected. If "Undo" there brings it back, it is not selected.
  if (selection && !selected && !selectedSticker) setSelection(null)

  // A backup replaced the Wall, here or in another tab. It can have a Note with the same id, so "Undo" and
  // the typed text of the old Wall must not reach it.
  const [knownLoads, setKnownLoads] = useState(history.loads)
  if (knownLoads !== history.loads) {
    setKnownLoads(history.loads)
    setSelection(null)
    setDeletion(null)
  }

  const select = useCallback((id: string) => {
    // A second click on the selected Note keeps what the person typed.
    setSelection((current) => (current?.id === id ? current : { id, edit: {} }))
  }, [])

  /** For a change that can bring the first Rejection of this browser. */
  async function changeNotes(change: WallChange, historyChange: HistoryChange) {
    let hasFirst = false
    await store.change((wall) => {
      const next = change(wall)
      hasFirst = isNew(wall) && next.rejections.length > 0
      return next
    }, historyChange)
    if (hasFirst) void askToKeepData()
  }

  function downloadBackup() {
    const { wall, history } = store.getSnapshot()
    const link = document.createElement('a')
    link.href = URL.createObjectURL(writeBackup(wall!))
    link.download = `my-wall-of-rejections-backup-${today()}.json`
    link.click()
    // The browser does not say when it has read the file, so this waits much longer than it needs.
    setTimeout(() => URL.revokeObjectURL(link.href), 60_000)
    // It also does not say if the person kept the file. The start of the download counts.
    settleHistory(history.added)
  }

  function settleHistory(added: number) {
    void store.change((wall) => wall, settle(added))
  }

  /** The reminder goes away with the button that the person pressed, so the focus needs a new place. */
  function answerReminder(answer: () => void) {
    flushSync(answer)
    focusItem(undefined)
  }

  async function add(rejection: Rejection) {
    // "Undo" can still bring a Note back to its old place, so a new Note does not cover that place.
    const keepFree = deletion && !('kind' in deletion.item) ? [deletion.item] : []
    await changeNotes(addRejection(rejection, keepFree), countNote)
    // Only now is the place final: another tab can add a Note at the same time.
    setAddedId(rejection.id)
  }

  async function stick(kind: StickerKind, panelBottom: number) {
    const id = crypto.randomUUID()
    const { part, isLargeEnough } = visiblePart(panelBottom)
    await store.change(addSticker(id, kind, part))
    // Otherwise the person sees the sticker already, and the page must not move.
    if (!isLargeEnough) setAddedId(id)
  }

  function save({ id, edit }: Selection) {
    if (Object.keys(edit).length) void store.change(editRejection(id, edit))
    setSelection(null)
  }

  function remove(item: WallItem) {
    const items: WallItem[] = 'kind' in item ? stickersOf(wall!) : wall!.rejections
    const index = items.indexOf(item)
    const latest = deletionOf(item.id)
    void store.change(latest.remove)
    setSelection(null)
    setDeletion({
      ...latest,
      key: crypto.randomUUID(),
      item,
      neighborId: (items[index + 1] ?? items[index - 1])?.id,
    })
  }

  function undo({ undo, item }: LatestDeletion) {
    // It must be on the page before it can get the focus.
    flushSync(() => {
      void store.change(undo)
      setDeletion(null)
    })
    focusItem(item.id)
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
      data-handwriting={handwriting}
      onPointerDownCapture={(event) => (pressed.current = event.target)}
      onClickCapture={closeControls}
    >
      <WallHeading
        title={wall ? titleOf(wall) : problem ? DEFAULT_TITLE : undefined}
        count={wall?.rejections.length}
        handwriting={handwriting}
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
        <CustomizePanel
          wall={wall}
          onEdit={(edit) => void store.change(editWall(edit))}
          onStick={(kind, panelBottom) => void stick(kind, panelBottom)}
          onClose={closePanel}
        />
      )}
      {problem && (
        <p className="problem" role="alert">
          {PROBLEM_MESSAGES[problem]}
        </p>
      )}
      {!isWide && entryForm}
      {/* Below the form of a phone, so that the form does not move while the person types. */}
      {wall && wall.rejections.length > 0 && isBackupDue(history) && (
        <BackupReminder
          onDownload={() => answerReminder(downloadBackup)}
          onClose={() => answerReminder(() => settleHistory(history.added))}
        />
      )}
      <WallArea
        wall={wall}
        addedId={addedId}
        entryForm={isWide && entryForm}
        selectedId={selection?.id ?? null}
        onSelect={select}
        moving={moving}
        moves={moves}
      />
      {wall && (
        <BackupActions
          store={store}
          wall={wall}
          onDownload={downloadBackup}
          onLoad={(backup) => void changeNotes(replaceWall(backup), countLoad)}
        />
      )}
      {deletion && (
        <UndoDeletion
          key={deletion.key}
          what={'kind' in deletion.item ? 'Sticker' : 'Note'}
          onUndo={() => undo(deletion)}
          onExpire={(hadFocus) => {
            if (hadFocus) focusItem(deletion.neighborId, { preventScroll: true })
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
            focusItem(selected.id)
            save(selection)
          }}
          onCancel={() => setSelection(null)}
          onDelete={() => remove(selected)}
          onFocusLost={() => focusItem(undefined)}
        />
      )}
      {selectedSticker && (
        <StickerControls
          key={selectedSticker.id}
          sticker={selectedSticker}
          onCancel={() => setSelection(null)}
          onDelete={() => remove(selectedSticker)}
          onFocusLost={() => focusItem(undefined)}
        />
      )}
      {sharedWall && <ShareDialog wall={sharedWall} onClose={() => setSharedWall(null)} />}
    </main>
  )
}

/** Moves the focus to a Note or a sticker, or to the Wall if it is not there. */
function focusItem(id: string | undefined, options?: FocusOptions) {
  const item = id === undefined ? null : document.getElementById(id)
  if (item) item.focus(options)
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
