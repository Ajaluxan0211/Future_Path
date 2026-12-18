
import { lazy, Suspense } from 'react'
import { Navigate, Routes, Route, useLocation } from 'react-router-dom'

import AdminLayout from '../layouts/AdminLayout'
import RouteLoading from '../components/RouteLoading'
import useAuth from '../auth/useAuth'

const Dashboard = lazy(() => import('../pages/Admin/DashBoard'))
const AgencyVerification = lazy(() => import('../pages/Admin/AgencyVerification'))
const Agencies = lazy(() => import('../pages/Admin/Agencies'))
const AgencyEnquiries = lazy(() => import('../pages/Admin/AgencyEnquiries'))
const Users = lazy(() => import('../pages/Admin/Users'))
const ScamReports = lazy(() => import('../pages/Admin/ScamReports'))
const Countries = lazy(() => import('../pages/Admin/Countries'))
const CountryComparison = lazy(() => import('../pages/Admin/CountryComparison'))
const Visas = lazy(() => import('../pages/Admin/Visas'))
const Courses = lazy(() => import('../pages/Admin/Courses'))
const Universities = lazy(() => import('../pages/Admin/Universities'))
const Scholarships = lazy(() => import('../pages/Admin/Scholarships'))
const SuccessStories = lazy(() => import('../pages/Admin/SuccessStories'))
const AnalyticsReports = lazy(() => import('../pages/Admin/AnalyticsReports'))
const Notifications = lazy(() => import('../pages/Admin/Notifications'))
const AdminUsersRoles = lazy(() => import('../pages/Admin/AdminUsersRoles'))
const AuditLogs = lazy(() => import('../pages/Admin/AuditLogs'))
const Settings = lazy(() => import('../pages/Admin/Settings'))
const NotFound = lazy(() => import('../pages/NotFound'))

function RequireAdmin({ children }) {
  const location = useLocation()
  const { status, user, error, refreshSession } = useAuth()

  if (status === 'loading') {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#F0F7F4] text-sm text-slate-600" role="status">
        Verifying administrator access…
      </main>
    )
  }

  if (status === 'unauthenticated') {
    return <Navigate to="/login" replace state={{ from: location }} />
  }

  if (status === 'authenticated' && user?.role !== 'ADMIN') {
    return <Navigate to="/" replace />
  }

  if (status === 'error') {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#F0F7F4] px-4">
        <div className="max-w-md rounded-xl border border-red-200 bg-white p-6 text-center shadow-sm">
          <p className="text-sm text-red-800" role="alert">
            {error || 'Could not verify administrator access. Check your connection and try again.'}
          </p>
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

  return children
}

export default function AdminRoutes() {
  return (
    <Suspense fallback={<RouteLoading />}>
      <Routes>
      <Route element={<RequireAdmin><AdminLayout /></RequireAdmin>}>

        {/* Dashboard */}
        <Route index element={<Dashboard />} />

        {/* Agency management */}
        <Route
          path="agency-verification"
          element={<AgencyVerification />}
        />
        <Route path="agencies" element={<Agencies />} />
        <Route path="enquiries" element={<AgencyEnquiries />} />
        <Route
          path="agency-enquiries"
          element={<Navigate to="/admin/enquiries" replace />}
        />

        {/* User management */}
        <Route path="users" element={<Users />} />

        {/* Scam reports */}
        <Route path="scam-reports" element={<ScamReports />} />

        {/* Country management */}
        <Route path="countries" element={<Countries />} />
        <Route
          path="country-comparison"
          element={<CountryComparison />}
        />

        {/* Other management pages */}
        <Route path="visas" element={<Visas />} />
        <Route path="courses" element={<Courses />} />
        <Route path="universities" element={<Universities />} />
        <Route path="scholarships" element={<Scholarships />} />
        <Route path="stories" element={<SuccessStories />} />

        {/* Reports and settings */}
        <Route path="analytics" element={<AnalyticsReports />} />
        <Route path="notifications" element={<Notifications />} />
        <Route path="admin-users" element={<AdminUsersRoles />} />
        <Route path="audit-logs" element={<AuditLogs />} />
        <Route path="settings" element={<Settings />} />

        <Route path="*" element={<NotFound />} />

      </Route>
      </Routes>
    </Suspense>
  )
}
