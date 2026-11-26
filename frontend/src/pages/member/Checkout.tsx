import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useCheckout, useListings } from '../../api/hooks'
import type { OrderOut } from '../../api/types'
import { Modal } from '../../components/Modal'
import { Skeleton } from '../../components/Skeleton'
import { Swatch } from '../../components/Swatch'
import { POST_DELIVERY_CENTS } from '../../config/station'
import { eur } from '../../lib/money'
import { useCart } from '../../state/cart'
import { useSession } from '../../state/session'
import styles from './Checkout.module.css'

type Delivery = 'pickup' | 'post'

/** Cart and simulated checkout (Checkout.dc.html). The cart is ids in the browser; prices come from the API. */
export function Checkout() {
  const ids = useCart((s) => s.ids)
  const remove = useCart((s) => s.remove)
  const user = useSession((s) => s.user)
  const listings = useListings()
  const checkout = useCheckout()
  const [delivery, setDelivery] = useState<Delivery>('pickup')
  const [paid, setPaid] = useState<OrderOut | null>(null)
  const [phase, setPhase] = useState<'cart' | 'modal' | 'done'>('cart')
  const [dropped, setDropped] = useState(0)
  const cleaned = useRef(false)

  const lines = useMemo(() => {
    const live = new Map((listings.data ?? []).map((l) => [l.id, l]))
    return ids.flatMap((id) => (live.has(id) ? [live.get(id)!] : []))
  }, [ids, listings.data])

  // Pieces sold or hidden since they were added leave the cart, with a note.
  useEffect(() => {
    if (!listings.isSuccess || cleaned.current) return
    cleaned.current = true
    const live = new Set(listings.data.map((l) => l.id))
    const gone = ids.filter((id) => !live.has(id))
    gone.forEach(remove)
    setDropped(gone.length)
  }, [listings.isSuccess, listings.data, ids, remove])

  const sub = lines.reduce((s, l) => s + l.price_cents, 0)
  const deliv = delivery === 'post' && sub > 0 ? POST_DELIVERY_CENTS : 0
  const total = sub + deliv

  function pay() {
    checkout.mutate(
      { listing_ids: lines.map((l) => l.id), delivery },
      {
        onSuccess: (order) => {
          setPaid(order)
          setPhase('modal')
        },
      },
    )
  }

  if (phase === 'done' && paid) {
    const first = user?.name.split(' ')[0] ?? 'friend'
    return (
      <main className={styles.page}>
        <section className={styles.done}>
          <span className={styles.doneKicker}>
            <span className={styles.glow} aria-hidden="true" />
            ORDER {paid.id} · PAID
          </span>
          <h1 className={styles.doneTitle}>Thank you, {first}.</h1>
          <p className={styles.doneText}>
            {paid.delivery === 'pickup'
              ? `Your pieces are waiting at the station; show order ${paid.id} at the desk.`
              : 'Your pieces are on their way.'}{' '}
            The makers and donors of these pieces have just earned their share.
          </p>
          <div className={styles.doneActions}>
            <Link to="/market" className={styles.btnOrange}>
              Keep browsing
            </Link>
            <Link to="/" className={styles.btnOutline}>
              Give a garment
            </Link>
          </div>
        </section>
      </main>
    )
  }

  return (
    <main className={styles.page}>
      <header className={styles.head}>
        <nav aria-label="Breadcrumb" className={styles.crumbs}>
          <Link to="/market">Marketplace</Link> / Cart and checkout
        </nav>
        <h1 className={styles.h1}>Your cart</h1>
      </header>

      {dropped > 0 && (
        <p className={styles.notice} role="status">
          {dropped === 1 ? '1 piece is' : `${dropped} pieces are`} no longer available and{' '}
          {dropped === 1 ? 'was' : 'were'} removed.
        </p>
      )}

      <div className={styles.row}>
        <section aria-label="Items" className={styles.items}>
          {listings.isPending ? (
            <div className={styles.loading}>
              <Skeleton lines={3} label="Loading your cart" />
            </div>
          ) : lines.length === 0 ? (
            <p className={styles.empty}>
              Your cart is empty. <Link to="/market">Back to the marketplace</Link>
            </p>
          ) : (
            lines.map((l) => (
              <div key={l.id} className={styles.line}>
                <Swatch swatch={l.swatch} photoUrl={l.photo_url} className={styles.lineSwatch} />
                <div className={styles.lineText}>
                  <strong>{l.title}</strong>
                  <span>
                    {l.garment_id} · {l.made_by_label}
                  </span>
                </div>
                <strong className={styles.linePrice}>{eur(l.price_cents)}</strong>
                <button
                  type="button"
                  className={styles.remove}
                  onClick={() => remove(l.id)}
                  aria-label={`Remove ${l.title}`}
                >
                  Remove
                </button>
              </div>
            ))
          )}
        </section>

        <aside aria-labelledby="sum-h" className={styles.summary}>
          <h2 id="sum-h" className={styles.sumTitle}>
            Checkout
          </h2>
          <fieldset className={styles.fieldset}>
            <legend className={styles.legend}>How you get it</legend>
            {(
              [
                ['pickup', 'Pick up at the station', 'Free'],
                ['post', 'Home delivery', eur(POST_DELIVERY_CENTS)],
              ] as const
            ).map(([value, label, cost]) => (
              <label key={value} className={`${styles.radio} ${delivery === value ? styles.radioOn : ''}`}>
                <input
                  type="radio"
                  name="delivery"
                  value={value}
                  checked={delivery === value}
                  onChange={() => setDelivery(value)}
                />
                {label}
                <span className={styles.cost}>{cost}</span>
              </label>
            ))}
          </fieldset>
          <dl className={styles.totals}>
            <dt>Items ({lines.length})</dt>
            <dd>{eur(sub)}</dd>
            <dt>Delivery</dt>
            <dd>{eur(deliv)}</dd>
            <dt className={styles.total}>Total</dt>
            <dd className={styles.total}>{eur(total)}</dd>
          </dl>
          <p className={styles.split}>
            Each sale is shared between the maker, the donor of the garment and the Lab.
          </p>
          {lines.length > 0 && (
            <button
              type="button"
              className={styles.pay}
              onClick={pay}
              disabled={checkout.isPending}
              aria-busy={checkout.isPending || undefined}
            >
              {checkout.isPending ? 'Paying…' : `Pay now · ${eur(total)}`}
            </button>
          )}
        </aside>
      </div>

      {phase === 'modal' && paid && (
        <Modal title={`Paid ${eur(paid.total_cents)}`}>
          <span className={styles.demoTag}>DEMO MODE</span>
          <p className={styles.modalText}>
            Payment is simulated. No payment gateway is connected in this prototype, and no card is charged. The order
            and the revenue split are recorded as if it were paid.
          </p>
          <button type="button" className={styles.modalBtn} onClick={() => setPhase('done')}>
            See my order
          </button>
        </Modal>
      )}
    </main>
  )
}
