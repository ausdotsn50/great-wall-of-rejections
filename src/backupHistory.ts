/** After this many new Notes without a backup, the page shows a reminder. */
const NOTES_UNTIL_REMINDER = 10

/** What the app remembers about backups in this browser. It is saved with the Wall, but it is not in a backup. */
export type BackupHistory = {
  /** How many Notes the person added here. It never goes down, also not after a deletion. */
  added: number
  /** What `added` was at the last backup or load, or when the person closed the reminder. */
  settled: number
  /** How often a backup replaced the Wall. If this changes, the page forgets what it knew about the old Wall. */
  loads: number
}

/** Like a `WallChange`: the store can run it more than once. */
export type HistoryChange = (history: BackupHistory) => BackupHistory

export const emptyHistory: BackupHistory = { added: 0, settled: 0, loads: 0 }

export function isBackupDue({ added, settled }: BackupHistory): boolean {
  return added - settled >= NOTES_UNTIL_REMINDER
}

export const countNote: HistoryChange = (history) => ({ ...history, added: history.added + 1 })

/** Give the `added` that the person saw. A Note that another tab adds at the same time still counts as new. */
export function settle(added: number): HistoryChange {
  return (history) => ({ ...history, settled: Math.max(history.settled, added) })
}

export const countLoad: HistoryChange = (history) => ({
  ...history,
  settled: history.added,
  loads: history.loads + 1,
})
