import type { ProfileEntry } from '../api/types'
import { dayMonth } from '../lib/dates'
import styles from './StatusTrail.module.css'

/** Vertical status trail (Profile.dc.html): green when done, orange when returned, grey when not yet. */
export function StatusTrail({ trail, returned }: { trail: ProfileEntry['trail']; returned: boolean }) {
  return (
    <ol className={styles.trail} aria-label="Status">
      {trail.map((step) => {
        const done = !!step.at
        const back = returned && step.key === 'check'
        const tone = back ? styles.back : done ? styles.done : styles.todo
        return (
          <li key={step.key} className={`${styles.step} ${tone}`}>
            <span className={styles.dot} aria-hidden="true" />
            <strong className={styles.label}>{step.label}</strong>
            <span className={styles.date}>{dayMonth(step.at) ?? 'not yet'}</span>
          </li>
        )
      })}
    </ol>
  )
}
