import { useEffect, useState } from 'react'
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom'
import { ClipboardCheck, Compass, ExternalLink, Inbox, LogOut, UserRound } from 'lucide-react'
import futurePathLogo from '../assets/futurepath-logo.png'
import useAuth from '../auth/useAuth'
import API_BASE_URL from '../config/api'

const AGENCY_NAVIGATION = [
  { label: 'Dashboard', to: '/agency/dashboard', icon: Compass, end: true },
  { label: 'Application status', to: '/agency/application-status', icon: ClipboardCheck, end: true },
  { label: 'Profile', to: '/agency/profile', icon: UserRound, end: true },
  { label: 'My enquiries', to: '/agency/enquiries', icon: Inbox, end: true },
]

export default function AgencyLayout() {
  const navigate = useNavigate()
  const { user, logout } = useAuth()
  const [loggingOut, setLoggingOut] = useState(false)
  const [logoutError, setLogoutError] = useState('')
  const [agencyAccess, setAgencyAccess] = useState({ userId: null, verificationStatus: null })

  useEffect(() => {
    if (!user?.id || user.role !== 'AGENCY') return undefined

    const controller = new AbortController()
    fetch(`${API_BASE_URL}/api/agency/mine`, {
      method: 'GET',
      credentials: 'include',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    })
      .then(async (response) => {
        const result = await response.json().catch(() => ({}))
        const verificationStatus = result.agency?.verificationStatus
        if (
          response.ok &&
          result.success === true &&
          ['PENDING', 'APPROVED', 'REJECTED'].includes(verificationStatus)
        ) {
          setAgencyAccess({ userId: user.id, verificationStatus })
        }
      })
      .catch(() => {})

    return () => controller.abort()
  }, [user?.id, user?.role])

  async function handleLogout() {
    if (loggingOut) return
    setLoggingOut(true)
    setLogoutError('')

    try {
      const result = await logout()
      if (!result.success) {
        setLogoutError(result.error || 'Unable to log out. Please try again.')
        setLoggingOut(false)
        return
      }
      navigate('/login', { replace: true })
    } catch {
      setLogoutError('Unable to log out. Please try again.')
      setLoggingOut(false)
    }
  }

  const linkClass = ({ isActive }) =>
    `flex shrink-0 items-center gap-2 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
      isActive
        ? 'bg-emerald-50 text-[#075C36]'
        : 'text-slate-600 hover:bg-slate-50 hover:text-[#075C36]'
    } focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800`

  const agencyVerificationStatus = agencyAccess.userId === user?.id
    ? agencyAccess.verificationStatus
    : null
  const visibleNavigation = AGENCY_NAVIGATION.filter(({ label }) =>
    label !== 'My enquiries' || agencyVerificationStatus === 'APPROVED'
  )

  return (
    <div className="min-h-screen bg-[#F0F7F4]">
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white">
        <div className="mx-auto flex min-h-[72px] max-w-[1600px] items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
          <Link to="/agency/dashboard" aria-label="FuturePath agency dashboard" className="shrink-0">
            <img src={futurePathLogo} alt="FuturePath" className="h-10 w-auto max-w-[190px] object-contain" />
          </Link>

          <div className="flex min-w-0 items-center gap-2 sm:gap-4">
            <Link
              to="/"
              className="hidden shrink-0 items-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50 hover:text-[#075C36] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800 sm:inline-flex"
            >
              <ExternalLink size={16} />
              Public website
            </Link>
            <span className="max-w-[130px] truncate text-sm font-semibold text-slate-700 sm:max-w-[220px]" title={user?.name || 'Agency account'}>
              {user?.name || 'Agency account'}
            </span>
            <button
              type="button"
              onClick={handleLogout}
              aria-label={loggingOut ? 'Logging out' : 'Log out'}
              disabled={loggingOut}
              className="flex min-h-11 shrink-0 items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800 disabled:cursor-wait disabled:opacity-60"
            >
              <LogOut size={16} />
              <span className="hidden sm:inline">{loggingOut ? 'Logging out…' : 'Log out'}</span>
            </button>
          </div>
        </div>
      </header>

      <div className="mx-auto w-full max-w-[1600px] px-4 py-5 sm:px-6 lg:flex lg:gap-8 lg:px-8 lg:py-8">
        <aside className="hidden w-64 shrink-0 self-start rounded-2xl border border-slate-200 bg-white p-3 shadow-sm lg:block">
          <p className="px-3 pb-3 pt-2 text-xs font-bold uppercase tracking-wide text-slate-400">Agency space</p>
          <nav aria-label="Agency dashboard navigation" className="space-y-1">
            {visibleNavigation.map(({ label, to, icon: Icon, end }) => (
              <NavLink key={label} to={to} end={end} className={linkClass}>
                <Icon size={17} className="shrink-0" />
                <span>{label}</span>
              </NavLink>
            ))}
            <Link to="/" className={linkClass({ isActive: false })}>
              <ExternalLink size={17} className="shrink-0" />
              <span>Public website</span>
            </Link>
          </nav>
        </aside>

        <div className="min-w-0 flex-1">
          <nav aria-label="Agency dashboard navigation" className="-mx-1 mb-5 flex gap-1 overflow-x-auto px-1 pb-2 lg:hidden">
            {visibleNavigation.map(({ label, to, icon: Icon, end }) => (
              <NavLink key={label} to={to} end={end} className={linkClass}>
                <Icon size={16} className="shrink-0" />
                <span>{label}</span>
              </NavLink>
            ))}
            <Link to="/" className={linkClass({ isActive: false })}>
              <ExternalLink size={16} className="shrink-0" />
              <span>Public website</span>
            </Link>
          </nav>

          {logoutError && (
            <p className="mb-4 rounded-lg border border-red-200 bg-white px-4 py-3 text-sm text-red-700" role="alert">
              {logoutError}
            </p>
          )}

          <Outlet />
        </div>
      </div>
    </div>
  )
}
