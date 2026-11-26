import { useState } from 'react'
import { useBoard, useClaim, useMyClaims, useSubmitChallenge } from '../../api/hooks'
import type { ChallengeOut } from '../../api/types'
import { ChipGroup, Tag } from '../../components/Chip'
import { Skeleton } from '../../components/Skeleton'
import { Swatch } from '../../components/Swatch'
import { eur } from '../../lib/money'
import styles from './Challenges.module.css'

const FILTERS = ['all', 'easy', 'hand'] as const
type Filter = (typeof FILTERS)[number]
const FILTER_LABELS: Record<Filter, string> = { all: 'All', easy: 'Easy', hand: 'No machine needed' }

const CLAIM_DAYS = 14

function left(c: ChallengeOut): string {
  if (c.status === 'claimed') return c.claimed_by_me ? 'claimed by you' : 'claimed'
  const d = c.days_left ?? 0
  return `${d} day${d === 1 ? '' : 's'} left`
}

function ChallengeCard({ c }: { c: ChallengeOut }) {
  const claim = useClaim()
  const busy = claim.isPending && claim.variables === c.id
  return (
    <article className={styles.card}>
      <div className={styles.cardTop}>
        <Swatch swatch={c.swatch} photoUrl={c.photo_url} className={styles.cardSwatch} />
        <div className={styles.cardHead}>
          <span className={styles.cardId}>
            {c.id} · {left(c)}
          </span>
          <h2 className={styles.cardTitle}>{c.title}</h2>
        </div>
      </div>
      <div className={styles.cardBody}>
        <p className={styles.material}>{c.material}</p>
        <div className={styles.tags}>
          <Tag>{c.level}</Tag>
          <Tag>{c.tools.length ? c.tools.join(', ') : 'Any tools'}</Tag>
        </div>
        <div className={styles.cardFoot}>
          <span className={styles.earn}>
            <span className={styles.earnLabel}>You earn per piece</span>
            <strong>{eur(c.est_earning_cents)}</strong>
          </span>
          {c.claimed_by_me ? (
            <span className={styles.mine}>Claimed by you</span>
          ) : c.status === 'open' ? (
            <button
              type="button"
              className={styles.claim}
              onClick={() => claim.mutate(c.id)}
              disabled={busy}
              aria-busy={busy || undefined}
              aria-label={`Claim ${c.id}: ${c.title}`}
            >
              {busy ? 'Claiming…' : 'Claim'}
            </button>
          ) : (
            <span className={styles.taken}>Claimed</span>
          )}
        </div>
      </div>
    </article>
  )
}

function ClaimCard({ c }: { c: ChallengeOut }) {
  const submit = useSubmitChallenge()
  const days = c.days_left ?? 0
  const claimed = c.status === 'claimed'
  const pct = Math.max(0, Math.min(100, (days / CLAIM_DAYS) * 100))
  return (
    <div className={styles.claimCard}>
      <div className={styles.claimRow}>
        <span className={styles.claimTitle}>{c.title}</span>
        {claimed && <span className={`${styles.claimDays} ${days <= 4 ? styles.late : ''}`}>{days} days</span>}
      </div>
      {claimed && (
        <div className={styles.track} aria-hidden="true">
          <div className={`${styles.fill} ${days <= 4 ? styles.lateFill : ''}`} style={{ width: `${pct}%` }} />
        </div>
      )}
      <div className={styles.claimRow}>
        <span className={styles.claimStatus}>{claimed ? 'Ready to collect' : 'In quality check'}</span>
        {claimed && (
          <button
            type="button"
            className={styles.submit}
            onClick={() => submit.mutate(c.id)}
            disabled={submit.isPending}
            aria-busy={submit.isPending || undefined}
          >
            {submit.isPending ? 'Sending…' : 'Submit for check'}
          </button>
        )}
      </div>
    </div>
  )
}

/** Challenge board (Challenges.dc.html). */
export function Challenges() {
  const [filter, setFilter] = useState<Filter>('all')
  const board = useBoard(filter === 'easy' ? 'Easy' : '', filter === 'hand')
  const claims = useMyClaims()

  return (
    <main className={styles.page}>
      <div className={styles.main}>
        <h1 className={styles.h1}>Challenges</h1>
        <p className={styles.lead}>
          Donated garments, cleaned and sorted by the Lab. Claim one, collect it from the station, and make it within 14
          days. You earn 70% when it sells.
        </p>
        <ChipGroup
          label="Filter challenges"
          options={FILTERS}
          labels={FILTER_LABELS}
          value={filter}
          onChange={(v) => setFilter(v as Filter)}
        />
        {board.isPending ? (
          <Skeleton lines={4} label="Loading challenges" />
        ) : board.data && board.data.length > 0 ? (
          <div className={styles.grid}>
            {board.data.map((c) => (
              <ChallengeCard key={c.id} c={c} />
            ))}
          </div>
        ) : (
          <p className={styles.empty}>
            {board.isError ? 'The board did not load.' : 'No challenges match this filter right now. Try All.'}
          </p>
        )}
      </div>

      <aside aria-labelledby="claims-h" className={styles.aside}>
        <div className={styles.panel}>
          <h2 id="claims-h" className={styles.panelTitle}>
            Your claims
          </h2>
          {claims.isPending ? (
            <p className={styles.panelEmpty}>Loading…</p>
          ) : claims.data && claims.data.length > 0 ? (
            claims.data.map((c) => <ClaimCard key={c.id} c={c} />)
          ) : (
            <p className={styles.panelEmpty}>No claims yet. Pick a challenge and press Claim.</p>
          )}
          <p className={styles.footnote}>If a claim runs out, the garment goes back on the board for someone else.</p>
        </div>
      </aside>
    </main>
  )
}
