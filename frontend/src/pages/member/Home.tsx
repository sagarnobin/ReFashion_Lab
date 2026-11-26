import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useStartRouteA } from '../../api/guideHooks'
import { useBoard, useGiveToLab, useListings, useMyItems } from '../../api/hooks'
import type { ProfileEntry } from '../../api/types'
import { ChipGroup } from '../../components/Chip'
import { Skeleton } from '../../components/Skeleton'
import { StatusChip } from '../../components/StatusChip'
import { Swatch } from '../../components/Swatch'
import { SHARE } from '../../config/station'
import { isGuided } from '../../lib/guideText'
import { eurShort } from '../../lib/money'
import { resizePhoto } from '../../lib/resizePhoto'
import { asksWhere, useGarmentDraft, type GarmentIntake } from '../../state/garmentDraft'
import styles from './Home.module.css'

// The shared intake from the tech design ("Intake: what we ask and what we keep").
const TYPES = ['Jeans', 'Trousers', 'T-shirt', 'Shirt', 'Sweater / knit', 'Jacket', 'Dress / skirt', 'Towel, bedding or curtain', 'Other'] as const
const FABRICS = ['Denim', 'Cotton jersey', 'Woven cotton', 'Flannel', 'Wool / knit', 'Corduroy', 'Linen', 'Synthetic', 'Not sure'] as const
const SIZES = ['Kids', 'Adult S–M', 'Adult L–XL', 'Large flat piece'] as const
const CONDITIONS = ['Like new', 'Worn', 'Damaged'] as const
const ISSUES = ['Hole or tear', 'Stain', 'Faded', "Doesn't fit", 'Out of style', 'Broken zip or button', 'Pilled or stretched', 'Nothing, just unused'] as const
const WHERE = ['Knees / lower legs', 'Seat', 'Sleeves / elbows', 'Collar', 'Body', 'Hem'] as const
const DAMAGE_SIZES = ['Small (coin)', 'Medium (palm)', 'Large or torn apart'] as const

type Type = (typeof TYPES)[number]
type Issue = (typeof ISSUES)[number]

function subtitle(e: ProfileEntry): string {
  if (e.kind === 'drop_off')
    return e.route === 'challenge'
      ? `Posted as a challenge, code DROP ${e.code}`
      : `Handed to the Lab, code DROP ${e.code}`
  if (e.kept) return 'Kept by you'
  if (e.status === 'making' && e.guide_step && e.guide_steps)
    return `Making it yourself, step ${e.guide_step} of ${e.guide_steps}`
  return e.route_text.replace(' · ', ', ')
}

function GarmentRow({ entry }: { entry: ProfileEntry }) {
  const to =
    entry.kind === 'drop_off' ? `/drop-off/${entry.code}` : isGuided(entry) ? `/guide/${entry.id}` : `/profile?item=${entry.id}`
  return (
    <Link to={to} className={styles.row}>
      <Swatch swatch={entry.swatch} photoUrl={entry.photo_url} className={styles.rowSwatch} />
      <span className={styles.rowText}>
        <strong>{entry.title}</strong>
        <span>{subtitle(entry)}</span>
      </span>
      <StatusChip status={entry.kept ? 'kept' : entry.status} />
    </Link>
  )
}

export function Home() {
  const navigate = useNavigate()
  const setDraft = useGarmentDraft((s) => s.set)
  const [photo, setPhoto] = useState<File | null>(null)
  const [preview, setPreview] = useState<string | null>(null)
  const [type, setType] = useState<Type>('Jeans')
  const [fabric, setFabric] = useState<string>('Denim')
  const [size, setSize] = useState<string>('Adult L–XL')
  const [condition, setCondition] = useState<string>('Damaged')
  const [issues, setIssues] = useState<Issue[]>(['Hole or tear'])
  const [where, setWhere] = useState<string[]>(['Knees / lower legs'])
  const [damageSize, setDamageSize] = useState<string>('Large or torn apart')
  const [note, setNote] = useState('')
  const intake: GarmentIntake = { type, fabric, size, condition, issues, where, damageSize, note }
  const location = useLocation()
  const [needPhoto, setNeedPhoto] = useState(() => Boolean((location.state as { needPhoto?: boolean } | null)?.needPhoto))
  const fileRef = useRef<HTMLInputElement>(null)
  const photoBtn = useRef<HTMLButtonElement>(null)

  const mine = useMyItems()
  const board = useBoard()
  const listings = useListings()
  const giveToLab = useGiveToLab()
  const routeA = useStartRouteA()

  useEffect(() => () => {
    if (preview) URL.revokeObjectURL(preview)
  }, [preview])

  const cheapest = useMemo(
    () => (listings.data?.length ? Math.min(...listings.data.map((l) => l.price_cents)) : null),
    [listings.data],
  )
  const openChallenges = board.data?.filter((c) => c.status === 'open').length

  async function pick(file: File | undefined) {
    if (!file) return
    const small = await resizePhoto(file)
    if (preview) URL.revokeObjectURL(preview)
    setPhoto(small)
    setPreview(URL.createObjectURL(small))
    setNeedPhoto(false)
  }

  function requirePhoto(): File | null {
    if (photo) return photo
    setNeedPhoto(true)
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    photoBtn.current?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'center' })
    photoBtn.current?.focus()
    return null
  }

  function startRouteA() {
    const p = requirePhoto()
    if (!p) return
    routeA.mutate({ photo: p, ...intake }, { onSuccess: (g) => navigate(`/scan/${g.id}`) })
  }

  function routeB() {
    const p = requirePhoto()
    if (!p) return
    giveToLab.mutate(
      { photo: p, ...intake },
      { onSuccess: (res) => navigate(`/drop-off/${res.drop_off.code}`) },
    )
  }

  function routeC() {
    const p = requirePhoto()
    if (!p) return
    // Upload happens when the post is sent, so an abandoned post leaves no garment behind.
    setDraft({ photo: p, previewUrl: URL.createObjectURL(p), ...intake })
    navigate('/challenge/new')
  }

  return (
    <main className={styles.page}>
      <section aria-labelledby="give-h" className={styles.give}>
        <div className={styles.intro}>
          <span className={styles.step}>STEP 1 OF 2</span>
          <h1 id="give-h" className={styles.h1}>
            Got clothes you don't wear any more?
          </h1>
          <p className={styles.lead}>
            Add a photo and tap a few details. Then choose who turns it into something new. Whatever route you pick, you
            earn when it sells.
          </p>
        </div>

        <form aria-label="Your garment" className={styles.form} onSubmit={(e) => e.preventDefault()}>
          <div className={styles.formTop}>
            <button
              ref={photoBtn}
              type="button"
              className={`${styles.photo} ${preview ? styles.photoSet : ''} ${needPhoto ? styles.photoNeeded : ''}`}
              onClick={() => fileRef.current?.click()}
              aria-describedby={needPhoto ? 'photo-needed' : undefined}
            >
              {preview ? (
                <>
                  <img src={preview} alt="" className={styles.photoImg} />
                  <span className={styles.photoName}>{photo?.name}</span>
                  <span className="sr-only">Change the photo</span>
                </>
              ) : (
                <>
                  <svg width="30" height="30" viewBox="0 0 30 30" fill="none" aria-hidden="true">
                    <rect x="3" y="8" width="24" height="17" rx="3" className={styles.camera} strokeWidth="1.8" />
                    <circle cx="15" cy="16.5" r="4.5" className={styles.camera} strokeWidth="1.8" />
                    <path d="M10 8l2-3h6l2 3" className={styles.camera} strokeWidth="1.8" />
                  </svg>
                  Add a photo
                </>
              )}
            </button>
            <input
              ref={fileRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              capture="environment"
              className="sr-only"
              tabIndex={-1}
              aria-label="Garment photo"
              onChange={(e) => void pick(e.target.files?.[0])}
            />
            <div className={styles.typeCol}>
              <span className={styles.label}>What is it?</span>
              <ChipGroup label="Garment type" options={TYPES} value={type} onChange={(v) => setType(v as Type)} />
            </div>
          </div>
          {needPhoto && (
            <p id="photo-needed" role="alert" className={styles.needPhoto}>
              Add a photo first, so the Lab knows what is coming.
            </p>
          )}

          <div className={styles.block}>
            <span className={styles.label}>Main fabric</span>
            <ChipGroup label="Main fabric" options={FABRICS} value={fabric} onChange={(v) => setFabric(v as string)} />
          </div>

          <div className={styles.pair}>
            <div className={styles.block}>
              <span className={styles.label}>Size</span>
              <ChipGroup label="Size" options={SIZES} value={size} onChange={(v) => setSize(v as string)} />
            </div>
            <div className={styles.block}>
              <span className={styles.label}>Condition</span>
              <ChipGroup label="Condition" options={CONDITIONS} value={condition} onChange={(v) => setCondition(v as string)} />
            </div>
          </div>

          <div className={styles.block}>
            <span className={styles.label}>
              What's wrong with it? <span className={styles.optional}>Pick any</span>
            </span>
            <ChipGroup
              label="Issues"
              options={ISSUES}
              value={issues}
              multiple
              onChange={(v) => setIssues(v as Issue[])}
            />
          </div>

          {asksWhere(issues) && (
            <fieldset className={styles.where}>
              <legend className={styles.label}>Where, and how big?</legend>
              <ChipGroup label="Where" options={WHERE} value={where} multiple onChange={(v) => setWhere(v as string[])} />
              <ChipGroup label="How big" options={DAMAGE_SIZES} value={damageSize} onChange={(v) => setDamageSize(v as string)} />
            </fieldset>
          )}

          <label className={styles.noteLabel}>
            <span>
              Anything else? <span className={styles.optional}>Optional</span>
            </span>
            <input
              type="text"
              className={styles.note}
              placeholder="e.g. Size 32, hole at the left knee"
              maxLength={200}
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </label>
        </form>
      </section>

      <section aria-labelledby="routes-h" className={styles.routes}>
        <span className={styles.step}>STEP 2 OF 2</span>
        <h2 id="routes-h" className={styles.h2}>
          Who makes it?
        </h2>
        <div className={styles.stitch} aria-hidden="true" />
        <div className={styles.routeGrid}>
          <article className={`${styles.route} ${styles.routeA}`} aria-label="Route A: Make it yourself">
            <div className={styles.routeTop}>
              <span className={`${styles.routeTag} ${styles.tagA}`}>ROUTE A</span>
              <span className={`${styles.badge} ${styles.badgeA}`}>You earn {SHARE.maker}%</span>
            </div>
            <strong className={styles.routeTitle}>Make it yourself</strong>
            <p className={styles.routeText}>
              The station scans your garment and suggests projects. Follow guided steps with pictures, then send it to
              the Lab to sell or keep it.
            </p>
            <button
              type="button"
              className={`${styles.cta} ${styles.ctaA}`}
              onClick={startRouteA}
              disabled={routeA.isPending}
              aria-busy={routeA.isPending || undefined}
            >
              {routeA.isPending ? 'Uploading…' : 'Scan and get steps'}
            </button>
          </article>

          <article className={`${styles.route} ${styles.routePaper}`}>
            <div className={styles.routeTop}>
              <span className={`${styles.routeTag} ${styles.tagB}`}>ROUTE B</span>
              <span className={`${styles.badge} ${styles.badgeB}`}>You earn {SHARE.donor}%</span>
            </div>
            <strong className={styles.routeTitle}>Hand it to the Lab</strong>
            <p className={styles.routeText}>
              Drop it at the station with a code. The Lab remakes it or posts it for a maker. You get a share of the
              sale as the donor.
            </p>
            <button
              type="button"
              className={`${styles.cta} ${styles.ctaB}`}
              onClick={routeB}
              disabled={giveToLab.isPending}
              aria-busy={giveToLab.isPending || undefined}
            >
              {giveToLab.isPending ? 'Uploading…' : 'Get a drop-off code'}
            </button>
          </article>

          <article className={`${styles.route} ${styles.routePaper}`}>
            <div className={styles.routeTop}>
              <span className={`${styles.routeTag} ${styles.tagC}`}>ROUTE C</span>
              <span className={`${styles.badge} ${styles.badgeC}`}>You earn {SHARE.donor}%</span>
            </div>
            <strong className={styles.routeTitle}>Post as a challenge</strong>
            <p className={styles.routeText}>
              Put it on the challenge board. A maker claims it, builds it within 14 days and earns {SHARE.maker}%. You
              earn as the donor.
            </p>
            <button type="button" className={`${styles.cta} ${styles.ctaC}`} onClick={routeC}>
              Post a challenge
            </button>
          </article>
        </div>
      </section>

      <section aria-labelledby="mine-h" className={styles.mine}>
        <div className={styles.mineHead}>
          <h2 id="mine-h" className={styles.h3}>
            Your garments right now
          </h2>
          <Link to="/profile" className={styles.seeAll}>
            See all in My profile
          </Link>
        </div>
        {mine.isPending ? (
          <Skeleton lines={2} label="Loading your garments" />
        ) : mine.data && mine.data.length > 0 ? (
          <div className={styles.rows}>
            {mine.data.slice(0, 3).map((e) => (
              <GarmentRow key={`${e.kind}-${e.id ?? e.code}`} entry={e} />
            ))}
          </div>
        ) : (
          <p className={styles.empty}>Nothing yet. Add a photo above to give your first garment.</p>
        )}
      </section>

      <div className={styles.promos}>
        <Link to="/challenges" className={`${styles.promo} ${styles.promoTeal}`}>
          <span className={`${styles.step} ${styles.promoKicker}`}>FOR MAKERS</span>
          <strong className={styles.promoTitle}>
            {openChallenges === undefined
              ? 'Open challenges on the board'
              : `${openChallenges} open challenge${openChallenges === 1 ? '' : 's'} on the board`}
          </strong>
          <span className={styles.promoText}>Claim a cleaned donation, make it, earn {SHARE.maker}% when it sells.</span>
        </Link>
        <Link to="/market" className={`${styles.promo} ${styles.promoSunk}`}>
          <span className={`${styles.step} ${styles.promoKickerMute}`}>MARKETPLACE</span>
          <strong className={styles.promoTitle}>Second-life pieces, checked by the Lab</strong>
          <span className={styles.promoText}>
            Totes, cushions, aprons and more{cheapest !== null ? `, from ${eurShort(cheapest)}` : ''}.
          </span>
        </Link>
      </div>
    </main>
  )
}
