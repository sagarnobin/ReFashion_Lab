import { useEffect } from 'react'
import { Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom'
import type { Role } from '../api/types'
import { AppBar } from '../components/AppBar'
import { Challenges } from '../pages/member/Challenges'
import { Checkout } from '../pages/member/Checkout'
import { DropOff } from '../pages/member/DropOff'
import { Home } from '../pages/member/Home'
import { Market } from '../pages/member/Market'
import { PostChallenge } from '../pages/member/PostChallenge'
import { Profile } from '../pages/member/Profile'
import { Placeholder } from '../pages/Placeholder'
import { SignIn } from '../pages/SignIn'
import { homeFor, useSession } from '../state/session'
import { PublicOnly, RequireRole } from './guards'

/** A new page starts at the top (the router keeps the old scroll position otherwise). */
function ScrollToTop() {
  const { pathname } = useLocation()
  useEffect(() => {
    window.scrollTo?.(0, 0)
  }, [pathname])
  return null
}

function Layout({ role }: { role: Role }) {
  return (
    <RequireRole role={role}>
      <ScrollToTop />
      <AppBar role={role} />
      <Outlet />
    </RequireRole>
  )
}

function Fallback() {
  const user = useSession((s) => s.user)
  return <Navigate to={user ? homeFor(user.role) : '/signin'} replace />
}

const M5 = 'M5 (Lab console)'

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/signin" element={<PublicOnly><SignIn mode="signin" /></PublicOnly>} />
      <Route path="/signup" element={<PublicOnly><SignIn mode="signup" /></PublicOnly>} />

      <Route element={<Layout role="member" />}>
        <Route index element={<Home />} />
        <Route path="challenges" element={<Challenges />} />
        <Route path="market" element={<Market />} />
        <Route path="checkout" element={<Checkout />} />
        <Route path="profile" element={<Profile />} />
        <Route path="drop-off/:code" element={<DropOff />} />
        <Route path="challenge/new" element={<PostChallenge />} />
      </Route>

      <Route path="lab" element={<Layout role="lab" />}>
        <Route index element={<Placeholder title="Overview" lead="Sales, the pipeline and garments waiting at the desk." milestone={M5} />} />
        <Route path="qc" element={<Placeholder title="Quality check" lead="Approve, return with feedback, or move a piece to the Lab bench." milestone={M5} />} />
        <Route path="challenges" element={<Placeholder title="Challenges" lead="Take challenges into the Lab, withdraw, extend, or post a new one." milestone={M5} />} />
        <Route path="market" element={<Placeholder title="Marketplace" lead="Hide, show or remove listings, and add Lab-made products." milestone={M5} />} />
      </Route>

      <Route path="*" element={<Fallback />} />
    </Routes>
  )
}
