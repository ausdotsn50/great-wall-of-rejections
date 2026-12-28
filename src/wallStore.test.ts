import { IDBFactory, IDBObjectStore as FDBObjectStore } from 'fake-indexeddb'
import { afterEach, expect, test, vi } from 'vitest'
import { countLoad, countNote, isBackupDue, settle } from './backupHistory'
import { addRejection, deletionOf, editRejection, replaceWall, type Rejection, type Wall } from './wall'
import { createWallStore, type WallStore } from './wallStore'

const acme: Rejection = { id: 'a', who: 'Acme', detail: 'Never replied', date: '2026-03-04' }

function names(store: WallStore) {
  return store.getSnapshot().wall?.rejections.map((rejection) => rejection.who)
}

afterEach(() => {
  vi.restoreAllMocks()
})

function savedRecord(factory: IDBFactory) {
  return new Promise((resolve, reject) => {
    const open = factory.open('great-wall-of-rejections')
    open.onerror = () => reject(open.error)
    open.onsuccess = () => {
      const get = open.result.transaction('walls').objectStore('walls').get('wall')
      get.onerror = () => reject(get.error)
      get.onsuccess = () => resolve(get.result)
    }
  })
}

test('a new store on the same browser loads the saved Wall', async () => {
  const factory = new IDBFactory()
  const first = createWallStore(factory)
  await first.sync()
  await first.change(addRejection(acme))

  const second = createWallStore(factory)
  await second.sync()

  expect(second.getSnapshot()).toEqual({
    wall: { version: 1, rejections: [{ ...acme, x: 224, y: 30, size: 'medium', tilt: expect.any(Number), color: 'yellow' }] },
    history: { added: 0, settled: 0, loads: 0 },
    problem: null,
    isOpen: true,
    isSaved: true,
  })
  expect(names(second)).toEqual(['Acme'])
})

test('a change in one tab appears in the other tab, and neither overwrites the other', async () => {
  const factory = new IDBFactory()
  const tabA = createWallStore(factory)
  const tabB = createWallStore(factory)
  await Promise.all([tabA.sync(), tabB.sync()])

  await Promise.all([
    tabA.change(addRejection(acme)),
    tabB.change(addRejection({ ...acme, id: 'b', who: 'Borealis' })),
    tabA.change(addRejection({ ...acme, id: 'c', who: 'Cobalt' })),
  ])

  await vi.waitFor(() => {
    expect(names(tabA)?.toSorted()).toEqual(['Acme', 'Borealis', 'Cobalt'])
    expect(tabB.getSnapshot().wall).toEqual(tabA.getSnapshot().wall)
  })
  // Each tab placed its Note on the latest saved Wall, so all three have their own space.
  expect(tabA.getSnapshot().wall?.rejections.map(({ x, y }) => [x, y])).toEqual([
    [224, 30],
    [418, 30],
    [612, 30],
  ])
})

test('an edit, a deletion, and Undo in two tabs lose no Note and double no Note', async () => {
  const factory = new IDBFactory()
  const tabA = createWallStore(factory)
  const tabB = createWallStore(factory)
  await tabA.change(addRejection(acme))
  await tabA.change(addRejection({ ...acme, id: 'b', who: 'Borealis' }))
  await tabB.sync()

  // Tab A deletes the Note before it knows about the edit in tab B.
  const inTabA = deletionOf('a')
  await Promise.all([tabB.change(editRejection('a', { who: 'Zenith' })), tabA.change(inTabA.remove)])
  await vi.waitFor(() => expect(names(tabB)).toEqual(['Borealis']))

  await tabA.change(inTabA.undo)
  await tabA.change(inTabA.undo)
  await vi.waitFor(() => expect(names(tabB)).toEqual(['Zenith', 'Borealis']))
  expect(tabA.getSnapshot().wall).toEqual(tabB.getSnapshot().wall)
})

test('a deletion and its Undo that could not be saved are saved with the next change', async () => {
  const factory = new IDBFactory()
  const store = createWallStore(factory)
  await store.change(addRejection(acme))
  vi.spyOn(console, 'error').mockImplementation(() => {})

  const disk = fillDisk()
  const { remove, undo } = deletionOf('a')
  await store.change(remove)
  expect(names(store)).toEqual([])
  await store.change(undo)
  expect(names(store)).toEqual(['Acme'])

  disk.freeSpace()
  await store.change(addRejection({ ...acme, id: 'b', who: 'Borealis' }))
  expect(names(store)).toEqual(['Acme', 'Borealis'])
  expect(await savedRecord(factory)).toEqual(store.getSnapshot().wall)
})

test('tells its subscribers when the Wall changes', async () => {
  const store = createWallStore(new IDBFactory())
  const listener = vi.fn()
  const unsubscribe = store.subscribe(listener)

  await store.change(addRejection(acme))
  expect(listener).toHaveBeenCalled()

  listener.mockClear()
  unsubscribe()
  await store.change(addRejection({ ...acme, id: 'b' }))
  expect(listener).not.toHaveBeenCalled()
})

test('shows a change at once, and says that it is saved only when it is in the database', async () => {
  const factory = new IDBFactory()
  const store = createWallStore(factory)
  await store.sync()
  expect(store.getSnapshot().isSaved).toBe(true)

  const saving = store.change(addRejection(acme))
  expect(names(store)).toEqual(['Acme'])
  expect(store.getSnapshot().isSaved).toBe(false)
  expect(await savedRecord(factory)).toBeUndefined()

  await saving
  expect(store.getSnapshot().isSaved).toBe(true)
  expect(await savedRecord(factory)).toEqual(store.getSnapshot().wall)
})

/** A browser with no space left: every write aborts, as IndexedDB does on a quota error. */
function fillDisk() {
  const put = vi.spyOn(FDBObjectStore.prototype, 'put').mockImplementation(function (this: IDBObjectStore) {
    this.transaction.abort()
    return {} as IDBRequest
  })
  return { freeSpace: () => put.mockRestore() }
}

test('keeps a Rejection on the page when saving fails, and saves it with the next one', async () => {
  const factory = new IDBFactory()
  const store = createWallStore(factory)
  await store.sync()
  vi.spyOn(console, 'error').mockImplementation(() => {})

  const disk = fillDisk()
  await store.change(addRejection(acme))
  expect(names(store)).toEqual(['Acme'])
  expect(store.getSnapshot()).toMatchObject({ problem: 'not-saved', isSaved: false })

  disk.freeSpace()
  await store.change(addRejection({ ...acme, id: 'b', who: 'Borealis' }))
  expect(store.getSnapshot()).toMatchObject({ problem: null, isSaved: true })

  const reloaded = createWallStore(factory)
  await reloaded.sync()
  expect(names(reloaded)).toEqual(['Acme', 'Borealis'])
})

test('reports a Wall that it cannot open, and still shows new Rejections', async () => {
  const blocked = {
    open: () => {
      throw new DOMException('Storage is off', 'SecurityError')
    },
  } as unknown as IDBFactory
  const store = createWallStore(blocked)
  vi.spyOn(console, 'error').mockImplementation(() => {})

  await store.sync()
  expect(store.getSnapshot()).toMatchObject({ wall: null, problem: 'not-opened' })

  await store.change(addRejection(acme))
  expect(names(store)).toEqual(['Acme'])
  expect(store.getSnapshot().problem).toBe('not-opened')
})

test('says that the saved Wall is open only after it is read, and also when a later save fails', async () => {
  const factory = new IDBFactory()
  const first = createWallStore(factory)
  await first.change(addRejection(acme))

  const open = vi.spyOn(factory, 'open').mockImplementation(() => {
    throw new DOMException('Internal error', 'UnknownError')
  })
  vi.spyOn(console, 'error').mockImplementation(() => {})
  const store = createWallStore(factory)
  const added = store.change(addRejection({ ...acme, id: 'b', who: 'Borealis' }))
  expect(names(store)).toEqual(['Borealis'])
  expect(store.getSnapshot()).toMatchObject({ problem: null, isOpen: false })
  await added
  expect(store.getSnapshot()).toMatchObject({ problem: 'not-opened', isOpen: false })

  open.mockRestore()
  await store.sync()
  expect(names(store)).toEqual(['Acme', 'Borealis'])
  expect(store.getSnapshot()).toMatchObject({ problem: null, isOpen: true })

  vi.spyOn(factory, 'open').mockImplementation(() => {
    throw new DOMException('Internal error', 'UnknownError')
  })
  await store.sync()
  expect(store.getSnapshot()).toMatchObject({ problem: 'not-saved', isOpen: true })
})

test('never overwrites a Wall that a newer version of the site saved', async () => {
  const factory = new IDBFactory()
  const newer = createWallStore(factory)
  vi.spyOn(console, 'error').mockImplementation(() => {})
  const newerWall = { version: 2, rejections: [acme] } as unknown as Wall
  await newer.change(() => newerWall)

  const older = createWallStore(factory)
  await older.sync()
  await older.change(addRejection({ ...acme, id: 'b', who: 'Borealis' }))
  expect(older.getSnapshot().problem).toBe('not-opened')

  // No store can read this record, so the test looks in the database itself.
  expect(await savedRecord(factory)).toEqual(newerWall)
})

/** Adds new Notes as the page does. */
async function addNotes(store: WallStore, count: number) {
  for (let index = 0; index < count; index++) await store.change(addRejection({ ...acme, id: crypto.randomUUID() }), countNote)
}

const isDue = (store: WallStore) => isBackupDue(store.getSnapshot().history)

test('a backup is due after 10 new Notes in all tabs together, also after a reload', async () => {
  const factory = new IDBFactory()
  const [tabA, tabB] = [createWallStore(factory), createWallStore(factory)]
  await Promise.all([addNotes(tabA, 4), addNotes(tabB, 5)])
  const reloaded = createWallStore(factory)
  await reloaded.sync()
  expect(isDue(reloaded)).toBe(false)
  await addNotes(reloaded, 1)
  expect(isDue(reloaded)).toBe(true)
  await vi.waitFor(() => expect([tabA, tabB].map(isDue)).toEqual([true, true]))
})

test('an edit, a deletion, and Undo are not new Notes', async () => {
  const store = createWallStore(new IDBFactory())
  await addNotes(store, 9)
  const { id } = store.getSnapshot().wall!.rejections[0]!
  const { remove, undo } = deletionOf(id)
  for (const change of [editRejection(id, { who: 'Borealis' }), remove, undo]) await store.change(change)
  expect(isDue(store)).toBe(false)
  await addNotes(store, 1)
  expect(isDue(store)).toBe(true)
})

test('a backup settles only the Notes that it holds, and a second one at the same time settles no more', async () => {
  const factory = new IDBFactory()
  const [tabA, tabB] = [createWallStore(factory), createWallStore(factory)]
  await addNotes(tabA, 10)
  await tabB.sync()
  const { added } = tabA.getSnapshot().history
  // Tab B adds a Note after tab A wrote its backup.
  await addNotes(tabB, 1)
  await Promise.all([tabA.change((wall) => wall, settle(added)), tabB.change((wall) => wall, settle(added))])
  await tabA.sync()
  expect(isDue(tabA)).toBe(false)
  await addNotes(tabA, 8)
  expect(isDue(tabA)).toBe(false)
  await addNotes(tabA, 1)
  expect(isDue(tabA)).toBe(true)
})

test('a loaded Wall replaces the old one in all tabs, and its Notes are not new', async () => {
  const factory = new IDBFactory()
  const [tabA, tabB] = [createWallStore(factory), createWallStore(factory)]
  await addNotes(tabA, 12)
  await tabB.sync()
  const loaded: Wall = { version: 1, rejections: [], title: 'Forty times no' }
  await tabA.change(replaceWall(loaded), countLoad)
  await vi.waitFor(() => expect(tabB.getSnapshot().wall).toEqual(loaded))
  expect(tabB.getSnapshot().history.loads).toBe(1)
  expect(isDue(tabB)).toBe(false)
  await addNotes(tabB, 9)
  expect(isDue(tabB)).toBe(false)
  await addNotes(tabB, 1)
  expect(isDue(tabB)).toBe(true)
})

test('the Wall and the count of new Notes fail and succeed together', async () => {
  const factory = new IDBFactory()
  const store = createWallStore(factory)
  await addNotes(store, 9)
  vi.spyOn(console, 'error').mockImplementation(() => {})
  // The first write in the transaction succeeds, and the second one fails.
  const { put } = FDBObjectStore.prototype
  let writes = 0
  const disk = vi.spyOn(FDBObjectStore.prototype, 'put').mockImplementation(function (this: IDBObjectStore, ...args) {
    if (++writes % 2 === 0) throw new DOMException('No space left', 'QuotaExceededError')
    return put.apply(this, args) as IDBRequest<IDBValidKey>
  })
  await addNotes(store, 1)
  expect(isDue(store)).toBe(true)
  const reloaded = createWallStore(factory)
  await reloaded.sync()
  expect(reloaded.getSnapshot()).toMatchObject({ wall: { rejections: { length: 9 } }, history: { added: 9 } })

  disk.mockRestore()
  await store.sync()
  await reloaded.sync()
  expect(reloaded.getSnapshot()).toMatchObject({ wall: { rejections: { length: 10 } }, history: { added: 10 } })
})
