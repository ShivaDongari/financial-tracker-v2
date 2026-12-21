// Lightweight keyword → category rules for import. Deliberately simple and
// transparent (no AI yet — spec §7 keeps smart categorization for a later phase).
// First match wins; returns undefined when nothing matches.

const RULES: [RegExp, string][] = [
  // Fuel & car upkeep → Vehicle (listed before Transport so fuel/auto wins over a transit match).
  [/\b(SHELL|CHEVRON|EXXON|MOBIL|ARCO|BP|CITGO|SUNOCO|SPEEDWAY|MARATHON|VALERO|FUEL|FIRESTONE|JIFFY\s?LUBE|MIDAS|PEP\s?BOYS|AUTOZONE|VALVOLINE|CAR\s?WASH|DMV)\b/i, 'Vehicle'],
  [/\b(UBER|LYFT|PARKING|METRO|TRANSIT|TOLL|VENTRA|AMTRAK|GREYHOUND)\b/i, 'Transport'],
  [/\b(TRADER JOE|WHOLE FOODS|SAFEWAY|KROGER|COSTCO|ALDI|SPROUTS|H-?MART|PATEL|GROCER|SUPERMARKET)\b/i, 'Groceries'],
  [/\b(STARBUCKS|MCDONALD|CHIPOTLE|DOORDASH|UBER\s?EATS|GRUBHUB|RESTAURANT|CAFE|COFFEE|PIZZA|TACO|SUBWAY|DUNKIN|PANERA|DELI)\b/i, 'Food & dining'],
  [/\b(AMAZON|AMZN|TARGET|BEST BUY|WALMART|EBAY|ETSY|IKEA|MACY|NORDSTROM)\b/i, 'Shopping'],
  [/\b(NETFLIX|SPOTIFY|HULU|DISNEY|HBO|YOUTUBE|PRIME VIDEO|SUBSCRIPTION|APPLE\.COM\/BILL|GOOGLE\s?\*|ADOBE|NOTION|ICLOUD)\b/i, 'Subscriptions'],
  [/\b(COMCAST|XFINITY|PG&E|PGE|ELECTRIC|WATER|SEWER|AT&T|ATT|VERIZON|T-?MOBILE|SPECTRUM|UTILITY|INTERNET)\b/i, 'Utilities'],
  [/\b(RENT|MORTGAGE|APARTMENT|LEASING|PROPERTY MGMT|HOA)\b/i, 'Housing'],
  [/\b(CVS|WALGREENS|PHARMACY|DOCTOR|CLINIC|HOSPITAL|DENTAL|MEDICAL|HEALTH)\b/i, 'Health'],
  [/\b(DELTA|UNITED|AMERICAN AIR|SOUTHWEST|AIRLINE|HOTEL|AIRBNB|MARRIOTT|HILTON|EXPEDIA|BOOKING\.COM)\b/i, 'Travel'],
  [/\b(AMC|CINEMA|CINEMARK|REGAL|STEAM|XBOX|PLAYSTATION|NINTENDO|TICKETMASTER|CONCERT)\b/i, 'Entertainment'],
  [/\b(UNIVERSITY|COLLEGE|TUITION|BOOKSTORE|COURSERA|UDEMY|EDU)\b/i, 'Education'],
  [/\b(FEE|INTEREST CHARGE|SERVICE CHARGE|ATM|OVERDRAFT|FINANCE CHARGE|ANNUAL MEMBERSHIP)\b/i, 'Fees & charges'],
]

export function guessCategory(description: string): string | undefined {
  for (const [re, cat] of RULES) if (re.test(description)) return cat
  return undefined
}

/**
 * Map a bank-provided category label (the bank's OWN taxonomy, e.g. Chase's "Gas",
 * "Food & drink", "Fees & adjustments") to a FinTracker category. The bank already
 * classified the charge — far more reliable than guessing from the merchant name (it's
 * how a "Walmart Fuel" row is Gas while a "Walmart" row is Groceries). Normalizes case,
 * spacing and "and"/"&"; returns undefined for an unknown label so the caller falls back
 * to keyword guessing. First-party labels only — no personal data involved.
 */
const BANK_CATEGORY_MAP: Record<string, string> = {
  // Fuel & car upkeep → Vehicle (the taxonomy's car-cost bucket); transit/rideshare stays Transport.
  'automotive': 'Vehicle',
  'gas': 'Vehicle',
  'gasoline': 'Vehicle',
  'gas stations': 'Vehicle',
  'fuel': 'Vehicle',
  'auto & transport': 'Vehicle',
  'travel': 'Travel',
  'food & drink': 'Food & dining',
  'food & dining': 'Food & dining',
  'dining': 'Food & dining',
  'restaurants': 'Food & dining',
  'groceries': 'Groceries',
  'supermarkets': 'Groceries',
  'shopping': 'Shopping',
  'merchandise': 'Shopping',
  'bills & utilities': 'Utilities',
  'utilities': 'Utilities',
  'fees & adjustments': 'Fees & charges',
  'fees & charges': 'Fees & charges',
  'health & wellness': 'Health',
  'entertainment': 'Entertainment',
  'education': 'Education',
  'home': 'Housing',
  'housing': 'Housing',
  'personal': 'Other',
  'professional services': 'Other',
  'gifts & donations': 'Other',
  'miscellaneous': 'Other',
  // ISS-20 follow-up: unambiguous spending labels seen from BMO/Discover/Capital One/Zolve
  // that the base map missed. Capital One uses a slash form for these two.
  'gas/automotive': 'Vehicle',
  'internet': 'Utilities',
  // Discover's own category labels (for a real Discover card).
  'warehouse clubs': 'Groceries',
  'department stores': 'Shopping',
  'medical': 'Health',
  'medical services': 'Health',
  // Capital One's own labels (confirmed from the activity page; 'dining', 'merchandise' and
  // 'gas/automotive' are already covered above).
  'grocery': 'Groceries',
  'fee': 'Fees & charges',
  'car rental': 'Travel',
  // Deliberately NOT mapped — so they fall through to keyword guessing instead:
  //  • Capital One "Other Travel" — it lumps transit (Ventra) in with Airbnb/hotels, so trusting it
  //    would force Ventra into Travel; unmapped, the keyword routes it (Ventra → Transport,
  //    Airbnb → Travel). "Other" is a catch-all.
  //  • catch-all / ambiguous labels (Discover "Services", "Travel/ Entertainment"; Capital One
  //    "Other Services") — a bank label is TRUSTED over the merchant keyword, so forcing a vague
  //    bucket here would override a more precise keyword match (e.g. NETFLIX → Subscriptions).
  //  • payment / credit / transfer labels (Discover "Payments and Credits", "Awards and Rebate
  //    Credits"; Capital One "Payment/Credit"; Zolve "TRANSFER") — not spending categories at all.
}

/** Normalize a bank label: lowercase, collapse spaces, unify "and" → "&". */
function normBankCategory(raw: string): string {
  return raw.trim().toLowerCase().replace(/\s+/g, ' ').replace(/\band\b/g, '&').replace(/\s*&\s*/g, ' & ')
}

export function mapBankCategory(raw?: string): string | undefined {
  if (!raw) return undefined
  return BANK_CATEGORY_MAP[normBankCategory(raw)]
}
