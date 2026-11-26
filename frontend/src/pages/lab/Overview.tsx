import { useState } from 'react'
import { Link } from 'react-router-dom'
import {
  type Period,
  type ReceiveBody,
  useLabDropOffs,
  useOverview,
  usePayoutRequests,
  usePayPayout,
  useReceive,
  useResetDemo,
} from '../../api/labHooks'
import type { DropOffOut } from '../../api/types'
import { ChipGroup } from '../../components/Chip'
import { Skeleton } from '../../components/Skeleton'
import { eur } from '../../lib/money'
import lab from './lab.module.css'
import styles from './Overview.module.css'

const PERIODS: [Period, string][] = [
  ['today', 'Today'],
  ['week', 'This week'],
  ['all', 'All time'],
]
const LEVELS = ['Easy', 'Medium', 'Advanced'] as const
const TOOLS = ['Sewing machine', 'Needle and thread', 'Scissors only', 'Crochet hook'] as const

function plural(n: number, one: string, many = `${one}s`) {
  return `${n} ${n === 1 ? one : many}`
}

function what(d: DropOffOut): string {
  return d.route === 'challenge' && d.challenge_id ? `${d.garment_type} for ${d.challenge_id}` : d.garment_type
}

/** The decision the mockup leaves undrawn: make it in the Lab, or post it on the board. */
function ReceivePanel({ d, onClose }: { d: DropOffOut; onClose: () => void }) {
  const receive = useReceive()
  const [mode, setMode] = useState<'choose' | 'challenge'>('choose')
  const [title, setTitle] = useState(`${d.garment_type} into `)
  const [level, setLevel] = useState<(typeof LEVELS)[number]>('Medium')
  const [tools, setTools] = useState<string[]>(['Sewing machine'])
  const [titleError, setTitleError] = useState<string | null>(null)

  const send = (body: ReceiveBody) => receive.mutate({ code: d.code, body }, { onSuccess: onClose })
  const busy = receive.isPending

  if (d.route === 'challenge') {
    return (
      <div className={styles.decide}>
        <p className={styles.decideText}>
          The member posted this as {d.challenge_id}. Receiving it puts the challenge on the public board for 14 days.
        </p>
        <div className={styles.decideActions}>
          <button
            type="button"
            className={`${lab.btn} ${lab.btnBlue}`}
            onClick={() => send({ decision: 'challenge' })}
            disabled={busy}
            aria-busy={busy || undefined}
          >
            {busy ? 'Receiving…' : `Receive and publish ${d.challenge_id}`}
          </button>
          <button type="button" className={`${lab.btn} ${lab.btnOutline}`} onClick={onClose}>
            Cancel
          </button>
        </div>
      </div>
    )
  }

  if (mode === 'choose') {
    return (
      <div className={styles.decide}>
        <p className={styles.decideText}>Make it in the Lab, or post it as a challenge for a maker?</p>
        <div className={styles.decideActions}>
          <button
            type="button"
            className={`${lab.btn} ${lab.btnBlue}`}
            onClick={() => send({ decision: 'make' })}
            disabled={busy}
            aria-busy={busy || undefined}
          >
            {busy ? 'Receiving…' : 'Make it in the Lab'}
          </button>
          <button type="button" className={`${lab.btn} ${lab.btnOutline}`} onClick={() => setMode('challenge')}>
            Post as a challenge
          </button>
          <button type="button" className={`${lab.btn} ${lab.btnOutline}`} onClick={onClose}>
            Cancel
          </button>
        </div>
      </div>
    )
  }

  return (
    <form
      className={styles.decide}
      aria-label={`Post ${d.code} as a challenge`}
      onSubmit={(e) => {
        e.preventDefault()
        if (title.trim().length < 3) return setTitleError('Give the challenge a title')
        send({ decision: 'challenge', title: title.trim(), level, tools })
      }}
    >
      <label className={lab.field}>
        Title
        <input
          className={lab.input}
          value={title}
          maxLength={120}
          onChange={(e) => {
            setTitle(e.target.value)
            setTitleError(null)
          }}
          aria-invalid={titleError ? true : undefined}
        />
        {titleError && <span className={lab.fieldError}>{titleError}</span>}
      </label>
      <div className={lab.field}>
        Level
        <ChipGroup label="Level" options={LEVELS} value={level} onChange={(v) => setLevel(v as (typeof LEVELS)[number])} />
      </div>
      <div className={lab.field}>
        Tools
        <ChipGroup label="Tools" options={TOOLS} value={tools as (typeof TOOLS)[number][]} multiple onChange={(v) => setTools(v as string[])} />
      </div>
      <div className={styles.decideActions}>
        <button type="submit" className={`${lab.btn} ${lab.btnBlue}`} disabled={busy} aria-busy={busy || undefined}>
          {busy ? 'Receiving…' : 'Receive and publish'}
        </button>
        <button type="button" className={`${lab.btn} ${lab.btnOutline}`} onClick={() => setMode('choose')}>
          Back
        </button>
      </div>
    </form>
  )
}

function DropOffs() {
  const drops = useLabDropOffs()
  const [open, setOpen] = useState<string | null>(null)
  const waiting = drops.data?.filter((d) => d.status === 'waiting') ?? []
  const received = (drops.data?.filter((d) => d.status === 'received') ?? [])
    .sort((a, b) => (b.received_at ?? '').localeCompare(a.received_at ?? ''))
    .slice(0, 3)

  return (
    <section aria-labelledby="drop-h" className={`${lab.card} ${styles.drops}`}>
      <h2 id="drop-h" className={lab.cardTitle}>
        Drop-offs to receive
      </h2>
      {drops.isPending ? (
        <Skeleton lines={3} label="Loading drop-offs" />
      ) : waiting.length + received.length === 0 ? (
        <p className={lab.empty}>No drop-offs yet.</p>
      ) : (
        <ul className={styles.dropList}>
          {[...waiting, ...received].map((d) => (
            <li key={d.code} className={styles.dropItem}>
              <div className={styles.dropRow}>
                <span className={styles.code}>{d.code}</span>
                <span className={styles.dropText}>
                  <strong>{what(d)}</strong>
                  <span>
                    {d.donor_name} · Route {d.route === 'challenge' ? 'C' : 'B'}
                  </span>
                </span>
                {d.status === 'waiting' ? (
                  open !== d.code && (
                    <button
                      type="button"
                      className={`${lab.btn} ${lab.btnBlue}`}
                      onClick={() => setOpen(d.code)}
                      aria-label={`Receive ${d.code}`}
                    >
                      Receive
                    </button>
                  )
                ) : (
                  <span className={styles.received}>Received</span>
                )}
              </div>
              {open === d.code && <ReceivePanel d={d} onClose={() => setOpen(null)} />}
            </li>
          ))}
        </ul>
      )}
      <p className={styles.footnote}>
        Receiving a Route B garment asks you to decide: make it in the Lab or post it as a challenge.
      </p>
    </section>
  )
}

function Payouts() {
  const payouts = usePayoutRequests()
  const pay = usePayPayout()
  return (
    <section aria-labelledby="pay-h" className={`${lab.card} ${styles.drops}`}>
      <h2 id="pay-h" className={lab.cardTitle}>
        Payout requests
      </h2>
      {payouts.isPending ? (
        <Skeleton lines={2} label="Loading payout requests" />
      ) : !payouts.data?.length ? (
        <p className={lab.empty}>No payout requests.</p>
      ) : (
        <ul className={styles.dropList}>
          {payouts.data.map((p) => (
            <li key={p.id} className={styles.dropRow}>
              <span className={styles.dropText}>
                <strong>{p.user_name}</strong>
                <span>Requested {eur(p.amount_cents)}</span>
              </span>
              <button
                type="button"
                className={`${lab.btn} ${lab.btnTeal}`}
                onClick={() => pay.mutate(p)}
                disabled={pay.isPending && pay.variables?.id === p.id}
                aria-label={`Mark ${eur(p.amount_cents)} to ${p.user_name} as paid`}
              >
                Mark as paid
              </button>
            </li>
          ))}
        </ul>
      )}
      <p className={styles.footnote}>Payouts are simulated: marking one paid moves it to the member's "Paid out so far".</p>
    </section>
  )
}

function DemoTools() {
  const reset = useResetDemo()
  const [asking, setAsking] = useState(false)
  return (
    <section aria-labelledby="demo-h" className={styles.demo}>
      <h2 id="demo-h" className={styles.demoTitle}>
        DEMO TOOLS · STAFF ONLY
      </h2>
      <span className={styles.demoText} role={asking ? 'alert' : undefined}>
        {asking
          ? 'This clears uploads, claims, checks and sales made since the last reset.'
          : 'Put everything back to the starting data between jury visits.'}
      </span>
      {asking && (
        <button type="button" className={`${lab.btn} ${lab.btnOutline}`} onClick={() => setAsking(false)}>
          Keep data
        </button>
      )}
      <button
        type="button"
        className={`${lab.btn} ${lab.btnInk}`}
        onClick={() => (asking ? reset.mutate() : setAsking(true))}
        disabled={reset.isPending}
        aria-busy={reset.isPending || undefined}
      >
        {reset.isPending ? 'Resetting…' : asking ? 'Yes, reset' : 'Reset demo data'}
      </button>
    </section>
  )
}

/** Lab overview (LabOverview.dc.html). */
export function Overview() {
  const [period, setPeriod] = useState<Period>('week')
  const ov = useOverview(period)
  const o = ov.data

  const stages = o
    ? [
        { n: o.pipeline.drop_offs_waiting, label: 'Dropped off, to receive', tone: styles.sSunk, href: '#drop-h' },
        { n: o.pipeline.being_made, label: 'Being made', tone: styles.sOrange, to: '/lab/challenges' },
        { n: o.pipeline.open_challenges, label: 'Open challenges', tone: styles.sGlow, to: '/lab/challenges' },
        { n: o.pipeline.waiting_qc, label: 'Waiting for QC', tone: styles.sBlue, to: '/lab/qc' },
        { n: o.pipeline.listed, label: 'Listed', tone: styles.sTeal, to: '/lab/market' },
        { n: o.pipeline.sold, label: 'Sold', tone: styles.sPaper, href: '#prod-h' },
      ]
    : []

  return (
    <main className={lab.page}>
      <div className={lab.head}>
        <div className={lab.headText}>
          <h1 className={lab.h1}>Overview</h1>
          <p className={lab.lead}>Every garment in the circle, from drop-off to sale.</p>
        </div>
        <div role="group" aria-label="Period" className={styles.period}>
          {PERIODS.map(([p, label]) => (
            <button
              key={p}
              type="button"
              aria-pressed={period === p}
              className={`${styles.periodBtn} ${period === p ? styles.periodOn : ''}`}
              onClick={() => setPeriod(p)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <section aria-labelledby="pipe-h" className={styles.pipeline}>
        <h2 id="pipe-h" className={styles.pipeTitle}>
          <span className={styles.glow} aria-hidden="true" />
          PIPELINE · ITEMS IN EACH STAGE
        </h2>
        {!o ? (
          <p className={styles.pipeLoading}>Loading…</p>
        ) : (
          <ol className={styles.stages}>
            {stages.map((s) => {
              const body = (
                <>
                  <span className={styles.stageN}>{s.n}</span>
                  <span className={styles.stageLabel}>{s.label}</span>
                </>
              )
              return (
                <li key={s.label}>
                  {s.to ? (
                    <Link to={s.to} className={`${styles.stage} ${s.tone}`}>
                      {body}
                    </Link>
                  ) : (
                    <a href={s.href} className={`${styles.stage} ${s.tone}`}>
                      {body}
                    </a>
                  )}
                </li>
              )
            })}
          </ol>
        )}
      </section>

      {!o ? (
        <Skeleton lines={3} label="Loading the overview" />
      ) : (
        <div className={styles.kpis}>
          <div className={styles.kpi}>
            <span className={styles.kpiLabel}>Sales</span>
            <strong className={styles.kpiValue}>{eur(o.sales_cents)}</strong>
            <span className={styles.kpiSub}>{plural(o.orders, 'order')}</span>
          </div>
          <div className={styles.kpi}>
            <span className={styles.kpiLabel}>Lab share</span>
            <strong className={styles.kpiValue}>{eur(o.lab_share_cents)}</strong>
            <span className={styles.kpiSub}>After makers and donors</span>
          </div>
          <div className={styles.kpi}>
            <span className={styles.kpiLabel}>Owed to members</span>
            <strong className={styles.kpiValue}>{eur(o.owed_to_members_cents)}</strong>
            <span className={styles.kpiSub}>{plural(o.payout_requests, 'payout request')}</span>
          </div>
          <div className={styles.kpi}>
            <span className={styles.kpiLabel}>Garments received</span>
            <strong className={styles.kpiValue}>{o.garments_received}</strong>
            <span className={styles.kpiSub}>At the station</span>
          </div>
        </div>
      )}

      <div className={styles.row}>
        <section aria-labelledby="prod-h" className={`${lab.card} ${lab.tableCard} ${styles.products}`}>
          <h2 id="prod-h" className={`${lab.cardTitle} ${styles.prodTitle}`}>
            Earnings by product
          </h2>
          {o && o.products.length === 0 ? (
            <p className={`${lab.empty} ${styles.prodEmpty}`}>No sales in this period yet.</p>
          ) : (
            <table className={`${lab.table} ${styles.prodTable}`}>
              <thead>
                <tr>
                  <th scope="col">Product</th>
                  <th scope="col">Made by</th>
                  <th scope="col" className={lab.right}>
                    Sold
                  </th>
                  <th scope="col" className={lab.right}>
                    Revenue
                  </th>
                  <th scope="col" className={lab.right}>
                    Lab share
                  </th>
                </tr>
              </thead>
              <tbody>
                {o?.products.map((p) => (
                  <tr key={p.title}>
                    <th scope="row" className={styles.prodName}>
                      {p.title}
                    </th>
                    <td className={lab.muted}>{p.made_by}</td>
                    <td className={`${lab.right} ${lab.mono}`}>{p.sold}</td>
                    <td className={lab.right}>{eur(p.revenue_cents)}</td>
                    <td className={`${lab.right} ${styles.bold}`}>{eur(p.lab_cents)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        <div className={styles.side}>
          <DropOffs />
          <Payouts />
        </div>
      </div>

      <DemoTools />
    </main>
  )
}
