import { useEffect, useRef } from 'react'
import { Link, NavLink, useLocation } from 'react-router-dom'
import type { Role } from '../api/types'
import { useCart } from '../state/cart'
import { useSession } from '../state/session'
import { toast } from '../state/toasts'
import { LogoMark } from './Logo'
import styles from './AppBar.module.css'

type NavItem = { to: string; label: string; end?: boolean; also?: string[] }

const NAV: Record<Role, NavItem[]> = {
  member: [
    // The route pages (scan, guide, drop-off, post a challenge) belong to "Give a garment" (AppBar.dc.html: active="give").
    { to: '/', label: 'Give a garment', end: true, also: ['/scan/', '/guide/', '/drop-off/', '/challenge/new'] },
    { to: '/challenges', label: 'Challenges' },
    { to: '/market', label: 'Marketplace' },
  ],
  lab: [
    { to: '/lab', label: 'Overview', end: true },
    { to: '/lab/qc', label: 'Quality check' },
    { to: '/lab/challenges', label: 'Challenges' },
    { to: '/lab/market', label: 'Marketplace' },
  ],
}

export function initials(name: string): string {
  return name
    .replace(/\./g, '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join('')
}

function isActive(item: NavItem, path: string): boolean {
  const own = item.end ? path === item.to : path === item.to || path.startsWith(item.to + '/')
  return own || (item.also ?? []).some((p) => path.startsWith(p))
}

/** Shared app bar (AppBar.dc.html): member variant has an orange stripe, Lab a teal one + LAB CONSOLE. */
export function AppBar({ role }: { role: Role }) {
  const user = useSession((s) => s.user)
  const signOut = useSession((s) => s.signOut)
  const cartCount = useCart((s) => s.ids.length)
  const { pathname } = useLocation()
  const lab = role === 'lab'
  const name = user?.name ?? ''
  const navRef = useRef<HTMLElement>(null)

  // On phones the nav is one swipeable row: keep the current page's link in view.
  useEffect(() => {
    const nav = navRef.current
    const on = nav?.querySelector<HTMLElement>('[aria-current="page"]')
    if (!nav || !on || nav.scrollWidth <= nav.clientWidth) return
    nav.scrollLeft = on.offsetLeft - (nav.clientWidth - on.offsetWidth) / 2
  }, [pathname])

  return (
    <header className={`${styles.bar} ${lab ? styles.labStripe : styles.memberStripe}`}>
      <div className={styles.inner}>
        <Link to={lab ? '/lab' : '/'} className={styles.brand}>
          <LogoMark />
          <span className={styles.brandName}>ReFashion Lab</span>
        </Link>
        {lab && (
          <span className={styles.badge}>
            <span className={styles.badgeDot} aria-hidden="true" />
            LAB CONSOLE
          </span>
        )}
        <nav aria-label="Main" className={styles.nav} ref={navRef}>
          {NAV[role].map((item) => {
            const on = isActive(item, pathname)
            return (
              <Link
                key={item.to}
                to={item.to}
                className={on ? `${styles.link} ${styles.active}` : styles.link}
                aria-current={on ? 'page' : undefined}
              >
                <span className={styles.activeDot} aria-hidden="true" />
                {item.label}
              </Link>
            )
          })}
        </nav>
        <div className={styles.right}>
          {!lab && (
            <NavLink to="/checkout" className={({ isActive }) => `${styles.pill} ${isActive ? styles.pillOn : ''}`}>
              <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true">
                <path
                  d="M2 2.5h2l1.6 8.5h8.2L15.5 5H5"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <circle cx="7" cy="14.5" r="1.3" fill="currentColor" />
                <circle cx="13" cy="14.5" r="1.3" fill="currentColor" />
              </svg>
              Cart
              {cartCount > 0 && (
                <span className={styles.count}>
                  {cartCount}
                  <span className="sr-only"> {cartCount === 1 ? 'piece' : 'pieces'}</span>
                </span>
              )}
            </NavLink>
          )}
          <NavLink
            to={lab ? '/lab' : '/profile'}
            end
            className={({ isActive }) => `${styles.me} ${isActive && !lab ? styles.pillOn : ''}`}
            aria-label={lab ? `${name}, Lab console` : `${name}, My profile`}
          >
            <span className={`${styles.avatar} ${lab ? styles.avatarLab : ''}`} aria-hidden="true">
              {initials(name)}
            </span>
            <span aria-hidden="true" className={styles.meName}>
              {name}
            </span>
          </NavLink>
          <button
            type="button"
            className={styles.signOut}
            onClick={() => {
              signOut('user')
              toast.success('Signed out')
            }}
          >
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <path
                d="M6 2.5H3.5v11H6M10 5l3 3-3 3M13 8H6"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            Sign out
          </button>
        </div>
      </div>
    </header>
  )
}
