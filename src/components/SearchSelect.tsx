import { useEffect, useRef, useState, type KeyboardEvent } from 'react'

export interface SelectOption { name: string; icon?: string; color?: string }

/**
 * A searchable single-select dropdown (combobox): type to filter, click or Enter to pick,
 * arrow keys to move. With `allowCustom`, a typed value that matches nothing is kept as-is on
 * Enter / blur (so custom categories and new subcategories still work). Controlled via value/onChange.
 */
export function SearchSelect({
  value, onChange, options, placeholder, allowCustom = false,
}: {
  value: string
  onChange: (v: string) => void
  options: SelectOption[]
  placeholder?: string
  allowCustom?: boolean
}) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [hi, setHi] = useState(0)
  const wrapRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  const q = query.trim().toLowerCase()
  const showAll = q === '' || q === value.trim().toLowerCase()
  const filtered = showAll ? options : options.filter(o => o.name.toLowerCase().includes(q))
  const meta = options.find(o => o.name.toLowerCase() === value.trim().toLowerCase())

  // Close (committing a typed custom value) when clicking outside.
  useEffect(() => {
    if (!open) return
    const onDoc = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) close(true)
    }
    document.addEventListener('mousedown', onDoc)
    return () => document.removeEventListener('mousedown', onDoc)
  })

  function openList() { setQuery(''); setHi(0); setOpen(true) }
  function close(commit: boolean) {
    const typed = query.trim()
    if (commit && allowCustom && typed && typed.toLowerCase() !== value.trim().toLowerCase()) onChange(typed)
    setOpen(false); setQuery('')
  }
  function select(name: string) { onChange(name); setOpen(false); setQuery('') }

  function onKey(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'ArrowDown') { e.preventDefault(); setOpen(true); setHi(h => Math.min(h + 1, filtered.length - 1)) }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setHi(h => Math.max(h - 1, 0)) }
    else if (e.key === 'Enter') { e.preventDefault(); if (filtered[hi]) select(filtered[hi].name); else close(true) }
    else if (e.key === 'Escape') { e.preventDefault(); setOpen(false); setQuery('') }
  }

  return (
    <div className="relative" ref={wrapRef}>
      <div className="relative">
        {!open && meta?.color && (
          <span className="pointer-events-none absolute left-3 top-1/2 h-2.5 w-2.5 -translate-y-1/2 rounded-full" style={{ background: meta.color }} />
        )}
        <input
          ref={inputRef}
          className="field"
          style={{ paddingLeft: !open && meta?.color ? 28 : undefined, paddingRight: 28 }}
          value={open ? query : value}
          placeholder={open && value ? value : (placeholder ?? 'Search…')}
          onChange={e => { setQuery(e.target.value); setOpen(true); setHi(0) }}
          onFocus={openList}
          onKeyDown={onKey}
        />
        <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-faint">▾</span>
        {value && !open && (
          <button type="button" tabIndex={-1} aria-label="Clear"
            onClick={() => { onChange(''); openList(); inputRef.current?.focus() }}
            className="absolute right-7 top-1/2 -translate-y-1/2 text-xs text-muted hover:text-ink">✕</button>
        )}
      </div>

      {open && (
        <div className="absolute z-30 mt-1 max-h-56 w-full overflow-y-auto rounded-xl border py-1 shadow-xl"
          style={{ background: 'var(--card-solid)', borderColor: 'var(--track)' }}>
          {filtered.length === 0 && (
            <div className="px-3 py-2 text-xs text-faint">
              {allowCustom && query.trim() ? `Press Enter to use "${query.trim()}"` : 'No matches'}
            </div>
          )}
          {filtered.map((o, i) => {
            const sel = o.name.toLowerCase() === value.trim().toLowerCase()
            return (
              <button type="button" key={o.name}
                onMouseEnter={() => setHi(i)}
                onClick={() => select(o.name)}
                className={`flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm ${i === hi ? 'bg-[var(--chip)]' : ''} ${sel ? 'text-accent' : 'text-ink'}`}>
                {o.color && <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: o.color }} />}
                {o.icon && <span className="shrink-0">{o.icon}</span>}
                <span className="truncate">{o.name}</span>
                {sel && <span className="ml-auto text-accent">✓</span>}
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}
