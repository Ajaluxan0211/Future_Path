import { Navigate, useLocation } from 'react-router-dom'
import useAuth from '../auth/useAuth'
import RouteLoading from '../components/RouteLoading'

export default function RequireStudent({ children }) {
  const { status, user, error, refreshSession } = useAuth()
  const location = useLocation()

  if (status === 'loading') return <RouteLoading />

  if (status === 'error') {
    return (
      <main className="flex min-h-[50vh] items-center justify-center px-4">
        <div className="max-w-md rounded-xl border border-red-200 bg-white p-6 text-center shadow-sm">
          <p className="text-sm text-red-800" role="alert">{error}</p>
          <button
            type="button"
            onClick={() => refreshSession()}
            className="mt-4 rounded-lg bg-emerald-800 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-900"
          >
            Retry
          </button>
        </div>
      </main>
    )
  }

  if (status === 'unauthenticated' || !user) {
    return <Navigate to="/login" replace state={{ from: location }} />
  }

  if (user.role !== 'USER') {
    const destination = user.role === 'ADMIN'
      ? '/admin'
      : user.role === 'AGENCY'
        ? '/agency/application-status'
        : '/'
    return <Navigate to={destination} replace />
  }

  return children
}
