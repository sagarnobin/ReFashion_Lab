import { useEffect, useState, type FormEvent } from 'react'
import { Link, Navigate, useSearchParams } from 'react-router-dom'
import { useGarment } from '../../api/guideHooks'
import { usePostChallenge, type ChallengePost } from '../../api/hooks'
import type { DropOffOut } from '../../api/types'
import { ChipGroup, Tag } from '../../components/Chip'
import { Skeleton } from '../../components/Skeleton'
import { Swatch, type SwatchName } from '../../components/Swatch'
import { SHARE } from '../../config/station'
import { useGarmentDraft } from '../../state/garmentDraft'
import styles from './PostChallenge.module.css'

const PROJECTS = ['Envelope cushion cover', 'Patchwork tote', 'Maker decides'] as const
const LEVELS = ['Easy', 'Medium', 'Advanced'] as const
const TOOLS = ['Sewing machine', 'Needle and thread', 'Scissors only', 'Crochet hook'] as const

const SWATCH_BY_TYPE: Record<string, SwatchName> = {
  Jeans: 'denim',
  Jacket: 'denim',
  Shirt: 'plaid',
  'T-shirt': 'knit',
  'Sweater / knit': 'knit',
  Trousers: 'cord',
  'Towel, bedding or curtain': 'linen',
}

function suggestedTitle(type: string): string {
  const what = type === 'Other' ? 'Garment' : type
  return `${what} into cushion covers`
}

/** Route C (PostChallenge.dc.html). From Home the garment is uploaded only when the post is sent;
 * from a Route A "no guide yet" (?garment=RF-…) the garment is already uploaded. */
export function PostChallenge() {
  const [params] = useSearchParams()
  const garmentId = params.get('garment')
  return garmentId ? <ForUploaded garmentId={garmentId} /> : <PostForm />
}

function ForUploaded({ garmentId }: { garmentId: string }) {
  const garment = useGarment(garmentId)
  if (garment.isPending) return <main className={styles.page}><Skeleton lines={4} label="Loading your garment" /></main>
  if (!garment.data) return <Navigate to="/" replace />
  const g = garment.data
  return <PostForm uploaded={{ id: g.id, type: g.type, note: g.description, photoUrl: g.photo_url }} />
}

type Uploaded = { id: string; type: string; note: string; photoUrl: string | null }

function PostForm({ uploaded }: { uploaded?: Uploaded }) {
  const stored = useGarmentDraft((s) => s.draft)
  const draft = uploaded ? null : stored
  const source = uploaded ?? (draft ? { type: draft.type, note: draft.note, photoUrl: draft.previewUrl } : null)
  const clearDraft = useGarmentDraft((s) => s.clear)
  const post = usePostChallenge()
  const [title, setTitle] = useState(() => (source ? suggestedTitle(source.type) : ''))
  const [project, setProject] = useState<string>(PROJECTS[0])
  const [level, setLevel] = useState<ChallengePost['level']>('Medium')
  const [tools, setTools] = useState<string[]>(['Sewing machine'])
  const [notes, setNotes] = useState(() => source?.note ?? '')
  const [titleError, setTitleError] = useState<string | null>(null)
  const [posted, setPosted] = useState<DropOffOut | null>(null)

  useEffect(() => {
    if (posted) clearDraft()
  }, [posted, clearDraft])

  // Opened without a garment (e.g. a reload): back to Home, which asks for the photo.
  if (!source && !posted) return <Navigate to="/" replace state={{ needPhoto: true }} />

  if (posted) {
    const kind = posted.garment_type.toLowerCase()
    return (
      <main className={styles.page}>
        <section className={styles.done}>
          <span className={styles.doneKicker}>{posted.challenge_id} CREATED · WAITING FOR DROP-OFF</span>
          <h1 className={styles.doneTitle}>Almost live. Bring the {kind} to the station.</h1>
          <p className={styles.doneText}>
            Show drop-off code <strong className={styles.doneCode}>{posted.code}</strong>. When the Lab receives it,{' '}
            {posted.challenge_id} goes on the board and the 14-day clock starts for whoever claims it.
          </p>
          <div className={styles.doneActions}>
            <Link to="/challenges" className={styles.btnOrange}>
              See the challenge board
            </Link>
            <Link to={`/drop-off/${posted.code}`} className={styles.btnOutline}>
              Show the drop-off code
            </Link>
            <Link to="/profile" className={styles.btnOutline}>
              Track in My profile
            </Link>
          </div>
        </section>
      </main>
    )
  }

  const toolText = tools.length ? tools.join(', ') : 'Any tools'

  function submit(e: FormEvent) {
    e.preventDefault()
    if (!source) return
    if (!title.trim()) {
      setTitleError('Give the challenge a title')
      return
    }
    post.mutate(
      { draft: draft ?? undefined, garmentId: uploaded?.id, post: { title: title.trim(), project, level, tools, notes: notes.trim() } },
      {
        // The draft is cleared by the effect below, after "posted" is on screen: clearing it here would
        // re-render first without a draft and bounce back to Home.
        onSuccess: (res) => setPosted(res.drop_off),
      },
    )
  }

  return (
    <main className={styles.page}>
      <header className={styles.head}>
        <nav aria-label="Breadcrumb" className={styles.crumbs}>
          <Link to="/">Give a garment</Link> / Route C: Post as a challenge
        </nav>
        <h1 className={styles.h1}>Post your garment for a maker</h1>
        <p className={styles.lead}>
          Describe what it could become. Once the Lab receives the garment, the challenge goes live on the board for 14
          days.
        </p>
      </header>

      <div className={styles.row}>
        <form aria-label="Challenge details" className={styles.form} onSubmit={submit} noValidate>
          <label className={styles.field}>
            Title
            <input
              type="text"
              className={styles.input}
              value={title}
              maxLength={120}
              onChange={(e) => {
                setTitle(e.target.value)
                setTitleError(null)
              }}
              aria-invalid={titleError ? true : undefined}
            />
            {titleError && <span className={styles.fieldError}>{titleError}</span>}
          </label>

          <label className={styles.field}>
            <span>
              Suggested project <span className={styles.hint}>From the rulebook, based on your garment</span>
            </span>
            <select className={styles.input} value={project} onChange={(e) => setProject(e.target.value)}>
              {PROJECTS.map((p) => (
                <option key={p}>{p}</option>
              ))}
            </select>
          </label>

          <div className={styles.field}>
            <span>Level</span>
            <ChipGroup label="Level" options={LEVELS} value={level} onChange={(v) => setLevel(v as ChallengePost['level'])} />
          </div>

          <div className={styles.field}>
            <span>Tools a maker needs</span>
            <ChipGroup label="Tools" options={TOOLS} value={tools as (typeof TOOLS)[number][]} multiple onChange={(v) => setTools(v as string[])} />
          </div>

          <label className={styles.field}>
            Notes for the maker
            <textarea
              rows={3}
              className={styles.textarea}
              value={notes}
              maxLength={300}
              onChange={(e) => setNotes(e.target.value)}
            />
          </label>

          <button
            type="submit"
            className={styles.submit}
            disabled={post.isPending}
            aria-busy={post.isPending || undefined}
          >
            {post.isPending ? 'Posting…' : 'Post challenge'}
          </button>
        </form>

        <aside aria-labelledby="prev-h" className={styles.aside}>
          <h2 id="prev-h" className={styles.asideTitle}>
            How it will look on the board
          </h2>
          <article className={styles.card}>
            <div className={styles.cardTop}>
              <Swatch
                swatch={SWATCH_BY_TYPE[source!.type] ?? 'patch'}
                photoUrl={source!.photoUrl}
                className={styles.cardSwatch}
              />
              <div className={styles.cardHead}>
                <span className={styles.cardId}>New challenge · draft</span>
                <strong className={styles.cardTitle}>{title.trim() || 'Your challenge title'}</strong>
              </div>
            </div>
            <div className={styles.cardBody}>
              <div className={styles.tags}>
                <Tag>{level}</Tag>
                <Tag>{toolText}</Tag>
              </div>
              <div className={styles.cardFoot}>
                <span>Maker earns</span>
                <strong>{SHARE.maker}% of the sale</strong>
              </div>
            </div>
          </article>
          <div className={styles.share}>
            <span className={styles.shareKicker}>YOUR SHARE</span>
            You earn {SHARE.donor}% as the donor. Material fee €1.00 is taken first.
          </div>
        </aside>
      </div>
    </main>
  )
}
