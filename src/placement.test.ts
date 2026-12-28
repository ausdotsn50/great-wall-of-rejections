import { expect, test } from 'vitest'
import { firstFreeSpace, NOTE_SIZES, type NoteSize, type Position } from './placement'

test('the first Note goes to the right of the entry form', () => {
  expect(firstFreeSpace([])).toEqual({ x: 224, y: 30 })
})

function place(count: number) {
  const notes: (Position & { size: NoteSize })[] = []
  for (let index = 0; index < count; index++) notes.push({ ...firstFreeSpace(notes), size: 'medium' })
  return notes
}

test('new Notes fill a row from left to right, and then the next row', () => {
  const notes = place(12)
  expect(notes.slice(0, 5)).toMatchObject([224, 418, 612, 806, 1000].map((x) => ({ x, y: 30 })))
  expect(notes.slice(5, 11)).toMatchObject([30, 224, 418, 612, 806, 1000].map((x) => ({ x, y: 224 })))
  expect(notes[11]).toMatchObject({ x: 30, y: 418 })
})

test('a new Note takes the gap that a removed Note left', () => {
  const notes = place(12)
  const [gap] = notes.splice(7, 1)
  expect(gap).toMatchObject(firstFreeSpace(notes))
})

test('a new Note never overlaps Notes of any size that hang outside the usual rows', () => {
  // The last one is at the right edge of the Wall, and the first one is partly under the entry form.
  const notes: (Position & { size: NoteSize })[] = [
    { x: 95, y: 140, size: 'medium' },
    { x: 301, y: 77, size: 'small' },
    { x: 640, y: 5, size: 'large' },
    { x: 655, y: 390, size: 'small' },
    { x: 700, y: 640, size: 'large' },
    { x: 963, y: 260, size: 'large' },
  ]
  for (let count = 0; count < 40; count++) {
    const added = firstFreeSpace(notes)
    // Two tilted Notes need a little more than their widths: 170 for the new one, and the size of the other.
    const near = notes.filter(
      ({ x, y, size }) =>
        x < added.x + 182 && added.x < x + NOTE_SIZES[size] + 12 && y < added.y + 182 && added.y < y + NOTE_SIZES[size] + 12,
    )
    expect(near).toEqual([])
    expect(added.x).toBeGreaterThanOrEqual(6)
    expect(added.x).toBeLessThanOrEqual(1200 - 170 - 6)
    expect(added.y).toBeGreaterThanOrEqual(6)
    expect(added.x < 200 && added.y < 200).toBe(false)
    // The person changes the size of some new Notes.
    notes.push({ ...added, size: count % 3 === 0 ? 'small' : 'medium' })
  }
})
