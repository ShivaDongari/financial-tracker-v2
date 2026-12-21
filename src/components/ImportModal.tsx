import { useMemo, useRef, useState } from 'react'
import { Account, Transaction } from '../types'
import { newId, putTransactions, putAccount } from '../data/repo'
import { detectFormat, parseCsv, parseOfx } from '../import/parse'
import {
  ofxToRows, csvToRows, buildCandidates, Candidate, CsvMapping, SignConvention, RoutingRule,
} from '../import/candidates'
import { parseStatementText, statementLinesToRows } from '../import/statementText'
import { bankSyncToRows, BankSyncTx } from '../import/bankSync'
import { buildMerchantIndex } from '../import/learned'
import { accountsMissingTx } from '../calc/balances'
import { money, shortDate } from '../lib/format'
import { categoryMeta } from '../lib/categories'
import { field, labelCls, btn, btnGhost } from './Modal'
import { useData } from '../data/DataProvider'
import { listCounterparties } from '../lib/counterparties'

type Fmt = 'ofx' | 'csv' | 'paste' | 'extension'
type Source = 'file' | 'paste'

export function ImportModal({ uid, accounts, existing, existingTransfers, seed, onClose }: {
  uid: string; accounts: Account[]; existing: Set<string>; existingTransfers: Transaction[]
  seed?: BankSyncTx[] | null; onClose: () => void
}) {
  // ISS-18: when launched from the FinTracker Sync extension, the rows are pre-supplied.
  const fromExtension = !!seed?.length
  const { transactions } = useData()
  const counterpartyOptions = useMemo(() => listCounterparties(transactions).map(s => s.name), [transactions])
  // Tier 1: learn each merchant's category from the user's own past categorizations.
  const learnedIndex = useMemo(() => buildMerchantIndex(transactions), [transactions])
  const [source, setSource] = useState<Source>('file')
  const [fileName, setFileName] = useState('')
  const [text, setText] = useState<string | null>(fromExtension ? '(extension)' : null)
  const [format, setFormat] = useState<Fmt | null>(fromExtension ? 'extension' : null)
  const bankName = seed?.find(t => t.bank)?.bank ?? ''
  const [csvRows, setCsvRows] = useState<string[][]>([])
  const [hasHeader, setHasHeader] = useState(true)
  const [accountId, setAccountId] = useState(() => {
    if (!bankName) return ''
    const b = bankName.toLowerCase()
    return accounts.find(a => !a.archived && a.name.toLowerCase().includes(b))?.id ?? ''
  })
  const [convention, setConvention] = useState<SignConvention>('out-negative')
  const [mapping, setMapping] = useState<CsvMapping>({ dateCol: 0, descCol: 1, mode: 'single', amountCol: 2 })
  const [overrides, setOverrides] = useState<Record<string, boolean>>({})
  const [committing, setCommitting] = useState(false)
  const [doneCount, setDoneCount] = useState<number | null>(null)
  // ISS-1: self-transfer detection by account-holder name (remembered across imports).
  const [selfNames, setSelfNamesState] = useState<string>(() => {
    try { return localStorage.getItem('ft_self_names') ?? '' } catch { return '' }
  })
  const [selfCounterpartId, setSelfCounterpartId] = useState('')
  const setSelfNames = (v: string) => {
    setSelfNamesState(v)
    try { localStorage.setItem('ft_self_names', v) } catch { /* ignore */ }
  }

  // ISS-12: counterparty routing rules (name/keyword → account), remembered across imports.
  const [routingRules, setRoutingRulesState] = useState<RoutingRule[]>(() => {
    try { return JSON.parse(localStorage.getItem('ft_routing_rules') ?? '[]') as RoutingRule[] } catch { return [] }
  })
  const setRoutingRules = (rules: RoutingRule[]) => {
    setRoutingRulesState(rules)
    try { localStorage.setItem('ft_routing_rules', JSON.stringify(rules)) } catch { /* ignore */ }
  }
  const addRule = () => setRoutingRules([...routingRules, { id: newId(), pattern: '', targetAccountId: '', counterparty: '' }])
  const updateRule = (id: string, patch: Partial<RoutingRule>) => setRoutingRules(routingRules.map(r => r.id === id ? { ...r, ...patch } : r))
  const removeRule = (id: string) => setRoutingRules(routingRules.filter(r => r.id !== id))

  const batchId = useRef(newId()).current
  const active = accounts.filter(a => !a.archived)
  const account = active.find(a => a.id === accountId)
  const selfNamesArr = useMemo(
    () => selfNames.split(',').map(s => s.trim()).filter(Boolean),
    [selfNames],
  )
  // Candidate "other" accounts a self-transfer could move to/from (not the import target).
  const otherAccounts = active.filter(a => a.id !== accountId)
  const nameOf = (id?: string) => accounts.find(a => a.id === id)?.name ?? '—'

  const ingest = (raw: string) => {
    const fmt = detectFormat(raw)
    setFormat(fmt)
    setText(raw)
    setOverrides({})
    if (fmt === 'csv') {
      const rows = parseCsv(raw)
      setCsvRows(rows)
      autoMap(rows[0] ?? [])
    }
  }

  // ISS-18: paste statement text (for issuers that only provide PDF statements, e.g. Zolve).
  const switchSource = (s: Source) => {
    setSource(s)
    setText(null)
    setFileName('')
    setFormat(null)
    setCsvRows([])
    setOverrides({})
    // Statements list charges as positive numbers (payments marked CR/−), so default
    // pasted text to the credit-card convention. The user can still flip it.
    setConvention(s === 'paste' ? 'out-positive' : 'out-negative')
  }
  const onPaste = (raw: string) => {
    setText(raw)
    setOverrides({})
    setFormat(raw.trim() ? 'paste' : null)
  }

  const autoMap = (header: string[]) => {
    const find = (...keys: string[]) => header.findIndex(h => keys.some(k => h.toLowerCase().includes(k)))
    const dateCol = Math.max(0, find('date', 'posted'))
    const descCol = Math.max(0, find('description', 'name', 'memo', 'payee', 'merchant'))
    const debit = find('debit', 'withdrawal')
    const credit = find('deposit', 'credit')
    const amountCol = find('amount')
    setMapping(debit >= 0 && credit >= 0
      ? { dateCol, descCol, mode: 'split', outCol: debit, inCol: credit }
      : { dateCol, descCol, mode: 'single', amountCol: amountCol >= 0 ? amountCol : header.length - 1 })
  }

  const onFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0]
    if (!f) return
    setFileName(f.name)
    const reader = new FileReader()
    reader.onload = () => ingest(String(reader.result ?? ''))
    reader.readAsText(f)
  }

  const pasteParse = useMemo(
    () => (format === 'paste' && text ? parseStatementText(text) : null),
    [format, text],
  )

  const rawRows = useMemo(() => {
    if (format === 'extension' && seed) return bankSyncToRows(seed)
    if (format === 'ofx' && text) return ofxToRows(parseOfx(text), convention)
    if (format === 'csv') return csvToRows(csvRows, mapping, convention, hasHeader)
    if (format === 'paste' && pasteParse) return statementLinesToRows(pasteParse.rows, convention)
    return []
  }, [format, text, csvRows, mapping, convention, hasHeader, pasteParse, seed])

  const candidates: Candidate[] = useMemo(() => {
    if (!account) return []
    return buildCandidates(rawRows, {
      account, batchId, existing, newId,
      selfNames: selfNamesArr, selfCounterpartId,
      existingTransfers, routingRules,
      existingCounterparties: counterpartyOptions,
      learned: learnedIndex,
    })
  }, [rawRows, account, existing, batchId, selfNamesArr, selfCounterpartId, existingTransfers, routingRules, counterpartyOptions, learnedIndex])

  const included = (c: Candidate) => overrides[c.tx.id] ?? c.include
  const newCount = candidates.filter(c => !c.duplicate && !c.counterpart).length
  const dupCount = candidates.filter(c => c.duplicate).length
  const cpCount = candidates.filter(c => c.counterpart && !c.duplicate).length
  const selected = candidates.filter(included)
  const selfCount = candidates.filter(c => c.selfTransfer && !c.routed).length
  const routedCount = candidates.filter(c => c.routed).length

  // ISS-4 (import path): selected rows dated before an involved account's opening date
  // are silently dropped by the balance calc — they import but never count. Summarize the
  // affected accounts + earliest offending date so we can warn and offer to backdate.
  const missingByAccount = useMemo(() => {
    const m = new Map<string, { account: Account; count: number; earliest: string }>()
    for (const c of selected) {
      for (const a of accountsMissingTx(c.tx, accounts)) {
        const cur = m.get(a.id)
        if (cur) { cur.count++; if (c.tx.date < cur.earliest) cur.earliest = c.tx.date }
        else m.set(a.id, { account: a, count: 1, earliest: c.tx.date })
      }
    }
    return [...m.values()]
  }, [selected, accounts])

  const [backdating, setBackdating] = useState(false)
  const backdateOpenings = async () => {
    setBackdating(true)
    try {
      for (const { account: a, earliest } of missingByAccount) {
        if (earliest < a.openingDate) await putAccount(uid, { ...a, openingDate: earliest })
      }
    } finally { setBackdating(false) }
  }

  const header = hasHeader && csvRows[0] ? csvRows[0] : (csvRows[0]?.map((_, i) => `Column ${i + 1}`) ?? [])
  const colOpts = header.map((h, i) => <option key={i} value={i}>{h || `Column ${i + 1}`}</option>)

  const commit = async () => {
    setCommitting(true)
    try {
      await putTransactions(uid, selected.map(c => c.tx))
      setDoneCount(selected.length)
    } finally {
      setCommitting(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/40 p-4 backdrop-blur-sm" onClick={onClose}>
      <div className="modal-card mt-10 w-full max-w-3xl p-5" onClick={e => e.stopPropagation()}>
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-semibold text-ink">Import transactions</h2>
          <button onClick={onClose} className="iconbtn" aria-label="Close">✕</button>
        </div>

        {doneCount !== null ? (
          <div className="py-10 text-center">
            <div className="mb-2 text-4xl">✅</div>
            <p className="text-lg font-semibold text-ink">Imported {doneCount} transaction{doneCount === 1 ? '' : 's'}</p>
            <p className="mt-1 text-sm text-muted">They're in your ledger now. Balances and the dashboard updated automatically.</p>
            <button className={`${btn} mt-5`} onClick={onClose}>Done</button>
          </div>
        ) : (
          <div className="space-y-4">
            {/* source toggle + account */}
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className={labelCls}>Where the transactions come from</label>
                {fromExtension ? (
                  <div className="rounded-lg border border-accent/40 bg-accent/10 px-3 py-2 text-sm text-ink">
                    <span className="font-medium text-accent">⚡ FinTracker Sync</span> · {seed!.length} transaction{seed!.length === 1 ? '' : 's'}{bankName ? ` from ${bankName}` : ''}
                  </div>
                ) : (
                  <div className="inline-flex rounded-lg border border-track p-0.5 text-sm">
                    {(['file', 'paste'] as Source[]).map(s => (
                      <button key={s} type="button" onClick={() => switchSource(s)}
                        className={`rounded-md px-3 py-1.5 font-medium transition ${source === s ? 'bg-accent text-white' : 'text-muted hover:text-ink'}`}>
                        {s === 'file' ? 'Upload file' : 'Paste text'}
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <div>
                <label className={labelCls}>Import into account</label>
                <select className={field} value={accountId} onChange={e => setAccountId(e.target.value)}>
                  <option value="">— choose account —</option>
                  {active.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
                </select>
              </div>
            </div>

            {!fromExtension && (source === 'file' ? (
              <div>
                <label className={labelCls}>Statement file (CSV / OFX / QFX)</label>
                <input type="file" accept=".csv,.ofx,.qfx,.txt" onChange={onFile}
                  className="block w-full text-sm text-muted file:mr-3 file:rounded-lg file:border-0 file:bg-accent file:px-3 file:py-2 file:text-white" />
                {fileName && <p className="mt-1 text-xs text-faint">{fileName} · detected {format?.toUpperCase()}</p>}
              </div>
            ) : (
              <div>
                <label className={labelCls}>Paste statement / transaction text</label>
                <p className="mb-2 text-xs text-faint">
                  For cards that only give PDF statements (e.g. Zolve): copy the transaction lines from the statement or
                  web portal and paste them here. Each line needs a date and an amount — anything else is skipped. Review
                  everything in the preview before importing.
                </p>
                <textarea
                  className={`${field} min-h-[120px] font-mono text-xs`}
                  placeholder={'12/15/2026  AMAZON.COM  45.23\n12/14/2026  PAYMENT THANK YOU  200.00 CR\n12/12/2026  WALMART GROCERY  88.40'}
                  value={source === 'paste' ? (text ?? '') : ''}
                  onChange={e => onPaste(e.target.value)}
                />
                {pasteParse && (
                  <p className={`mt-1 text-xs ${pasteParse.rows.length ? 'text-faint' : 'text-neg'}`}>
                    {pasteParse.rows.length} line{pasteParse.rows.length === 1 ? '' : 's'} recognized
                    {pasteParse.skipped > 0 && ` · ${pasteParse.skipped} skipped (no date + amount)`}
                    {pasteParse.rows.length === 0 && ' — check that each line has a date and a dollar amount'}
                  </p>
                )}
              </div>
            ))}

            {/* mapping / options — not shown for extension rows (sign is already set) */}
            {text && !fromExtension && (
              <div className="rounded-xl border border-track p-3">
                <div className="mb-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
                  <label className="flex items-center gap-2 text-muted">
                    Money leaving the account is
                    <select className={`${field} !w-auto !py-1`} value={convention} onChange={e => setConvention(e.target.value as SignConvention)}>
                      <option value="out-negative">negative (bank default)</option>
                      <option value="out-positive">positive (many credit cards)</option>
                    </select>
                  </label>
                  {format === 'csv' && (
                    <label className="flex items-center gap-2 text-muted">
                      <input type="checkbox" checked={hasHeader} onChange={e => setHasHeader(e.target.checked)} /> First row is a header
                    </label>
                  )}
                </div>

                {format === 'csv' && (
                  <div className="grid gap-3 sm:grid-cols-4">
                    <Field label="Date column">
                      <select className={`${field} !py-1`} value={mapping.dateCol} onChange={e => setMapping(m => ({ ...m, dateCol: +e.target.value }))}>{colOpts}</select>
                    </Field>
                    <Field label="Description column">
                      <select className={`${field} !py-1`} value={mapping.descCol} onChange={e => setMapping(m => ({ ...m, descCol: +e.target.value }))}>{colOpts}</select>
                    </Field>
                    <Field label="Amount style">
                      <select className={`${field} !py-1`} value={mapping.mode} onChange={e => setMapping(m => ({ ...m, mode: e.target.value as 'single' | 'split' }))}>
                        <option value="single">One signed column</option>
                        <option value="split">Debit + Credit columns</option>
                      </select>
                    </Field>
                    {mapping.mode === 'single' ? (
                      <Field label="Amount column">
                        <select className={`${field} !py-1`} value={mapping.amountCol ?? 0} onChange={e => setMapping(m => ({ ...m, amountCol: +e.target.value }))}>{colOpts}</select>
                      </Field>
                    ) : (
                      <>
                        <Field label="Debit (out) column">
                          <select className={`${field} !py-1`} value={mapping.outCol ?? 0} onChange={e => setMapping(m => ({ ...m, outCol: +e.target.value }))}>{colOpts}</select>
                        </Field>
                        <Field label="Credit (in) column">
                          <select className={`${field} !py-1`} value={mapping.inCol ?? 0} onChange={e => setMapping(m => ({ ...m, inCol: +e.target.value }))}>{colOpts}</select>
                        </Field>
                      </>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* self-transfer detection (ISS-1) */}
            {text && (
              <div className="rounded-xl border border-track p-3">
                <label className={labelCls}>Self-transfers (money between your own accounts)</label>
                <p className="mb-2 text-xs text-faint">
                  Rows whose description contains your name are transfers between your accounts, not income/expense.
                  List the name(s) as they appear on statements (comma-separated).
                </p>
                <div className="grid gap-3 sm:grid-cols-2">
                  <input
                    className={field}
                    placeholder="e.g. JAMIE RIVERA"
                    value={selfNames}
                    onChange={e => setSelfNames(e.target.value)}
                  />
                  {selfNamesArr.length > 0 && (
                    <select className={field} value={selfCounterpartId} onChange={e => setSelfCounterpartId(e.target.value)}>
                      <option value="">— move them to/from… —</option>
                      {otherAccounts.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
                    </select>
                  )}
                </div>
                {account && selfCount > 0 && (
                  <p className={`mt-2 text-xs ${selfCounterpartId ? 'text-accent' : 'text-neg'}`}>
                    {selfCount} self-transfer{selfCount === 1 ? '' : 's'} detected
                    {selfCounterpartId
                      ? ` → ${nameOf(selfCounterpartId)}`
                      : ' — choose the counterpart account to convert them'}
                  </p>
                )}
              </div>
            )}

            {/* counterparty routing rules (ISS-12) */}
            {text && (
              <div className="rounded-xl border border-track p-3">
                <div className="flex items-center justify-between">
                  <label className={labelCls}>Auto-route known people / sources</label>
                  <button type="button" className="text-xs font-medium text-accent hover:underline" onClick={addRule}>+ Add rule</button>
                </div>
                <p className="mb-2 text-xs text-faint">
                  A row whose description contains the name/keyword becomes a transfer to that account
                  (direction from the amount sign). e.g. “MORGAN ELLIS” → Morgan, “ACME CORP” → Borrowed. Saved for next time.
                </p>
                {routingRules.length === 0 ? (
                  <p className="text-xs text-faint">No rules yet — add one to auto-classify a recurring counterparty.</p>
                ) : (
                  <div className="space-y-2">
                    {routingRules.map(r => (
                      <div key={r.id} className="grid grid-cols-[1fr_1fr_1fr_auto] items-center gap-2">
                        <input className={`${field} !py-1`} placeholder="name / keyword" value={r.pattern} onChange={e => updateRule(r.id, { pattern: e.target.value })} />
                        <select className={`${field} !py-1`} value={r.targetAccountId} onChange={e => updateRule(r.id, { targetAccountId: e.target.value })}>
                          <option value="">— to account —</option>
                          {active.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
                        </select>
                        <input className={`${field} !py-1`} placeholder="counterparty (optional)" value={r.counterparty ?? ''} onChange={e => updateRule(r.id, { counterparty: e.target.value })} list="ft-counterparties-rule" />
                        <button type="button" className="iconbtn" aria-label="Remove rule" onClick={() => removeRule(r.id)}>✕</button>
                      </div>
                    ))}
                  </div>
                )}
                {account && routedCount > 0 && (
                  <p className="mt-2 text-xs text-accent">{routedCount} row{routedCount === 1 ? '' : 's'} auto-routed by rules</p>
                )}
                <datalist id="ft-counterparties-rule">
                  {counterpartyOptions.map(n => <option key={n} value={n} />)}
                </datalist>
              </div>
            )}

            {/* preview */}
            {text && !account && <p className="text-sm text-muted">Choose an account to preview the transactions.</p>}
            {account && (
              <>
                <div className="flex items-center justify-between text-sm">
                  <span className="font-medium text-ink">{newCount} new{dupCount ? ` · ${dupCount} duplicate${dupCount === 1 ? '' : 's'}` : ''}{cpCount ? ` · ${cpCount} already in a transfer` : ''}{(dupCount || cpCount) ? ' skipped' : ''}</span>
                  <span className="text-faint">{selected.length} selected</span>
                </div>
                <div className="max-h-72 overflow-y-auto rounded-xl border border-track">
                  <table className="w-full text-sm">
                    <thead className="sticky top-0 bg-[var(--card-solid)] text-xs uppercase text-faint">
                      <tr className="border-b border-track">
                        <th className="px-2 py-2"></th>
                        <th className="px-2 py-2 text-left font-semibold">Date</th>
                        <th className="px-2 py-2 text-left font-semibold">Description</th>
                        <th className="px-2 py-2 text-left font-semibold">Category</th>
                        <th className="px-2 py-2 text-right font-semibold">Amount</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-track">
                      {candidates.map(c => {
                        const m = categoryMeta(c.tx.category)
                        return (
                          <tr key={c.tx.id} className={c.duplicate || c.counterpart ? 'opacity-45' : ''}>
                            <td className="px-2 py-1.5"><input type="checkbox" checked={included(c)} onChange={e => setOverrides(o => ({ ...o, [c.tx.id]: e.target.checked }))} /></td>
                            <td className="whitespace-nowrap px-2 py-1.5 text-muted">{shortDate(c.tx.date)}</td>
                            <td className="px-2 py-1.5 text-ink">
                              {c.tx.description}
                              {c.tx.kind === 'transfer' && <span className="ml-2 rounded bg-accent/15 px-1.5 py-0.5 text-xs font-medium text-accent">⇄ transfer</span>}
                              {c.tx.kind !== 'transfer' && c.selfTransfer && <span className="ml-2 text-xs text-neg">self-transfer? pick a counterpart account</span>}
                              {c.duplicate && <span className="ml-2 text-xs text-faint">already imported</span>}
                              {!c.duplicate && c.counterpart && <span className="ml-2 text-xs text-faint">already recorded (other side of a transfer)</span>}
                            </td>
                            <td className="px-2 py-1.5">
                              {c.tx.kind === 'transfer'
                                ? <span className="text-xs text-muted">{nameOf(c.tx.fromAccountId)} → {nameOf(c.tx.toAccountId)}</span>
                                : c.tx.category && <span className="inline-flex items-center gap-1 text-xs text-muted"><span className="h-2 w-2 rounded-full" style={{ background: m.color }} />{c.tx.category}</span>}
                            </td>
                            <td className={`whitespace-nowrap px-2 py-1.5 text-right font-medium tabular-nums ${c.tx.kind === 'transfer' ? 'text-muted' : c.tx.kind === 'income' ? 'text-pos' : 'text-neg'}`}>{c.tx.kind === 'transfer' ? '⇄ ' : c.tx.kind === 'income' ? '+' : '-'}{money(c.tx.amount)}</td>
                          </tr>
                        )
                      })}
                      {candidates.length === 0 && <tr><td colSpan={5} className="px-3 py-6 text-center text-faint">No transactions found — check the column mapping.</td></tr>}
                    </tbody>
                  </table>
                </div>
              </>
            )}

            {missingByAccount.length > 0 && (
              <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
                <p className="font-medium text-amber-300">⚠ Some rows are dated before an account opened</p>
                <ul className="mt-1 space-y-0.5 text-muted">
                  {missingByAccount.map(({ account: a, count, earliest }) => (
                    <li key={a.id}>
                      <span className="text-ink">{a.name}</span> opened {shortDate(a.openingDate)} — {count} selected row{count === 1 ? '' : 's'} dated before that
                      (earliest {shortDate(earliest)}) won’t count toward its balance.
                    </li>
                  ))}
                </ul>
                <p className="mt-2 text-xs text-faint">Backdate the opening date(s) so these rows count, then import. Or import anyway — they’ll stay in the ledger but won’t affect the balance.</p>
                <div className="mt-2 flex justify-end">
                  <button className={btnGhost} disabled={backdating} onClick={backdateOpenings}>
                    {backdating ? 'Backdating…' : `Backdate opening date${missingByAccount.length > 1 ? 's' : ''}`}
                  </button>
                </div>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-1">
              <button className={btnGhost} onClick={onClose}>Cancel</button>
              <button className={btn} disabled={!selected.length || committing} onClick={commit}>
                {committing ? 'Importing…' : `Import ${selected.length || ''}`.trim()}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <div><label className={labelCls}>{label}</label>{children}</div>
}
