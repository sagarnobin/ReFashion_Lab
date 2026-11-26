import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import {
  useAvailableGarments,
  useLabListingCreate,
  useLabListings,
  useListingPatch,
  useListingRemove,
} from '../../api/labHooks'
import type { LabListingOut } from '../../api/types'
import { CounterTile } from '../../components/CounterTile'
import { Skeleton } from '../../components/Skeleton'
import { Swatch } from '../../components/Swatch'
import { eurShort, parseEuros } from '../../lib/money'
import { relative } from '../../lib/relative'
import lab from './lab.module.css'
import styles from './LabMarket.module.css'

const CATEGORIES = ['Bags', 'Home', 'Accessories', 'Clothing'] as const
type Category = (typeof CATEGORIES)[number]

function AddProductForm({ onDone }: { onDone: () => void }) {
  const garments = useAvailableGarments('listing')
  const create = useLabListingCreate()
  const [garmentId, setGarmentId] = useState('')
  const [title, setTitle] = useState('')
  const [category, setCategory] = useState<Category>('Bags')
  const [price, setPrice] = useState('15')
  const [error, setError] = useState<{ field: 'title' | 'price'; text: string } | null>(null)

  const options = garments.data ?? []
  const chosen = options.find((g) => g.garment_id === garmentId) ?? options[0]

  if (garments.isPending) return <Skeleton lines={2} label="Loading garments" />
  if (options.length === 0) {
    return (
      <p className={`${lab.formPanel} ${styles.noGarments}`}>
        No garment is free for a Lab-made product right now. Receive one in <Link to="/lab">Overview</Link>, or take a
        challenge into the Lab first.
      </p>
    )
  }

  function submit(e: FormEvent) {
    e.preventDefault()
    const cents = parseEuros(price)
    if (title.trim().length < 2) return setError({ field: 'title', text: 'Name the product' })
    if (cents === null || cents < 100) return setError({ field: 'price', text: 'At least €1.00' })
    create.mutate(
      { garment_id: chosen!.garment_id, title: title.trim(), category, price_cents: cents },
      { onSuccess: onDone },
    )
  }

  return (
    <form aria-label="Add a Lab-made product" className={lab.formPanel} onSubmit={submit} noValidate>
      <h2 className={lab.cardTitle}>Add a Lab-made product</h2>
      <div className={lab.formRow}>
        <label className={`${lab.field} ${styles.grow2}`}>
          Product name
          <input
            className={lab.input}
            value={title}
            placeholder={chosen?.item_title ?? 'Denim patchwork tote'}
            maxLength={120}
            onChange={(e) => {
              setTitle(e.target.value)
              setError(null)
            }}
            aria-invalid={error?.field === 'title' ? true : undefined}
          />
          {error?.field === 'title' && <span className={lab.fieldError}>{error.text}</span>}
        </label>
        <label className={`${lab.field} ${styles.grow1}`}>
          Made from (garment)
          <select className={lab.input} value={chosen?.garment_id} onChange={(e) => setGarmentId(e.target.value)}>
            {options.map((g) => (
              <option key={g.garment_id} value={g.garment_id}>
                {g.label}
              </option>
            ))}
          </select>
        </label>
        <label className={lab.field}>
          Category
          <select className={lab.input} value={category} onChange={(e) => setCategory(e.target.value as Category)}>
            {CATEGORIES.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
        <label className={lab.field}>
          Price (€)
          <input
            className={`${lab.input} ${styles.priceInput}`}
            inputMode="decimal"
            value={price}
            onChange={(e) => {
              setPrice(e.target.value)
              setError(null)
            }}
            aria-invalid={error?.field === 'price' ? true : undefined}
          />
          {error?.field === 'price' && <span className={lab.fieldError}>{error.text}</span>}
        </label>
      </div>
      <div className={lab.formRow}>
        <span className={lab.helper}>
          The donor of the garment earns 10% when it sells. Material fee €1.00 is taken first.
        </span>
        <button
          type="submit"
          className={`${lab.btn} ${lab.btnInk} ${lab.btnBig}`}
          disabled={create.isPending}
          aria-busy={create.isPending || undefined}
        >
          {create.isPending ? 'Publishing…' : 'Publish to the marketplace'}
        </button>
      </div>
    </form>
  )
}

function PriceCell({ l }: { l: LabListingOut }) {
  const patch = useListingPatch()
  const [editing, setEditing] = useState(false)
  const [value, setValue] = useState('')
  const [error, setError] = useState<string | null>(null)
  const input = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (editing) input.current?.select()
  }, [editing])

  if (!editing || l.status === 'sold') {
    return (
      <span className={styles.price}>
        <strong>{eurShort(l.price_cents)}</strong>
        {l.status !== 'sold' && (
          <button
            type="button"
            className={styles.editPrice}
            onClick={() => {
              setValue(String(l.price_cents / 100))
              setError(null)
              setEditing(true)
            }}
            aria-label={`Edit price of ${l.title}`}
          >
            Edit price
          </button>
        )}
      </span>
    )
  }

  function save(e: FormEvent) {
    e.preventDefault()
    const cents = parseEuros(value)
    if (cents === null || cents < 100) return setError('At least €1.00')
    if (cents === l.price_cents) return setEditing(false)
    patch.mutate({ listing: l, body: { price_cents: cents } }, { onSuccess: () => setEditing(false) })
  }

  return (
    <form className={styles.priceForm} onSubmit={save} aria-label={`New price for ${l.title}`}>
      <span className={styles.euro} aria-hidden="true">
        €
      </span>
      <input
        ref={input}
        className={`${lab.input} ${styles.priceInputSmall}`}
        inputMode="decimal"
        value={value}
        onChange={(e) => {
          setValue(e.target.value)
          setError(null)
        }}
        onKeyDown={(e) => e.key === 'Escape' && setEditing(false)}
        aria-label="Price in euros"
        aria-invalid={error ? true : undefined}
      />
      <button type="submit" className={`${lab.btn} ${lab.btnInk}`} disabled={patch.isPending}>
        Save
      </button>
      <button type="button" className={`${lab.btn} ${lab.btnOutline}`} onClick={() => setEditing(false)}>
        Cancel
      </button>
      {error && <span className={lab.fieldError}>{error}</span>}
    </form>
  )
}

function Row({ l, confirming, setConfirming }: { l: LabListingOut; confirming: boolean; setConfirming: (id: number | null) => void }) {
  const patch = useListingPatch()
  const remove = useListingRemove()
  const sold = l.status === 'sold'
  const hidden = l.status === 'hidden'
  return (
    <tr className={hidden ? styles.dim : undefined}>
      <td>
        <span className={lab.cellMain}>
          <Swatch swatch={l.swatch} photoUrl={l.photo_url} className={`${lab.cellSwatch} ${styles.swatch}`} />
          <span className={lab.cellText}>
            <strong>{l.title}</strong>
            <span className={lab.cellSub}>
              {l.garment_id} · from {l.source_text}
            </span>
          </span>
        </span>
      </td>
      <td>
        <span className={`${lab.chip} ${l.made_by === 'lab' ? styles.madeLab : styles.madeMaker}`}>{l.made_by_label}</span>
      </td>
      <td>
        <PriceCell l={l} />
      </td>
      <td className={`${lab.muted} ${styles.small}`}>{relative(l.listed_at)}</td>
      <td>
        <span className={`${styles.status} ${styles[`st_${l.status}`]}`}>
          <span className={styles.dot} aria-hidden="true" />
          {sold ? 'Sold' : hidden ? 'Hidden' : 'Live'}
        </span>
      </td>
      <td className={lab.right}>
        {sold ? (
          <span className={`${lab.muted} ${styles.small}`}>Sold, payout split recorded</span>
        ) : (
          <span className={lab.actions}>
            <button
              type="button"
              className={`${lab.btn} ${lab.btnOutline}`}
              disabled={patch.isPending}
              onClick={() => {
                setConfirming(null)
                patch.mutate({ listing: l, body: { status: hidden ? 'live' : 'hidden' } })
              }}
              aria-label={`${hidden ? 'Show' : 'Hide'} ${l.title}`}
            >
              {hidden ? 'Show' : 'Hide'}
            </button>
            <button
              type="button"
              className={`${lab.btn} ${lab.btnDanger} ${confirming ? lab.btnDangerOn : ''}`}
              disabled={remove.isPending}
              onClick={() => (confirming ? remove.mutate(l, { onSuccess: () => setConfirming(null) }) : setConfirming(l.id))}
              onBlur={() => confirming && !remove.isPending && setConfirming(null)}
              onKeyDown={(e) => e.key === 'Escape' && setConfirming(null)}
              aria-label={confirming ? `Confirm removing ${l.title}` : `Remove ${l.title}`}
            >
              {confirming ? 'Confirm remove' : 'Remove'}
            </button>
          </span>
        )}
      </td>
    </tr>
  )
}

/** Marketplace management (LabMarket.dc.html). Only the Lab manages listings and prices. */
export function LabMarket() {
  const listings = useLabListings()
  const [formOpen, setFormOpen] = useState(false)
  const [confirming, setConfirming] = useState<number | null>(null)
  const rows = listings.data ?? []
  const live = rows.filter((l) => l.status === 'live').length
  const hidden = rows.filter((l) => l.status === 'hidden').length

  return (
    <main className={lab.page}>
      <div className={lab.head}>
        <div className={lab.headText}>
          <h1 className={lab.h1}>Marketplace</h1>
          <p className={lab.lead}>
            Only the Lab manages listings. Maker items appear here after they pass quality check; Lab-made items are added
            here directly.
          </p>
        </div>
        <div className={lab.headRight}>
          <CounterTile dark label="Live" value={listings.data ? live : '–'} />
          <CounterTile label="Hidden" value={listings.data ? hidden : '–'} />
          <button
            type="button"
            className={`${lab.btn} ${lab.btnOrange} ${lab.btnBig}`}
            onClick={() => setFormOpen((o) => !o)}
            aria-expanded={formOpen}
          >
            {formOpen ? 'Close' : 'Add Lab-made product'}
          </button>
        </div>
      </div>

      {formOpen && <AddProductForm onDone={() => setFormOpen(false)} />}

      <section aria-label="Listings" className={`${lab.card} ${lab.tableCard}`}>
        {listings.isPending ? (
          <div className={styles.pad}>
            <Skeleton lines={5} label="Loading listings" />
          </div>
        ) : rows.length === 0 ? (
          <p className={`${lab.empty} ${styles.pad}`}>No listings yet.</p>
        ) : (
          <table className={`${lab.table} ${styles.table}`}>
            <thead>
              <tr>
                <th scope="col">Product</th>
                <th scope="col">Made by</th>
                <th scope="col">Price</th>
                <th scope="col">Listed</th>
                <th scope="col">Status</th>
                <th scope="col" className={lab.right}>
                  Actions
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((l) => (
                <Row key={l.id} l={l} confirming={confirming === l.id} setConfirming={setConfirming} />
              ))}
            </tbody>
          </table>
        )}
      </section>
    </main>
  )
}
