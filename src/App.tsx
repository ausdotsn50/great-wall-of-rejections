import { useSyncExternalStore } from 'react'
import { EntryForm } from './EntryForm'
import { ExampleNote, Note } from './Note'
import { addRejection } from './wall'
import type { WallProblem, WallStore } from './wallStore'

const PROBLEM_MESSAGES: Record<WallProblem, string> = {
  'not-saved':
    'Your Wall is not saved. The browser could not store your latest changes. If you close this page, you lose them.',
  'not-opened':
    'Your saved Wall could not be opened. New Notes on this page are not saved.',
}

export function App({ store }: { store: WallStore }) {
  const { wall, problem } = useSyncExternalStore(store.subscribe, store.getSnapshot)
  const count = wall?.rejections.length

  return (
    <main>
      <h1>My wall of rejections</h1>
      <p className="count" role="status">
        {count !== undefined && `${count} ${count === 1 ? 'rejection' : 'rejections'}`}
      </p>
      {problem && (
        <p className="problem" role="alert">
          {PROBLEM_MESSAGES[problem]}
        </p>
      )}
      <div className="wall">
        <EntryForm onAdd={(rejection) => void store.change(addRejection(rejection))} />
        {count === 0 && <ExampleNote />}
        {wall?.rejections.map((rejection, index) => (
          <Note key={rejection.id} rejection={rejection} index={index} />
        ))}
      </div>
    </main>
  )
}
