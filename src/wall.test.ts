import { expect, test } from 'vitest'
import { addRejection, addSticker, deletionOf, editRejection, emptyWall, isNew, moveItem, type Wall, type WallChange } from './wall'

function run(wall: Wall, ...changes: WallChange[]) {
  return changes.reduce((result, change) => change(result), wall)
}

const add = (id: string) => addRejection({ id, who: `Company ${id}`, detail: `Detail ${id}`, date: '2026-03-04' })
const ids = (wall: Wall) => wall.rejections.map((rejection) => rejection.id).join('')
const threeNotes = run(emptyWall, add('a'), add('b'), add('c'))

test('an edit changes only the given parts of one Rejection, and its Note stays as it is', () => {
  const edited = run(threeNotes, editRejection('b', { who: ' Borealis ', date: '2025-01-02' }))
  const [a, b, c] = threeNotes.rejections
  expect(edited.rejections).toEqual([a, { ...b, who: 'Borealis', date: '2025-01-02' }, c])
})

test('an edit cannot remove the name or the date, but it can remove the Detail', () => {
  const edited = run(threeNotes, editRejection('b', { who: '  ', detail: ' ', date: '' }))
  expect(edited.rejections[1]).toEqual({ ...threeNotes.rejections[1], detail: '' })
})

test('an edit of the color or the size keeps the text, the place, and the stacking order', () => {
  const edited = run(threeNotes, editRejection('b', { color: 'white' }), editRejection('b', { size: 'large' }))
  const [a, b, c] = threeNotes.rejections
  expect(edited.rejections).toEqual([a, { ...b, color: 'white', size: 'large' }, c])
})

test('Undo brings back the same Note, in the same place and the same stacking order', () => {
  for (const id of ['a', 'b', 'c']) {
    const { remove, undo } = deletionOf(id)
    const deleted = run(threeNotes, remove)
    expect(ids(deleted)).toBe('abc'.replace(id, ''))
    expect(run(deleted, undo).rejections).toEqual(threeNotes.rejections)
  }
})

test('Undo keeps the stacking order when the other Notes changed in the meantime', () => {
  const { remove, undo } = deletionOf('b')
  const deleted = run(threeNotes, remove)
  expect(ids(run(deleted, deletionOf('a').remove, undo))).toBe('bc')
  expect(ids(run(deleted, deletionOf('c').remove, add('d'), undo))).toBe('abd')

  // The Note that was on top goes back below a Note that is newer than the deletion.
  const top = deletionOf('c')
  expect(ids(run(threeNotes, top.remove, add('d'), top.undo))).toBe('abcd')
})

test('Undo in two tabs brings the Note back once, and keeps a later edit', () => {
  const { remove, undo } = deletionOf('b')
  const restored = run(threeNotes, remove, undo, editRejection('b', { who: 'Borealis' }))
  expect(run(restored, undo)).toEqual(restored)
})

test('a change to a Note that another tab deleted does nothing', () => {
  const deleted = run(threeNotes, deletionOf('b').remove)
  expect(run(deleted, editRejection('b', { who: 'Borealis' }))).toEqual(deleted)
  expect(run(deleted, editRejection('b', { color: 'white', size: 'large' }))).toEqual(deleted)
  expect(run(deleted, deletionOf('b').remove)).toEqual(deleted)
})

test('Undo brings back the Note as it was on the saved Wall, and not as the page showed it', () => {
  // The store runs a change on the Wall of the page first, and then on the saved Wall.
  const { remove, undo } = deletionOf('b')
  remove(threeNotes)
  const saved = run(threeNotes, editRejection('b', { who: 'Borealis' }))
  expect(run(saved, remove, undo).rejections).toEqual(saved.rejections)

  // If the other tab deleted the same Note first, Undo still brings it back.
  const both = deletionOf('b')
  both.remove(threeNotes)
  const deletedInOtherTab = run(threeNotes, deletionOf('b').remove)
  expect(run(deletedInOtherTab, both.remove, both.undo).rejections).toEqual(threeNotes.rejections)
})

test('a Wall that lost its last Note is not a new Wall, also after Undo', () => {
  const { remove, undo } = deletionOf('a')
  const oneNote = run(emptyWall, add('a'))
  expect(isNew(emptyWall)).toBe(true)
  expect(isNew(oneNote)).toBe(false)
  expect(isNew(run(oneNote, remove))).toBe(false)
  expect(isNew(run(oneNote, remove, undo, remove))).toBe(false)
})

test('a new Note leaves the place of a deleted Note free if Undo is still possible', () => {
  const [, b] = threeNotes.rejections
  const deleted = run(threeNotes, deletionOf('b').remove)
  const next = { id: 'd', who: 'Company d', detail: '', date: '2026-03-04' }
  expect(run(deleted, addRejection(next, [b!])).rejections.at(-1)).toMatchObject({ x: 806, y: 30 })
  expect(run(deleted, addRejection(next)).rejections.at(-1)).toMatchObject({ x: b!.x, y: b!.y })
})

/** Where the Notes and the stickers overlap. A medium Note is 170 units wide and high, and a sticker 110. */
const covered = (wall: Wall) =>
  wall.stickers!.flatMap((sticker) =>
    wall.rejections.filter(
      ({ x, y }) => x < sticker.x + 110 && sticker.x < x + 170 && y < sticker.y + 110 && sticker.y < y + 170,
    ),
  )

test('a new Note stays away from stickers, but a person can put a sticker on a Note', () => {
  const visible = { x: 0, y: 0, width: 1200, height: 700 }
  const stick = (id: string, x: number, y: number): WallChange[] => [
    addSticker(id, 'star', visible),
    moveItem(id, { x, y }),
  ]
  const decorated = run(emptyWall, ...stick('s', 250, 60), ...stick('t', 700, 150), ...stick('u', 1090, 300))
  const full = run(decorated, ...Array.from({ length: 30 }, (_, index) => add(`n${index}`)))
  // The first place beside the entry form is under the sticker at 250, which ends at 360.
  expect(full.rejections[0]).toMatchObject({ x: 384, y: 30 })
  expect(covered(full)).toEqual([])

  const onNote = run(threeNotes, ...stick('s', 250, 60))
  expect(onNote.stickers).toMatchObject([{ x: 250, y: 60 }])
  expect(covered(onNote)).toEqual([threeNotes.rejections[0]])
})
