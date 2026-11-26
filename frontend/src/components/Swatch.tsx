import type { ReactNode } from 'react'
import styles from './Swatch.module.css'

export type SwatchName = 'denim' | 'plaid' | 'knit' | 'stripe' | 'cord' | 'linen' | 'patch'

type Props = {
  swatch?: SwatchName | null
  photoUrl?: string | null
  className?: string
  /** Overlays (RF id, "Just listed") positioned by the caller. */
  children?: ReactNode
}

/** A garment's photo when there is one, otherwise its fabric swatch (decorative). */
export function Swatch({ swatch, photoUrl, className, children }: Props) {
  return (
    <div className={[styles.swatch, photoUrl ? '' : `sw-${swatch ?? 'patch'}`, className].filter(Boolean).join(' ')}>
      {photoUrl && <img src={photoUrl} alt="" className={styles.photo} loading="lazy" />}
      {children}
    </div>
  )
}

export function SwatchBadge({ children, corner = 'bottomLeft' }: { children: ReactNode; corner?: 'bottomLeft' | 'topRight' }) {
  return <span className={`${styles.badge} ${styles[corner]}`}>{children}</span>
}
