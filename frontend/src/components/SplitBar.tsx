import { plain } from '../lib/money'
import styles from './SplitBar.module.css'

type Props = {
  soldFor: number
  fee: number
  you: number
  lab: number
  other: number
  otherLabel: 'donor' | 'maker'
}

/** Where the money went (Profile.dc.html): fee / you / Lab / other, as a share of the sale price. */
export function SplitBar({ soldFor, fee, you, lab, other, otherLabel }: Props) {
  const pct = (c: number) => `${soldFor > 0 ? (c / soldFor) * 100 : 0}%`
  const parts = [`Fee ${plain(fee)}`, `you ${plain(you)}`, `Lab ${plain(lab)}`]
  if (other > 0) parts.push(`${otherLabel} ${plain(other)}`)
  return (
    <div className={styles.bar} role="img" aria-label={parts.join(', ')}>
      <span className={styles.fee} style={{ width: pct(fee) }} />
      <span className={styles.you} style={{ width: pct(you) }} />
      <span className={styles.lab} style={{ width: pct(lab) }} />
      <span className={styles.other} style={{ width: pct(other) }} />
    </div>
  )
}

export function SplitLegend() {
  return (
    <p className={styles.legend}>
      <span>
        <i className={styles.fee} aria-hidden="true" />
        Material fee
      </span>
      <span>
        <i className={styles.you} aria-hidden="true" />
        You
      </span>
      <span>
        <i className={styles.lab} aria-hidden="true" />
        Lab
      </span>
      <span>
        <i className={styles.other} aria-hidden="true" />
        Donor or maker
      </span>
    </p>
  )
}
