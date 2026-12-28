import { emptyWall, type Wall, type WallChange } from './wall'

const DATABASE = 'great-wall-of-rejections'
const TABLE = 'walls'
const KEY = 'wall'

/**
 * - `not-opened`: the saved Wall could not be read, so the page does not show it.
 * - `not-saved`: the page shows changes that are not saved.
 */
export type WallProblem = 'not-opened' | 'not-saved'

export type WallSnapshot = {
  /** What the page shows, with unsaved changes included. Null until the saved Wall is read. */
  wall: Wall | null
  problem: WallProblem | null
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
  let saved: Wall | null = null
  let unsaved: WallChange[] = []
  let snapshot: WallSnapshot = { wall: null, problem: null, isSaved: true }
  let lastSync = Promise.resolve()

  function publish(problem: WallProblem | null) {
    const wall = saved || unsaved.length ? applyAll(unsaved, saved ?? emptyWall) : null
    snapshot = { wall, problem, isSaved: unsaved.length === 0 }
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
    change(change: WallChange): Promise<void> {
      unsaved = [...unsaved, change]
      publish(snapshot.problem)
      return sync()
    },
  }
}

function applyAll(changes: WallChange[], wall: Wall): Wall {
  return changes.reduce((result, change) => change(result), wall)
}

function openDatabase(factory: IDBFactory): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = factory.open(DATABASE, 1)
    request.onupgradeneeded = () => request.result.createObjectStore(TABLE)
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

async function readAndWrite(factory: IDBFactory, changes: WallChange[]): Promise<Wall> {
  const database = await openDatabase(factory)
  try {
    return await new Promise<Wall>((resolve, reject) => {
      const transaction = database.transaction(TABLE, changes.length ? 'readwrite' : 'readonly')
      const table = transaction.objectStore(TABLE)
      const request = table.get(KEY)
      let wall: Wall
      request.onsuccess = () => {
        try {
          wall = applyAll(changes, readWall(request.result))
          if (changes.length) table.put(wall, KEY)
        } catch (error) {
          reject(error)
          transaction.abort()
        }
      }
      transaction.oncomplete = () => resolve(wall)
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
