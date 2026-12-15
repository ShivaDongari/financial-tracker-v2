// Lightweight keyword → category rules for import. Deliberately simple and
// transparent (no AI yet — spec §7 keeps smart categorization for a later phase).
// First match wins; returns undefined when nothing matches.

const RULES: [RegExp, string][] = [
  [/\b(UBER|LYFT|SHELL|CHEVRON|EXXON|MOBIL|ARCO|BP|PARKING|METRO|TRANSIT|TOLL|DMV)\b/i, 'Transport'],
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
