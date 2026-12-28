import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'
import { addRejection, reload, submitRejection, waitUntilSaved } from './saving'

const notes = (page: Page) => page.getByRole('article')
const note = (page: Page, who: string) => page.getByRole('article', { name: who, exact: true })
const title = (page: Page) => page.getByRole('main').getByRole('heading', { level: 1 })
const actions = (page: Page) => page.getByRole('group', { name: 'Backup', exact: true })
const question = (page: Page) => page.getByRole('dialog', { name: 'Load this backup?' })
const reminder = (page: Page) => page.getByRole('group', { name: 'Backup reminder' })
const undo = (page: Page) => page.getByRole('button', { name: 'Undo' })
const refusal = (page: Page) => actions(page).getByRole('alert')
const controls = (page: Page) => page.getByRole('group', { name: /^Change / })

async function downloadBackup(page: Page, place = actions(page)) {
  const download = page.waitForEvent('download')
  await place.getByRole('button', { name: 'Download backup' }).click()
  const file = await download
  return { name: file.suggestedFilename(), text: await readFile(await file.path(), 'utf8') }
}

/** Picks a file as a person does: with the button, and then in the window of the browser. */
async function pick(page: Page, text: string, name = 'backup.json') {
  const chooser = page.waitForEvent('filechooser')
  await actions(page).getByRole('button', { name: 'Load backup', exact: true }).click()
  await (await chooser).setFiles({ name, mimeType: 'application/json', buffer: Buffer.from(text) })
}

async function load(page: Page, text: string) {
  await pick(page, text)
  await question(page).getByRole('button', { name: 'Replace' }).click()
  await waitUntilSaved(page)
}

/** What is in the database: the whole Wall, and not only what the page shows. */
const savedWall = (page: Page) =>
  page.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const open = indexedDB.open('great-wall-of-rejections')
        open.onerror = () => reject(open.error)
        open.onsuccess = () => {
          const get = open.result.transaction('walls').objectStore('walls').get('wall')
          get.onsuccess = () => resolve(get.result)
          open.result.close()
        }
      }),
  )

const addNotes = async (page: Page, count: number, name = 'Company') => {
  for (let index = 1; index <= count; index++) await submitRejection(page, `${name} ${index}`)
  await waitUntilSaved(page)
}

const text = (rejections: object[], rest = {}) =>
  JSON.stringify({ backup: 'great-wall-of-rejections', version: 1, rejections, ...rest })

/** A Note in a backup file. */
const saved = (who: string, rest = {}) => ({
  id: crypto.randomUUID(), who, detail: '', date: '2026-03-04', x: 224, y: 30, size: 'medium', tilt: 0, color: 'pink', ...rest,
})

test('a decorated Wall is the same after its backup is loaded in an empty browser', async ({ page, browser, baseURL }) => {
  const now = new Date(2026, 5, 15, 12, 0)
  await page.clock.setFixedTime(now)
  await page.goto('/')
  await page.getByLabel('Detail (optional)').fill('绝 5 interviews 😀')
  await page.getByLabel('Date').fill('2024-02-29')
  await addRejection(page, 'Acme')
  await addRejection(page, '<img src=x onerror="document.title=1">')
  await addRejection(page, 'Cobalt')
  await note(page, 'Acme').press('Enter')
  for (const name of ['White', 'Large', 'Tape']) await controls(page).getByRole('radio', { name, exact: true }).click()
  await note(page, 'Acme').press('ArrowDown')
  await note(page, 'Cobalt').press('Enter')
  await controls(page).getByRole('button', { name: 'Delete' }).click()
  const panel = page.getByRole('group', { name: 'Customize' })
  await page.getByRole('button', { name: 'Customize' }).click()
  await panel.getByLabel('Title').fill('Forty times 拒')
  await panel.getByRole('radio', { name: 'Chalkboard' }).click()
  await panel.getByRole('tab', { name: 'Handwriting' }).click()
  await panel.getByRole('radio', { name: 'Caveat' }).click()
  await panel.getByRole('tab', { name: 'Stickers' }).click()
  await panel.getByRole('button', { name: 'Trophy' }).click()
  await panel.getByRole('button', { name: 'Done' }).click()
  await waitUntilSaved(page)

  const backup = await downloadBackup(page)
  expect(backup.name).toBe('my-wall-of-rejections-backup-2026-06-15.json')
  expect(JSON.parse(backup.text)).toMatchObject({ version: 1 })

  const otherBrowser = await browser.newContext({ baseURL })
  const other = await otherBrowser.newPage()
  await other.clock.setFixedTime(now)
  await other.goto('/')
  await expect(notes(other)).toHaveCount(1) // The example Note.
  await pick(other, backup.text)
  await expect(notes(other)).toHaveCount(2)
  await expect(other.getByRole('dialog')).toHaveCount(0)
  expect(await other.locator('.wall').innerHTML()).toBe(await page.locator('.wall').innerHTML())
  for (const isReloaded of [false, true]) {
    if (isReloaded) await reload(other)
    await expect(title(other)).toHaveText('Forty times 拒')
    await expect(other.locator('body')).toHaveAttribute('data-background', 'chalkboard')
    await expect(notes(other)).toHaveCount(2)
    await expect(notes(other).locator('img[src="x"]')).toHaveCount(0)
    await waitUntilSaved(other)
    expect(await savedWall(other)).toEqual(await savedWall(page))
  }
  await expect(other).toHaveTitle('My wall of rejections')
  await otherBrowser.close()
})

test('a Wall with Notes is replaced only after a question that says how many Notes go away', async ({ page, context }) => {
  await page.goto('/')
  await addNotes(page, 2)
  const backup = text([saved('Loaded 1'), saved('Loaded 2'), saved('Loaded 3')])
  await pick(page, backup)
  await expect(question(page)).toContainText('It replaces 2 Notes, and also the title and the look of your Wall.')
  await expect(question(page)).toContainText('The backup has 3 Notes.')
  await expect(question(page).getByRole('button', { name: 'Cancel' })).toBeFocused()

  // The number follows a change in another tab while the question is open.
  const otherTab = await context.newPage()
  await otherTab.goto('/')
  await addRejection(otherTab, 'Late')
  await expect(question(page)).toContainText('It replaces 3 Notes')

  await question(page).getByRole('button', { name: 'Cancel' }).click()
  await expect(question(page)).toHaveCount(0)
  await expect(actions(page).getByRole('button', { name: 'Load backup', exact: true })).toBeFocused()
  await expect(notes(page)).toHaveText([/Company 1/, /Company 2/, /Late/])

  await pick(page, backup)
  await expect(question(page)).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(question(page)).toHaveCount(0)
  await expect(notes(page)).toHaveCount(3)

  await load(page, backup)
  for (const tab of [page, otherTab]) await expect(notes(tab)).toHaveText([/Loaded 1/, /Loaded 2/, /Loaded 3/])
  await reload(page)
  await expect(notes(page)).toHaveText([/Loaded 1/, /Loaded 2/, /Loaded 3/])
})

test('a Wall with only stickers also gets the question', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Customize' }).click()
  await page.getByRole('tab', { name: 'Stickers' }).click()
  await page.getByRole('button', { name: 'Star', exact: true }).click()
  await pick(page, text([]))
  await expect(question(page)).toContainText('It replaces 1 sticker, and also the title and the look of your Wall.')
  await expect(question(page)).toContainText('The backup has no Notes.')
  await question(page).getByRole('button', { name: 'Replace' }).click()
  await expect(page.getByRole('button', { name: 'Star sticker' })).toHaveCount(0)
})

test('a refused file changes nothing, and the person can pick the same file again', async ({ page }) => {
  await page.goto('/')
  await addRejection(page, 'Acme')
  const before = await savedWall(page)
  for (const wrong of ['<img src=x onerror="document.title=1">', text([saved('Borealis', { x: -5 })])]) {
    for (let time = 0; time < 2; time++) {
      await pick(page, wrong)
      await expect(refusal(page)).toHaveText(
        'This file is damaged, or it is not a backup of a Wall. Your Wall has not changed.',
      )
      await expect(question(page)).toHaveCount(0)
    }
  }
  await pick(page, text([], { version: 2 }))
  await expect(refusal(page)).toContainText('newer version of this site')
  await waitUntilSaved(page)
  expect(await savedWall(page)).toEqual(before)
  await expect(page).toHaveTitle('My wall of rejections')

  await load(page, text([saved('Borealis')]))
  await expect(refusal(page)).toHaveCount(0)
  await expect(notes(page)).toHaveText([/Borealis/])
})

test('"Undo", the controls, and typed text of the replaced Wall do not reach the loaded Wall, in both tabs', async ({ page, context }) => {
  await page.goto('/')
  await addNotes(page, 2)
  const backup = await downloadBackup(page)
  const otherTab = await context.newPage()
  await otherTab.goto('/')
  for (const tab of [page, otherTab]) {
    const [deleted, kept] = tab === page ? ['Third', 'Company 1'] : ['Fourth', 'Company 2']
    await addRejection(tab, deleted!)
    await note(tab, deleted!).press('Enter')
    await controls(tab).getByRole('button', { name: 'Delete' }).click()
    await waitUntilSaved(tab)
    await expect(undo(tab)).toBeVisible()
    await note(tab, kept!).press('Enter')
    await controls(tab).getByLabel('Who said no?').fill('Typed')
  }
  // The question is open in the first tab. Its click saved the typed text there, on the old Wall.
  await load(page, backup.text)
  for (const tab of [page, otherTab]) {
    await expect(undo(tab)).toHaveCount(0)
    await expect(controls(tab)).toHaveCount(0)
    await expect(notes(tab)).toHaveText([/Company 1/, /Company 2/])
    await title(tab).click()
    await waitUntilSaved(tab)
  }
  expect(await savedWall(page)).toEqual(JSON.parse(backup.text, (key, value) => (key === 'backup' ? undefined : value)))
})

test('a title that is typed in another tab does not go on the loaded Wall', async ({ page, context }) => {
  await page.goto('/')
  await addRejection(page, 'Acme')
  const otherTab = await context.newPage()
  await otherTab.goto('/')
  await otherTab.getByRole('button', { name: 'Customize' }).click()
  const field = otherTab.getByRole('group', { name: 'Customize' }).getByLabel('Title')
  await field.fill('Old title ')
  await waitUntilSaved(otherTab)
  await load(page, text([], { title: 'Loaded title' }))
  await expect(title(otherTab)).toHaveText('Loaded title')
  await expect(field).toHaveValue('Loaded title')
  await field.press('End')
  await field.pressSequentially(' 2')
  await expect(title(otherTab)).toHaveText('Loaded title 2')
})

test('a quiet reminder comes after 10 new Notes, and after it is closed only after 10 more', async ({ page }) => {
  await page.goto('/')
  await addNotes(page, 9)
  await reload(page)
  await expect(notes(page)).toHaveCount(9)
  await expect(reminder(page)).toHaveCount(0)
  await addNotes(page, 1, 'Tenth')
  await expect(reminder(page)).toBeVisible()
  await expect(page.getByLabel('Who said no?')).toBeFocused()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await reload(page)
  await expect(reminder(page)).toBeVisible()

  await reminder(page).getByRole('button', { name: 'Not now' }).click()
  await expect(reminder(page)).toHaveCount(0)
  await reload(page)
  await addNotes(page, 9, 'More')
  await expect(notes(page)).toHaveCount(19)
  await expect(reminder(page)).toHaveCount(0)
  await addNotes(page, 1, 'Twentieth')
  await expect(reminder(page)).toBeVisible()
})

test('a backup and a load both make the reminder go away, also in the other tab', async ({ page, context }) => {
  await page.goto('/')
  const otherTab = await context.newPage()
  await otherTab.goto('/')
  await addNotes(page, 5)
  await addNotes(otherTab, 5, 'Other')
  for (const tab of [page, otherTab]) await expect(reminder(tab)).toBeVisible()
  const backup = await downloadBackup(page, reminder(page))
  expect(JSON.parse(backup.text).rejections).toHaveLength(10)
  // The count of new Notes belongs to this browser.
  expect(Object.keys(JSON.parse(backup.text)).toSorted()).toEqual(['backup', 'rejections', 'version'])
  for (const tab of [page, otherTab]) await expect(reminder(tab)).toHaveCount(0)

  await waitUntilSaved(page)
  await addNotes(otherTab, 10, 'New')
  for (const tab of [page, otherTab]) await expect(reminder(tab)).toBeVisible()
  await load(page, backup.text)
  for (const tab of [page, otherTab]) await expect(reminder(tab)).toHaveCount(0)
  await addNotes(page, 9, 'Again')
  await expect(reminder(page)).toHaveCount(0)
  await addNotes(page, 1, 'Last')
  await expect(reminder(page)).toBeVisible()
})

for (const viewport of [{ width: 1280, height: 800 }, { width: 700, height: 800 }, { width: 390, height: 844 }, { width: 320, height: 568 }]) {
  test.describe(`${viewport.width} pixels wide`, () => {
    test.use({ viewport })

    test('the reminder and the actions fit, and cover nothing', async ({ page }) => {
      await page.goto('/')
      await addNotes(page, 10)
      await note(page, 'Company 1').press('Enter')
      await controls(page).getByRole('button', { name: 'Delete' }).click()
      await expect(undo(page)).toBeVisible()
      await page.evaluate(() => scrollTo(0, document.body.scrollHeight))
      const boxes = await page.evaluate(() => {
        const box = (selector: string) => {
          const { left, right, top, bottom } = document.querySelector(selector)!.getBoundingClientRect()
          return { left, right, top: top + scrollY, bottom: bottom + scrollY }
        }
        const names = ['.count', '.customize-button', '.share-button', '.reminder', '.entry', '.wall-frame', '.backup-actions', '.undo']
        return names.map((name) => ({ name, ...box(name) }))
      })
      const isOnWall = (names: string[]) => names.join() === '.entry,.wall-frame'
      for (const [index, a] of boxes.entries()) {
        expect(a.left, a.name).toBeGreaterThanOrEqual(0)
        expect(a.right, a.name).toBeLessThanOrEqual(viewport.width)
        for (const b of boxes.slice(index + 1)) {
          if (viewport.width >= 700 && isOnWall([a.name, b.name])) continue
          const isApart = a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top
          expect(isApart, `${a.name} and ${b.name}`).toBe(true)
        }
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    })
  })
}

/** Counts the requests to keep the data. `answer` runs in the page. */
async function stubStorage(page: Page, answer: 'granted' | 'refused' | 'fails' | 'missing') {
  await page.addInitScript((answer) => {
    const calls = (Object.assign(window, { keepCalls: 0 }) as unknown as { keepCalls: number })
    const persist = () => {
      calls.keepCalls++
      return answer === 'fails' ? Promise.reject(new TypeError('No')) : Promise.resolve(answer === 'granted')
    }
    Object.defineProperty(navigator, 'storage', { value: answer === 'missing' ? undefined : { persist } })
  }, answer)
}
const keepCalls = (page: Page) => page.evaluate(() => (window as unknown as { keepCalls: number }).keepCalls)

for (const answer of ['granted', 'refused', 'fails', 'missing'] as const) {
  test(`the page asks the browser once to keep the data, after the first entry: ${answer}`, async ({ page }) => {
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))
    page.on('console', (message) => message.type() === 'error' && errors.push(message.text()))
    await stubStorage(page, answer)
    await page.goto('/')
    await expect(notes(page)).toHaveCount(1) // The example Note.
    expect(await keepCalls(page)).toBe(0)
    await addNotes(page, 3)
    if (answer !== 'missing') await expect.poll(() => keepCalls(page)).toBe(1)
    await reload(page)
    await addRejection(page, 'Acme')
    await expect(notes(page)).toHaveCount(4)
    expect(await keepCalls(page)).toBe(0)
    await expect(page.getByRole('alert')).toHaveCount(0)
    expect(errors).toEqual([])
  })
}

test('a backup of a Wall that could not be saved holds the Notes on the page', async ({ page }) => {
  await page.addInitScript(() => {
    IDBObjectStore.prototype.put = function () {
      throw new DOMException('No space left', 'QuotaExceededError')
    }
  })
  await page.goto('/')
  await submitRejection(page, 'Acme')
  await expect(page.locator('main').getByRole('alert')).toContainText('Your Wall is not saved.')
  expect(JSON.parse((await downloadBackup(page)).text).rejections).toMatchObject([{ who: 'Acme' }])
})

/** The browser cannot open the database in this tab while the session storage has `isBroken`. */
const makeBreakable = (page: Page) =>
  page.addInitScript(() => {
    const { open } = IDBFactory.prototype
    IDBFactory.prototype.open = function (name, version) {
      if (sessionStorage.getItem('isBroken')) throw new DOMException('Internal error', 'UnknownError')
      return open.call(this, name, version)
    }
  })

test('no backup is possible until the saved Wall is open, and then the question counts all its Notes', async ({ page }) => {
  await makeBreakable(page)
  await page.goto('/')
  await addNotes(page, 4)
  const before = await savedWall(page)
  await page.evaluate(() => sessionStorage.setItem('isBroken', 'yes'))
  await reload(page)

  // Ten Notes would also bring the reminder, which has another "Download backup".
  for (let index = 1; index <= 10; index++) await submitRejection(page, `New ${index}`)
  await expect(notes(page)).toHaveCount(10)
  await expect(page.getByRole('alert')).toHaveText(
    'Your saved Wall could not be opened. New Notes on this page are not saved. You cannot download or load a backup until your saved Wall opens.',
  )
  await expect(page.getByRole('button', { name: /backup/i })).toHaveCount(0)
  await expect(reminder(page)).toHaveCount(0)

  await page.evaluate(() => sessionStorage.removeItem('isBroken'))
  expect(await savedWall(page)).toEqual(before)
  await addRejection(page, 'New 11')
  await expect(page.getByRole('alert')).toHaveCount(0)
  await expect(notes(page)).toHaveCount(15)
  await expect(reminder(page)).toBeVisible()
  await pick(page, text([saved('Loaded')]))
  await expect(question(page)).toContainText('It replaces 15 Notes')
  await question(page).getByRole('button', { name: 'Cancel' }).click()
  expect(JSON.parse((await downloadBackup(page)).text).rejections).toHaveLength(15)
})

test('typed text stays when the saved Wall opens late, also if that Wall came from a backup', async ({ page, context }) => {
  await makeBreakable(page)
  await page.goto('/')
  await pick(page, text([saved('Loaded')]))
  await expect(notes(page)).toHaveText([/Loaded/])
  await page.evaluate(() => sessionStorage.setItem('isBroken', 'yes'))
  await reload(page)
  await submitRejection(page, 'Acme')
  await note(page, 'Acme').press('Enter')
  await controls(page).getByLabel('Who said no?').fill('Typed')

  await page.evaluate(() => sessionStorage.removeItem('isBroken'))
  const otherTab = await context.newPage()
  await otherTab.goto('/')
  await addRejection(otherTab, 'Borealis')
  await expect(notes(page)).toHaveText([/Loaded/, /Borealis/, /Acme/])
  await expect(controls(page).getByLabel('Who said no?')).toHaveValue('Typed')
})

test('a backup goes nowhere: no request leaves the page', async ({ page }) => {
  await page.goto('/')
  await addRejection(page, 'Acme')
  await page.evaluate(() => document.fonts.ready)
  const requests: string[] = []
  page.on('request', (request) => requests.push(request.url()))
  const backup = await downloadBackup(page)
  await load(page, backup.text)
  await expect(actions(page).getByRole('status')).toHaveText('The backup is loaded.')
  expect(requests.filter((url) => !/^(blob|data):/.test(url))).toEqual([])
})
