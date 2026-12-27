// Custom duotone category stickers. One squircle badge, used everywhere a category
// is shown (transaction rows, dashboard breakdown, bills). The glyph is chosen by
// category name; the TINT comes from the category's own color (categoryMeta), so
// user-defined categories stay consistent and fall back to their emoji/monogram.
//
// Duotone convention inside each glyph: class "base" = solid fill (currentColor),
// "hi" = 38% fill, "ln" = stroke. Color is set on the badge via `color`, so every
// layer inherits currentColor and the whole set reads as one system.

import { categoryKey, categoryMeta } from './categories'

/** Inner SVG markup per canonical category key (categoryKey of the preset name). */
const GLYPHS: Record<string, string> = {
  'housing': '<path class="base" d="M3 11l9-7 9 7-1.3 1.3L12 5.7 4.3 12.3z"/><path class="hi" d="M6 12v8h4.5v-5h3v5H18v-8l-6-4.6z"/>',
  'groceries': '<path class="ln" d="M3 4h2l1.3 2M7 6h13l-2 8H8.5z"/><circle class="base" cx="9" cy="19" r="1.6"/><circle class="base" cx="17" cy="19" r="1.6"/>',
  'food & dining': '<path class="ln" d="M6 3v7M9 3v7M7.5 10v11"/><path class="base" d="M15 3c-2 0-3 2-3 5s1 4 3 4v9h2V3z"/>',
  'transport': '<rect class="hi" x="5" y="4" width="14" height="12" rx="2.5"/><path class="ln" d="M5 11h14"/><circle class="base" cx="8.5" cy="19" r="1.7"/><circle class="base" cx="15.5" cy="19" r="1.7"/><path class="ln" d="M7 19l-1.5 2M17 19l1.5 2"/>',
  'vehicle': '<path class="hi" d="M4 15l2-5a3 3 0 0 1 2.8-2h6.4A3 3 0 0 1 18 10l2 5v4h-3v-2H7v2H4z"/><circle class="base" cx="8" cy="15.5" r="1.6"/><circle class="base" cx="16" cy="15.5" r="1.6"/>',
  'shopping': '<path class="hi" d="M6 8h12l-1 12H7z"/><path class="ln" d="M9 8a3 3 0 0 1 6 0"/>',
  'utilities': '<path class="base" d="M9 2h7l-3 7h4l-9 13 2-9H6z"/>',
  'subscriptions': '<path class="ln" d="M20 11a8 8 0 0 0-14-4L4 9"/><path class="ln" d="M4 13a8 8 0 0 0 14 4l2-2"/><path class="base" d="M4 4v5h5zM20 20v-5h-5z"/>',
  'health': '<path class="hi" d="M12 21C6 16 3 12 3 8.5A4.5 4.5 0 0 1 12 6a4.5 4.5 0 0 1 9 2.5C21 12 18 16 12 21z"/><path class="ln" d="M12 10v4M10 12h4"/>',
  'personal care': '<path class="hi" d="M9 7h6v3l1 11H8l1-11z"/><rect class="base" x="10" y="3" width="4" height="4" rx="1"/>',
  'entertainment': '<rect class="hi" x="3" y="5" width="18" height="14" rx="2.5"/><path class="base" d="M10 9l5 3-5 3z"/>',
  'travel': '<path class="base" d="M21 16l-7-2-3 6-2-1 1-4-4-1-2 2-1.5-.8L4 11 2 9l2-1 4 1 1-4 2 .5-.4 4.3 6.4 1.7z"/>',
  'education': '<path class="base" d="M12 4L2 9l10 5 8-4v5h2V9z"/><path class="hi" d="M6 12v4c0 1.5 3 3 6 3s6-1.5 6-3v-4l-6 3z"/>',
  'gifts & donations': '<rect class="hi" x="4" y="9" width="16" height="11" rx="1.5"/><path class="ln" d="M12 9v11M4 13h16"/><path class="base" d="M12 9C9 9 7 4 9.5 4S12 7 12 9zM12 9c3 0 5-5 2.5-5S12 7 12 9z"/>',
  'remittance': '<circle class="hi" cx="12" cy="12" r="9"/><path class="ln" d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/>',
  'immigration & legal': '<rect class="hi" x="5" y="3" width="14" height="18" rx="2"/><circle class="ln" cx="12" cy="10" r="2.4"/><path class="ln" d="M8.8 16c.8-1.9 5.6-1.9 6.4 0"/>',
  'taxes': '<path class="hi" d="M6 3h12v18l-2-1.3-2 1.3-2-1.3-2 1.3-2-1.3L6 21z"/><path class="ln" d="M9 8h6M9 12h6M9 16h4"/>',
  'fees & charges': '<rect class="hi" x="3" y="5" width="18" height="14" rx="2.5"/><path class="base" d="M3 9h18v2H3z"/><path class="ln" d="M7 15h4"/>',
  'cash & atm': '<rect class="hi" x="3" y="6" width="18" height="12" rx="2"/><circle class="base" cx="12" cy="12" r="3"/><circle class="ln" cx="6.5" cy="12" r=".9"/><circle class="ln" cx="17.5" cy="12" r=".9"/>',
  'other': '<circle class="base" cx="6" cy="12" r="2"/><circle class="base" cx="12" cy="12" r="2"/><circle class="base" cx="18" cy="12" r="2"/>',
  'income': '<circle class="hi" cx="12" cy="12" r="9"/><path class="ln" d="M12 7v10M9.5 9.5a2.5 2 0 0 1 5 0c0 2-5 1.5-5 3.5a2.5 2 0 0 0 5 .3"/>',
  'refund': '<path class="ln" d="M4 9a8 8 0 1 1-1 7"/><path class="base" d="M3 4v6h6z"/>',
  'promotion': '<path class="hi" d="M4 4h8l8 8-8 8-8-8z"/><circle class="base" cx="8" cy="8" r="1.7"/>',
  'transfer': '<path class="ln" d="M4 9h13l-3-3M20 15H7l3 3"/>',
}

function hexAlpha(color: string): string {
  // soft-tint background for the squircle; hex gets an alpha suffix, others get a soft wash
  return /^#([0-9a-f]{6})$/i.test(color) ? color + '22' : 'var(--chip)'
}

export function hasSticker(category?: string, kind?: string): boolean {
  if (kind === 'transfer') return true
  return !!category && categoryKey(category) in GLYPHS
}

/**
 * The category sticker badge. `kind="transfer"` always shows the transfer glyph.
 * Unknown / custom categories fall back to their emoji icon (or first letter).
 */
export function CategorySticker({ category, kind, size = 36, radius = 10, className = '' }: {
  category?: string
  kind?: string
  size?: number
  radius?: number
  className?: string
}) {
  const { color, icon } = categoryMeta(category)
  const key = kind === 'transfer' ? 'transfer' : (category ? categoryKey(category) : '')
  const glyph = GLYPHS[key]
  const style = { width: size, height: size, borderRadius: radius, color, background: hexAlpha(color) }
  return (
    <span className={`sticker ${className}`} style={style} aria-hidden="true">
      {glyph
        ? <svg viewBox="0 0 24 24" style={{ width: '56%', height: '56%' }} dangerouslySetInnerHTML={{ __html: glyph }} />
        : <span style={{ fontSize: size * 0.42, lineHeight: 1 }}>{icon}</span>}
    </span>
  )
}
