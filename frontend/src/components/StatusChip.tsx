import styles from './StatusChip.module.css'

const MAP: Record<string, { label: string; tone: string }> = {
  making: { label: 'Making', tone: 'sunk' },
  qc_waiting: { label: 'In check', tone: 'blue' },
  refine: { label: 'In check', tone: 'blue' },
  returned: { label: 'Returned', tone: 'orange' },
  listed: { label: 'Listed', tone: 'teal' },
  sold: { label: 'Sold', tone: 'ink' },
  drop_off: { label: 'Drop off', tone: 'sunk' },
  kept: { label: 'Kept', tone: 'teal' },
}

export function statusLabel(status: string): string {
  return MAP[status]?.label ?? status
}

/** Item status chip (Profile.dc.html colours). */
export function StatusChip({ status }: { status: string }) {
  const s = MAP[status] ?? { label: status, tone: 'sunk' }
  return <span className={`${styles.chip} ${styles[s.tone]}`}>{s.label}</span>
}
