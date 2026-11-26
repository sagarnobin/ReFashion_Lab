import type { ReactNode } from 'react'
import styles from './Chip.module.css'

type GroupProps<T extends string> = {
  label: string
  options: readonly T[]
  /** single select when `multiple` is false */
  value: T | T[]
  onChange: (next: T | T[]) => void
  multiple?: boolean
  labels?: Partial<Record<T, string>>
}

/** Toggle chips from the mockups (aria-pressed buttons in a labelled group). */
export function ChipGroup<T extends string>({ label, options, value, onChange, multiple = false, labels }: GroupProps<T>) {
  const selected = Array.isArray(value) ? value : [value]
  return (
    <div role="group" aria-label={label} className={styles.group}>
      {options.map((opt) => {
        const on = selected.includes(opt)
        return (
          <button
            key={opt}
            type="button"
            aria-pressed={on}
            className={`${styles.chip} ${on ? styles.on : ''}`}
            onClick={() => {
              if (!multiple) return onChange(opt)
              onChange(on ? selected.filter((v) => v !== opt) : [...selected, opt])
            }}
          >
            {labels?.[opt] ?? opt}
          </button>
        )
      })}
    </div>
  )
}

export function Tag({ children }: { children: ReactNode }) {
  return <span className={styles.tag}>{children}</span>
}
