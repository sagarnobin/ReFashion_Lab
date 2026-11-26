import { Link, useParams } from 'react-router-dom'
import { useDropOff } from '../../api/hooks'
import { ApiError } from '../../api/errors'
import { Skeleton } from '../../components/Skeleton'
import { SHARE, STATION } from '../../config/station'
import { daysUntil } from '../../lib/dates'
import styles from './DropOff.module.css'

const STAGES = [
  ['Code issued', 'You picked this route and got a drop-off code.'],
  ['Dropped off', 'The Lab desk scans your code and takes the garment in.'],
  ['Lab decides', 'Remade in the Lab, or posted as a challenge for a maker.'],
  ['Quality check', 'The finished piece is checked before it is listed.'],
  ['In the marketplace', `When it sells, your ${SHARE.donor}% donor share lands in My profile.`],
] as const

/** Route B and C: the drop-off code to show at the station (HandToLab.dc.html). */
export function DropOff() {
  const { code = '' } = useParams()
  const q = useDropOff(code.toUpperCase())

  if (q.isPending) {
    return (
      <main className={styles.page}>
        <Skeleton lines={4} label="Loading your drop-off code" />
      </main>
    )
  }
  if (q.isError) {
    const missing = q.error instanceof ApiError && q.error.status === 404
    return (
      <main className={styles.page}>
        <h1 className={styles.h1}>{missing ? 'We could not find that drop-off code' : "The code didn't load"}</h1>
        <p className={styles.lead}>
          {missing ? 'Check the code, or start again from ' : 'Try again in a moment, or go back to '}
          <Link to="/">Give a garment</Link>.
        </p>
        {!missing && (
          <button type="button" className={styles.primary} onClick={() => void q.refetch()}>
            Try again
          </button>
        )}
      </main>
    )
  }

  const d = q.data
  const kind = d.garment_type.toLowerCase()
  const days = daysUntil(d.expires_at)
  const received = d.status === 'received'
  const at = received ? 1 : 0 // index of the last done stage
  const challenge = d.route === 'challenge'

  return (
    <main className={styles.page}>
      <header className={styles.head}>
        <nav aria-label="Breadcrumb" className={styles.crumbs}>
          <Link to="/">Give a garment</Link> / {challenge ? 'Route C: Post as a challenge' : 'Route B: Hand it to the Lab'}
        </nav>
        <h1 className={styles.h1}>{received ? `Your ${kind} is at the station` : `Bring your ${kind} to the station`}</h1>
        <p className={styles.lead}>
          {challenge
            ? `Show this code at the drop-off point. When the Lab receives it, ${d.challenge_id ?? 'your challenge'} goes on the board and a maker can claim it. You earn ${SHARE.donor}% of the sale as the donor.`
            : `Show this code at the drop-off point. The Lab decides whether to remake it in-house or post it as a challenge. You earn ${SHARE.donor}% of the sale as the donor.`}
        </p>
      </header>

      <section className={styles.top}>
        <div className={styles.codePanel}>
          <div className={styles.codeText}>
            <span className={styles.codeLabel}>
              <span className={styles.glow} aria-hidden="true" />
              {received ? 'RECEIVED AT THE STATION' : 'DROP-OFF CODE'}
            </span>
            <span className={styles.code}>{d.code}</span>
            <span className={styles.meta}>
              item {d.garment_id} · {kind}
              {!received && days !== null ? ` · valid ${days} day${days === 1 ? '' : 's'}` : ''}
            </span>
          </div>
          <div className={styles.qr} role="img" aria-label={`QR code for drop-off ${d.code}`} />
        </div>

        <div className={styles.details}>
          <h2 className={styles.h2}>Where to drop it</h2>
          <dl className={styles.dl}>
            <dt>Station</dt>
            <dd>
              {STATION.name}, {STATION.where}
            </dd>
            <dt>Open</dt>
            <dd>{STATION.open}</dd>
            <dt>Bring</dt>
            <dd>{STATION.bring}</dd>
          </dl>
          {!received && (
            <div className={styles.detailFoot}>
              <Link to="/" className={styles.change}>
                Give another garment
              </Link>
            </div>
          )}
        </div>
      </section>

      <section aria-labelledby="next-h" className={styles.whatNext}>
        <h2 id="next-h" className={styles.h2Big}>
          What happens next
        </h2>
        <ol className={styles.stages}>
          {STAGES.map(([title, text], i) => {
            const state = i <= at ? 'done' : i === at + 1 ? 'next' : 'later'
            return (
              <li key={title} className={`${styles.stage} ${styles[state]}`}>
                <span className={styles.stageLabel}>
                  <span className={styles.stageDot} aria-hidden="true" />
                  {state.toUpperCase()}
                </span>
                <strong>{title}</strong>
                <span className={styles.stageText}>{text}</span>
              </li>
            )
          })}
        </ol>
        <p className={styles.foot}>
          You can follow every stage in <Link to="/profile">My profile</Link>.
        </p>
      </section>
    </main>
  )
}
