import styles from './Placeholder.module.css'

/** Route stub until its milestone builds the real page. No buttons: nothing here can be a dead end. */
export function Placeholder({ title, lead, milestone }: { title: string; lead: string; milestone: string }) {
  return (
    <main className={styles.page}>
      <h1 className={styles.title}>{title}</h1>
      <p className={styles.lead}>{lead}</p>
      <p className={styles.note}>This screen is built in {milestone}.</p>
    </main>
  )
}
