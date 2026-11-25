import { useQuery } from '@tanstack/react-query'
import { apiGet } from '../api/client.ts'
import styles from './StatusPage.module.css'

type Health = { status: string }

export default function StatusPage() {
  const health = useQuery({
    queryKey: ['health'],
    queryFn: () => apiGet<Health>('/api/health'),
  })

  const online = health.isSuccess && health.data.status === 'ok'

  return (
    <main className={styles.page}>
      <section className={styles.station} aria-label="ReFashion Lab station">
        <header className={styles.brand}>
          <svg width="36" height="36" viewBox="0 0 28 28" fill="none" aria-hidden="true">
            <path
              d="M6.5 21A9.5 9.5 0 1 1 21 22.5"
              className={styles.markStitch}
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeDasharray="3 3.2"
            />
            <path d="M8.5 21.5 21 7" className={styles.markNeedle} strokeWidth="2.4" strokeLinecap="round" />
          </svg>
          <span className={styles.name}>ReFashion Lab</span>
        </header>

        <h1 className={styles.title}>Old fabric. New function. Less waste.</h1>

        <div className={styles.readout} role="status" aria-live="polite">
          {health.isPending && (
            <div className={styles.skeleton}>
              <span className={styles.skeletonBar} aria-hidden="true" />
              <span className={styles.srOnly}>Waking the station…</span>
            </div>
          )}

          {online && (
            <div className={styles.line}>
              <span className={styles.dotOnline} aria-hidden="true" />
              Station online
            </div>
          )}

          {health.isError && (
            <div className={styles.offline}>
              <div className={styles.line}>
                <span className={styles.dotOffline} aria-hidden="true" />
                Station offline — the API did not answer
              </div>
              <button
                type="button"
                className={styles.retry}
                onClick={() => health.refetch()}
                disabled={health.isFetching}
              >
                {health.isFetching ? 'Retrying…' : 'Retry'}
              </button>
            </div>
          )}
        </div>
      </section>
    </main>
  )
}
