import { expect, test, type Locator, type Page } from '@playwright/test'
import { downloadSnapshot } from './picture'
import { openWall } from './notes'
import { addRejection, reload, submitRejection, waitUntilSaved } from './saving'

const notes = (page: Page) => page.getByRole('article')
const note = (page: Page, who: string) => page.getByRole('article', { name: who, exact: true })
const controls = (page: Page) => page.getByRole('group', { name: /^Change / })
const undo = (page: Page) => page.getByRole('button', { name: 'Undo' })
const field = (page: Page, name: 'Who said no?' | 'Detail (optional)' | 'Date') => controls(page).getByLabel(name)

test('a click or Enter selects a Note and shows its controls, and Escape or a click elsewhere closes them', async ({
  page,
}) => {
  await openWall(page, 'Acme', 'Borealis')
  await expect(controls(page)).toHaveCount(0)

  await note(page, 'Acme').click()
  await expect(controls(page)).toHaveAccessibleName('Change Acme')
  await expect(note(page, 'Acme')).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(controls(page)).toHaveCount(0)

  await note(page, 'Borealis').focus()
  await expect(controls(page)).toHaveCount(0)
  await page.keyboard.press('Enter')
  await expect(controls(page)).toHaveAccessibleName('Change Borealis')
  await note(page, 'Acme').click()
  await expect(controls(page)).toHaveAccessibleName('Change Acme')
  await page.getByRole('heading').click()
  await expect(controls(page)).toHaveCount(0)
})

test('the person changes the name, the Detail, and the date, and the Note keeps its look and place', async ({ page }) => {
  await openWall(page, 'Acme', 'Borealis')
  const look = await note(page, 'Acme').getAttribute('style')
  await note(page, 'Acme').click()
  await field(page, 'Who said no?').fill('  Zenith ')
  await field(page, 'Detail (optional)').fill('Never replied')
  await field(page, 'Date').fill('2026-03-04')
  await controls(page).getByRole('button', { name: 'Save' }).click()

  await expect(controls(page)).toHaveCount(0)
  await expect(note(page, 'Zenith')).toBeFocused()
  for (const isReloaded of [false, true]) {
    if (isReloaded) await reload(page)
    await expect(notes(page)).toHaveText([/^ZenithNever repliedMar 4, 2026$/, /^Borealis/])
    expect(await note(page, 'Zenith').getAttribute('style')).toBe(look)
  }
})

test('the controls have the same limits as the entry form', async ({ page }) => {
  await openWall(page, 'Acme')
  await note(page, 'Acme').click()
  const [who, detail] = [field(page, 'Who said no?'), field(page, 'Detail (optional)')]
  await who.fill('')
  await who.pressSequentially('w'.repeat(61))
  await expect(who).toHaveValue('w'.repeat(60))
  await detail.pressSequentially('d'.repeat(91))
  await expect(detail).toHaveValue('d'.repeat(90))

  // A name of only spaces is not saved, and the person can correct it.
  await who.fill('   ')
  await who.press('Enter')
  await expect(controls(page)).toBeVisible()
  await expect(who).toBeFocused()
  await expect(notes(page).locator('strong')).toHaveText('Acme')
})

test('a click elsewhere keeps the changes, also for "Share", and Escape drops them', async ({ page }) => {
  await openWall(page, 'Acme')
  await note(page, 'Acme').click()
  await field(page, 'Who said no?').fill('Borealis')
  // A second click on the same Note does not close the controls or lose the text.
  await note(page, 'Acme').click()
  await expect(field(page, 'Who said no?')).toHaveValue('Borealis')

  await field(page, 'Who said no?').press('Escape')
  await expect(controls(page)).toHaveCount(0)
  await expect(note(page, 'Acme')).toBeFocused()

  await note(page, 'Acme').click()
  await field(page, 'Who said no?').fill('Cobalt')
  const shared = await downloadSnapshot(page)
  await expect(note(page, 'Cobalt')).toBeVisible()
  expect(await downloadSnapshot(page)).toEqual(shared)
  await reload(page)
  await expect(note(page, 'Cobalt')).toBeVisible()
})

/** How often the page saved something since it opened. */
const saves = (page: Page) => page.evaluate(() => (window as unknown as { saves: number }).saves)

test('typed text is saved once when the person selects another Note or a sticker in any way, and never after Escape', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const counter = Object.assign(window, { saves: 0 }) as unknown as { saves: number }
    const { put } = IDBObjectStore.prototype
    IDBObjectStore.prototype.put = function (value, key) {
      if (key === 'wall') counter.saves++
      return put.call(this, value, key)
    }
  })
  await openWall(page, 'Acme', 'Borealis', 'Cobalt', 'Dunmore')
  await page.getByRole('button', { name: 'Customize' }).click()
  await page.getByRole('tab', { name: 'Stickers' }).click()
  await page.getByRole('button', { name: 'Star', exact: true }).click()
  await page.getByRole('button', { name: 'Done' }).click()
  await waitUntilSaved(page)

  const star = page.getByRole('button', { name: 'Star sticker' })
  // To a place that the controls of the first Note do not cover. They cover Borealis.
  const place = (await star.boundingBox())!
  await page.mouse.move(place.x + 55, place.y + 55)
  await page.mouse.down()
  await page.mouse.move(1100, 450, { steps: 5 })
  await page.mouse.up()
  await waitUntilSaved(page)
  for (const { way, select, selected } of [
    { way: 'Enter on a Note', select: () => note(page, 'Dunmore').press('Enter'), selected: 'Dunmore' },
    { way: 'click on a Note', select: () => note(page, 'Dunmore').click(), selected: 'Dunmore' },
    { way: 'Enter on a sticker', select: () => star.press('Enter'), selected: 'Star sticker' },
    { way: 'Space on a sticker', select: () => star.press('Space'), selected: 'Star sticker' },
    { way: 'click on a sticker', select: () => star.click(), selected: 'Star sticker' },
  ]) {
    await notes(page).first().press('Enter')
    await field(page, 'Who said no?').fill(way)
    const before = await saves(page)
    await select()
    await expect(controls(page)).toHaveAccessibleName(`Change ${selected}`)
    await expect(note(page, way)).toBeVisible()
    await waitUntilSaved(page)
    expect(await saves(page), way).toBe(before + 1)

    await notes(page).first().press('Enter')
    await field(page, 'Who said no?').fill('Dropped')
    await page.keyboard.press('Escape')
    await select()
    await expect(controls(page)).toHaveAccessibleName(`Change ${selected}`)
    await waitUntilSaved(page)
    expect(await saves(page), `Escape, then ${way}`).toBe(before + 1)
  }
  await reload(page)
  await expect(notes(page).locator('strong')).toHaveText(['click on a sticker', 'Borealis', 'Cobalt', 'Dunmore'])
})

test('selecting text with the mouse does not close the controls if the button goes up outside them', async ({ page }) => {
  await openWall(page, 'Acme')
  await note(page, 'Acme').click()
  const box = (await field(page, 'Who said no?').boundingBox())!
  await page.mouse.move(box.x + 60, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width + 60, box.y + box.height / 2, { steps: 4 })
  await page.mouse.up()
  // The next press closes them, so the page has handled the first one by then.
  await expect(controls(page)).toBeVisible()
  await page.getByRole('heading').click()
  await expect(controls(page)).toHaveCount(0)
})

test('Delete removes the Note at once, and Undo brings back the same Note in the same place', async ({ page }) => {
  await openWall(page, 'Acme', 'Borealis', 'Cobalt')
  const looks = () => notes(page).evaluateAll((all) => all.map((one) => [one.textContent, one.getAttribute('style')]))
  const before = await looks()

  await note(page, 'Borealis').click()
  await controls(page).getByRole('button', { name: 'Delete' }).click()
  await expect(notes(page)).toHaveText([/Acme/, /Cobalt/])
  await expect(page.getByText('2 rejections')).toBeVisible()
  await expect(controls(page)).toHaveCount(0)
  await undo(page).click()
  await expect(undo(page)).toHaveCount(0)
  await expect(page.getByText('3 rejections')).toBeVisible()
  expect(await looks()).toEqual(before)
  await reload(page)
  await expect(notes(page)).toHaveCount(3)
  expect(await looks()).toEqual(before)

  await note(page, 'Borealis').click()
  await controls(page).getByRole('button', { name: 'Delete' }).click()
  await reload(page)
  await expect(notes(page)).toHaveText([/Acme/, /Cobalt/])
  await expect(undo(page)).toHaveCount(0)
})

async function deleteNote(page: Page, who: string) {
  await note(page, who).click()
  await controls(page).getByRole('button', { name: 'Delete' }).click()
  await expect(note(page, who)).toHaveCount(0)
}

test('"Undo" shows for 10 seconds after the latest deletion, and brings back only that Note', async ({ page }) => {
  await page.clock.install()
  await openWall(page, 'Acme', 'Borealis', 'Cobalt')
  await page.clock.pauseAt(new Date(Date.now() + 3_600_000))

  await deleteNote(page, 'Acme')
  await page.clock.runFor(6_000)
  await deleteNote(page, 'Borealis')
  await page.clock.runFor(9_900)
  await expect(undo(page)).toBeVisible()
  await undo(page).click()
  await expect(notes(page)).toHaveText([/Borealis/, /Cobalt/])
  await expect(undo(page)).toHaveCount(0)

  await deleteNote(page, 'Borealis')
  await expect(undo(page)).toBeFocused()
  await page.clock.runFor(10_000)
  await expect(undo(page)).toHaveCount(0)
  await expect(note(page, 'Cobalt')).toBeFocused()

  // With no Note left, the focus goes to the Wall.
  await deleteNote(page, 'Cobalt')
  await page.clock.runFor(10_000)
  await expect(undo(page)).toHaveCount(0)
  await expect(page.getByRole('region', { name: 'Wall' })).toBeFocused()
})

test('"Undo" also brings back what the person typed just before the deletion', async ({ page }) => {
  await openWall(page, 'Acme')
  await note(page, 'Acme').click()
  await field(page, 'Detail (optional)').fill('Never replied')
  await controls(page).getByRole('button', { name: 'Delete' }).click()
  await undo(page).click()
  await expect(notes(page)).toHaveText([/^AcmeNever replied/])
  await reload(page)
  await expect(notes(page)).toHaveText([/^AcmeNever replied/])
})

test('the example Note does not come back after the last Note is deleted', async ({ page }) => {
  await openWall(page, 'Acme')
  await deleteNote(page, 'Acme')
  await expect(page.getByText('0 rejections')).toBeVisible()
  await expect(notes(page)).toHaveCount(0)
  await reload(page)
  await expect(page.getByText('0 rejections')).toBeVisible()
  await expect(notes(page)).toHaveCount(0)
})

test('a new Note does not cover the place of a deleted Note while "Undo" shows', async ({ page }) => {
  await openWall(page, 'Acme', 'Borealis')
  await deleteNote(page, 'Acme')
  await addRejection(page, 'Cobalt')
  await undo(page).click()
  await expect(notes(page)).toHaveText([/Acme/, /Borealis/, /Cobalt/])
  const lefts = await notes(page).evaluateAll((all) => all.map((one) => (one as HTMLElement).style.left))
  expect(lefts).toEqual(['224px', '418px', '612px'])
})

test('everything works with only a keyboard', async ({ page, browserName }) => {
  // On a Mac, Safari moves to buttons only with the Option key.
  const tab = browserName === 'webkit' ? 'Alt+Tab' : 'Tab'
  const press = async (...keys: string[]) => {
    for (const key of keys) await page.keyboard.press(key)
  }
  await openWall(page, 'Acme', 'Borealis')
  await page.getByRole('button', { name: 'Stick it' }).focus()
  await press(tab)
  await expect(note(page, 'Acme')).toBeFocused()

  // The controls come between their Note and the next Note, in both directions.
  await press('Enter', tab)
  await expect(field(page, 'Who said no?')).toBeFocused()
  await press(`Shift+${tab}`)
  await expect(note(page, 'Acme')).toBeFocused()
  await press(tab)
  await controls(page).getByRole('button', { name: 'Delete' }).focus()
  await press(tab)
  await expect(note(page, 'Borealis')).toBeFocused()
  await press('Escape')
  await expect(controls(page)).toHaveCount(0)
  await expect(note(page, 'Borealis')).toBeFocused()

  await press('Enter', tab, 'End')
  await page.keyboard.type(' Ltd')
  await press('Enter')
  await expect(note(page, 'Borealis Ltd')).toBeFocused()

  await press('Enter')
  await controls(page).getByRole('button', { name: 'Save' }).focus()
  await press(tab, 'Enter')
  await expect(notes(page)).toHaveText([/Acme/])
  await expect(undo(page)).toBeFocused()
  await press('Enter')
  await expect(note(page, 'Borealis Ltd')).toBeFocused()
})

test('a change in another tab closes the controls of a deleted Note and keeps the other changes', async ({
  page,
  context,
}) => {
  await openWall(page, 'Acme', 'Borealis')
  const otherTab = await context.newPage()
  await otherTab.goto('/')
  await expect(notes(otherTab)).toHaveCount(2)

  // Both tabs change another part of the same Note.
  await note(page, 'Acme').click()
  await field(page, 'Detail (optional)').fill('Never replied')
  await note(otherTab, 'Acme').click()
  await field(otherTab, 'Who said no?').fill('Zenith')
  await field(otherTab, 'Who said no?').press('Enter')
  await expect(field(page, 'Who said no?')).toHaveValue('Zenith')
  await field(page, 'Detail (optional)').press('Enter')
  await expect(notes(otherTab)).toHaveText([/^ZenithNever replied/, /Borealis/])

  await note(page, 'Zenith').click()
  await field(page, 'Who said no?').fill('Lost')
  await deleteNote(otherTab, 'Zenith')
  await expect(notes(page)).toHaveText([/Borealis/])
  await expect(controls(page)).toHaveCount(0)
  await expect(page.getByRole('region', { name: 'Wall' })).toBeFocused()
  await undo(otherTab).click()
  await expect(notes(page)).toHaveText([/^ZenithNever replied/, /Borealis/])
  await expect(controls(page)).toHaveCount(0)
})

/** The controls are in view, and they have the same size as on a wide screen. */
async function expectReadableControls(page: Page) {
  await expect(controls(page)).toBeInViewport({ ratio: 1 })
  const { width: windowWidth } = page.viewportSize()!
  const box = (await controls(page).boundingBox())!
  expect(box.width).toBe(260)
  expect(box.x).toBeGreaterThanOrEqual(0)
  expect(box.x + box.width).toBeLessThanOrEqual(windowWidth)
  for (const control of await controls(page).locator('input, button').all()) {
    expect((await control.boundingBox())!.height).toBeGreaterThanOrEqual(44)
    // Safari on a phone zooms in on a field with smaller text.
    expect(await control.evaluate((element) => parseFloat(getComputedStyle(element).fontSize))).toBeGreaterThanOrEqual(16)
  }
}

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true })

  for (const mode of ['Fit', 'Read']) {
    test(`a tap shows controls of a readable size, also at the edges of the Wall: "${mode}"`, async ({ page }) => {
      test.slow()
      // Ten rows. The Notes 1, 5, 6, and 59 are at the top, right, left, and bottom edges.
      await page.goto('/')
      for (let index = 1; index <= 59; index++) await submitRejection(page, `Company ${index}`)
      await waitUntilSaved(page)
      if (mode === 'Read') {
        await page.getByRole('button', { name: 'Read' }).click()
        await expect.poll(async () => (await page.locator('.wall').boundingBox())!.width).toBe(1200)
      }
      for (const index of [1, 5, 6, 59]) {
        await note(page, `Company ${index}`).tap()
        await expect(controls(page)).toHaveAccessibleName(`Change Company ${index}`)
        await expectReadableControls(page)
        const box = (await controls(page).boundingBox())!
        const noteBox = (await note(page, `Company ${index}`).boundingBox())!
        // The controls do not cover their Note.
        const isBeside = box.x >= noteBox.x + noteBox.width || box.x + box.width <= noteBox.x
        const isAboveOrBelow = box.y >= noteBox.y + noteBox.height || box.y + box.height <= noteBox.y
        expect(isBeside || isAboveOrBelow).toBe(true)
        await page.keyboard.press('Escape')
        await expect(controls(page)).toHaveCount(0)
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390)
    })
  }

  test('the controls follow their Note while the person scrolls the Wall in "Read", and stay on the screen', async ({ page }) => {
    await openWall(page, 'Acme')
    await page.getByRole('button', { name: 'Read' }).click()
    await note(page, 'Acme').tap()
    await expectReadableControls(page)
    const scrollTo = (x: number) =>
      page.getByRole('region', { name: 'Wall' }).evaluate((area, left) => area.scrollTo(left, 0), x)
    await scrollTo(150)
    const center = async (item: Locator) => {
      const box = (await item.boundingBox())!
      return box.x + box.width / 2
    }
    // The whole Note is in view now, so the controls are centered on it.
    await expect.poll(async () => Math.abs((await center(controls(page))) - (await center(note(page, 'Acme'))))).toBeLessThan(2)
    await scrollTo(1200)
    await expect(note(page, 'Acme')).not.toBeInViewport()
    await expectReadableControls(page)
  })
})

test('the controls stay beside their Note when the window gets another size, and do not jump after a scroll', async ({
  page,
}) => {
  await openWall(page, 'Acme', 'Borealis', 'Cobalt', 'Dunmore', 'Everest')
  await note(page, 'Everest').click()
  await expect(controls(page)).toHaveAccessibleName('Change Everest')
  await expectReadableControls(page)
  /** The place of the controls relative to their Note, read at one moment, because a scroll can take time. */
  const offset = () =>
    controls(page).evaluate((element) => {
      const box = element.getBoundingClientRect()
      const noteBox = document.querySelector('[aria-label="Everest"]')!.getBoundingClientRect()
      return {
        x: Math.round(box.x - noteBox.x),
        y: Math.round(box.y - noteBox.y),
        noteY: noteBox.y,
        noteWidth: noteBox.width,
      }
    })
  expect((await offset()).x).toBeLessThan(-260)

  await page.setViewportSize({ width: 1280, height: 300 })
  // The controls were partly below this window, so they move up.
  await expectReadableControls(page)
  const before = await offset()
  await page.evaluate(() => scrollTo(0, 100))
  await expect.poll(async () => (await offset()).noteY).not.toBe(before.noteY)
  await field(page, 'Detail (optional)').evaluate((input) => (input as HTMLInputElement).focus({ preventScroll: true }))
  await page.keyboard.type('Text')
  expect((await offset()).y).toBe(before.y)

  await page.setViewportSize({ width: 390, height: 844 })
  await expect(page.getByRole('button', { name: 'Read' })).toBeVisible()
  await expect.poll(async () => (await offset()).noteWidth).toBeLessThan(70)
  await expectReadableControls(page)
})

test('the controls are in front of "Undo", so a tap on "Delete" never brings back another Note', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 })
  await openWall(page, 'Acme', 'Borealis')
  await deleteNote(page, 'Acme')
  await note(page, 'Borealis').click()
  const box = (await controls(page).boundingBox())!
  const undoBox = (await undo(page).boundingBox())!
  // Without an overlap this test proves nothing.
  expect(box.y + box.height).toBeGreaterThan(undoBox.y)
  const isInFront = await controls(page).evaluate((element, { x, y }) => element.contains(document.elementFromPoint(x, y)), {
    x: undoBox.x + 5,
    y: box.y + box.height - 5,
  })
  expect(isInFront).toBe(true)
})
