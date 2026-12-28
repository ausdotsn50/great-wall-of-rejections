import { IDBFactory, IDBObjectStore as FDBObjectStore } from 'fake-indexeddb'
import { afterEach, expect, test, vi } from 'vitest'
import { addRejection, deletionOf, editRejection, type Rejection, type Wall } from './wall'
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
    problem: null,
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
