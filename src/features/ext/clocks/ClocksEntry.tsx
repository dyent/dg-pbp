import { useState } from 'react'
import { createPortal } from 'react-dom'
import { ClocksPanel } from './ClocksPanel'

interface ClocksEntryProps {
  channelId: string
  isGM: boolean
  isArchived: boolean
  /** Upstream's sidebar menu item classes, so the entry looks native. */
  className: string
  /** Posts a line in the chat's open room (GM, live campaign). */
  onPostToChat?: (text: string) => Promise<unknown>
}

/**
 * Fork hook point: the "Clocks" item in the campaign sidebar plus the panel it
 * opens. ChannelView renders this one component (FORK-EXT).
 */
export function ClocksEntry({ channelId, isGM, isArchived, className, onPostToChat }: ClocksEntryProps) {
  const [open, setOpen] = useState(false)
  // Posting closes the panel so the GM sees the clock land in the chat.
  const post = onPostToChat
    ? async (text: string) => {
        await onPostToChat(text)
        setOpen(false)
      }
    : undefined
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={className}>
        Clocks
      </button>
      {/* Portal: the sidebar is CSS-transformed, which would trap a fixed overlay inside it. */}
      {open &&
        createPortal(
          <ClocksPanel channelId={channelId} isGM={isGM} isArchived={isArchived} onPostToChat={post} onClose={() => setOpen(false)} />,
          document.body,
        )}
    </>
  )
}
