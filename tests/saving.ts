import { expect, type Page } from '@playwright/test'

/**
 * Waits until every change that the page shows is in the database. The page shows a change before
 * it is saved, and a reload stops a save that is not finished. So call this after any change and
 * before the test reloads the page or reads saved data. `reload` does it for you.
 */
export async function waitUntilSaved(page: Page) {
  await expect(page.locator('main')).toHaveAttribute('data-saved', 'true')
}

/** Reloads the page without losing a change. Use this and not `page.reload()`. */
export async function reload(page: Page) {
  await waitUntilSaved(page)
  await page.reload()
}

/** Types a name in the entry form and presses Enter. Does not wait for the save. */
export async function submitRejection(page: Page, who: string) {
  await page.getByLabel('Who said no?').fill(who)
  await page.getByLabel('Who said no?').press('Enter')
}

/** Adds a Rejection and waits until it is saved. */
export async function addRejection(page: Page, who: string) {
  await submitRejection(page, who)
  await waitUntilSaved(page)
}
