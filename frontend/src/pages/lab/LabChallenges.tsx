import { useMemo, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { useAvailableGarments, useChallengeAction, useLabChallenges, useNewChallenge } from '../../api/labHooks'
import type { ChallengeOut } from '../../api/types'
import { ChipGroup } from '../../components/Chip'
import { Skeleton } from '../../components/Skeleton'
import { Swatch } from '../../components/Swatch'
import lab from './lab.module.css'
import styles from './LabChallenges.module.css'

type Status = ChallengeOut['status']

const CHIP: Record<Status, { label: string; cls: string }> = {
  open: { label: 'Open', cls: styles.cOpen! },
  claimed: { label: 'Claimed', cls: styles.cClaimed! },
  submitted: { label: 'Submitted', cls: styles.cSubmitted! },
  lab: { label: 'Lab is making it', cls: styles.cLab! },
  withdrawn: { label: 'Withdrawn', cls: styles.cMuted! },
  expired: { label: 'Expired', cls: styles.cMuted! },
}
const PILLS: [Status | 'all', string][] = [
  ['all', 'All'],
  ['open', 'Open'],
  ['claimed', 'Claimed'],
  ['lab', 'Lab is making'],
  ['submitted', 'Submitted'],
  ['withdrawn', 'Withdrawn'],
  ['expired', 'Expired'],
]
const LEVELS = ['Easy', 'Medium', 'Advanced'] as const
const TOOLS = ['Sewing machine', 'Needle and thread', 'Scissors only', 'Crochet hook'] as const
const CLAIM_DAYS = 14

function who(c: ChallengeOut): string {
  if (c.status === 'lab') return 'Lab bench'
  if (c.status === 'open' || c.status === 'withdrawn' || c.status === 'expired') return 'Not claimed'
  return c.claimed_by_name ?? '—'
}

function time(c: ChallengeOut): string {
  const d = c.days_left ?? 0
  if (c.status === 'lab') return 'in progress'
  if (c.status === 'submitted') return 'submitted'
  if (c.status === 'claimed') return `${d} of ${CLAIM_DAYS} days`
  if (c.status === 'open') return `${d} day${d === 1 ? '' : 's'} left`
  return c.status
}

function NewChallengeForm({ onDone }: { onDone: () => void }) {
  const garments = useAvailableGarments('challenge')
  const create = useNewChallenge()
  const [garmentId, setGarmentId] = useState('')
  const [title, setTitle] = useState('')
  const [level, setLevel] = useState<(typeof LEVELS)[number]>('Medium')
  const [tools, setTools] = useState<string[]>(['Sewing machine'])
  const [titleError, setTitleError] = useState<string | null>(null)

  const options = garments.data ?? []
  const chosen = options.find((g) => g.garment_id === garmentId) ?? options[0]

  if (garments.isPending) return <Skeleton lines={2} label="Loading received garments" />
  if (options.length === 0) {
    return (
      <p className={`${lab.formPanel} ${styles.noGarments}`}>
        No received garments are free right now. Receive one in <Link to="/lab">Overview</Link> first.
      </p>
    )
  }

  function submit(e: FormEvent) {
    e.preventDefault()
    const t = title.trim()
    if (t.length < 3) return setTitleError('Give the challenge a title')
    create.mutate({ garment_id: chosen!.garment_id, title: t, level, tools }, { onSuccess: onDone })
  }

  return (
    <form aria-label="New challenge" className={lab.formPanel} onSubmit={submit} noValidate>
      <div className={lab.formRow}>
        <label className={`${lab.field} ${styles.grow1}`}>
          From a received garment
          <select className={lab.input} value={chosen?.garment_id} onChange={(e) => setGarmentId(e.target.value)}>
            {options.map((g) => (
              <option key={g.garment_id} value={g.garment_id}>
                {g.label}
              </option>
            ))}
          </select>
        </label>
        <label className={`${lab.field} ${styles.grow2}`}>
          Title
          <input
            className={lab.input}
            value={title}
            placeholder={`${chosen?.garment_type ?? 'Garment'} into a patchwork tote`}
            maxLength={120}
            onChange={(e) => {
              setTitle(e.target.value)
              setTitleError(null)
            }}
            aria-invalid={titleError ? true : undefined}
          />
          {titleError && <span className={lab.fieldError}>{titleError}</span>}
        </label>
        <label className={lab.field}>
          Level
          <select className={lab.input} value={level} onChange={(e) => setLevel(e.target.value as (typeof LEVELS)[number])}>
            {LEVELS.map((l) => (
              <option key={l}>{l}</option>
            ))}
          </select>
        </label>
      </div>
      <div className={lab.field}>
        Tools a maker needs
        <ChipGroup label="Tools" options={TOOLS} value={tools as (typeof TOOLS)[number][]} multiple onChange={(v) => setTools(v as string[])} />
      </div>
      <div>
        <button
          type="submit"
          className={`${lab.btn} ${lab.btnInk} ${lab.btnBig}`}
          disabled={create.isPending}
          aria-busy={create.isPending || undefined}
        >
          {create.isPending ? 'Publishing…' : 'Publish to the board'}
        </button>
      </div>
    </form>
  )
}

function Actions({ c }: { c: ChallengeOut }) {
  const act = useChallengeAction()
  const busy = act.isPending && act.variables?.id === c.id
  const run = (action: 'take' | 'withdraw' | 'reopen' | 'extend') => act.mutate({ id: c.id, action })
  if (c.status === 'submitted')
    return (
      <Link to={`/lab/qc?item=${c.item_id}`} className={`${lab.btn} ${lab.btnTeal}`}>
        Open in QC
      </Link>
    )
  return (
    <span className={lab.actions}>
      {c.status === 'open' && (
        <>
          <button type="button" className={`${lab.btn} ${lab.btnBlue}`} disabled={busy} onClick={() => run('take')} aria-label={`Lab takes ${c.id}`}>
            Lab takes it
          </button>
          <button type="button" className={`${lab.btn} ${lab.btnOutline}`} disabled={busy} onClick={() => run('withdraw')} aria-label={`Withdraw ${c.id}`}>
            Withdraw
          </button>
        </>
      )}
      {c.status === 'claimed' && (
        <button type="button" className={`${lab.btn} ${lab.btnOutline}`} disabled={busy} onClick={() => run('extend')} aria-label={`Extend ${c.id} by 7 days`}>
          Extend 7 days
        </button>
      )}
      {(c.status === 'lab' || c.status === 'withdrawn' || c.status === 'expired') && (
        <button type="button" className={`${lab.btn} ${lab.btnOutline}`} disabled={busy} onClick={() => run('reopen')} aria-label={`Put ${c.id} back on the board`}>
          Put back on board
        </button>
      )}
    </span>
  )
}

/** Challenge management (LabChallenges.dc.html). */
export function LabChallenges() {
  const all = useLabChallenges()
  const [filter, setFilter] = useState<Status | 'all'>('all')
  const [formOpen, setFormOpen] = useState(false)

  const counts = useMemo(() => {
    const c: Record<string, number> = { all: all.data?.length ?? 0 }
    for (const ch of all.data ?? []) c[ch.status] = (c[ch.status] ?? 0) + 1
    return c
  }, [all.data])
  const rows = (all.data ?? []).filter((c) => filter === 'all' || c.status === filter)
  // Withdrawn and Expired only get a pill when there is something to show.
  const pills = PILLS.filter(([s]) => !(s === 'withdrawn' || s === 'expired') || (counts[s] ?? 0) > 0)

  return (
    <main className={lab.page}>
      <div className={lab.head}>
        <div className={lab.headText}>
          <h1 className={lab.h1}>Challenges</h1>
          <p className={lab.lead}>
            Manage what members see on the board. Take a challenge into the Lab and it disappears from the public board.
          </p>
        </div>
        <button
          type="button"
          className={`${lab.btn} ${lab.btnOrange} ${lab.btnBig}`}
          onClick={() => setFormOpen((o) => !o)}
          aria-expanded={formOpen}
        >
          {formOpen ? 'Close' : 'New challenge'}
        </button>
      </div>

      {formOpen && <NewChallengeForm onDone={() => setFormOpen(false)} />}

      <div role="group" aria-label="Filter by status" className={styles.pills}>
        {pills.map(([s, label]) => (
          <button
            key={s}
            type="button"
            aria-pressed={filter === s}
            className={`${styles.pill} ${filter === s ? styles.pillOn : ''}`}
            onClick={() => setFilter(s)}
          >
            {label} <span className={lab.mono}>{counts[s] ?? 0}</span>
          </button>
        ))}
      </div>

      <section aria-label="Challenges" className={`${lab.card} ${lab.tableCard}`}>
        {all.isPending ? (
          <div className={styles.pad}>
            <Skeleton lines={5} label="Loading challenges" />
          </div>
        ) : rows.length === 0 ? (
          <p className={`${lab.empty} ${styles.pad}`}>No challenges with this status.</p>
        ) : (
          <table className={`${lab.table} ${styles.table}`}>
            <thead>
              <tr>
                <th scope="col">Challenge</th>
                <th scope="col">Status</th>
                <th scope="col">Who</th>
                <th scope="col">Time</th>
                <th scope="col">On public board</th>
                <th scope="col" className={lab.right}>
                  Actions
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((c) => {
                const visible = c.status === 'open' || c.status === 'claimed'
                return (
                  <tr key={c.id}>
                    <td>
                      <span className={lab.cellMain}>
                        <Swatch swatch={c.swatch} photoUrl={c.photo_url} className={lab.cellSwatch} />
                        <span className={lab.cellText}>
                          <strong>{c.title}</strong>
                          <span className={lab.cellSub}>
                            {c.id} · donor {c.donor_name ?? 'batch'}
                          </span>
                        </span>
                      </span>
                    </td>
                    <td>
                      <span className={`${lab.chip} ${CHIP[c.status].cls}`}>{CHIP[c.status].label}</span>
                    </td>
                    <td className={lab.muted}>{who(c)}</td>
                    <td className={`${lab.mono} ${styles.time}`}>{time(c)}</td>
                    <td className={visible ? styles.visible : styles.hidden}>{visible ? 'Visible' : 'Hidden'}</td>
                    <td className={lab.right}>
                      <Actions c={c} />
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        )}
      </section>
    </main>
  )
}
