import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { type QCBody, useQCDecision, useQCQueue, useQCStats } from '../../api/labHooks'
import type { QCItemOut } from '../../api/types'
import { CounterTile } from '../../components/CounterTile'
import { Skeleton } from '../../components/Skeleton'
import { Swatch } from '../../components/Swatch'
import { parseEuros } from '../../lib/money'
import { relative } from '../../lib/relative'
import lab from './lab.module.css'
import styles from './QualityCheck.module.css'

const CHECKS = [
  ['seams', 'Seams are secure and even'],
  ['threads', 'No loose threads or raw edges'],
  ['matches_guide', 'Matches the guide and the listing photo'],
  ['clean_safe', 'Clean, pressed and safe to use'],
] as const
type CheckKey = (typeof CHECKS)[number][0]
const CATEGORIES = ['Bags', 'Home', 'Accessories', 'Clothing'] as const
type Category = (typeof CATEGORIES)[number]

const NO_CHECKS: Record<CheckKey, boolean> = { seams: false, threads: false, matches_guide: false, clean_safe: false }

function centsToField(c: number): string {
  return c % 100 === 0 ? String(c / 100) : (c / 100).toFixed(2)
}

function projectName(id: string | null): string {
  if (!id) return 'Maker decides'
  const s = id.replace(/_/g, ' ')
  return s[0]!.toUpperCase() + s.slice(1)
}

function Detail({ item, onDecided }: { item: QCItemOut; onDecided: () => void }) {
  const decide = useQCDecision()
  const [checks, setChecks] = useState<Record<CheckKey, boolean>>(NO_CHECKS)
  const [feedback, setFeedback] = useState('')
  const [price, setPrice] = useState(centsToField(item.suggested_price_cents))
  const [category, setCategory] = useState<Category>(item.suggested_category as Category)
  const [error, setError] = useState<{ field: 'price' | 'feedback'; text: string } | null>(null)

  const left = CHECKS.filter(([k]) => !checks[k]).length
  const busy = decide.isPending

  function send(decision: QCBody['decision']) {
    setError(null)
    const body: QCBody = { checklist: checks, decision, feedback: feedback.trim() }
    if (decision === 'approve') {
      const cents = parseEuros(price)
      if (cents === null || cents < 100) {
        setError({ field: 'price', text: 'Set a price of at least €1.00 (the material fee).' })
        return
      }
      body.price_cents = cents
      body.category = category
    }
    if (decision === 'return' && feedback.trim().length < 10) {
      setError({ field: 'feedback', text: 'Tell the maker what to fix (at least 10 characters).' })
      return
    }
    decide.mutate({ item, body }, { onSuccess: onDecided })
  }

  const statusLabel = item.status === 'refine' ? 'In the Lab' : 'Pending'

  return (
    <section aria-labelledby="item-h" className={`${lab.card} ${styles.detail}`}>
      <div className={styles.top}>
        <Swatch swatch={item.swatch} photoUrl={item.photo_url} className={styles.bigSwatch} />
        <div className={styles.topText}>
          <span className={styles.meta}>
            {item.garment_id} · {statusLabel}
          </span>
          <h2 id="item-h" className={styles.title}>
            {item.title}
          </h2>
          <dl className={styles.dl}>
            <dt>Made by</dt>
            <dd>{item.maker_name === 'the Lab' ? 'The Lab' : item.maker_name}</dd>
            <dt>Route</dt>
            <dd>{item.route_text}</dd>
            <dt>Project</dt>
            <dd>{projectName(item.project_id)}</dd>
            <dt>Submitted</dt>
            <dd>{relative(item.submitted_at)}</dd>
          </dl>
        </div>
      </div>

      {item.last_feedback && (
        <p className={styles.lastFeedback}>
          <strong>Last feedback:</strong> {item.last_feedback}
        </p>
      )}

      <fieldset className={styles.checks}>
        <legend className={styles.legend}>Hand checks</legend>
        {CHECKS.map(([key, label]) => (
          <label key={key} className={`${styles.check} ${checks[key] ? styles.checkOn : ''}`}>
            <input
              type="checkbox"
              checked={checks[key]}
              onChange={(e) => setChecks((c) => ({ ...c, [key]: e.target.checked }))}
            />
            {label}
          </label>
        ))}
      </fieldset>

      <div className={styles.priceRow}>
        <label className={lab.field}>
          Price (€)
          <input
            className={`${lab.input} ${styles.priceInput}`}
            inputMode="decimal"
            value={price}
            onChange={(e) => {
              setPrice(e.target.value)
              if (error?.field === 'price') setError(null)
            }}
            aria-invalid={error?.field === 'price' ? true : undefined}
            aria-describedby="price-help"
          />
        </label>
        <label className={lab.field}>
          Category
          <select className={lab.input} value={category} onChange={(e) => setCategory(e.target.value as Category)}>
            {CATEGORIES.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
        <span id="price-help" className={styles.priceHelp}>
          {error?.field === 'price'
            ? error.text
            : 'Only the Lab sets prices. Suggested for this project; change it if the piece is worth more or less.'}
        </span>
      </div>

      <div className={styles.feedbackLabel}>
        <label htmlFor="qc-feedback">Feedback for the maker</label>
        <textarea
          id="qc-feedback"
          rows={3}
          className={styles.textarea}
          placeholder="What to fix and how. The maker sees this in My profile."
          value={feedback}
          maxLength={600}
          onChange={(e) => {
            setFeedback(e.target.value)
            if (error?.field === 'feedback') setError(null)
          }}
          aria-invalid={error?.field === 'feedback' ? true : undefined}
          aria-describedby={error?.field === 'feedback' ? 'qc-feedback-error' : undefined}
        />
        {error?.field === 'feedback' && (
          <span id="qc-feedback-error" className={lab.fieldError}>
            {error.text}
          </span>
        )}
      </div>

      <div className={styles.actions}>
        <button
          type="button"
          className={styles.approve}
          disabled={left > 0 || busy}
          onClick={() => send('approve')}
        >
          Approve and list
        </button>
        <button type="button" className={styles.return} disabled={busy} onClick={() => send('return')}>
          Return with feedback
        </button>
        <button type="button" className={styles.refine} disabled={busy} onClick={() => send('refine')}>
          Refine in the Lab
        </button>
        <span className={styles.hint} aria-live="polite">
          {left === 0 ? 'All checks done.' : `${left} check${left === 1 ? '' : 's'} left before you can approve.`}
        </span>
      </div>
    </section>
  )
}

/** Quality check (LabQC.dc.html). Nothing reaches the marketplace until it is approved here. */
export function QualityCheck() {
  const queue = useQCQueue()
  const stats = useQCStats()
  const [params, setParams] = useSearchParams()
  const items = queue.data ?? []
  const wanted = Number(params.get('item'))
  const selected = items.find((i) => i.item_id === wanted) ?? items[0]

  // After a decision the item leaves the queue: pick the next waiting one (or the first).
  const [after, setAfter] = useState<number | null>(null)
  useEffect(() => {
    if (after === null || !queue.data) return
    const next = queue.data.find((i, idx) => idx >= after && i.status === 'qc_waiting') ?? queue.data[0]
    setParams(next ? { item: String(next.item_id) } : {}, { replace: true })
    setAfter(null)
  }, [after, queue.data, setParams])

  return (
    <main className={lab.page}>
      <div className={lab.head}>
        <div className={lab.headText}>
          <h1 className={lab.h1}>Quality check</h1>
          <p className={lab.lead}>
            Check each piece by hand, then mark it. Nothing reaches the marketplace until it is approved here.
          </p>
        </div>
        <div className={lab.headRight}>
          <CounterTile dark label="Pending" value={stats.data?.pending ?? '–'} />
          <CounterTile label="Approved today" value={stats.data?.approved_today ?? '–'} />
          <CounterTile label="Returned today" value={stats.data?.returned_today ?? '–'} />
        </div>
      </div>

      {queue.isPending ? (
        <Skeleton lines={5} label="Loading the queue" />
      ) : items.length === 0 ? (
        <p className={`${lab.card} ${styles.emptyCard}`}>Nothing waiting for a check. New pieces show up here when makers send them.</p>
      ) : (
        <div className={styles.row}>
          <section aria-labelledby="queue-h" className={`${lab.card} ${styles.queue}`}>
            <h2 id="queue-h" className={styles.queueTitle}>
              Queue
            </h2>
            <ul className={styles.list}>
              {items.map((i) => {
                const on = i.item_id === selected?.item_id
                return (
                  <li key={i.item_id}>
                    <button
                      type="button"
                      aria-current={on ? 'true' : undefined}
                      className={`${styles.qBtn} ${on ? styles.qOn : ''}`}
                      onClick={() => setParams({ item: String(i.item_id) }, { replace: true })}
                    >
                      <Swatch swatch={i.swatch} photoUrl={i.photo_url} className={styles.qSwatch} />
                      <span className={styles.qText}>
                        <span className={styles.qTitle}>{i.title}</span>
                        <span className={styles.qSub}>
                          {i.maker_name}, {relative(i.submitted_at)}
                        </span>
                      </span>
                      <span className={`${lab.chip} ${i.status === 'refine' ? styles.chipLab : styles.chipPending}`}>
                        {i.status === 'refine' ? 'In the Lab' : 'Pending'}
                      </span>
                    </button>
                  </li>
                )
              })}
            </ul>
          </section>
          {selected && (
            <Detail
              key={selected.item_id}
              item={selected}
              onDecided={() => setAfter(Math.max(0, items.findIndex((i) => i.item_id === selected.item_id)))}
            />
          )}
        </div>
      )}
    </main>
  )
}
