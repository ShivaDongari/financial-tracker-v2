import { useMemo, useState, ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useData } from '../data/DataProvider'
import { useAuth } from '../auth/AuthProvider'
import { Account, Transaction } from '../types'
import { balance, isDebt, netWorth, netWorthAsOf, cashFlow, spendingByCategory, spendingBySubcategory, incomeSplit } from '../calc/balances'
import { cardSummary, utilizationBand, CardSummary } from '../calc/cards'
import { upcomingDues, DueItem } from '../calc/dues'
import { findAttention, Finding, Severity } from '../calc/attention'
import { NetWorthDetailModal, AccountDetailModal } from '../components/DetailModals'
import { categoryMeta } from '../lib/categories'
import { CategorySticker } from '../lib/stickers'
import { MerchantLogo, brandDomain } from '../components/MerchantLogo'
import { ACCOUNT_TYPE_LABEL } from '../lib/accounts'
import {
  money, monthOf, todayISO, monthLabel, monthShort, shortDate,
  addMonth, monthEnd, lastNMonths, greeting, firstName,
} from '../lib/format'
import { TransactionForm } from '../components/TransactionForm'
import { isDemo } from '../demo/mode'

export function DashboardPage() {
  const { uid, accounts, transactions, recurring, accountsById } = useData()
  const { user } = useAuth()
  const [month, setMonth] = useState(() => {
    const current = monthOf(todayISO())
    // Early in a month there is little to see, so the demo opens on the last full one.
    return isDemo && Number(todayISO().slice(8)) < 10 ? addMonth(current, -1) : current
  })
  const [adding, setAdding] = useState(false)
  const [payCard, setPayCard] = useState<Account | null>(null)
  const [editing, setEditing] = useState<Transaction | null>(null)
  const [nwOpen, setNwOpen] = useState(false)
  const [detailAcc, setDetailAcc] = useState<Account | null>(null)

  const cards = useMemo(() => {
    const today = todayISO()
    return accounts
      .filter(a => !a.archived && a.type === 'credit_card')
      .map(a => ({ account: a, summary: cardSummary(a, transactions, today) }))
  }, [accounts, transactions])

  const dues = useMemo(
    () => upcomingDues(recurring, accounts, transactions, todayISO()),
    [recurring, accounts, transactions])

  const active = useMemo(() => accounts.filter(a => !a.archived), [accounts])
  const isCurrentMonth = month === monthOf(todayISO())

  // ISS-21: advisory findings that quietly break the derived picture (pure, in calc/attention).
  const attention = useMemo(() => findAttention(accounts, transactions), [accounts, transactions])
  const openFix = (txId: string) => { const t = transactions.find(x => x.id === txId); if (t) setEditing(t) }

  const d = useMemo(() => {
    const inMonth = (t: Transaction) => monthOf(t.date) === month
    const monthTxs = transactions.filter(inMonth)
    const prev = addMonth(month, -1)
    const prevTxs = transactions.filter(t => monthOf(t.date) === prev)

    const nwLive = netWorth(accounts, transactions)
    const nwEnd = netWorthAsOf(accounts, transactions, monthEnd(month))
    const nwPrevEnd = netWorthAsOf(accounts, transactions, monthEnd(prev))
    const headlineNw = isCurrentMonth ? nwLive : nwEnd
    const nwDelta = nwEnd - nwPrevEnd

    const cf = cashFlow(monthTxs)
    const prevCf = cashFlow(prevTxs)
    const monthUncat = monthTxs.filter(t => t.kind === 'expense' && !t.category?.trim()).length
    const split = incomeSplit(monthTxs)       // ISS-7: earned vs unearned
    const prevSplit = incomeSplit(prevTxs)

    const byCat = spendingByCategory(monthTxs)
    const cats = Object.entries(byCat)
      .filter(([, v]) => v > 0)
      .sort((a, b) => b[1] - a[1])
    const catTotal = cats.reduce((s, [, v]) => s + v, 0)

    // ISS-9: subcategory split per category, only where it adds detail (a real label split).
    const subcats: Record<string, [string, number][]> = {}
    for (const [name] of cats) {
      const entries = Object.entries(spendingBySubcategory(monthTxs, name))
        .filter(([, v]) => v > 0)
        .sort((a, b) => b[1] - a[1])
      if (entries.length > 1 || (entries.length === 1 && entries[0][0] !== '(unlabeled)')) subcats[name] = entries
    }

    const months = lastNMonths(6, month)
    const trend = months.map(m => netWorthAsOf(accounts, transactions, monthEnd(m)))
    const flow = months.map(m => {
      const c = cashFlow(transactions.filter(t => monthOf(t.date) === m))
      return { m, income: c.income, expense: c.expense }
    })

    const recent = [...transactions]
      .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : a.createdAt < b.createdAt ? 1 : -1))
      .slice(0, 6)

    const ranked = [...active].sort((a, b) => {
      if (isDebt(a.type) !== isDebt(b.type)) return isDebt(a.type) ? 1 : -1
      return balance(b, transactions) - balance(a, transactions)
    })

    return { headlineNw, nwDelta, cf, prevCf, monthUncat, split, prevSplit, cats, catTotal, subcats, months, trend, flow, recent, ranked }
  }, [accounts, active, transactions, month, isCurrentMonth])

  if (accounts.length === 0) {
    return (
      <EmptyState />
    )
  }

  // ISS-7: savings rate is measured against EARNED income (salary/work), so gifts/refunds
  // don't inflate it. With nothing tagged unearned, earned === income and this is unchanged.
  const earnedNet = d.split.earned - d.cf.expense
  const savedPct = d.split.earned > 0 ? Math.round((earnedNet / d.split.earned) * 100) : 0

  return (
    <div className="flex min-w-0 flex-col gap-4 lg:h-[calc(100vh-2.5rem)] lg:overflow-hidden">
      {/* header */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[22px] font-bold tracking-tight text-ink">{greeting()}, {firstName(user?.displayName)}</h1>
          <p className="mt-0.5 text-[13px] text-muted">Your money at a glance.</p>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1 rounded-full border border-cardbrd bg-[var(--card)] px-1.5 py-1">
            <button className="iconbtn !h-8 !w-8" onClick={() => setMonth(addMonth(month, -1))} aria-label="Previous month">‹</button>
            <span className="min-w-[120px] text-center text-[13px] font-semibold text-ink">{monthLabel(month)}</span>
            <button className="iconbtn !h-8 !w-8 disabled:opacity-30" disabled={isCurrentMonth} onClick={() => setMonth(addMonth(month, 1))} aria-label="Next month">›</button>
          </div>
          <button className="btn" onClick={() => setAdding(true)}>+ Add</button>
        </div>
      </div>

      {/* ISS-21: needs attention (capped so it never pushes the one-screen layout) */}
      {attention.length > 0 && <NeedsAttention findings={attention} onFix={openFix} max={2} />}

      {/* bento — fills the remaining height on desktop; long lists scroll in-panel */}
      <div className="grid min-w-0 min-h-0 flex-1 gap-4 lg:grid-cols-12">
        {/* column 1 — hero, actions, accounts */}
        <div className="flex min-w-0 min-h-0 flex-col gap-4 lg:col-span-3">
          <HeroBalance value={money(d.headlineNw)} delta={d.nwDelta} accounts={active.length} onClick={() => setNwOpen(true)} />
          <QuickActions onAdd={() => setAdding(true)} />
          <Card className="flex min-h-0 flex-1 flex-col">
            <CardHead title="Accounts" aside={<Link to="/accounts" className="hover:text-ink">Manage</Link>} />
            <div className="-mr-1 min-h-0 flex-1 overflow-y-auto pr-1">
              {d.ranked.map(a => <AccountRow key={a.id} account={a} txs={transactions} onOpen={() => setDetailAcc(a)} />)}
            </div>
          </Card>
        </div>

        {/* column 2 — stat tiles + spending breakdown */}
        <div className="flex min-w-0 min-h-0 flex-col gap-4 lg:col-span-5">
          <div className="grid grid-cols-2 gap-3">
            <Tile color="var(--neg)" label={`Spent · ${monthShort(month)}`} value={money(d.cf.expense)}
              sub={<Delta n={d.cf.expense - d.prevCf.expense} invert />} />
            <Tile color="var(--pos)" label={`Income · ${monthShort(month)}`} value={money(d.cf.income)}
              sub={<span className="text-faint">this month</span>} />
            <Tile color="var(--accent)" label="Saved" value={`${savedPct}%`}
              sub={<span className="text-faint">of earned income</span>} />
            <Tile color="#7c6cf0" label="Net worth Δ" value={money(d.nwDelta)}
              sub={<span className="text-faint">this month</span>} />
          </div>
          <Card className="flex min-h-0 flex-1 flex-col">
            <CardHead title={`Where your money went · ${monthShort(month)}`} />
            {d.cats.length === 0
              ? <Empty>No spending recorded this month.</Empty>
              : <>
                <SpendDonut cats={d.cats} total={d.catTotal} />
                <div className="-mr-1 min-h-0 flex-1 overflow-y-auto pr-1">
                  {d.cats.map(([name, v]) => (
                    <CategoryBar key={name} name={name} value={v} pct={d.catTotal ? (v / d.cats[0][1]) * 100 : 0} subcats={d.subcats[name]} />
                  ))}
                </div>
              </>}
          </Card>
        </div>

        {/* column 3 — due soon, cards, recent */}
        <div className="flex min-w-0 min-h-0 flex-col gap-4 lg:col-span-4">
          {dues.length > 0 && <DueSoonCard items={dues} />}
          {cards.length > 0 && (
            <Card className="flex min-h-0 flex-1 flex-col">
              <CardHead title="Cards" aside={<Link to="/accounts" className="hover:text-ink">All</Link>} />
              <div className="-mr-1 min-h-0 flex-1 overflow-y-auto pr-1">
                {cards.map(({ account, summary }) => (
                  <CompactCardRow key={account.id} account={account} s={summary} onPay={() => setPayCard(account)} />
                ))}
              </div>
            </Card>
          )}
          <Card className="flex min-h-0 flex-1 flex-col">
            <CardHead title="Recent activity" aside={<Link to="/transactions" className="hover:text-ink">View all</Link>} />
            <div className="-mr-1 min-h-0 flex-1 overflow-y-auto pr-1">
              {d.recent.length === 0
                ? <Empty>No activity yet.</Empty>
                : d.recent.map(t => <ActivityRow key={t.id} tx={t} accounts={accountsById} />)}
            </div>
          </Card>
        </div>
      </div>

      {adding && <TransactionForm uid={uid} accounts={accounts} onClose={() => setAdding(false)} />}
      {editing && <TransactionForm uid={uid} accounts={accounts} existing={editing} onClose={() => setEditing(null)} />}
      {nwOpen && <NetWorthDetailModal accounts={accounts} transactions={transactions}
        onClose={() => setNwOpen(false)} onPick={a => { setNwOpen(false); setDetailAcc(a) }} />}
      {detailAcc && <AccountDetailModal account={detailAcc} transactions={transactions} onClose={() => setDetailAcc(null)} />}
      {payCard && (
        <TransactionForm uid={uid} accounts={accounts} onClose={() => setPayCard(null)}
          prefill={{
            kind: 'transfer',
            toAccountId: payCard.id,
            amount: (() => {
              const cs = cardSummary(payCard, transactions, todayISO())
              return cs.statement && cs.statement > 0 ? cs.statement : cs.owed
            })(),
            description: `Payment to ${payCard.name}`,
          }} />
      )}
    </div>
  )
}

function DueSoonCard({ items }: { items: DueItem[] }) {
  const total = items.reduce((s, i) => s + i.amount, 0)
  return (
    <div className="card p-[18px]">
      <CardHead title="What's due soon" aside={<Link to="/bills" className="hover:text-ink">Bills</Link>} />
      {items.map(i => (
        <div key={i.kind + i.id} className="flex items-center gap-3 py-[9px]">
          <CategorySticker category={i.kind === 'card' ? 'Fees & charges' : (i.sublabel || 'Taxes')} size={32} />{' '}
          <div className="min-w-0">
            <div className="truncate font-semibold text-ink">{i.label}</div>
            <div className="text-[11.5px] text-faint">{i.sublabel ? i.sublabel + ' · ' : ''}{shortDate(i.date)}{i.min != null ? ` · min ${i.minEstimated ? '~' : ''}${money(i.min)}${i.minEstimated ? ' est' : ''}` : ''}</div>
          </div>
          <div className="ml-auto text-right">
            <div className="font-semibold tabular-nums text-ink">{money(i.amount)}</div>
            {i.status === 'overdue' && <div className="text-[11px] font-semibold text-neg">overdue</div>}
          </div>
        </div>
      ))}
      <div className="mt-2 flex items-center justify-between border-t border-track pt-2.5 text-sm">
        <span className="text-muted">Total due</span>
        <span className="font-bold tabular-nums text-ink">{money(total)}</span>
      </div>
    </div>
  )
}

function CompactCardRow({ account, s, onPay }: { account: Account; s: CardSummary; onPay: () => void }) {
  const band = utilizationBand(s.utilization)
  const barColor = band === 'high' ? 'var(--neg)' : band === 'warn' ? 'var(--warn)' : 'var(--pos)'
  const dueAmt = s.statement && s.statement > 0 ? s.statement : s.owed
  return (
    <div className="border-b border-track py-2.5 last:border-0">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="truncate text-[13px] font-semibold text-ink">{account.name}</div>
          <div className="text-[11px] text-faint">
            {money(s.owed)} owed{s.dueDate && <> · due {shortDate(s.dueDate)}{dueAmt > 0 && <> · {money(dueAmt)}</>}</>}
          </div>
        </div>
        <button className="btn !px-2.5 !py-1 text-[11px]" onClick={onPay}>Pay</button>
      </div>
      {s.utilization != null && (
        <div className="mt-1.5 flex items-center gap-2">
          <div className="h-1.5 flex-1 overflow-hidden rounded-full" style={{ background: 'var(--track)' }}>
            <div className="h-full rounded-full" style={{ width: `${Math.min(100, Math.max(2, s.utilization))}%`, background: barColor }} />
          </div>
          <span className="text-[11px] font-semibold tabular-nums text-muted">{s.utilization}%</span>
        </div>
      )}
    </div>
  )
}

/* ---------- pieces ---------- */

function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`card p-[18px] ${className}`}>{children}</div>
}

function CardHead({ title, aside }: { title: string; aside?: ReactNode }) {
  return (
    <div className="mb-3.5 flex items-center justify-between text-[13px] font-semibold text-muted">
      <span>{title}</span>
      {aside && <span className="text-[12px] font-medium text-faint">{aside}</span>}
    </div>
  )
}

function HeroBalance({ value, delta, accounts, onClick }: { value: string; delta: number; accounts: number; onClick: () => void }) {
  const up = delta >= 0
  return (
    <button type="button" onClick={onClick}
      className="relative block w-full overflow-hidden rounded-[22px] p-[22px] text-left text-white"
      style={{ background: 'linear-gradient(135deg, #0f766e 0%, #15a08f 48%, #1f8f7e 100%)', boxShadow: '0 18px 48px rgba(16,118,110,.28)' }}>
      <span className="pointer-events-none absolute -right-10 -top-16 h-56 w-56 rounded-full"
        style={{ background: 'radial-gradient(circle, rgba(255,255,255,.18), transparent 70%)' }} />
      <div className="flex items-center justify-between text-[12.5px] font-medium opacity-90">
        <span>Total net worth · breakdown ›</span>
        <span className="h-[26px] w-[34px] rounded-[7px]" style={{ background: 'linear-gradient(135deg,#ffe29a,#f5b53f)' }} />
      </div>
      <div className="mt-2.5 text-[34px] font-extrabold tracking-tight tabular-nums">{value}</div>
      <div className="mt-1 text-[12.5px] opacity-90">{up ? '▲' : '▼'} {money(Math.abs(delta))} this month · across {accounts} accounts</div>
    </button>
  )
}

function QuickActions({ onAdd }: { onAdd: () => void }) {
  return (
    <div className="grid grid-cols-3 gap-3">
      <button type="button" className="qabtn" onClick={onAdd}
        style={{ background: 'linear-gradient(135deg,#ff8a5c,#f5633f)', boxShadow: '0 8px 18px rgba(245,99,63,.3)' }}>
        <svg className="i" viewBox="0 0 24 24" style={{ width: 20, height: 20 }}><path d="M12 5v14M5 12h14" /></svg>Add
      </button>
      <Link to="/transactions" className="qabtn"
        style={{ background: 'linear-gradient(135deg,#43b4f5,#2f7ff0)', boxShadow: '0 8px 18px rgba(47,127,240,.3)' }}>
        <svg className="i" viewBox="0 0 24 24" style={{ width: 20, height: 20 }}><path d="M12 3v12M8 11l4 4 4-4M5 21h14" /></svg>Import
      </Link>
      <Link to="/bills" className="qabtn"
        style={{ background: 'linear-gradient(135deg,#9a86f5,#7256ee)', boxShadow: '0 8px 18px rgba(114,86,238,.3)' }}>
        <svg className="i" viewBox="0 0 24 24" style={{ width: 20, height: 20 }}><path d="M6 2h9l3 3v17l-3-2-3 2-3-2-3 2V2z" /><path d="M9 8h6M9 12h6" /></svg>Bills
      </Link>
    </div>
  )
}

function SpendDonut({ cats, total }: { cats: [string, number][]; total: number }) {
  let off = 0
  const top = cats.slice(0, 6)
  return (
    <div className="mb-3 flex justify-center">
      <div className="relative h-[134px] w-[134px]">
        <svg viewBox="0 0 42 42" className="h-full w-full">
          <circle cx="21" cy="21" r="15.9" fill="none" stroke="var(--track)" strokeWidth="5.5" />
          <g transform="rotate(-90 21 21)">
            {top.map(([name, v]) => {
              const len = total ? (v / total) * 100 : 0
              const o = off; off -= len
              return <circle key={name} cx="21" cy="21" r="15.9" fill="none" stroke={categoryMeta(name).color}
                strokeWidth="5.5" strokeDasharray={`${len} ${100 - len}`} strokeDashoffset={o} strokeLinecap="round" />
            })}
          </g>
        </svg>
        <div className="absolute inset-0 grid place-content-center text-center">
          <div className="text-[16px] font-bold tabular-nums text-ink">{money(total)}</div>
          <div className="text-[10px] text-faint">{cats.length} categories</div>
        </div>
      </div>
    </div>
  )
}

function Tile({ color, label, value, sub }: { color: string; label: string; value: string; sub?: ReactNode }) {
  return (
    <div className="tile">
      <div className="flex items-center gap-2 text-[11.5px] font-semibold text-muted">
        <span className="h-2.5 w-2.5 rounded-full" style={{ background: color }} />{label}
      </div>
      <div className="mt-1.5 text-[20px] font-bold tracking-tight tabular-nums text-ink">{value}</div>
      <div className="mt-0.5 text-[11px]">{sub}</div>
    </div>
  )
}

const SEV_DOT: Record<Severity, string> = { high: 'var(--neg)', med: '#d78a3a', low: 'var(--faint)' }

function NeedsAttention({ findings, onFix, max = 6 }: { findings: Finding[]; onFix: (txId: string) => void; max?: number }) {
  const shown = findings.slice(0, max)
  const highCount = findings.filter(f => f.severity === 'high').length
  return (
    <div className="card p-[18px]">
      <CardHead
        title={`Needs attention · ${findings.length}`}
        aside={highCount > 0 ? <span className="font-semibold text-neg">{highCount} urgent</span> : undefined} />
      <div className="divide-y divide-track">
        {shown.map(f => (
          <button key={f.id} type="button" onClick={() => f.txId && onFix(f.txId)}
            className="flex w-full items-start gap-3 py-2.5 text-left hover:opacity-90">
            <span className="mt-[6px] h-2 w-2 shrink-0 rounded-full" style={{ background: SEV_DOT[f.severity] }} />
            <span className="min-w-0 flex-1">
              <span className="block font-semibold text-ink">{f.title}</span>
              <span className="block text-[12px] leading-snug text-faint">{f.detail}</span>
            </span>
            {f.txId && <span className="mt-0.5 shrink-0 text-[12px] font-semibold text-accent">Fix →</span>}
          </button>
        ))}
      </div>
      {findings.length > shown.length && (
        <div className="mt-2.5 border-t border-track pt-2.5 text-[12px] text-faint">
          + {findings.length - shown.length} more — <Link to="/transactions" className="font-medium text-accent hover:underline">review all</Link>
        </div>
      )}
    </div>
  )
}

function Delta({ n, invert }: { n: number; invert?: boolean }) {
  if (Math.round(n) === 0) return <span className="chip-tag">no change</span>
  // invert: for spending, less is good → down arrow is positive
  const good = invert ? n < 0 : n > 0
  return (
    <span className={`badge ${good ? 'badge-up' : 'badge-down'}`}>
      {n > 0 ? '▲' : '▼'} {money(Math.abs(n))}
    </span>
  )
}

function CategoryBar({ name, value, pct, subcats }: { name: string; value: number; pct: number; subcats?: [string, number][] }) {
  const { color } = categoryMeta(name)
  const [open, setOpen] = useState(false)
  const canExpand = !!subcats && subcats.length > 0
  return (
    <div className="py-2">
      <div className="mb-1 flex items-center justify-between text-[13px]">
        <button type="button" disabled={!canExpand} onClick={() => setOpen(o => !o)}
          className={`flex items-center gap-2 text-ink ${canExpand ? 'hover:opacity-80' : 'cursor-default'}`}>
          <CategorySticker category={name} size={22} radius={7} />{name}
          {canExpand && <span className="text-[10px] text-faint">{open ? '▾' : '▸'}</span>}
        </button>
        <span className="font-semibold tabular-nums text-ink">{money(value)}</span>
      </div>
      <div className="h-2 overflow-hidden rounded-full" style={{ background: 'var(--track)' }}>
        <div className="h-full rounded-full" style={{ width: `${Math.max(6, pct)}%`, background: color }} />
      </div>
      {open && canExpand && (
        <div className="mt-1.5 space-y-1 pl-6">
          {subcats!.map(([sn, sv]) => (
            <div key={sn} className="flex items-center justify-between text-[12px] text-muted">
              <span>{sn === '(unlabeled)' ? 'Unlabeled' : sn}</span>
              <span className="tabular-nums">{money(sv)}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

function ActivityRow({ tx, accounts }: { tx: Transaction; accounts: Record<string, Account> }) {
  const acctId = tx.accountId ?? tx.fromAccountId ?? tx.toAccountId
  const acct = acctId ? accounts[acctId]?.name ?? '—' : '—'
  const sign = tx.kind === 'income' ? '+' : tx.kind === 'expense' ? '-' : ''
  const tone = tx.kind === 'income' ? 'text-pos' : tx.kind === 'expense' ? 'text-neg' : 'text-muted'
  const showLogo = tx.kind !== 'transfer' && !!brandDomain(tx.description)
  return (
    <div className="flex items-center gap-3 py-[9px]">
      {showLogo
        ? <MerchantLogo name={tx.description} size={34} />
        : <CategorySticker category={tx.category} kind={tx.kind} size={34} radius={11} />}
      <div className="min-w-0">
        <div className="truncate font-semibold text-ink">{tx.description || tx.category || tx.kind}</div>
        <div className="text-[11.5px] text-faint">{(tx.category ?? tx.kind)} · {shortDate(tx.date)} · {acct}</div>
      </div>
      <div className={`ml-auto font-semibold tabular-nums ${tone}`}>{sign}{money(tx.amount)}</div>
    </div>
  )
}

function AccountRow({ account, txs, onOpen }: { account: Account; txs: Transaction[]; onOpen?: () => void }) {
  const b = balance(account, txs)
  const debt = isDebt(account.type)
  return (
    <button type="button" onClick={onOpen}
      className="flex w-full items-center justify-between border-b border-track py-[10px] text-left last:border-0 hover:opacity-80">
      <div>
        <div className="font-semibold text-ink">{account.name}</div>
        <div className="text-[11.5px] text-faint">{ACCOUNT_TYPE_LABEL[account.type]}</div>
      </div>
      <div className={`font-bold tabular-nums ${b >= 0 ? (debt ? 'text-neg' : 'text-pos') : 'text-neg'}`}>
        {money(b)}{debt && <span className="ml-1 text-[11px] font-normal text-faint">owed</span>}
      </div>
    </button>
  )
}

function Empty({ children }: { children: ReactNode }) {
  return <div className="py-6 text-center text-[13px] text-faint">{children}</div>
}

function EmptyState() {
  return (
    <div className="mx-auto mt-10 max-w-md">
      <div className="card p-8 text-center">
        <div className="mb-3 text-4xl">👋</div>
        <h2 className="mb-1 text-xl font-bold text-ink">Let's build your honest picture</h2>
        <p className="mb-5 text-sm text-muted">Add your accounts and their current balances, then log transactions. Everything on your dashboard is derived from them.</p>
        <Link to="/accounts" className="btn inline-block">Add your first account</Link>
      </div>
    </div>
  )
}
