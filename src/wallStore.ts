import { emptyHistory, type BackupHistory, type HistoryChange } from './backupHistory'
import { emptyWall, type Wall, type WallChange } from './wall'

const DATABASE = 'great-wall-of-rejections'
const TABLE = 'walls'
const KEY = 'wall'
const HISTORY_KEY = 'backup-history'

/** All that is in the database. It is read and written in one transaction, so its parts always agree. */
type Saved = { wall: Wall; history: BackupHistory }

type Change = (saved: Saved) => Saved

const nothing: Saved = { wall: emptyWall, history: emptyHistory }

/**
 * - `not-opened`: the saved Wall could not be read, so the page does not show it.
 * - `not-saved`: the page shows changes that are not saved.
 */
export type WallProblem = 'not-opened' | 'not-saved'

export type WallSnapshot = {
  /** What the page shows, with unsaved changes included. Null until the saved Wall is read. */
  wall: Wall | null
  history: BackupHistory
  problem: WallProblem | null
  /** False until the saved Wall is read. Then `wall` has only what the person added on this page. */
  isOpen: boolean
  /** False while the page shows a change that is not in the database yet. */
  isSaved: boolean
}

export type WallStore = ReturnType<typeof createWallStore>

/**
 * Loads and saves the Wall of this browser. Each change is applied to the Wall that is saved at
 * that moment, in one transaction, so two tabs never overwrite each other. A change that cannot be
 * saved stays on the page, and the store tries again with the next change.
 */
export function createWallStore(factory: IDBFactory) {
  const otherTabs = new BroadcastChannel(DATABASE)
  const listeners = new Set<() => void>()
  let saved: Saved | null = null
  let unsaved: Change[] = []
  let snapshot: WallSnapshot = { wall: null, history: emptyHistory, problem: null, isOpen: false, isSaved: true }
  let lastSync = Promise.resolve()

  function publish(problem: WallProblem | null) {
    const { wall, history } = applyAll(unsaved, saved ?? nothing)
    snapshot = {
      wall: saved || unsaved.length ? wall : null,
      history,
      problem,
      isOpen: saved !== null,
      isSaved: unsaved.length === 0,
    }
    listeners.forEach((listener) => listener())
  }

  async function runSync() {
    const changes = unsaved
    try {
      saved = await readAndWrite(factory, changes)
      unsaved = unsaved.slice(changes.length)
      publish(null)
      if (changes.length) otherTabs.postMessage('changed')
    } catch (error) {
      console.error(error)
      publish(saved ? 'not-saved' : 'not-opened')
    }
  }

  /** Reads the saved Wall and saves all unsaved changes. Never rejects: see `problem`. */
  function sync(): Promise<void> {
    lastSync = lastSync.then(runSync)
    return lastSync
  }

  otherTabs.onmessage = () => void sync()

  return {
    getSnapshot: () => snapshot,
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => void listeners.delete(listener)
    },
    sync,
    /** `historyChange` is saved together with the change of the Wall, or not at all. */
    change(change: WallChange, historyChange: HistoryChange = (history) => history): Promise<void> {
      unsaved = [...unsaved, ({ wall, history }) => ({ wall: change(wall), history: historyChange(history) })]
      publish(snapshot.problem)
      return sync()
    },
  }
}

function applyAll(changes: Change[], saved: Saved): Saved {
  return changes.reduce((result, change) => change(result), saved)
}

function openDatabase(factory: IDBFactory): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = factory.open(DATABASE, 1)
    request.onupgradeneeded = () => request.result.createObjectStore(TABLE)
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

async function readAndWrite(factory: IDBFactory, changes: Change[]): Promise<Saved> {
  const database = await openDatabase(factory)
  try {
    return await new Promise<Saved>((resolve, reject) => {
      const transaction = database.transaction(TABLE, changes.length ? 'readwrite' : 'readonly')
      const table = transaction.objectStore(TABLE)
      const historyRequest = table.get(HISTORY_KEY)
      const request = table.get(KEY)
      let saved: Saved
      // The requests succeed in their order, so the history is there too.
      request.onsuccess = () => {
        try {
          const history = (historyRequest.result as BackupHistory | undefined) ?? emptyHistory
          saved = applyAll(changes, { wall: readWall(request.result), history })
          if (!changes.length) return
          table.put(saved.wall, KEY)
          table.put(saved.history, HISTORY_KEY)
        } catch (error) {
          reject(error)
          transaction.abort()
        }
      }
      transaction.oncomplete = () => resolve(saved)
      transaction.onabort = () => reject(transaction.error ?? new Error('The Wall was not saved.'))
    })
  } finally {
    database.close()
  }
}

function readWall(record: unknown): Wall {
  if (record === undefined) return emptyWall
  const { version } = record as { version?: unknown }
  if (version !== emptyWall.version) {
    throw new Error(`The saved Wall has version ${String(version)}, which this page cannot read.`)
  }
  return record as Wall
}
