import styles from './Logo.module.css'

export function LogoMark({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 28 28" fill="none" aria-hidden="true" className={styles.mark}>
      <path
        d="M6.5 21A9.5 9.5 0 1 1 21 22.5"
        className={styles.stitch}
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeDasharray="3 3.2"
      />
      <path d="M8.5 21.5 21 7" className={styles.needle} strokeWidth="2.4" strokeLinecap="round" />
    </svg>
  )
}
