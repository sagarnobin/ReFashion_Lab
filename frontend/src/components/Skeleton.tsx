import styles from './Skeleton.module.css'

/** Loading placeholder. Screen readers hear the label once, not the shapes. */
export function Skeleton({ lines = 3, label = 'Loading' }: { lines?: number; label?: string }) {
  return (
    <div className={styles.wrap} role="status" aria-live="polite">
      <span className="sr-only">{label}…</span>
      {Array.from({ length: lines }, (_, i) => (
        <span key={i} className={styles.line} aria-hidden="true" style={{ width: `${90 - i * 15}%` }} />
      ))}
    </div>
  )
}
