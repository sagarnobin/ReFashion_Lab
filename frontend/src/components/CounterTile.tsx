import styles from './CounterTile.module.css'

/** Header counters (LabQC, LabMarket): the first is dark with a glowing number, the rest light. */
export function CounterTile({ label, value, dark = false }: { label: string; value: number | string; dark?: boolean }) {
  return (
    <div className={`${styles.tile} ${dark ? styles.dark : ''}`}>
      <span className={styles.value}>{value}</span>
      <span className={styles.label}>{label}</span>
    </div>
  )
}
