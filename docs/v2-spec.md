# FinTracker v2 — Specification

> Rebuilt spec (the Phase 0 doc was lost; this reconstructs it from the code, tests,
> and decisions made with the project owner, and records the Phase 3 decisions). Last updated 2026-12-14.

## 1. Objective & priorities

Give **one honest, trustworthy picture** of money across scattered accounts, and show **where
money goes**, with near-zero manual bookkeeping. Accuracy and low-effort ingestion beat features.

Priority order (the owner's words):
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

## 3. Phasing (phase-gated — sign-off before each)

- **Phase 0** — this spec.
- **Phase 1** — types + pure calc layer + Firebase single store (offline persistence) + walking skeleton. ✅
- **Phase 2** — the honest MVP picture:
  - 2a UI foundation (Tailwind, routing, Accounts, Transactions). ✅
  - 2b Design system + Dashboard + categories. ✅
  - 2c CSV + OFX/QFX statement import. ✅
- **Phase 3** — credit cards + "what's due soon":
  - 3a Card accuracy: utilization, available credit, statement-vs-current balance, pay-as-transfer. ✅
  - 3b Recurring bills + "what's due soon" (derived paid/unpaid matching). ✅
- **Phase 4** — budgeting (later).

Deferred: loans/EMIs, India debts, the INR chit fund, an AI categorization layer, and the browser
extension / bank scraping.

## 4. Import (Phase 2c)

CSV (with column mapping + sign-convention toggle) and OFX/QFX (auto). Sign → kind (negative cash =
expense, positive = income), so credit-card charges become expenses and payments income. **Dedup** via
`externalId` — OFX `FITID` or a stable hash of date+amount+description — catches in-file repeats and
re-imports. Keyword category guesser suggests categories (no AI yet). A preview greys/skips duplicates;
commit is one batch tagged with `importBatchId`.

## 5. Credit cards (Phase 3a)

Card fields: `creditLimit`, `statementDay`, `dueDay`. Derived in `calc/cards.ts`:
- **owed** = live balance; **statement balance** = owed as of the last statement close (derived at the
  close date — never stored); **utilization** = owed/limit; **available** = limit − owed; **due date** =
  next occurrence of `dueDay`.
- **Paying a card is a transfer** (checking → card), so it lowers what's owed *and* cash without ever
  counting as spending. The dashboard "Pay" shortcut opens a pre-filled transfer at the statement amount.

## 6. What's due soon + recurring bills (Phase 3b)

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
- Folders: `calc/` (balances, cards, dues), `import/` (parse, candidates, categoryGuess), `data/`
  (repo, DataProvider), `components/`, `pages/`, `lib/` (format, categories, theme, accounts).

## 8. Design system (locked 2026-12-14)

Desktop-first glassmorphism, light + dark, palette **sampled from a reference mockup** ("Pay Key",
kept at `docs/mockups/dashboard.html`). Tokens are CSS variables in `src/index.css` driven by
`html[data-theme]`: periwinkle-grey background, frosted white cards, accent `#6a6eb3`, positive mint
`#2aa77f`, negative coral `#d75c5f`. Top-nav (not sidebar) + persisted theme toggle.

## 9. Security

Firebase **web config keys are public by design** and safe in the client; `.env` is gitignored. Data is
per-user under `users/{uid}/…`. No secrets in the repo.

## 10. Methodology

Write accuracy scenarios as **vitest unit tests first**, in the pure calc layer; seed data; no
test-in-chat churn. Every phase: tests green + typecheck clean + production build green, verified live,
before commit. (Current: 44 tests across balances, cards, dues, import.)

## 11. AI layer (future)

An AI layer will *propose* candidates only (categories, recurring-bill detection, matches); deterministic
tested code always computes the numbers. Import's keyword guesser is the placeholder until then.
