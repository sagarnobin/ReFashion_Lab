import styles from './Logo.module.css'

/** The ReFashion Lab sticker logo (design/brand/refashion-lab-logo.jpg, cropped to public/logo.png).
 * Decorative: the brand name is always written next to it. */
export function LogoMark({ size = 40 }: { size?: number }) {
  return <img src="/logo.png" alt="" width={size} height={size} className={styles.mark} />
}
