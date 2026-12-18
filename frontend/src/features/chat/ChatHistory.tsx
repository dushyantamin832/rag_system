import { Check, MessageSquare, Pencil, Trash2, X } from 'lucide-react'
import { useState, type CSSProperties } from 'react'
import { toast } from 'sonner'
import type { ChatState } from '../../hooks/useChat'

const rtf = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto', style: 'short' })
function ago(ts: number) {
  const min = Math.round((Date.now() - ts) / 60000)
  if (min < 1) return 'now'
  if (min < 60) return rtf.format(-min, 'minute')
  if (min < 60 * 24) return rtf.format(-Math.round(min / 60), 'hour')
  return new Date(ts).toLocaleDateString([], { day: 'numeric', month: 'short' })
}

const iconButton = 'press grid size-7 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-background hover:text-foreground'

/** Past chats, newest first, each named after its first question. Rename inline; delete with Undo. */
export default function ChatHistory({ chat, onPick }: { chat: ChatState; onPick?: () => void }) {
  const { conversations, activeId, select, rename, remove, restore } = chat
  const [editing, setEditing] = useState<string | null>(null)
  const [name, setName] = useState('')
  const list = conversations.filter((c) => c.messages.length || c.id === activeId)

  const startRename = (id: string, title: string) => {
    setEditing(id)
    setName(title)
  }
  const save = () => {
    if (editing) rename(editing, name)
    setEditing(null)
  }
  const del = (id: string) => {
    const gone = remove(id)
    if (gone) toast('Chat deleted', { description: gone.title, action: { label: 'Undo', onClick: () => restore(gone) } })
  }

  return (
    <section className="flex min-h-0 flex-col" aria-label="Chat history">
      <h2 className="mb-2 px-2 text-xs font-medium text-muted-foreground">
        Chats <span className="tabular-nums">· {conversations.filter((c) => c.messages.length).length}</span>
      </h2>
      <ol className="min-h-0 flex-1 space-y-0.5 overflow-y-auto">
        {list.map((c, i) => {
          const current = c.id === activeId
          const title = c.title || 'New chat'
          if (editing === c.id) {
            return (
              <li key={c.id} className="flex items-center gap-1 rounded-lg bg-tint p-1">
                <input
                  autoFocus
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') save()
                    if (e.key === 'Escape') setEditing(null)
                  }}
                  onBlur={save}
                  aria-label="Chat name"
                  className="min-w-0 flex-1 rounded-md border bg-background px-2 py-1 text-sm focus:border-foreground focus:outline-none"
                />
                <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={save} className={iconButton} aria-label="Save name">
                  <Check className="size-3.5" />
                </button>
                <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => setEditing(null)} className={iconButton} aria-label="Cancel rename">
                  <X className="size-3.5" />
                </button>
              </li>
            )
          }
          return (
            <li
              key={c.id}
              className={`enter group relative flex items-center rounded-lg transition-colors ${current ? 'bg-tint' : 'hover:bg-accent'}`}
              style={{ '--i': i } as CSSProperties}
            >
              <button
                type="button"
                onClick={() => {
                  select(c.id)
                  onPick?.()
                }}
                aria-current={current ? 'page' : undefined}
                className="press flex min-w-0 flex-1 items-start gap-2.5 rounded-lg px-2.5 py-2 text-left active:scale-[0.98]"
              >
                <MessageSquare className={`mt-0.5 size-4 shrink-0 ${current ? 'text-foreground' : 'text-muted-foreground'}`} aria-hidden />
                <span className={`min-w-0 flex-1 ${c.messages.length ? 'group-focus-within:pr-14 group-hover:pr-14 [@media(hover:none)]:pr-14' : ''}`}>
                  <span className={`block truncate text-sm ${current ? 'font-semibold' : 'font-medium'} ${c.title ? '' : 'italic text-muted-foreground'}`} title={title}>
                    {title}
                  </span>
                  <span className="block text-xs tabular-nums text-muted-foreground">{c.messages.length ? ago(c.updatedAt) : 'Not started'}</span>
                </span>
              </button>
              {c.messages.length > 0 && (
                <span className="absolute right-1 top-1.5 flex gap-0.5 rounded-md bg-inherit opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100">
                  <button type="button" onClick={() => startRename(c.id, c.title)} className={iconButton} aria-label={`Rename ${title}`}>
                    <Pencil className="size-3.5" />
                  </button>
                  <button type="button" onClick={() => del(c.id)} className={`${iconButton} hover:text-bad`} aria-label={`Delete ${title}`}>
                    <Trash2 className="size-3.5" />
                  </button>
                </span>
              )}
            </li>
          )
        })}
      </ol>
    </section>
  )
}
