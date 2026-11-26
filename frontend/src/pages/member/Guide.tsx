import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useFinish, useGarment, useGuide, useResultPhoto, useStepDone } from '../../api/guideHooks'
import type { GuideStateOut } from '../../api/types'
import { Skeleton } from '../../components/Skeleton'
import { StepPicture } from '../../components/steps/StepPicture'
import { SHARE } from '../../config/station'
import { rulebookText, toolName } from '../../lib/guideText'
import { resizePhoto } from '../../lib/resizePhoto'
import styles from './Guide.module.css'

const LABEL_CLASS: Record<GuideStateOut['label'], string> = {
  lab_verified: styles.labelVerified!,
  lab_tailored: styles.labelTailored!,
  ai_suggestion: styles.labelAi!,
}

const pieceName = (title: string) => (title.split(',')[0] ?? title).toLowerCase()
const isEditable = (g: GuideStateOut) => (g.status === 'making' || g.status === 'returned') && !g.kept

function Finish({ guide, onBack }: { guide: GuideStateOut; onBack: () => void }) {
  const navigate = useNavigate()
  const photo = useResultPhoto(guide.item_id)
  const finish = useFinish(guide.item_id)
  const fileRef = useRef<HTMLInputElement>(null)
  const making = isEditable(guide)

  async function pick(file: File | undefined) {
    if (!file) return
    photo.mutate(await resizePhoto(file))
  }

  return (
    <section aria-labelledby="finish-h" className={styles.finish}>
      <span className={styles.finishKicker}>ALL {guide.steps.length} STEPS DONE</span>
      <h2 id="finish-h" className={styles.finishTitle}>
        {guide.kept ? `Your ${pieceName(guide.title)} is yours to keep.` : `Your ${pieceName(guide.title)} is ready.`}
      </h2>
      {making ? (
        <>
          <p className={styles.finishText}>
            Add a photo of the result. Send it to the Lab to sell and earn {SHARE.maker}% of the sale, or keep it for
            yourself.
          </p>
          {guide.result_photo_url && <img src={guide.result_photo_url} alt="Your finished piece" className={styles.result} />}
          <button
            type="button"
            className={styles.photoBtn}
            onClick={() => fileRef.current?.click()}
            disabled={photo.isPending}
            aria-busy={photo.isPending || undefined}
          >
            {photo.isPending ? 'Uploading…' : guide.result_photo_url ? 'Change the photo' : 'Add a photo of the result'}
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            capture="environment"
            className="sr-only"
            tabIndex={-1}
            aria-label="Photo of the result"
            onChange={(e) => void pick(e.target.files?.[0])}
          />
          <div className={styles.finishActions}>
            <button
              type="button"
              className={styles.sell}
              disabled={finish.isPending}
              aria-busy={finish.isPending || undefined}
              onClick={() => finish.mutate('sell', { onSuccess: () => navigate('/profile') })}
            >
              Send to the Lab to sell
            </button>
            <button
              type="button"
              className={styles.keep}
              disabled={finish.isPending}
              onClick={() => finish.mutate('keep', { onSuccess: () => navigate('/profile') })}
            >
              Keep it
            </button>
            <button type="button" className={styles.back} onClick={onBack}>
              Back to the steps
            </button>
          </div>
        </>
      ) : (
        <>
          <p className={styles.finishText}>
            {guide.kept ? 'It shows as "Kept by you" in My profile.' : 'It is with the Lab now. Follow it in My profile.'}
          </p>
          <div className={styles.finishActions}>
            <Link to="/profile" className={styles.sell}>
              Go to My profile
            </Link>
            <button type="button" className={styles.back} onClick={onBack}>
              Back to the steps
            </button>
          </div>
        </>
      )}
    </section>
  )
}

/** Route A guided steps (Guide.dc.html): progress is saved on the server, so a reload keeps it. */
export function Guide() {
  const { itemId = '' } = useParams()
  const id = Number(itemId)
  const guide = useGuide(id)
  const mark = useStepDone(id)
  const [cur, setCur] = useState<number | null>(null) // 0-based; steps.length = the finish panel
  const [ticked, setTicked] = useState<Set<number>>(new Set())
  const heading = useRef<HTMLHeadingElement>(null)

  const g = guide.data
  const garment = useGarment(g?.garment_id ?? '', Boolean(g))
  useEffect(() => {
    if (g && cur === null) setCur(Math.min(g.current, g.steps.length + 1) - 1)
  }, [g, cur])

  useEffect(() => {
    if (cur !== null) heading.current?.focus({ preventScroll: true })
  }, [cur])

  if (guide.isPending || (g && cur === null)) {
    return (
      <main className={styles.page}>
        <Skeleton lines={6} label="Loading your guide" />
      </main>
    )
  }
  if (!g || cur === null) {
    return (
      <main className={styles.page}>
        <h1 className={styles.h1}>We could not find that guide</h1>
        <Link to="/profile">Go to My profile</Link>
      </main>
    )
  }

  const total = g.steps.length
  const done = new Set(g.done)
  const allDone = done.size === total
  const showFinish = cur >= total && allDone
  const i = Math.min(cur, total - 1)
  const step = g.steps[i]!
  const n = step.no
  const isDone = done.has(n)
  const checked = isDone || ticked.has(n)
  const editable = isEditable(g)
  const garmentWord = garment.data && garment.data.type !== 'Other' ? garment.data.type.toLowerCase() : 'garment'

  function toggle() {
    if (!editable) return
    if (isDone) {
      mark.mutate({ step: n, done: false })
      setTicked((t) => new Set([...t].filter((x) => x !== n)))
      return
    }
    setTicked((t) => {
      const next = new Set(t)
      if (next.has(n)) next.delete(n)
      else next.add(n)
      return next
    })
  }

  function next() {
    const after = (state: GuideStateOut) => {
      const left = state.steps.find((st) => !state.done.includes(st.no))
      setCur(!left ? total : i + 1 < total ? i + 1 : left.no - 1)
    }
    if (isDone) return after(g!)
    mark.mutate({ step: n, done: true }, { onSuccess: after })
  }

  return (
    <main className={styles.page}>
      <div className={styles.head}>
        <div className={styles.headText}>
          <nav aria-label="Breadcrumb" className={styles.crumbs}>
            <Link to={`/scan/${g.garment_id}`}>Scan and options</Link> / Guided steps
          </nav>
          <h1 className={styles.h1}>{g.title}</h1>
        </div>
        <span className={`${styles.label} ${LABEL_CLASS[g.label]}`}>
          {g.label_text} · {rulebookText(g.rulebook_version)}
        </span>
      </div>

      <div className={styles.segs} aria-hidden="true" style={{ gridTemplateColumns: `repeat(${total}, minmax(0, 1fr))` }}>
        {g.steps.map((st, k) => (
          <div key={st.no} className={`${styles.seg} ${done.has(st.no) ? styles.segDone : k === cur ? styles.segCur : ''}`} />
        ))}
      </div>
      <p className="sr-only" aria-live="polite">
        {done.size} of {total} steps done
      </p>

      <div className={styles.body}>
        <ol className={styles.list} aria-label="Steps">
          {g.steps.map((st, k) => {
            const on = k === cur
            const ok = done.has(st.no)
            return (
              <li key={st.no}>
                <button
                  type="button"
                  className={`${styles.item} ${on ? styles.itemOn : ''}`}
                  aria-current={on ? 'step' : undefined}
                  onClick={() => setCur(k)}
                >
                  <span className={`${styles.dot} ${ok ? styles.dotDone : on ? styles.dotCur : ''}`} aria-hidden="true">
                    {ok ? '✓' : st.no}
                  </span>
                  {st.title}
                  {ok && <span className="sr-only"> (done)</span>}
                </button>
              </li>
            )
          })}
        </ol>

        {showFinish ? (
          <Finish guide={g} onBack={() => setCur(total - 1)} />
        ) : (
          <section aria-labelledby="step-h" className={styles.step}>
            <figure className={styles.board}>
              <StepPicture picture={step.picture} alt={step.picture_alt || step.title} />
              <figcaption className={styles.caption}>
                <span className={styles.stepNo}>
                  STEP {n} OF {total}
                </span>
                <h2 id="step-h" ref={heading} tabIndex={-1} className={styles.stepTitle}>
                  {step.title}
                </h2>
                <span className={styles.stepText}>{step.text}</span>
              </figcaption>
            </figure>

            {step.note && (
              <p className={styles.note}>
                <strong>For your {garmentWord}:</strong> {step.note}
              </p>
            )}

            <div className={styles.boxes}>
              <div className={styles.box}>
                <span className={styles.boxTitle}>Tools</span>
                <span className={styles.boxText}>
                  {step.tools?.length ? step.tools.map(toolName).join(', ') : 'No tools for this step'}
                </span>
              </div>
              <div className={styles.box}>
                <span className={styles.boxTitle}>Safety</span>
                <span className={styles.boxText}>{step.safety}</span>
              </div>
            </div>

            <div className={styles.actions}>
              <label className={`${styles.check} ${checked ? styles.checkOn : ''}`}>
                <input type="checkbox" checked={checked} onChange={toggle} disabled={!editable || mark.isPending} />
                Done when: {step.done_when}
              </label>
              <button type="button" className={styles.prev} onClick={() => setCur(Math.max(0, i - 1))} disabled={i === 0}>
                Previous
              </button>
              <button
                type="button"
                className={styles.mark}
                onClick={next}
                disabled={!checked || mark.isPending || (!editable && !isDone)}
                aria-busy={mark.isPending || undefined}
              >
                {isDone ? (i === total - 1 && allDone ? 'Finish' : 'Next step') : 'Mark done'}
              </button>
            </div>
            {!editable && <p className={styles.locked}>This piece is no longer being made, so the steps are read-only.</p>}
          </section>
        )}
      </div>
    </main>
  )
}
