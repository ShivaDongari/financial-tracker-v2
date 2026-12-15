import { ReactNode } from 'react'

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/40 p-4 backdrop-blur-sm" onClick={onClose}>
      <div className="modal-card mt-16 w-full max-w-lg p-5" onClick={e => e.stopPropagation()}>
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-semibold text-ink">{title}</h2>
          <button onClick={onClose} className="iconbtn" aria-label="Close">✕</button>
        </div>
        {children}
      </div>
    </div>
  )
}

// shared form styles (defined in index.css as design-system classes)
export const field = 'field'
export const labelCls = 'label'
export const btn = 'btn'
export const btnGhost = 'btn-ghost'
