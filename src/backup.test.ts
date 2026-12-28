import { expect, test } from 'vitest'
import { readBackup, writeBackup } from './backup'
import {
  addRejection,
  addSticker,
  deletionOf,
  editRejection,
  editWall,
  emptyWall,
  moveItem,
  moveItemBy,
  type PlacedRejection,
  type Sticker,
  type Wall,
  type WallChange,
} from './wall'

const ID = '0b6f1c1e-5d0f-4a57-9c3b-7f1e2d3c4b5a'
const OTHER_ID = '7d9a2c44-13ab-4e0b-8f6d-2a1b3c4d5e6f'

/** `Required` makes the type check fail here when somebody adds a field to a Wall, a Note, or a sticker. */
const note: Required<PlacedRejection> = {
  id: ID,
  who: 'Acme',
  detail: '5 interviews, then no',
  date: '2026-03-04',
  x: 224,
  y: 30,
  size: 'large',
  tilt: -1.8,
  color: 'white',
  attachment: 'tape',
}
const sticker: Required<Sticker> = { id: OTHER_ID, kind: 'trophy', x: 700, y: 410 }
const fullWall: Required<Wall> = {
  version: 1,
  rejections: [note],
  stickers: [sticker],
  hasDeletions: true,
  title: 'Forty times no',
  background: 'chalkboard',
  handwriting: 'caveat',
}

test('a backup holds every part of the Wall', async () => {
  expect(await readBackup(writeBackup(fullWall))).toStrictEqual({ wall: fullWall })
})

type Fields = Record<string, unknown>
type Data = Fields & { rejections: Fields[]; stickers: Fields[] }

/** A backup file whose data somebody changed. */
async function changed(change: (data: Data) => unknown): Promise<Blob> {
  const data = JSON.parse(await writeBackup(fullWall).text())
  const result = change(data)
  return new Blob([JSON.stringify(result === undefined ? data : result)])
}

test('a Wall from before a person could decorate it has no optional parts, and it also passes', async () => {
  const { id, who, detail, date, x, y, size, tilt, color } = note
  const oldWall: Wall = { version: 1, rejections: [{ id, who, detail, date, x, y, size, tilt, color }] }
  expect(await readBackup(writeBackup(oldWall))).toStrictEqual({ wall: oldWall })
  const newWall: Wall = { version: 1, rejections: [] }
  expect(await readBackup(writeBackup(newWall))).toStrictEqual({ wall: newWall })
})

test('unknown extra fields do not reach the Wall', async () => {
  const file = await changed((data) => {
    for (const part of [data, data.rejections[0]!, data.stickers[0]!]) {
      part.onclick = 'alert(1)'
      part['toString' as string] = 'x'
    }
  })
  const text = (await file.text()).replace('{', '{"__proto__":{"isAdmin":true},')
  const result = await readBackup(new Blob([text]))
  expect(result).toStrictEqual({ wall: fullWall })
  expect((result as { wall: object }).wall).not.toHaveProperty('isAdmin')
})

test('a backup of a newer version is refused as newer, whatever else it holds', async () => {
  for (const version of [2, 17]) {
    expect(await readBackup(await changed((data) => void (data.version = version)))).toEqual({ refusal: 'newer' })
  }
  expect(await readBackup(await changed((data) => ({ backup: data.backup, version: 2, notes: {} })))).toEqual({ refusal: 'newer' })
})

const whole = await writeBackup(fullWall).text()

test.each<[string, BlobPart]>([
  ['nothing', ''],
  ['text', 'Dear applicant,'],
  ['HTML', '<!doctype html><p>no</p>'],
  ['the first half of a backup', whole.slice(0, whole.length / 2)],
  ['JSON null', 'null'],
  ['a JSON list', '[]'],
  ['a JSON number', '1'],
  ['JSON of another program with a higher version', '{"name":"x","version":3,"rejections":[]}'],
  ['a very deep list', '['.repeat(1_000_000)],
  // An accented letter in the old encoding of Windows. A lenient reader shows a replacement character.
  ['text that is not UTF-8', new Uint8Array(Buffer.from(whole.replace('Acme', 'Caf\u00e9'), 'latin1'))],
  ['a picture', new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0])],
])('a file with %s is refused as damaged', async (_, content) => {
  expect(await readBackup(new Blob([content]))).toEqual({ refusal: 'damaged' })
})

test('a file that is too large is refused before it is read', async () => {
  const file = new Blob([whole, ' '.repeat(5_000_000)])
  file.arrayBuffer = () => Promise.reject(new Error('It was read.'))
  expect(await readBackup(file)).toEqual({ refusal: 'damaged' })
})

test('a file that the browser cannot read is refused', async () => {
  const file = new Blob([whole])
  file.arrayBuffer = () => Promise.reject(new DOMException('It is gone.', 'NotFoundError'))
  expect(await readBackup(file)).toEqual({ refusal: 'damaged' })
})

const MISSING = undefined
const WRONG: Record<'wall' | 'note' | 'sticker', Record<string, unknown[]>> = {
  wall: {
    version: [MISSING, 0, -1, 1.5, '1', '2', null],
    rejections: [MISSING, null, {}, 'none', [null], [[]], ['x']],
    stickers: [null, {}, [null], 'none'],
    hasDeletions: [false, null, 1, 'true'],
    title: [null, 5, ['x'], 'x'.repeat(61)],
    background: [null, 'wood', '', 'constructor', 0, ['cork']],
    handwriting: [null, 'Comic Sans', '__proto__', ['caveat']],
  },
  note: {
    // The page has elements with their own ids, for example "root".
    id: [MISSING, null, 1, '', 'root', 'part-Wall', `${ID} `, `${ID}\n`, OTHER_ID, '<img src=x onerror=alert(1)>'],
    who: [MISSING, null, '', '   ', 5, {}, 'x'.repeat(61)],
    detail: [MISSING, null, 5, 'x'.repeat(91)],
    date: [
      MISSING, null, '', 20260304, '2026-02-29', '2026-02-30', '2026-04-31', '2026-13-01', '2026-00-10', '2026-01-00', '0000-01-01',
      '2026-3-4', '12026-03-04', '+012026-03-04', '2026-03-04T00:00', ' 2026-03-04', '2026-03-04\n', 'yesterday',
    ],
    // The large Note has a tilt, so its corners need 4 units.
    x: [MISSING, null, '224', -1, 3, 967, 1e9, -1e308],
    y: [MISSING, null, '30', -1, 11, 1e6, 1e308],
    size: [MISSING, null, 'huge', 'sticker', 'toString', 170],
    tilt: [MISSING, null, '1', 90, -90, 1e300],
    color: [MISSING, null, '#ff0000', 'red;background:url(//x.example)', 'hasOwnProperty'],
    attachment: [null, 'nail', false],
  },
  sticker: {
    id: [MISSING, null, 'root', ID],
    kind: [MISSING, null, 'skull', 'constructor', 'https://x.example/a.svg'],
    x: [MISSING, null, '5', -1, 1091],
    y: [MISSING, null, '5', -1, 1e6],
  },
}

for (const [part, fields] of Object.entries(WRONG)) {
  test.each(Object.entries(fields))(`a ${part} with a wrong "%s" is refused as damaged`, async (field, values) => {
    for (const value of values) {
      const file = await changed((data) => {
        const target = { wall: data, note: data.rejections[0], sticker: data.stickers[0] }[part]!
        target[field] = value
      })
      expect(await readBackup(file), JSON.stringify(value)).toEqual({ refusal: 'damaged' })
    }
  })
}

test('numbers that JSON reads as infinite are refused', async () => {
  const file = new Blob([whole.replace('"y":30', '"y":1e999')])
  expect(await readBackup(file)).toEqual({ refusal: 'damaged' })
})

test('a file with too many Notes and stickers is refused', async () => {
  const id = (index: number) => `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`
  // The largest file: JSON writes half of an emoji as six letters.
  const longest = { who: '\ud83d'.repeat(60), detail: '\ud83d'.repeat(90) }
  const file = (notes: number, stickers: number) =>
    changed((data) => {
      data.rejections = Array.from({ length: notes }, (_, index) => ({ ...note, id: id(index), ...longest }))
      data.stickers = Array.from({ length: stickers }, (_, index) => ({ ...sticker, id: id(notes + index) }))
    })
  expect(await readBackup(await file(2999, 1))).toHaveProperty('wall')
  expect(await readBackup(await file(2999, 2))).toEqual({ refusal: 'damaged' })
})

/** Makes a Wall as the app does, and checks after every change that its backup passes and holds the same Wall. */
async function expectToPass(changes: WallChange[]) {
  let wall = emptyWall
  for (const change of changes) {
    wall = change(wall)
    // Not strict: the changes write some missing parts as `undefined`, and these mean the same.
    expect(await readBackup(writeBackup(wall))).toEqual({ wall })
  }
  return wall
}

const FAR = 1_000_000
const CORNERS = [-FAR, FAR].flatMap((x) => [-FAR, FAR].map((y) => ({ x, y })))

test('a Wall with Notes of every look and stickers in every corner passes', async () => {
  const changes: WallChange[] = []
  // Nine Notes in a row have all the tilts that a new Note can get.
  for (let index = 0; index < 9; index++) {
    const id = crypto.randomUUID()
    changes.push(addRejection({ id, who: 'Acme', detail: '', date: '2024-02-29' }))
    for (const corner of CORNERS) {
      for (const size of ['small', 'medium', 'large'] as const) {
        for (const attachment of ['none', 'pin', 'tape'] as const) {
          // The look changes in the corner, and then the Note moves there again.
          changes.push(editRejection(id, { size, attachment, color: 'white' }), moveItem(id, corner))
        }
      }
    }
  }
  for (const corner of CORNERS) {
    const id = crypto.randomUUID()
    changes.push(addSticker(id, 'star', { x: 100.7, y: 0.3, width: 312.25, height: 500.1 }), moveItemBy(id, corner))
    changes.push(addSticker(crypto.randomUUID(), 'heart', { ...corner, width: 110, height: 110 }))
  }
  await expectToPass(changes)
})

test('a Wall with 200 Notes, emoji, Chinese text, edits, deletions, and Undo passes', async () => {
  const ids = Array.from({ length: 200 }, () => crypto.randomUUID())
  const texts = ['拒'.repeat(60), '👩‍👩‍👧‍👦'.repeat(5), '😀'.repeat(30), '<b>"no"</b>\\u0041', 'שלום לא', '\ud83d half an emoji', 'a\u2028b']
  const removal = deletionOf(ids[17]!)
  const wall = await expectToPass([
    editWall({ title: '  我的拒绝墙 🧱  ' }),
    ...ids.map((id, index) =>
      addRejection({ id, who: texts[index % texts.length]!, detail: '绝'.repeat(index % 91), date: index % 2 ? '0001-01-01' : '9999-12-31' }),
    ),
    moveItemBy(ids[3]!, { x: 333, y: 777 }),
    editRejection(ids[5]!, { who: '新公司', detail: '  ', date: '2026-12-31' }),
    editWall({ background: 'brick', handwriting: 'patrick-hand' }),
    editWall({ title: '' }),
    removal.remove,
    removal.undo,
    deletionOf(ids[0]!).remove,
  ])
  expect(wall.rejections).toHaveLength(199)
})
