import { Link } from 'react-router-dom'
import { useSession } from '../state/session'
import { useToasts } from '../state/toasts'
import styles from './Toaster.module.css'

/** One live region for every toast. Member and Lab styles follow the mockups. */
export function Toaster() {
  const toasts = useToasts((s) => s.toasts)
  const dismiss = useToasts((s) => s.dismiss)
  const role = useSession((s) => s.user?.role)

  return (
    <div className={styles.region} aria-live="polite" aria-relevant="additions">
      {toasts.map((t) => (
        <div
          key={t.id}
          className={[styles.toast, t.kind === 'error' ? styles.error : role === 'lab' ? styles.lab : styles.member].join(' ')}
          role={t.kind === 'error' ? 'alert' : 'status'}
        >
          <span className={styles.dot} aria-hidden="true" />
          <span className={styles.message}>{t.message}</span>
          {t.link && (
            <Link to={t.link.to} className={styles.action} onClick={() => dismiss(t.id)}>
              {t.link.label}
            </Link>
          )}
          {t.retry && (
            <button
              type="button"
              className={styles.action}
              onClick={() => {
                dismiss(t.id)
                t.retry?.()
              }}
            >
              Retry
            </button>
          )}
          <button type="button" className={styles.close} onClick={() => dismiss(t.id)} aria-label="Dismiss">
            <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
              <path d="M3 3l8 8M11 3l-8 8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
            </svg>
          </button>
        </div>
      ))}
    </div>
  )
}
