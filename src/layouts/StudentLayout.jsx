import { useEffect, useRef, useState } from 'react'
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom'
import {
  Award,
  BookOpen,
  ChevronDown,
  Globe2,
  GraduationCap,
  LogOut,
  MessageSquareText,
  Plane,
  ShieldCheck,
  Users,
  UserRound,
} from 'lucide-react'
import futurePathLogo from '../assets/futurepath-logo.png'
import useAuth from '../auth/useAuth'

const STUDENT_NAVIGATION = [
  { label: 'Profile', to: '/student/profile', icon: UserRound, end: true },
  { label: 'My Enquiries', to: '/student/enquiries', icon: MessageSquareText, end: true },
  { label: 'Countries', to: '/countries', icon: Globe2 },
  { label: 'Universities', to: '/universities', icon: GraduationCap },
  { label: 'Courses', to: '/courses', icon: BookOpen },
  { label: 'Scholarships', to: '/scholarships', icon: Award },
  { label: 'Visas', to: '/visas', icon: Plane },
  { label: 'Agencies', to: '/agencies', icon: Users },
  { label: 'Eligibility', to: '/eligibility', icon: ShieldCheck },
]

export default function StudentLayout() {
  const navigate = useNavigate()
  const { user, logout } = useAuth()
  const [accountMenuOpen, setAccountMenuOpen] = useState(false)
  const [loggingOut, setLoggingOut] = useState(false)
  const [logoutError, setLogoutError] = useState('')
  const accountMenuRef = useRef(null)
  const accountTriggerRef = useRef(null)

  useEffect(() => {
    if (!accountMenuOpen) return undefined

    function handleOutsideClick(event) {
      if (!accountMenuRef.current?.contains(event.target)) setAccountMenuOpen(false)
    }

    function handleKeyDown(event) {
      if (event.key !== 'Escape') return
      setAccountMenuOpen(false)
      accountTriggerRef.current?.focus()
    }

    document.addEventListener('mousedown', handleOutsideClick)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [accountMenuOpen])

  async function handleLogout() {
    if (loggingOut) return
    setLoggingOut(true)
    setLogoutError('')

    const result = await logout()
    if (result.success) {
      navigate('/', { replace: true })
      return
    }

    setLogoutError(result.error || 'Unable to log out. Please try again.')
    setLoggingOut(false)
  }

  const linkClass = ({ isActive }) =>
    `flex min-h-11 shrink-0 items-center gap-2 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800 ${
      isActive
        ? 'bg-emerald-50 text-[#075C36]'
        : 'text-slate-600 hover:bg-slate-50 hover:text-[#075C36]'
    }`

  return (
    <div className="min-h-screen bg-[#F0F7F4]">
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white">
        <div className="mx-auto flex min-h-[72px] max-w-[1600px] items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <Link to="/" aria-label="FuturePath home" className="shrink-0">
            <img src={futurePathLogo} alt="FuturePath" className="h-10 w-auto max-w-[190px] object-contain" />
          </Link>

          <div className="flex min-w-0 items-center gap-2 sm:gap-4">
            <Link
              to="/"
              className="hidden whitespace-nowrap rounded-lg px-3 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50 hover:text-[#075C36] sm:inline-flex"
            >
              Public website
            </Link>
            <div className="relative" ref={accountMenuRef}>
              <button
                ref={accountTriggerRef}
                type="button"
                onClick={() => setAccountMenuOpen((open) => !open)}
                aria-expanded={accountMenuOpen}
                aria-controls="student-account-menu"
                className="flex min-h-11 max-w-[190px] items-center gap-2 rounded-lg px-2 py-2 text-left text-sm font-semibold text-slate-700 hover:bg-emerald-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800 sm:max-w-[260px] sm:px-3"
              >
                <span className="min-w-0 truncate">{user?.name || 'Student account'}</span>
                <ChevronDown size={16} className={`shrink-0 transition-transform ${accountMenuOpen ? 'rotate-180' : ''}`} />
              </button>
              <nav id="student-account-menu" hidden={!accountMenuOpen} aria-label="Student account" className="absolute right-0 top-full z-40 mt-2 w-64 max-w-[calc(100vw-2rem)] rounded-xl border border-slate-100 bg-white p-3 shadow-lg">
                  <p className="break-words px-2 py-1 text-sm font-semibold text-slate-800">
                    {user?.name || 'Student account'}
                  </p>
                  {user?.email && <p className="break-all px-2 pb-2 text-xs text-slate-500">{user.email}</p>}
                  <Link
                    to="/student/profile"
                    onClick={() => setAccountMenuOpen(false)}
                    className="block min-h-11 rounded-lg px-2 py-2 text-sm font-medium text-[#075C36] hover:bg-emerald-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-emerald-800"
                  >
                    Profile
                  </Link>
                  <Link
                    to="/"
                    onClick={() => setAccountMenuOpen(false)}
                    className="block min-h-11 rounded-lg px-2 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-emerald-800 sm:hidden"
                  >
                    Public website
                  </Link>
                  <button
                    type="button"
                    onClick={handleLogout}
                    disabled={loggingOut}
                    aria-label={loggingOut ? 'Logging out on all devices' : 'Log out everywhere'}
                    className="flex min-h-11 w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-sm font-medium text-slate-600 hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-emerald-800 disabled:cursor-wait disabled:opacity-60"
                  >
                    <LogOut size={16} />
                    {loggingOut ? 'Logging out…' : 'Log out everywhere'}
                  </button>
              </nav>
            </div>
          </div>
        </div>
      </header>

      <div className="mx-auto flex w-full max-w-[1600px] gap-6 px-4 py-5 sm:px-6 lg:gap-8 lg:px-8 lg:py-8">
        <aside className="hidden w-60 shrink-0 self-start rounded-2xl border border-slate-200 bg-white p-3 shadow-sm lg:block">
          <p className="px-3 pb-3 pt-2 text-xs font-bold uppercase tracking-wide text-slate-400">Student space</p>
          <nav aria-label="Student dashboard navigation" className="space-y-1">
            {STUDENT_NAVIGATION.map(({ label, to, icon: Icon, end }) => (
              <NavLink key={label} to={to} end={end} className={linkClass}>
                <Icon size={17} className="shrink-0" />
                <span>{label}</span>
              </NavLink>
            ))}
          </nav>
          {logoutError && <p className="mt-3 px-3 text-xs text-red-700" role="alert">{logoutError}</p>}
        </aside>

        <div className="min-w-0 flex-1">
          <nav aria-label="Student dashboard navigation" className="-mx-1 mb-5 flex gap-1 overflow-x-auto px-1 pb-2 lg:hidden">
            {STUDENT_NAVIGATION.map(({ label, to, icon: Icon, end }) => (
              <NavLink key={label} to={to} end={end} className={linkClass}>
                <Icon size={16} className="shrink-0" />
                <span>{label}</span>
              </NavLink>
            ))}
          </nav>

          {logoutError && <p className="mb-4 rounded-lg border border-red-200 bg-white px-4 py-3 text-sm text-red-700 lg:hidden" role="alert">{logoutError}</p>}
          <Outlet />
        </div>
      </div>
    </div>
  )
}
