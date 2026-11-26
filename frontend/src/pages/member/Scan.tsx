import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useGarment, useGuideOptions, useRouteAAnswers, useStartGuide, type RouteAAnswers } from '../../api/guideHooks'
import { useHandToLab } from '../../api/hooks'
import type { GarmentOut, GuideOptionOut, GuideOptionsOut } from '../../api/types'
import { ChipGroup } from '../../components/Chip'
import { Skeleton } from '../../components/Skeleton'
import { Swatch, SwatchBadge } from '../../components/Swatch'
import {
  aboutTime,
  GOALS,
  LEVEL,
  MEMBER_TOOLS,
  profileWord,
  rulebookText,
  SKILLS,
  TIMES,
  toolChip,
  type Goal,
  type MemberTool,
  type Skill,
  type Time,
} from '../../lib/guideText'
import { toast } from '../../state/toasts'
import styles from './Scan.module.css'

const keysOf = <T extends object>(o: T) => Object.keys(o) as (keyof T & string)[]

function youSaid(g: GarmentOut): string {
  const parts = [g.type, g.fabric, g.size].filter(Boolean) as string[]
  const issues = g.issues.filter((i) => i !== 'Nothing, just unused')
  if (issues.length) {
    const where = g.where.length ? ` at the ${g.where.join(', ').toLowerCase()}` : ''
    const big = g.damage_size ? ` (${g.damage_size.toLowerCase()})` : ''
    parts.push(issues.join(', ').toLowerCase() + where + big)
  }
  return parts.join(' · ')
}

function setupText(a: RouteAAnswers): string {
  const machine = a.tools.includes('sewing_machine') ? 'Sewing machine' : 'No machine'
  return `${machine}, ${SKILLS[a.skill].toLowerCase()}, ${TIMES[a.time].toLowerCase()}`
}

function sourceText(r: GuideOptionsOut): string {
  const who = r.source === 'model' ? (r.model ?? 'model') : r.source
  return `${who} · ${(r.latency_ms / 1000).toFixed(1)} s`
}

const LABEL_CLASS: Record<GuideOptionOut['label'], string> = {
  lab_verified: styles.labelVerified!,
  lab_tailored: styles.labelTailored!,
  ai_suggestion: styles.labelAi!,
}

function Readout({ result, pending, failed, onAgain }: {
  result: GuideOptionsOut | undefined
  pending: boolean
  failed: string | null
  onAgain: (() => void) | null
}) {
  const p = result?.profile as Record<string, unknown> | undefined
  const where = (p?.damage_where as string[] | undefined) ?? []
  const issues = ((p?.issues as string[] | undefined) ?? []).filter((i) => i !== 'nothing')
  const damage = issues.length
    ? [issues.map(profileWord).join(', '), where.map(profileWord).join(', '), p?.damage_size]
        .filter(Boolean)
        .join(' · ')
    : 'none'
  return (
    <div className={styles.scan} role="status" aria-label="Station scan result" aria-busy={pending || undefined}>
      <div className={styles.scanHead}>
        <span className={styles.scanTitle}>
          <span aria-hidden="true" className={styles.led} />
          STATION SCAN
        </span>
        {onAgain && (
          <button type="button" className={styles.again} onClick={onAgain} disabled={pending}>
            Scan again
          </button>
        )}
      </div>
      {pending ? (
        <p className={styles.line}>
          &gt; writing your guide<span className={styles.cursor} aria-hidden="true">_</span>
        </p>
      ) : failed ? (
        <p className={styles.line}>&gt; {failed}</p>
      ) : result ? (
        <>
          <dl className={styles.grid}>
            <dt>garment</dt>
            <dd>
              {profileWord(String(p?.type ?? ''))} · {result.fabric_notes}
            </dd>
            <dt>damage</dt>
            <dd>{damage}</dd>
            <dt>area</dt>
            <dd>{String(p?.usable_area ?? '')}</dd>
            <dt>approach</dt>
            <dd className={styles.approach}>
              {result.approach_label.toUpperCase()} <span className={styles.mute}>· {result.reason}</span>
            </dd>
          </dl>
          <p className={styles.summary}>{result.summary}</p>
          <div className={styles.foot}>
            <span>source: {sourceText(result)}</span>
            <span>{rulebookText(result.rulebook_version)}</span>
            <span>
              {result.options.length} project{result.options.length === 1 ? '' : 's'} match
              <span className={styles.cursor} aria-hidden="true">
                _
              </span>
            </span>
          </div>
        </>
      ) : (
        <p className={styles.line}>
          &gt; answer four quick questions, then get your options
          <span className={styles.cursor} aria-hidden="true">
            _
          </span>
        </p>
      )}
    </div>
  )
}

function Options({ options, picked, onPick }: { options: GuideOptionOut[]; picked: number; onPick: (i: number) => void }) {
  const refs = useRef<(HTMLButtonElement | null)[]>([])
  function onKey(e: KeyboardEvent, i: number) {
    const step = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0
    if (!step) return
    e.preventDefault()
    const next = (i + step + options.length) % options.length
    onPick(next)
    refs.current[next]?.focus()
  }
  return (
    <div role="radiogroup" aria-label="Project options" className={styles.options}>
      {options.map((o, i) => (
        <button
          key={`${o.project_id}-${i}`}
          ref={(el) => {
            refs.current[i] = el
          }}
          type="button"
          role="radio"
          aria-checked={picked === i}
          tabIndex={picked === i ? 0 : -1}
          className={`${styles.option} ${picked === i ? styles.optionOn : ''}`}
          onClick={() => onPick(i)}
          onKeyDown={(e) => onKey(e, i)}
        >
          <span className={styles.optionTop}>
            <span className={styles.optionNo}>OPTION {i + 1}</span>
            <span className={`${styles.label} ${LABEL_CLASS[o.label]}`}>{o.label_text}</span>
          </span>
          <strong className={styles.optionTitle}>{o.title}</strong>
          <span className={styles.why}>{o.why}</span>
          <span className={styles.chips}>
            <span className={styles.chip}>{toolChip(o)}</span>
            <span className={styles.chip}>{aboutTime(o.minutes)}</span>
            <span className={styles.chip}>{LEVEL[o.level]}</span>
          </span>
          {o.label === 'ai_suggestion' && <span className={styles.ask}>Ask the Lab if unsure</span>}
        </button>
      ))}
    </div>
  )
}

/** Route A: the four questions, the station readout and up to 3 options (Scan.dc.html). */
export function Scan() {
  const { garmentId = '' } = useParams()
  const navigate = useNavigate()
  const garment = useGarment(garmentId)
  const remembered = useRouteAAnswers()
  const ask = useGuideOptions(garmentId)
  const start = useStartGuide()
  const toLab = useHandToLab()

  const [goal, setGoal] = useState<Goal>('surprise')
  const [tools, setTools] = useState<MemberTool[]>(['scissors', 'needle_thread'])
  const [skill, setSkill] = useState<Skill>('some')
  const [time, setTime] = useState<Time>('afternoon')
  const [editing, setEditing] = useState(true)
  const [picked, setPicked] = useState(0)
  const [failed, setFailed] = useState<string | null>(null)
  const [filled, setFilled] = useState(false)

  // Setup remembered per member: pre-fill once from the last answers.
  useEffect(() => {
    if (filled || remembered.isPending) return
    const a = remembered.data
    if (a) {
      setGoal(a.goal)
      setTools(a.tools as MemberTool[])
      setSkill(a.skill)
      setTime(a.time)
    }
    setFilled(true)
  }, [filled, remembered.isPending, remembered.data])

  const answers: RouteAAnswers = { goal, tools, skill, time }
  const result = ask.data

  function getOptions(body: RouteAAnswers = answers) {
    setFailed(null)
    ask.mutate(body, {
      onSuccess: () => {
        setPicked(0)
        setEditing(false)
      },
      onError: (err) => {
        setFailed(err.message || 'could not get options')
        toast.error(err.message || 'Could not get your options', { retry: () => getOptions(body) })
      },
    })
  }

  if (garment.isPending) {
    return (
      <main className={styles.page}>
        <Skeleton lines={5} label="Loading your garment" />
      </main>
    )
  }
  if (!garment.data) {
    return (
      <main className={styles.page}>
        <h1 className={styles.h2}>We could not find that garment</h1>
        <Link to="/">Give a garment</Link>
      </main>
    )
  }
  const g = garment.data
  const option = result?.options[picked]
  const noMatch = result && result.options.length === 0
  const what = g.type === 'Other' ? 'garment' : g.type.toLowerCase()

  return (
    <main className={styles.page}>
      <nav aria-label="Breadcrumb" className={styles.crumbs}>
        <Link to="/">Give a garment</Link> / Route A: Make it yourself
      </nav>

      <section className={styles.top}>
        <div className={styles.card}>
          <Swatch swatch="denim" photoUrl={g.photo_url} className={styles.photo}>
            <SwatchBadge>{g.id}</SwatchBadge>
          </Swatch>
          <h1 className={styles.h1}>Your {what}</h1>
          <dl className={styles.said}>
            <dt>You said</dt>
            <dd>{youSaid(g)}</dd>
            {!editing && (
              <>
                <dt>Your setup</dt>
                <dd>{setupText(answers)}</dd>
              </>
            )}
          </dl>
          <div className={styles.cardLinks}>
            <Link to="/">Change details</Link>
            {!editing && (
              <button type="button" className={styles.linkBtn} onClick={() => setEditing(true)}>
                Change setup
              </button>
            )}
          </div>
        </div>
        <Readout
          result={result}
          pending={ask.isPending}
          failed={failed}
          onAgain={result && !editing ? () => getOptions() : null}
        />
      </section>

      {editing && (
        <form
          aria-labelledby="setup-h"
          className={styles.setup}
          onSubmit={(e) => {
            e.preventDefault()
            getOptions()
          }}
        >
          <h2 id="setup-h" className={styles.h2}>
            Your setup
          </h2>
          <div className={styles.q}>
            <span className={styles.qLabel}>What would you like to make?</span>
            <ChipGroup label="What would you like to make?" options={keysOf(GOALS)} labels={GOALS} value={goal} onChange={(v) => setGoal(v as Goal)} />
          </div>
          <div className={styles.q}>
            <span className={styles.qLabel}>
              Tools at hand <span className={styles.hint}>Pick any</span>
            </span>
            <ChipGroup
              label="Tools at hand"
              options={keysOf(MEMBER_TOOLS)}
              labels={MEMBER_TOOLS}
              value={tools}
              multiple
              onChange={(v) => setTools(v as MemberTool[])}
            />
          </div>
          <div className={styles.qRow}>
            <div className={styles.q}>
              <span className={styles.qLabel}>Skill</span>
              <ChipGroup label="Skill" options={keysOf(SKILLS)} labels={SKILLS} value={skill} onChange={(v) => setSkill(v as Skill)} />
            </div>
            <div className={styles.q}>
              <span className={styles.qLabel}>Time</span>
              <ChipGroup label="Time" options={keysOf(TIMES)} labels={TIMES} value={time} onChange={(v) => setTime(v as Time)} />
            </div>
          </div>
          {tools.length === 0 && (
            <p className={styles.warn} role="alert">
              Pick at least one tool. Scissors are enough for the no-sew projects.
            </p>
          )}
          <div>
            <button
              type="submit"
              className={styles.primary}
              disabled={ask.isPending || tools.length === 0}
              aria-busy={ask.isPending || undefined}
            >
              {ask.isPending ? 'Writing your guide…' : 'Get my options'}
            </button>
          </div>
        </form>
      )}

      {result && !editing && noMatch && (
        <section aria-labelledby="none-h" className={styles.none}>
          <h2 id="none-h" className={styles.h2}>
            No guide for this one yet
          </h2>
          <p>{result.no_match?.message}</p>
          <div className={styles.noneActions}>
            <button
              type="button"
              className={styles.primary}
              onClick={() => toLab.mutate(g.id, { onSuccess: (r) => navigate(`/drop-off/${r.drop_off.code}`) })}
              disabled={toLab.isPending}
              aria-busy={toLab.isPending || undefined}
            >
              Hand it to the Lab
            </button>
            <Link to={`/challenge/new?garment=${encodeURIComponent(g.id)}`} className={styles.outline}>
              Post as a challenge
            </Link>
          </div>
        </section>
      )}

      {result && !editing && option && (
        <>
          <section aria-labelledby="opt-h" className={styles.pick}>
            <h2 id="opt-h" className={styles.h2}>
              Pick what to make
            </h2>
            <Options options={result.options} picked={picked} onPick={setPicked} />
          </section>

          <div className={styles.bar}>
            <span className={styles.barText}>
              Selected: <strong>{option.title}</strong>. {option.steps.length} steps with pictures. You can stop and come
              back any time.
            </span>
            <button
              type="button"
              className={styles.barLink}
              onClick={() => toLab.mutate(g.id, { onSuccess: (r) => navigate(`/drop-off/${r.drop_off.code}`) })}
              disabled={toLab.isPending}
            >
              Rather hand it to the Lab
            </button>
            <button
              type="button"
              className={styles.primary}
              disabled={start.isPending}
              aria-busy={start.isPending || undefined}
              onClick={() =>
                start.mutate(
                  { garment_id: g.id, scan_id: result.scan_id, option_index: picked },
                  { onSuccess: (r) => navigate(`/guide/${r.item_id}`) },
                )
              }
            >
              {start.isPending ? 'Saving your guide…' : 'Start guided steps'}
            </button>
          </div>
        </>
      )}
    </main>
  )
}
