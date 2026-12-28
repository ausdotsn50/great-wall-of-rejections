import { useState, useSyncExternalStore } from 'react'
import { emptyDraft, EntryForm } from './EntryForm'
import { ShareDialog } from './ShareDialog'
import { addRejection, type Rejection, type Wall } from './wall'
import { WallArea } from './WallArea'
import { WallHeading } from './WallHeading'
import type { WallProblem, WallStore } from './wallStore'

const PROBLEM_MESSAGES: Record<WallProblem, string> = {
  'not-saved':
    'Your Wall is not saved. The browser could not store your latest changes. If you close this page, you lose them.',
  'not-opened':
    'Your saved Wall could not be opened. New Notes on this page are not saved.',
}

export function App({ store }: { store: WallStore }) {
  const { wall, problem, isSaved } = useSyncExternalStore(store.subscribe, store.getSnapshot)
  const isWide = useIsWide()
  // The form moves to another place in the page when the window crosses 700 pixels, for example when
  // a phone turns. The draft is kept here so that this does not lose it.
  const [draft, setDraft] = useState(emptyDraft)
  const [addedId, setAddedId] = useState<string | null>(null)
  const [sharedWall, setSharedWall] = useState<Wall | null>(null)

  async function add(rejection: Rejection) {
    await store.change(addRejection(rejection))
    // Only now is the place final: another tab can add a Note at the same time.
    setAddedId(rejection.id)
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
    <main data-saved={isSaved}>
      <WallHeading count={wall?.rejections.length} />
      {wall && (
        <button className="button share-button" onClick={() => setSharedWall(wall)}>
          Share
        </button>
      )}
      {problem && (
        <p className="problem" role="alert">
          {PROBLEM_MESSAGES[problem]}
        </p>
      )}
      {!isWide && entryForm}
      <WallArea wall={wall} addedId={addedId} entryForm={isWide && entryForm} />
      {sharedWall && <ShareDialog wall={sharedWall} onClose={() => setSharedWall(null)} />}
    </main>
  )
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
