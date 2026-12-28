import { expect, test, type Page } from '@playwright/test'
import { averageColor, decode, downloadFromPreview, downloadSnapshot, largestDifference, shareOfColor } from './picture'
import { addRejection, reload, waitUntilSaved } from './saving'

const notes = (page: Page) => page.getByRole('article')
const panel = (page: Page) => page.getByRole('group', { name: 'Customize' })
const handwriting = (page: Page, name: string) => panel(page).getByRole('radio', { name, exact: true })

/** Opens one part of the "Customize" panel. */
async function customize(page: Page, part: 'Wall' | 'Handwriting' | 'Stickers') {
  if ((await panel(page).count()) === 0) await page.getByRole('button', { name: 'Customize' }).click()
  await panel(page).getByRole('tab', { name: part }).click()
}

const HANDWRITINGS = ['Gochi Hand', 'Patrick Hand', 'Caveat']

/** The first font of an element, and whether the browser has it. */
const fontOf = (page: Page, selector: string) =>
  page.locator(selector).first().evaluate((element) => getComputedStyle(element).fontFamily.split(',')[0]!.replaceAll(/["']/g, ''))

test('the person picks one of three handwriting styles for the title, the Notes, and the entry form', async ({ page }) => {
  await page.goto('/')
  await page.getByLabel('Detail (optional)').fill('Never replied')
  await addRejection(page, 'Acme')
  await customize(page, 'Handwriting')
  await expect(panel(page).getByRole('radio')).toHaveCount(3)
  await expect(handwriting(page, 'Gochi Hand')).toBeChecked()
  const texts = ['h1', '.note[id] strong', '.note[id] span', '.note[id] time', '.entry .who', '.entry button']
  for (const name of HANDWRITINGS.toReversed()) {
    await handwriting(page, name).click()
    await expect(handwriting(page, name)).toBeChecked()
    for (const text of texts) expect(await fontOf(page, text), text).toBe(name)
  }
  await handwriting(page, 'Caveat').click()
  await reload(page)
  await addRejection(page, 'Borealis')
  await expect(notes(page)).toHaveCount(2)
  for (const text of texts) expect(await fontOf(page, text), text).toBe('Caveat')
  await page.getByRole('button', { name: 'Share' }).click()
  for (const text of ['h1', '.note strong', '.note time']) expect(await fontOf(page, `dialog ${text}`)).toBe('Caveat')
})

test('the first visit loads no font that nobody picked, and no font comes from another domain', async ({ page, baseURL }) => {
  const fonts: string[] = []
  page.on('request', (request) => {
    if (request.resourceType() === 'font') fonts.push(request.url())
  })
  await page.goto('/')
  await addRejection(page, 'Acme')
  await page.evaluate(() => document.fonts.ready)
  expect(fonts.length).toBeGreaterThan(0)
  expect(fonts.filter((url) => !/\/(gochi-hand|rubik)-/.test(url))).toEqual([])
  await customize(page, 'Handwriting')
  for (const name of ['patrick-hand', 'caveat']) await expect.poll(() => fonts.join()).toContain(name)
  for (const url of fonts) expect(url).toMatch(new RegExp(`^${baseURL}/assets/`))
})

const LONGEST = [
  { text: 'wide letters', who: 'W'.repeat(60), detail: 'W'.repeat(90) },
  { text: 'words', who: 'International '.repeat(5).slice(0, 60), detail: 'Interviews and more '.repeat(5).slice(0, 90) },
  { text: 'tall letters', who: 'ÅÉgjpqy '.repeat(8).slice(0, 60), detail: 'Ẫ|fjgÇq '.repeat(12).slice(0, 90) },
  { text: 'Chinese characters', who: '拒'.repeat(60), detail: '绝'.repeat(90) },
]

/** Fails if a line of text on a Note is outside it or on another line. The numbers are in Wall units. */
async function expectTextFits(page: Page, size: number) {
  await expect(async () => {
    const lines = await notes(page).evaluate((element: HTMLElement) =>
      [...element.querySelectorAll<HTMLElement>('strong, span, time')].map((line) => ({
        left: line.offsetLeft,
        right: line.offsetLeft + line.scrollWidth,
        top: line.offsetTop,
        bottom: line.offsetTop + line.offsetHeight,
        fontSize: parseFloat(getComputedStyle(line).fontSize),
      })),
    )
    expect(lines).toHaveLength(3)
    let end = 0
    for (const { left, right, top, bottom, fontSize } of lines) {
      expect(top).toBeGreaterThanOrEqual(end - 1)
      expect(left).toBeGreaterThanOrEqual(0)
      expect(right).toBeLessThanOrEqual(size)
      expect(fontSize).toBeGreaterThan(5)
      end = bottom
    }
    expect(end).toBeLessThanOrEqual(size)
  }).toPass({ timeout: 3000 })
}

const SIZES = [
  { name: 'Small', size: 140 },
  { name: 'Medium', size: 170 },
  { name: 'Large', size: 230 },
]

for (const { text, who, detail } of LONGEST) {
  test(`the longest name and Detail fit in every size and every handwriting: ${text}`, async ({ page }) => {
    await page.goto('/')
    await page.getByLabel('Detail (optional)').fill(detail)
    await addRejection(page, who)
    await customize(page, 'Handwriting')
    for (const name of HANDWRITINGS) {
      await handwriting(page, name).click()
      for (const { name: sizeName, size } of SIZES) {
        await notes(page).press('Enter')
        await page.getByRole('radio', { name: sizeName, exact: true }).click()
        await expectTextFits(page, size)
        await page.keyboard.press('Escape')
      }
      // The same size again, so only the new handwriting can make the text fit.
    }
    for (const name of HANDWRITINGS) {
      await handwriting(page, name).click()
      await expectTextFits(page, 230)
    }
  })
}

for (const name of HANDWRITINGS) {
  test(`the title fits in every shape of the picture, and a short title keeps its size: ${name}`, async ({ page }) => {
    await page.goto('/')
    await customize(page, 'Handwriting')
    await handwriting(page, name).click()
    for (const title of ['No', 'W'.repeat(60), 'ÅÉgjpqy '.repeat(8).slice(0, 59), '拒'.repeat(60)]) {
      await customize(page, 'Wall')
      await panel(page).getByLabel('Title').fill(title)
      await expect(page.locator('main > h1')).toHaveText(title)
      await page.getByRole('button', { name: 'Share' }).click()
      for (const shape of ['Whole Wall', 'Square', 'Portrait']) {
        await page.getByRole('radio', { name: shape }).check()
        const heading = page.locator('dialog h1')
        if (title === 'No') await expect(heading).toHaveCSS('font-size', '44px')
        const room = await page.locator('dialog .snapshot').evaluate((sheet) => {
          const range = document.createRange()
          range.selectNodeContents(sheet.querySelector('h1')!)
          const { left, right, top, bottom } = range.getBoundingClientRect()
          const box = sheet.getBoundingClientRect()
          const scale = box.width / (sheet as HTMLElement).offsetWidth
          const count = sheet.querySelector('.count')!.getBoundingClientRect()
          return [left - box.left, box.right - right, top - box.top, count.top - bottom].map((side) => side / scale)
        })
        // The box of a line is higher than its letters.
        for (const [side, space] of room.entries()) expect(space, `${title}, ${shape}, side ${side}`).toBeGreaterThan(side < 2 ? 0 : -10)
      }
      await page.getByRole('button', { name: 'Close' }).click()
    }
  })
}

const note = (page: Page, who: string) => page.getByRole('article', { name: who, exact: true })
const attachWith = (page: Page, name: string) =>
  page.getByRole('group', { name: 'Attach with' }).getByRole('radio', { name, exact: true })
const attachment = (page: Page, kind: string) => page.locator(`main .wall-area .note .${kind}`)

test('the person attaches a Note with a pin, with tape, or with nothing', async ({ page }) => {
  await page.goto('/')
  await addRejection(page, 'Acme')
  await note(page, 'Acme').click()
  await expect(page.getByRole('group', { name: 'Attach with' }).getByRole('radio')).toHaveCount(3)
  await expect(attachWith(page, 'None')).toBeChecked()
  for (const [name, pins, tapes] of [['Pin', 1, 0], ['None', 0, 0], ['Tape', 0, 1]] as const) {
    await attachWith(page, name).click()
    await expect(attachWith(page, name)).toBeChecked()
    await expect(attachment(page, 'pin')).toHaveCount(pins)
    await expect(attachment(page, 'tape')).toHaveCount(tapes)
  }
  await page.keyboard.press('Escape')
  await reload(page)
  await addRejection(page, 'Borealis')
  await expect(attachment(page, 'tape')).toHaveCount(1)
  await note(page, 'Borealis').press('Enter')
  await expect(attachWith(page, 'None')).toBeChecked()
})

/** The red of a pin and of nothing else on a yellow Note. */
const PIN = '#e0344a'

test('the picture shows a pin and tape, also on a hidden Note', async ({ page }) => {
  await page.goto('/')
  await addRejection(page, 'Acme')
  // The top edge of the first Note, around its middle and above its text and the blurred shapes. The Wall is at (20, 120), at twice the size.
  const edge = { x: (20 + 224 + 85 - 20) * 2, y: (120 + 30 - 10) * 2, width: 80, height: 40 }
  const looks: Record<string, number[]> = {}
  for (const kind of ['None', 'Pin', 'Tape']) {
    await note(page, 'Acme').press('Enter')
    await attachWith(page, kind).click()
    await page.keyboard.press('Escape')
    const visible = await decode(page, (await downloadSnapshot(page)).png)
    await page.getByRole('button', { name: 'Share' }).click()
    await page.getByRole('checkbox', { name: 'Hide all names and Details' }).check()
    const hidden = await decode(page, (await downloadFromPreview(page)).png)
    // Nothing is different at the top edge when the text is hidden.
    expect(largestDifference(visible, edge, hidden, edge), kind).toBeLessThan(1)
    if (kind === 'Pin') expect(shareOfColor(hidden, edge, PIN)).toBeGreaterThan(0.05)
    else expect(shareOfColor(hidden, edge, PIN)).toBe(0)
    looks[kind] = averageColor(hidden, { ...edge, height: 24 })
  }
  // The tape is much lighter than the cork above the Note.
  expect(looks.Tape![2]! - looks.None![2]!).toBeGreaterThan(25)
})

for (const { text, who, detail } of LONGEST) {
  test(`a pin and tape cover no text, in every size and handwriting: ${text}`, async ({ page }) => {
    await page.goto('/')
    await page.getByLabel('Detail (optional)').fill(detail)
    await addRejection(page, who)
    for (const font of HANDWRITINGS) {
      await customize(page, 'Handwriting')
      await handwriting(page, font).click()
      await notes(page).press('Enter')
      for (const { name, size } of SIZES) {
        for (const kind of ['pin', 'tape']) {
          await page.getByRole('radio', { name, exact: true }).click()
          await attachWith(page, kind === 'pin' ? 'Pin' : 'Tape').click()
          await expect(attachment(page, kind)).toHaveCount(1)
          await expectTextFits(page, size)
          const [end, start] = await notes(page).evaluate((element, kind) => {
            const image = element.querySelector<HTMLElement>(`.${kind}`)!
            return [image.offsetTop + image.offsetHeight, element.querySelector('strong')!.offsetTop]
          }, kind)
          expect(end).toBeLessThanOrEqual(start!)
        }
      }
      await page.keyboard.press('Escape')
    }
  })
}

test('a pin stays inside the top edge of the Wall', async ({ page }) => {
  await page.goto('/')
  await addRejection(page, 'Acme')
  await note(page, 'Acme').press('Enter')
  const top = (selector: string) =>
    page.locator(selector).evaluate((element) => element.getBoundingClientRect().top - element.closest('.wall')!.getBoundingClientRect().top)
  for (let step = 0; step < 5; step++) await page.keyboard.press('ArrowUp')
  await attachWith(page, 'Pin').click()
  expect(await top('.wall-area .pin')).toBeGreaterThanOrEqual(0)
  await note(page, 'Acme').press('ArrowUp')
  expect(await top('.wall-area .pin')).toBeGreaterThanOrEqual(0)
  expect(await top('.wall-area .pin')).toBeLessThan(10)
})

for (const name of HANDWRITINGS.slice(1)) {
  test(`the first Snapshot on a new page waits for the picked handwriting: ${name}`, async ({ page }) => {
    await page.goto('/')
    await addRejection(page, 'Acme')
    await customize(page, 'Handwriting')
    await handwriting(page, name).click()
    await expect(handwriting(page, name)).toBeChecked()
    await waitUntilSaved(page)
    let release = () => {}
    const isReleased = new Promise<void>((resolve) => (release = resolve))
    await page.route('**/*.woff2', async (route) => {
      await isReleased
      await route.continue()
    })
    await page.reload({ waitUntil: 'commit' })
    await page.getByRole('button', { name: 'Share' }).click()
    await expect(page.getByText('Making the picture…')).toBeVisible()
    release()
    const first = await decode(page, (await downloadFromPreview(page)).png)
    const second = await decode(page, (await downloadSnapshot(page)).png)
    expect(first.pixels.equals(second.pixels)).toBe(true)
  })
}

test.describe('compared with a screenshot of the page at twice its size', () => {
  test.use({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 2 })

  // The thin letters of Caveat give up to 52 if they start at another part of a pixel. Other letter shapes give 106.
  const LIMIT = 60

  for (const name of HANDWRITINGS) {
    test(`the title, the Notes, the pin, and the tape are the same in the picture: ${name}`, async ({ page }) => {
      await page.goto('/')
      for (const [who, detail, kind] of [
        ['Otter Games', '5 interviews, then no', 'Pin'],
        ['International '.repeat(5).slice(0, 60), 'Interviews and more '.repeat(5).slice(0, 90), 'Tape'],
        ['ÅÉgjpqy', 'Čeština Œuvre', 'None'],
      ] as const) {
        await page.getByLabel('Detail (optional)').fill(detail)
        await addRejection(page, who)
        await notes(page).last().press('Enter')
        await attachWith(page, kind).click()
        await page.keyboard.press('Escape')
      }
      await customize(page, 'Handwriting')
      await handwriting(page, name).click()
      await panel(page).getByRole('button', { name: 'Done' }).click()
      await waitUntilSaved(page)
      await page.evaluate(async () => {
        ;(document.activeElement as HTMLElement).blur()
        await document.fonts.ready
      })
      const surface = (await page.locator('.wall').boundingBox())!
      const screen = await decode(page, await page.screenshot())
      const picture = await decode(page, (await downloadSnapshot(page)).png)
      // The Wall is at (20, 120) in the picture.
      const compare = (area: { x: number; y: number; width: number; height: number }) => {
        const [x, y] = [Math.round(area.x * 2), Math.round(area.y * 2)]
        const moved = { x: x + Math.round((20 - surface.x) * 2), y: y + Math.round((120 - surface.y) * 2) }
        return largestDifference(screen, { x, y, width: area.width * 2, height: area.height * 2 }, picture, moved)
      }
      expect.soft(compare({ x: 440, y: 28, width: 400, height: 44 }), 'title').toBeLessThan(LIMIT)
      for (const one of await notes(page).all()) {
        const box = (await one.boundingBox())!
        const [x, y] = [box.x + box.width / 2, box.y + box.height / 2]
        const label = (await one.getAttribute('aria-label'))!
        expect.soft(compare({ x: x - 75, y: y - 75, width: 150, height: 150 }), label).toBeLessThan(LIMIT)
        expect.soft(compare({ x: x - 40, y: y - 96, width: 80, height: 28 }), `the top of ${label}`).toBeLessThan(LIMIT)
      }
    })
  }
})
