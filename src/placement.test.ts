import { expect, test } from 'vitest'
import { firstFreeSpace, type Position } from './placement'

test('the first Note goes to the right of the entry form', () => {
  expect(firstFreeSpace([])).toEqual({ x: 224, y: 30 })
})

function place(count: number) {
  const notes: Position[] = []
  for (let index = 0; index < count; index++) notes.push(firstFreeSpace(notes))
  return notes
}

test('new Notes fill a row from left to right, and then the next row', () => {
  const notes = place(12)
  expect(notes.slice(0, 5)).toEqual([224, 418, 612, 806, 1000].map((x) => ({ x, y: 30 })))
  expect(notes.slice(5, 11)).toEqual([30, 224, 418, 612, 806, 1000].map((x) => ({ x, y: 224 })))
  expect(notes[11]).toEqual({ x: 30, y: 418 })
})

test('a new Note takes the gap that a removed Note left', () => {
  const notes = place(12)
  const [gap] = notes.splice(7, 1)
  expect(firstFreeSpace(notes)).toEqual(gap)
})

test('a new Note never overlaps Notes that hang outside the usual rows', () => {
  // The last one is at the right edge of the Wall, and the first one is partly under the entry form.
  const notes: Position[] = [
    { x: 95, y: 140 },
    { x: 301, y: 77 },
    { x: 640, y: 5 },
    { x: 655, y: 390 },
    { x: 1030, y: 260 },
  ]
  for (let count = 0; count < 40; count++) {
    const added = firstFreeSpace(notes)
    // Two tilted Notes need a little more than their width of 170.
    const near = notes.filter(({ x, y }) => Math.abs(x - added.x) < 182 && Math.abs(y - added.y) < 182)
    expect(near).toEqual([])
    expect(added.x).toBeGreaterThanOrEqual(6)
    expect(added.x).toBeLessThanOrEqual(1200 - 170 - 6)
    expect(added.y).toBeGreaterThanOrEqual(6)
    expect(added.x < 200 && added.y < 200).toBe(false)
    notes.push(added)
  }
})
