import { Route, Routes } from 'react-router-dom'
import StatusPage from './pages/StatusPage.tsx'

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<StatusPage />} />
      <Route path="*" element={<StatusPage />} />
    </Routes>
  )
}
