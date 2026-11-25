import { useEffect, useState } from 'react'
import { LogoMark } from './Logo'
import styles from './WakingScreen.module.css'

type Props = {
  failed?: boolean
  onRetry?: () => void
  retrying?: boolean
}

/** Shown while the API answers its first call. The free Render server can sleep for up to a minute. */
export function WakingScreen({ failed = false, onRetry, retrying = false }: Props) {
  const [slow, setSlow] = useState(false)
  useEffect(() => {
    const t = setTimeout(() => setSlow(true), 8000)
    return () => clearTimeout(t)
  }, [])

  return (
    <main className={styles.page}>
      <section className={styles.panel} aria-labelledby="waking-title">
        <div className={styles.brand}>
          <LogoMark size={36} />
          <span>ReFashion Lab</span>
        </div>
        <h1 id="waking-title" className={styles.title}>
          {failed ? 'The station is offline' : 'Waking the station…'}
        </h1>
        <div className={styles.readout} role="status" aria-live="polite">
          {failed ? (
            <>
              <div>&gt; api ............ no answer</div>
              <div className={styles.hint}>Check the connection, then try again.</div>
            </>
          ) : (
            <>
              <div>
                &gt; connecting to the station<span className={styles.cursor} aria-hidden="true">_</span>
              </div>
              {slow && <div className={styles.hint}>The free server can take up to a minute to wake.</div>}
            </>
          )}
        </div>
        {failed && onRetry && (
          <button type="button" className={styles.retry} onClick={onRetry} disabled={retrying}>
            {retrying ? 'Trying again…' : 'Try again'}
          </button>
        )}
      </section>
    </main>
  )
}
