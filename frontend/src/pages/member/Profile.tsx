import { useRef, useState, type KeyboardEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useEarnings, useMyItems, useRequestPayout, useSubmitItem } from '../../api/hooks'
import type { EarningsOut, ProfileEntry } from '../../api/types'
import { initials } from '../../components/AppBar'
import { Skeleton } from '../../components/Skeleton'
import { SplitBar, SplitLegend } from '../../components/SplitBar'
import { StatusChip } from '../../components/StatusChip'
import { StatusTrail } from '../../components/StatusTrail'
import { Swatch } from '../../components/Swatch'
import { isGuided } from '../../lib/guideText'
import { eur } from '../../lib/money'
import { useSession } from '../../state/session'
import styles from './Profile.module.css'

const TABS = [
  ['items', 'My items'],
  ['money', 'Earnings and payouts'],
] as const
type Tab = (typeof TABS)[number][0]

function entryKey(e: ProfileEntry): string {
  return e.kind === 'drop_off' ? `code-${e.code}` : `item-${e.id}`
}

function routeLine(e: ProfileEntry): string {
  if (e.kept) return 'Kept by you'
  if (e.kind === 'item' && e.status === 'making' && e.guide_step && e.guide_steps)
    return `${e.route_text} · step ${e.guide_step} of ${e.guide_steps}`
  if (e.kind === 'drop_off') return `${e.route_text} · code ${e.code}`
  return e.route_text
}

function ItemDetail({ e }: { e: ProfileEntry }) {
  const resubmit = useSubmitItem()
  const returned = e.status === 'returned'
  return (
    <section aria-labelledby="item-h" className={styles.detail}>
      <span className={styles.detailId}>{e.kind === 'drop_off' ? `${e.garment_id} · code ${e.code}` : e.garment_id}</span>
      <h2 id="item-h" className={styles.detailTitle}>
        {e.title}
      </h2>
      <span className={styles.detailRoute}>{routeLine(e)}</span>
      {!e.kept && <StatusTrail trail={e.trail} returned={returned} />}
      {isGuided(e) && e.status === 'making' && (
        <Link to={`/guide/${e.id}`} className={styles.resubmit}>
          Continue guided steps
        </Link>
      )}
      {returned && e.feedback && (
        <div className={styles.feedback}>
          <strong>Feedback from the Lab</strong>
          <p>{e.feedback}</p>
          {isGuided(e) ? (
            <Link to={`/guide/${e.id}`} className={styles.resubmit}>
              Open the guided steps
            </Link>
          ) : null}
          {e.role === 'maker' && e.id !== null && (
            <button
              type="button"
              className={styles.resubmit}
              onClick={() => resubmit.mutate(e.id!)}
              disabled={resubmit.isPending}
              aria-busy={resubmit.isPending || undefined}
            >
              {resubmit.isPending ? 'Sending…' : 'Fixed it: resubmit for check'}
            </button>
          )}
        </div>
      )}
      {e.status === 'listed' && e.price_cents !== null && e.price_cents !== undefined && (
        <p className={styles.listedNote}>Listed in the marketplace at {eur(e.price_cents)}.</p>
      )}
    </section>
  )
}

function ItemsTab() {
  const items = useMyItems()
  const [params, setParams] = useSearchParams()
  if (items.isPending) return <Skeleton lines={4} label="Loading your items" />
  if (!items.data?.length) {
    return <p className={styles.empty}>No garments yet. Give one from the Give a garment page.</p>
  }
  const wanted = params.get('item')
  const selected =
    items.data.find((e) => (e.kind === 'item' ? String(e.id) === wanted : e.code === wanted)) ?? items.data[0]!

  return (
    <div className={styles.itemsRow}>
      <ul className={styles.list} aria-label="Your garments">
        {items.data.map((e) => {
          const on = entryKey(e) === entryKey(selected)
          return (
            <li key={entryKey(e)}>
              <button
                type="button"
                aria-current={on}
                className={`${styles.listBtn} ${on ? styles.listOn : ''}`}
                onClick={() => setParams({ item: e.kind === 'item' ? String(e.id) : (e.code ?? '') }, { replace: true })}
              >
                <Swatch swatch={e.swatch} photoUrl={e.photo_url} className={styles.listSwatch} />
                <span className={styles.listText}>
                  <span className={styles.listTitle}>{e.title}</span>
                  <span className={styles.listRoute}>{routeLine(e)}</span>
                </span>
                <StatusChip status={e.kept ? 'kept' : e.status} />
              </button>
            </li>
          )
        })}
      </ul>
      <ItemDetail e={selected} />
    </div>
  )
}

function roleLabel(r: EarningsOut['sales'][number]): string {
  if (r.role === 'donor') return 'Donor'
  return r.route === 'challenge' ? 'Maker (challenge)' : 'Maker (DIY)'
}

function MoneyTab() {
  const earnings = useEarnings()
  const payout = useRequestPayout()
  if (earnings.isPending) return <Skeleton lines={4} label="Loading your earnings" />
  if (!earnings.data) return <p className={styles.empty}>Your earnings did not load.</p>
  const e = earnings.data

  return (
    <div className={styles.money}>
      <div className={styles.stats}>
        <div className={styles.statDark}>
          <span className={styles.statKicker}>READY TO PAY OUT</span>
          <strong className={styles.statBig}>{eur(e.ready_cents)}</strong>
          {e.ready_cents > 0 ? (
            <button
              type="button"
              className={styles.payout}
              onClick={() => payout.mutate()}
              disabled={payout.isPending}
              aria-busy={payout.isPending || undefined}
            >
              {payout.isPending ? 'Requesting…' : 'Request payout'}
            </button>
          ) : e.requested_cents > 0 ? (
            <span className={styles.requested}>Payout requested · {eur(e.requested_cents)}</span>
          ) : (
            <span className={styles.statNote}>Nothing to pay out yet</span>
          )}
        </div>
        <div className={styles.stat}>
          <span className={styles.statLabel}>Waiting for a sale</span>
          <strong className={styles.statMid}>
            {e.waiting_items} item{e.waiting_items === 1 ? '' : 's'}
          </strong>
          <span className={styles.statLabel}>Listed or in check</span>
        </div>
        <div className={styles.stat}>
          <span className={styles.statLabel}>Paid out so far</span>
          <strong className={styles.statMid}>{eur(e.paid_out_cents)}</strong>
          <span className={styles.statLabel}>
            {e.donor_garments > 0
              ? `Plus donor credits from ${e.donor_garments} garment${e.donor_garments === 1 ? '' : 's'}`
              : 'Earned so far: ' + eur(e.earned_cents)}
          </span>
        </div>
      </div>

      <section aria-labelledby="sales-h" className={styles.sales}>
        <h2 id="sales-h" className={styles.salesTitle}>
          Your sales
        </h2>
        {e.sales.length === 0 ? (
          <p className={styles.salesEmpty}>No sales yet. When a piece you made or donated sells, it shows here.</p>
        ) : (
          <>
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th scope="col">Piece</th>
                    <th scope="col">Your role</th>
                    <th scope="col">Sold for</th>
                    <th scope="col">Where the money went</th>
                    <th scope="col" className={styles.right}>
                      You got
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {e.sales.map((r, i) => (
                    <tr key={`${r.listing_id}-${r.role}-${i}`}>
                      <th scope="row" className={styles.piece}>
                        {r.piece}
                      </th>
                      <td className={styles.role}>{roleLabel(r)}</td>
                      <td>{eur(r.sold_for_cents)}</td>
                      <td className={styles.barCell}>
                        <SplitBar
                          soldFor={r.sold_for_cents}
                          fee={r.fee_cents}
                          you={r.you_cents}
                          lab={r.lab_cents}
                          other={r.other_cents}
                          otherLabel={r.role === 'maker' ? 'donor' : 'maker'}
                        />
                      </td>
                      <td className={`${styles.got} ${styles.right}`}>{eur(r.you_cents)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <SplitLegend />
          </>
        )}
      </section>
    </div>
  )
}

/** My profile (Profile.dc.html): items with their status trail, and earnings with the split. */
export function Profile() {
  const user = useSession((s) => s.user)
  const [params] = useSearchParams()
  const [tab, setTab] = useState<Tab>(params.get('tab') === 'money' ? 'money' : 'items')
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([])

  function onKey(e: KeyboardEvent, i: number) {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft' && e.key !== 'Home' && e.key !== 'End') return
    e.preventDefault()
    const last = TABS.length - 1
    const next = e.key === 'Home' ? 0 : e.key === 'End' ? last : e.key === 'ArrowRight' ? (i === last ? 0 : i + 1) : i === 0 ? last : i - 1
    setTab(TABS[next]![0])
    tabRefs.current[next]?.focus()
  }

  return (
    <main className={styles.page}>
      <div className={styles.header}>
        <span className={styles.avatar} aria-hidden="true">
          {initials(user?.name ?? '')}
        </span>
        <div className={styles.who}>
          <h1 className={styles.h1}>{user?.name}</h1>
          <span className={styles.sub}>Member · gives, makes and buys</span>
        </div>
        <div role="tablist" aria-label="Profile sections" className={styles.tabs}>
          {TABS.map(([id, label], i) => (
            <button
              key={id}
              ref={(el) => {
                tabRefs.current[i] = el
              }}
              type="button"
              role="tab"
              id={`tab-${id}`}
              aria-selected={tab === id}
              aria-controls={`panel-${id}`}
              tabIndex={tab === id ? 0 : -1}
              className={`${styles.tab} ${tab === id ? styles.tabOn : ''}`}
              onClick={() => setTab(id)}
              onKeyDown={(e) => onKey(e, i)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`} tabIndex={0} className={styles.panel}>
        {tab === 'items' ? <ItemsTab /> : <MoneyTab />}
      </div>
    </main>
  )
}
