/** Shown above the sheet editor after "Import PDF" or "From book stats": nothing is saved until Save. */
export function ImportedNotes({ notes, replacing, source = 'pdf' }: { notes: string[]; replacing: boolean; source?: 'pdf' | 'book' }) {
  return (
    <div role="status" className="rounded border border-primary-200 bg-primary-50 p-3 text-sm text-surface-800 dark:border-primary-800 dark:bg-primary-900/30 dark:text-surface-200">
      <p className="font-medium">
        {source === 'book' ? "Made by AI from the book's statistics: check every entry" : 'Read from the PDF. Check it'}, then Save{replacing ? ' to replace the current sheet' : ''}. Cancel keeps
        things as they were.
      </p>
      {notes.length > 0 && (
        <ul className="mt-2 list-disc space-y-1 pl-5">
          {notes.map(n => (
            <li key={n}>{n}</li>
          ))}
        </ul>
      )}
    </div>
  )
}
