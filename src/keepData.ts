/**
 * Asks the browser not to delete the saved Wall by itself, for example when the disk is full. The browser
 * can refuse, or not know the question. Then nothing changes, and the reminder to make a backup still helps.
 */
export async function askToKeepData() {
  try {
    await navigator.storage.persist()
  } catch {
    // Nothing to do, and nothing that the person must know.
  }
}
