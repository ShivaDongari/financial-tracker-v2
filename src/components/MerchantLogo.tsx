// Merchant logos. PRIVACY: a favicon is fetched only for an allow-listed public
// brand, and only the hardcoded brand DOMAIN is ever sent to Google — never the
// user's transaction description or any counterparty name. Everything else (local
// shops, people, unrecognized merchants) renders as an offline monogram badge, so
// no network request is made and nothing about the user's merchants leaves the device.

import { useState } from 'react'

// keyword → brand domain. Keep these to well-known public brands only.
const BRANDS: [RegExp, string][] = [
  [/\bnetflix\b/i, 'netflix.com'],
  [/\bspotify\b/i, 'spotify.com'],
  [/\b(amazon|amzn|prime video)\b/i, 'amazon.com'],
  [/\b(apple|itunes|app ?store)\b/i, 'apple.com'],
  [/\b(youtube|yt premium)\b/i, 'youtube.com'],
  [/\b(google|goog)\b/i, 'google.com'],
  [/\bmicrosoft|msft\b/i, 'microsoft.com'],
  [/\b(disney\+?|disneyplus)\b/i, 'disneyplus.com'],
  [/\bhulu\b/i, 'hulu.com'],
  [/\b(hbo ?max|\bmax\b)\b/i, 'max.com'],
  [/\b(costco)\b/i, 'costco.com'],
  [/\b(wal[\s-]*mart|wm super)\b/i, 'walmart.com'],
  [/\btarget\b/i, 'target.com'],
  [/\bbest ?buy\b/i, 'bestbuy.com'],
  [/\b(home ?depot|homedepot)\b/i, 'homedepot.com'],
  [/\b(lowe'?s)\b/i, 'lowes.com'],
  [/\bcvs\b/i, 'cvs.com'],
  [/\bwalgreens\b/i, 'walgreens.com'],
  [/\b(uber)\b/i, 'uber.com'],
  [/\blyft\b/i, 'lyft.com'],
  [/\b(doordash|door dash)\b/i, 'doordash.com'],
  [/\b(instacart)\b/i, 'instacart.com'],
  [/\bchipotle\b/i, 'chipotle.com'],
  [/\b(mcdonald|mcdonalds)\b/i, 'mcdonalds.com'],
  [/\bstarbucks\b/i, 'starbucks.com'],
  [/\b(planet ?fitness)\b/i, 'planetfitness.com'],
  [/\bcomcast|xfinity\b/i, 'xfinity.com'],
  [/\bat&?t\b/i, 'att.com'],
  [/\bverizon\b/i, 'verizon.com'],
  [/\bt-?mobile\b/i, 'tmobile.com'],
  [/\bgeico\b/i, 'geico.com'],
  [/\bprogressive\b/i, 'progressive.com'],
  [/\b(paypal)\b/i, 'paypal.com'],
  [/\b(venmo)\b/i, 'venmo.com'],
  [/\b(delta air|delta\b)\b/i, 'delta.com'],
  [/\buber eats|ubereats\b/i, 'ubereats.com'],
]

/** The brand domain for a description, or null — null means: use a monogram, no network call. */
export function brandDomain(desc?: string): string | null {
  if (!desc) return null
  for (const [re, domain] of BRANDS) if (re.test(desc)) return domain
  return null
}

const TINTS = ['#6a6eb3', '#2a9d6f', '#c25b86', '#d98a2b', '#3f85cf', '#9268cf', '#0F766E', '#a06a9a']
function tint(s: string): string {
  let h = 0
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0
  return TINTS[h % TINTS.length]
}
function initials(s?: string): string {
  const base = (s ?? '?').trim()
  const p = base.split(/\s+/)
  return (p.length > 1 ? p[0][0] + p[1][0] : base.slice(0, 2)).toUpperCase()
}

/**
 * Merchant badge. Shows a brand favicon for allow-listed brands (domain only sent to
 * Google), otherwise a deterministic monogram. A favicon that fails to load degrades
 * to the monogram too.
 */
export function MerchantLogo({ name, size = 36 }: { name?: string; size?: number }) {
  const domain = brandDomain(name)
  const [failed, setFailed] = useState(false)

  if (domain && !failed) {
    return (
      <span className="mlogo" style={{ width: size, height: size }}>
        <img
          src={`https://www.google.com/s2/favicons?domain=${domain}&sz=64`}
          alt=""
          onError={() => setFailed(true)}
          style={{ width: size * 0.6, height: size * 0.6 }}
        />
      </span>
    )
  }
  return (
    <span className="mono" style={{ width: size, height: size, background: tint(name ?? '?') }} aria-hidden="true">
      {initials(name)}
    </span>
  )
}
