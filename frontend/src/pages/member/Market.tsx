import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useListings } from '../../api/hooks'
import type { ListingOut } from '../../api/types'
import { Skeleton } from '../../components/Skeleton'
import { Swatch, SwatchBadge } from '../../components/Swatch'
import { eurShort } from '../../lib/money'
import { useCart } from '../../state/cart'
import { toast } from '../../state/toasts'
import styles from './Market.module.css'

const WHO = [
  ['', 'All'],
  ['lab', 'Made by the Lab'],
  ['makers', 'Made by makers'],
] as const
const CATEGORIES = ['Bags', 'Home', 'Accessories', 'Clothing'] as const

function ProductCard({ l }: { l: ListingOut }) {
  const inCart = useCart((s) => s.ids.includes(l.id))
  const add = useCart((s) => s.add)
  return (
    <article className={styles.card}>
      <Swatch swatch={l.swatch} photoUrl={l.photo_url} className={styles.image}>
        <SwatchBadge>{l.garment_id}</SwatchBadge>
        {l.just_listed && <SwatchBadge corner="topRight">Just listed</SwatchBadge>}
      </Swatch>
      <div className={styles.body}>
        <span className={`${styles.maker} ${l.made_by === 'lab' ? styles.makerLab : ''}`}>{l.made_by_label}</span>
        <h2 className={styles.name}>{l.title}</h2>
        <p className={styles.from}>From {l.source_text} · checked by the Lab</p>
        <div className={styles.foot}>
          <strong className={styles.price}>{eurShort(l.price_cents)}</strong>
          {inCart ? (
            <Link to="/checkout" className={styles.inCart}>
              In cart
            </Link>
          ) : (
            <button
              type="button"
              className={styles.add}
              aria-label={`Add ${l.title} to cart`}
              onClick={() => {
                add(l.id)
                const n = useCart.getState().ids.length
                toast.success(`${l.title} added to your cart (${n} ${n === 1 ? 'piece' : 'pieces'})`, {
                  link: { label: 'Go to checkout', to: '/checkout' },
                })
              }}
            >
              Add to cart
            </button>
          )}
        </div>
      </div>
    </article>
  )
}

/** Marketplace (Market.dc.html). Live listings only; public data. */
export function Market() {
  const [who, setWho] = useState<string>('')
  const [category, setCategory] = useState<string>('')
  const listings = useListings(who, category)
  const cartCount = useCart((s) => s.ids.length)
  const n = listings.data?.length ?? 0

  return (
    <>
      <main className={styles.page}>
        <div className={styles.head}>
          <div className={styles.headText}>
            <h1 className={styles.h1}>Marketplace</h1>
            <p className={styles.lead}>
              Every piece started as a donated garment and passed the Lab's quality check.
              {listings.data ? ` ${n} piece${n === 1 ? '' : 's'}, each one of a kind.` : ''}
            </p>
          </div>
          <div className={styles.controls}>
            <div role="group" aria-label="Who made it" className={styles.segment}>
              {WHO.map(([value, label]) => (
                <button
                  key={label}
                  type="button"
                  aria-pressed={who === value}
                  className={`${styles.segBtn} ${who === value ? styles.segOn : ''}`}
                  onClick={() => setWho(value)}
                >
                  {label}
                </button>
              ))}
            </div>
            <label className={styles.catLabel}>
              Category
              <select className={styles.select} value={category} onChange={(e) => setCategory(e.target.value)}>
                <option value="">All categories</option>
                {CATEGORIES.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </label>
            <Link to="/checkout" className={styles.cart}>
              Cart <span className={styles.count}>{cartCount}</span> Checkout
            </Link>
          </div>
        </div>

        {listings.isPending ? (
          <Skeleton lines={4} label="Loading the marketplace" />
        ) : listings.data && listings.data.length > 0 ? (
          <div className={styles.grid}>
            {listings.data.map((l) => (
              <ProductCard key={l.id} l={l} />
            ))}
          </div>
        ) : (
          <p className={styles.empty}>
            {listings.isError ? 'The marketplace did not load.' : 'Nothing here with these filters right now.'}
          </p>
        )}
      </main>

      <section aria-labelledby="how" className={styles.how}>
        <div className={styles.howInner}>
          <h2 id="how" className={styles.howTitle}>
            How a piece gets here
          </h2>
          <ol className={styles.steps}>
            {[
              ['Someone gives a garment', 'At the station, with a photo and a few details.'],
              ['It gets remade', 'By the donor, by the Lab, or by a maker through a challenge.'],
              ['The Lab checks it', "Anything that doesn't pass goes back with notes."],
              ['You buy, they get paid', 'The maker and the donor each earn a share.'],
            ].map(([title, text], i) => (
              <li key={title} className={styles.stepItem}>
                <span className={styles.stepNo}>{String(i + 1).padStart(2, '0')}</span>
                <strong>{title}</strong>
                <span className={styles.stepText}>{text}</span>
              </li>
            ))}
          </ol>
        </div>
      </section>
    </>
  )
}
