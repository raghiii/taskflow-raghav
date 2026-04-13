import { Navigate, Outlet } from 'react-router-dom'

import { AppNavbar } from '@/components/app-navbar'
import { useAuth } from '@/lib/use-auth'

export function ProtectedLayout() {
  const { token } = useAuth()

  if (!token) {
    return <Navigate to="/login" replace />
  }

  return (
    <div className="min-h-svh bg-background">
      <AppNavbar />
      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
        <Outlet />
      </main>
    </div>
  )
}
