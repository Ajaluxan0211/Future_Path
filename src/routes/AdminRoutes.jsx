
import { useEffect, useState } from 'react'
import { Navigate, Routes, Route, useLocation } from 'react-router-dom'

import AdminLayout from '../layouts/AdminLayout'
import API_BASE_URL from '../config/api'
import Dashboard from '../pages/admin/DashBoard'
import AgencyVerification from '../pages/admin/AgencyVerification'
import Agencies from '../pages/admin/Agencies'
import AgencyEnquiries from '../pages/admin/AgencyEnquiries'
import Users from '../pages/admin/Users'
import ScamReports from '../pages/admin/ScamReports'
import Countries from '../pages/admin/Countries'
import CountryComparison from '../pages/admin/CountryComparison'
import Visas from '../pages/admin/Visas'
import Courses from '../pages/admin/Courses'
import Universities from '../pages/admin/Universities'
import Scholarships from '../pages/admin/Scholarships'
import SuccessStories from '../pages/admin/SuccessStories'
import AnalyticsReports from '../pages/admin/AnalyticsReports'
import Notifications from '../pages/admin/Notifications'
import AdminUsersRoles from '../pages/admin/AdminUsersRoles'
import AuditLogs from '../pages/admin/AuditLogs'
import Settings from '../pages/admin/Settings'

function RequireAdmin({ children }) {
  const location = useLocation()
  const [authStatus, setAuthStatus] = useState('checking')
  const [retryCount, setRetryCount] = useState(0)

  useEffect(() => {
    const controller = new AbortController()

    async function verifyAdminSession() {
      try {
        const response = await fetch(`${API_BASE_URL}/api/auth/me`, {
          method: 'GET',
          credentials: 'include',
          headers: { Accept: 'application/json' },
          signal: controller.signal,
        })
        const result = await response.json().catch(() => ({}))

        if (response.status === 401) {
          setAuthStatus('unauthenticated')
          return
        }

        if (response.status === 403) {
          setAuthStatus('forbidden')
          return
        }

        if (!response.ok) {
          throw new Error('Could not verify administrator access.')
        }

        if (!result.success || !result.user) {
          setAuthStatus('unauthenticated')
          return
        }

        setAuthStatus(result.user.role === 'ADMIN' ? 'authorized' : 'forbidden')
      } catch (error) {
        if (error.name !== 'AbortError') setAuthStatus('error')
      }
    }

    verifyAdminSession()
    return () => controller.abort()
  }, [retryCount])

  if (authStatus === 'checking') {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#F0F7F4] text-sm text-slate-600" role="status">
        Verifying administrator access…
      </main>
    )
  }

  if (authStatus === 'unauthenticated') {
    return <Navigate to="/login" replace state={{ from: location }} />
  }

  if (authStatus === 'forbidden') {
    return <Navigate to="/" replace />
  }

  if (authStatus === 'error') {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#F0F7F4] px-4">
        <div className="max-w-md rounded-xl border border-red-200 bg-white p-6 text-center shadow-sm">
          <p className="text-sm text-red-800" role="alert">
            Could not verify administrator access. Check your connection and try again.
          </p>
          <button
            type="button"
            onClick={() => {
              setAuthStatus('checking')
              setRetryCount((count) => count + 1)
            }}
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

      </Route>
    </Routes>
  )
}
