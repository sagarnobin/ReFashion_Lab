import { Navigate, Outlet, Route, Routes } from 'react-router-dom'
import type { Role } from '../api/types'
import { AppBar } from '../components/AppBar'
import { Placeholder } from '../pages/Placeholder'
import { SignIn } from '../pages/SignIn'
import { homeFor, useSession } from '../state/session'
import { PublicOnly, RequireRole } from './guards'

function Layout({ role }: { role: Role }) {
  return (
    <RequireRole role={role}>
      <AppBar role={role} />
      <Outlet />
    </RequireRole>
  )
}

function Fallback() {
  const user = useSession((s) => s.user)
  return <Navigate to={user ? homeFor(user.role) : '/signin'} replace />
}

const M4 = 'M4 (member screens)'
const M5 = 'M5 (Lab console)'

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/signin" element={<PublicOnly><SignIn mode="signin" /></PublicOnly>} />
      <Route path="/signup" element={<PublicOnly><SignIn mode="signup" /></PublicOnly>} />

      <Route element={<Layout role="member" />}>
        <Route index element={<Placeholder title="Got clothes you don't wear any more?" lead="Give a garment and choose who remakes it: you, the Lab, or a maker in the community." milestone={M4} />} />
        <Route path="challenges" element={<Placeholder title="Challenges" lead="Garments waiting for a maker. Claim one, make it within 14 days, and earn 70% when it sells." milestone={M4} />} />
        <Route path="market" element={<Placeholder title="Marketplace" lead="Pieces made from donated garments, checked by the Lab." milestone={M4} />} />
        <Route path="checkout" element={<Placeholder title="Your cart" lead="Review your pieces and pay (simulated, no payment gateway)." milestone={M4} />} />
        <Route path="profile" element={<Placeholder title="My profile" lead="Your garments, their status, and what you have earned." milestone={M4} />} />
        <Route path="drop-off/:code" element={<Placeholder title="Bring your garment to the station" lead="Show your drop-off code at the desk." milestone={M4} />} />
        <Route path="challenge/new" element={<Placeholder title="Post your garment for a maker" lead="Describe the challenge; a maker claims it from the board." milestone={M4} />} />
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
