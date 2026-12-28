type Props = {
  onDownload: () => void
  onClose: () => void
}

/** Takes its own space on the page, so it covers nothing. It does not take the focus. */
export function BackupReminder({ onDownload, onClose }: Props) {
  return (
    <div className="reminder" role="group" aria-label="Backup reminder">
      <p role="status">Your newest Notes are not in a backup. If the browser deletes your Wall, a backup brings it back.</p>
      <div className="reminder-actions">
        <button className="button" onClick={onDownload}>
          Download backup
        </button>
        <button className="button" onClick={onClose}>
          Not now
        </button>
      </div>
    </div>
  )
}
