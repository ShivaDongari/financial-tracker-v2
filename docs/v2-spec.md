# FinTracker v2 — Specification

> Describes version 1.0. Last updated 2027-01-01.

## 1. Objective & priorities

Give **one honest, trustworthy picture** of money across scattered accounts, and show **where
money goes**, with near-zero manual bookkeeping. Accuracy and low-effort ingestion beat features.

Priority order:
1. One honest picture + where money goes (aggregation + spending-by-category)
2. Credit-card management (what's owed, utilization, payments not double-counted)
3. Budgeting — only once the picture is trustworthy

Non-functionals: **USD only** (no FX); single user; offline-first; free static hosting
(GitHub Pages); reuse v1 Firebase project `fintracker-df1d4`, v2 data isolated under
`users/{uid}/v2_accounts`, `/v2_transactions`, `/v2_recurring`.

## 2. Core model — balances are DERIVED

Transactions are the single source of truth. **No account stores a balance.** Each account has an
`openingBalance` + `openingDate` anchor; its balance = opening + Σ effects of ledger legs dated ≥ the
anchor. This is what makes the picture honest and reconcilable.

- **Charge/credit:** `charge(type,amt) = isDebt ? +amt : −amt`; `credit = isDebt ? −amt : +amt`.
  Debts (credit_card, loan): a positive balance means money **owed**.
- **Expense** = a charge leg on one account; **income** = a credit leg; **transfer** = charge(from) +
  credit(to). Transfers between your own accounts **never** count as income or spending.
- **Net worth** = Σ assets − Σ debts. Receivables (money owed *to* you) are assets.
- **Spending by category** nets income (refunds) against expenses of the same category.
- **Reconciliation:** never overwrite a balance; post a dated adjustment so the *posted* balance
  matches reality. Pending transactions count toward the live balance but are excluded from reconcile.

Decisions: multi-currency out of scope (USD only). Friend money = an expense by default, or a loan
modeled as a **transfer into a `receivable` account**.

## 3. What is in version 1.0

- **Foundation:** types, the pure calc layer, one Firebase store with offline persistence.
- **The honest picture:** accounts, transactions, dashboard, categories, CSV and OFX/QFX import, and pasted statement text.
- **Cards and bills:** utilization, statement balance, pay-as-transfer, recurring bills and "what's due soon".
- **Everyday use:** category learning from past choices, custom categories, per-person balances, bulk delete, and a 3-day trash with restore.

**Planned next:** budgeting. **Possible later:** loans with payment schedules, AI-suggested categories.

**Not planned:** multiple currencies.

## 4. Import

CSV (with column mapping + sign-convention toggle) and OFX/QFX (auto). Sign → kind (negative cash =
expense, positive = income), so credit-card charges become expenses and payments income. **Dedup** via
`externalId` — OFX `FITID` or a stable hash of date+amount+description — catches in-file repeats and
re-imports. Keyword category guesser suggests categories (no AI yet). A preview greys/skips duplicates;
commit is one batch tagged with `importBatchId`.

## 5. Credit cards

Card fields: `creditLimit`, `statementDay`, `dueDay`. Derived in `calc/cards.ts`:
- **owed** = live balance; **statement balance** = owed as of the last statement close (derived at the
  close date — never stored); **utilization** = owed/limit; **available** = limit − owed; **due date** =
  next occurrence of `dueDay`.
- **Paying a card is a transfer** (checking → card), so it lowers what's owed *and* cash without ever
  counting as spending. The dashboard "Pay" shortcut opens a pre-filled transfer at the statement amount.

## 6. What's due soon + recurring bills

A **recurring bill is a rule**, not a ledger entry: `{ name, matchText, accountId, amount, dayOfMonth,
category, active }`. "Paid this month?" is **derived** by matching the rule against the ledger
(`calc/dues.ts`): description contains `matchText`, same account, same calendar month. So import needs
no special handling — matching runs on normalized transaction fields whether typed, CSV-, or OFX-sourced.
A ">15% off expected" amount is flagged. "Create bill from a transaction" prefills the rule.

`upcomingDues` merges unpaid/overdue bills (this month) with credit-card payments due within a window,
sorted soonest-first, with a total — surfaced on the dashboard "What's due soon" card and the Bills page.

## 7. Architecture

- React + TS + Vite + Tailwind; HashRouter; Firebase Auth (Google) + Firestore with offline persistence
  (no IndexedDB mirror). One write path in `src/data/repo.ts`; live subscriptions feed `DataProvider`.
- **Pure calc layer** (`src/calc/*`) holds ALL money/date math; UI and storage never compute balances.
- **Demo mode** (`?demo`): `repo.ts` uses an in-memory store with made-up data, so no sign-in is needed and Firestore is
  never touched. It is fixed when the page loads, so a demo session can't write to a real account.
- Folders: `calc/` (balances, cards, dues), `import/` (parse, candidates, categoryGuess), `data/`
  (repo, DataProvider), `components/`, `pages/`, `lib/` (format, categories, theme, accounts).

## 8. Design system

Desktop-first, light and dark, with a colorful banking-app look. The sidebar holds navigation and the theme
toggle, and the dashboard is a single-screen grid that doesn't scroll on large screens. Colors are CSS variables
in `src/index.css`, switched by `html[data-theme]`. Earlier directions are kept in `docs/mockups/`.

## 9. Security

Firebase **web config keys are public by design** and safe in the client; `.env` is gitignored. Data is
per-user under `users/{uid}/…`. No secrets in the repo.

## 10. Methodology

Write accuracy scenarios as **vitest unit tests first**, in the pure calc layer; seed data; no
test-in-chat churn. Every phase: tests green + typecheck clean + production build green, verified live,
before commit. (205 tests, including the demo data.) GitHub Actions runs the type check and tests on every pull request and before every deploy.

## 11. AI layer (future)

An AI layer will *propose* candidates only (categories, recurring-bill detection, matches); deterministic
tested code always computes the numbers. Until then, import uses category learning and keyword rules.
