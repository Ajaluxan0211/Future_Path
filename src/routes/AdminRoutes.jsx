
import { Routes, Route } from 'react-router-dom'

import AdminLayout from '../layouts/AdminLayout'
import Dashboard from '../pages/admin/DashBoard'
import AgencyVerification from '../pages/admin/AgencyVerification'
import Agencies from '../pages/admin/Agencies'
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

export default function AdminRoutes() {
  return (
    <Routes>
      <Route element={<AdminLayout />}>

        {/* Dashboard */}
        <Route index element={<Dashboard />} />

        {/* Agency management */}
        <Route
          path="agency-verification"
          element={<AgencyVerification />}
        />
        <Route path="agencies" element={<Agencies />} />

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
