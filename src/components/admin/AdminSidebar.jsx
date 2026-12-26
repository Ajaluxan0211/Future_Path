
import { useState } from 'react'
import { NavLink, useNavigate } from 'react-router-dom'
import {
  LayoutDashboard,
  FileCheck,
  Building2,
  Users,
  ShieldAlert,
  Globe,
  GitCompareArrows,
  FileText,
  BookOpen,
  GraduationCap,
  Award,
  HeartHandshake,
  Inbox,
  ClipboardList,
  LogOut,
} from 'lucide-react'
import useAuth from '../../auth/useAuth'

const NAV_ITEMS = [
  { label: 'Dashboard', path: '/admin', icon: LayoutDashboard, end: true },
  { label: 'Agency Verification', path: '/admin/agency-verification', icon: FileCheck },
  { label: 'Agencies', path: '/admin/agencies', icon: Building2 },
  { label: 'Agency Enquiries', path: '/admin/enquiries', icon: Inbox },
  { label: 'Users', path: '/admin/users', icon: Users },
  { label: 'Audit Logs', path: '/admin/audit-logs', icon: ClipboardList },
  { label: 'Scam Reports', path: '/admin/scam-reports', icon: ShieldAlert },

  // Country management
  { label: 'Countries', path: '/admin/countries', icon: Globe },
  { label: 'Country Comparison', path: '/admin/country-comparison', icon: GitCompareArrows },

  { label: 'Visas', path: '/admin/visas', icon: FileText },
  { label: 'Courses', path: '/admin/courses', icon: BookOpen },
  { label: 'Universities', path: '/admin/universities', icon: GraduationCap },
  { label: 'Scholarships', path: '/admin/scholarships', icon: Award },
  { label: 'Success Stories', path: '/admin/stories', icon: HeartHandshake },
]

function getInitials(name) {
  return (name || 'Administrator')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase()
}

export default function AdminSidebar({ onNavigate }) {
  const navigate = useNavigate()
  const { user, logout } = useAuth()
  const [loggingOut, setLoggingOut] = useState(false)
  const [logoutError, setLogoutError] = useState('')
  const displayName = user?.name?.trim() || 'Administrator'
  const displayEmail = user?.email || 'Email unavailable'

  async function handleLogout() {
    if (loggingOut) return

    setLoggingOut(true)
    setLogoutError('')

    try {
      const result = await logout()
      if (!result.success) throw new Error('Logout request failed.')

      try {
        localStorage.removeItem('user')
        localStorage.removeItem('token')
      } catch {
        // The server has cleared the HttpOnly session cookie.
      }

      navigate('/admin/login', { replace: true })
    } catch {
      setLogoutError('Unable to log out. Please try again.')
    } finally {
      setLoggingOut(false)
    }
  }

  return (
    <aside className="flex h-full min-h-0 w-[260px] shrink-0 flex-col overflow-hidden bg-[#004B38] text-white">

      {/* Header */}
      <div className="shrink-0 border-b border-white/10 bg-[#004B38] px-6 py-5">
        <h1 className="text-2xl font-bold tracking-tight">
          FuturePath
        </h1>
        <p className="mt-1 text-sm text-emerald-200">
          Admin Dashboard
        </p>
      </div>

      {/* Scrollable menu */}
      <nav
        aria-label="Admin navigation"
        className="
          admin-sidebar-scroll
          min-h-0 flex-1 overflow-x-hidden overflow-y-auto
          bg-[#004B38] px-2 py-3
          [scrollbar-width:thin]
          [scrollbar-color:rgba(255,255,255,0.35)_#004B38]
          [&::-webkit-scrollbar]:w-1.5
          [&::-webkit-scrollbar-track]:bg-[#004B38]
          [&::-webkit-scrollbar-thumb]:rounded-full
          [&::-webkit-scrollbar-thumb]:bg-white/30
          [&::-webkit-scrollbar-thumb:hover]:bg-white/50
        "
      >
        <div className="flex flex-col gap-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon

            return (
              <NavLink
                key={item.path}
                to={item.path}
                end={item.end}
                onClick={onNavigate}
                className={({ isActive }) =>
                  `flex min-h-[46px] w-full items-center gap-3 rounded-xl px-3 py-3 text-sm font-medium transition-colors duration-150 ${
                    isActive
                      ? 'bg-[#078566] text-white'
                      : 'text-white/95 hover:bg-white/10'
                  } focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-inset`
                }
              >
                <Icon
                  size={21}
                  strokeWidth={1.9}
                  className="shrink-0"
                />

                <span className="min-w-0 flex-1 leading-5">
                  {item.label}
                </span>

              </NavLink>
            )
          })}
        </div>
      </nav>

      {/* Fixed bottom section */}
      <div className="relative z-10 shrink-0 border-t border-white/10 bg-[#004B38] px-3 py-4">
        <div className="flex items-center gap-3 px-2">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[#078566] text-lg font-bold text-white" aria-hidden="true">
            {getInitials(displayName)}
          </div>

          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-white">
              {displayName}
            </p>
            <p className="truncate text-xs text-emerald-200" title={displayEmail}>
              {displayEmail}
            </p>
          </div>
        </div>

        {logoutError && (
          <p className="mt-3 px-2 text-xs text-rose-200" role="alert">
            {logoutError}
          </p>
        )}

        <button
          type="button"
          onClick={handleLogout}
          disabled={loggingOut}
          className="mt-3 flex min-h-11 w-full items-center gap-3 rounded-lg px-3 py-3 text-white transition-colors hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white disabled:cursor-wait disabled:opacity-70"
        >
          <LogOut size={21} strokeWidth={1.9} />
          <span className="text-sm font-medium">{loggingOut ? 'Logging out…' : 'Log out everywhere'}</span>
        </button>
      </div>
    </aside>
  )
}
