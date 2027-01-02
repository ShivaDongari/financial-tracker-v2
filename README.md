# FinTracker v2

A personal finance app that gives one trustworthy picture of money spread across several bank accounts and credit cards.

Most trackers store a balance for each account and let it drift. FinTracker never stores one. Every balance is calculated from the transactions, so the numbers can always be traced and reconciled.

**[Try the live demo](https://shivadongari.github.io/financial-tracker-v2/?demo)**. It uses made-up data and needs no sign-in. It works best on a computer screen.

![Dashboard with net worth, spending by category, upcoming bills and credit cards](docs/images/dashboard.webp)

## What it does

- **Accounts and net worth:** checking, savings, credit cards, loans and money owed to you, in one view.
- **Statement import:** CSV, OFX/QFX or pasted statement text, with a preview step and duplicate detection.
- **Category learning:** once you've categorized a merchant consistently, later imports follow your choice.
- **Credit cards:** amount owed, statement balance, utilization and next due date. Paying a card is treated as a transfer, so spending is never counted twice.
- **Recurring bills:** a bill is a rule matched against real transactions, so "paid this month" is worked out, not ticked by hand.
- **Trash:** deleted transactions can be restored for three days.

![Recurring bills, each matched to a real payment](docs/images/bills.webp)

All screenshots show the demo's made-up data.

## Design decisions

| Decision | Why |
|---|---|
| Balances are derived, never stored | Removes a whole class of bugs where balances and transactions disagree |
| All money and date logic sits in pure functions (`src/calc`) | It can be tested without a browser or database |
| One write path to the database (`src/data/repo.ts`) | Avoids the sync bugs that affected version 1 |
| Imports always show a preview | Nothing is saved until the user has checked it |

The full specification is in [docs/v2-spec.md](docs/v2-spec.md).

## Tech stack

React, TypeScript, Vite, Tailwind CSS, Firebase Authentication, Cloud Firestore with offline storage, Vitest and GitHub Actions.

## Run it locally

You need Node.js and a Firebase project with Google sign-in and Firestore turned on.

```bash
git clone https://github.com/ShivaDongari/financial-tracker-v2.git
cd financial-tracker-v2
npm install
```

Create a `.env` file with your Firebase web config:

```
VITE_FIREBASE_API_KEY=
VITE_FIREBASE_AUTH_DOMAIN=
VITE_FIREBASE_PROJECT_ID=
VITE_FIREBASE_STORAGE_BUCKET=
VITE_FIREBASE_MESSAGING_SENDER_ID=
VITE_FIREBASE_APP_ID=
```

Then start the app:

```bash
npm run dev
```

To open the demo locally, add `?demo` to the address. The `.env` values must be filled in, but they can be placeholders.

## Tests

```bash
npm test
```

205 tests cover balances, credit cards, bills, imports, duplicate detection, category learning and the demo data. GitHub Actions runs them, with a type check, on every pull request and before every deploy.

## Project structure

```
src/calc/        money and date calculations
src/import/      statement parsing, duplicate detection, category matching
src/data/        database access
src/demo/        demo mode: made-up data kept in memory
src/components/  shared UI
src/pages/       Dashboard, Accounts, Transactions, Bills
docs/            specification and design mockups
```

## Version and roadmap

Version 1.0 covers accounts, transactions, statement import, credit cards and recurring bills. Work continues, and budgeting is planned next.

## Background

This is a planned rebuild of [financial-tracker](https://github.com/ShivaDongari/financial-tracker).
