import { useState, useRef, useEffect } from 'react'
import { Link, NavLink } from 'react-router-dom'
import {
  ChevronDown,
  Globe,
  BookOpen,
  GraduationCap,
  Building2,
  Award,
  BarChart3,
  LogOut,
  Menu,
  X,
} from 'lucide-react'

import futurePathLogo from '../assets/futurepath-logo.png'
import useAuth from '../auth/useAuth'
import API_BASE_URL from '../config/api'

const EXPLORE_ITEMS = [
  {
    label: 'Countries',
    desc: 'Explore 40+ destinations',
    icon: Globe,
    color: 'bg-green-50 text-green-700',
    to: '/countries',
  },
  {
    label: 'Visas',
    desc: 'Requirements and fees',
    icon: BookOpen,
    color: 'bg-blue-50 text-blue-700',
    to: '/visas',
  },
  {
    label: 'Courses',
    desc: 'Degrees and programs',
    icon: GraduationCap,
    color: 'bg-purple-50 text-purple-700',
    to: '/courses',
  },
  {
    label: 'Universities',
    desc: 'Search universities',
    icon: Building2,
    color: 'bg-amber-50 text-amber-700',
    to: '/universities',
  },
  {
    label: 'Scholarships',
    desc: 'Find funding opportunities',
    icon: Award,
    color: 'bg-teal-50 text-teal-700',
    to: '/scholarships',
  },
  {
    label: 'Country Comparison',
    desc: 'Compare destinations',
    icon: BarChart3,
    color: 'bg-gray-100 text-gray-700',
    to: '/compare',
  },
]

export default function Navbar() {
  const [exploreOpen, setExploreOpen] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)
  const [scrolled, setScrolled] = useState(false)
  const [accountOpen, setAccountOpen] = useState(false)
  const [loggingOut, setLoggingOut] = useState(false)
  const [logoutError, setLogoutError] = useState('')
  const [agencyAccount, setAgencyAccount] = useState({ userId: null, name: '', verificationStatus: null })
  const { status, user, logout, refreshSession } = useAuth()

  const dropRef = useRef(null)

  const closeMenus = () => {
    setExploreOpen(false)
    setMobileOpen(false)
    setAccountOpen(false)
  }

  async function handleLogout() {
    if (loggingOut) return
    setLoggingOut(true)
    setLogoutError('')
    const result = await logout()
    if (result.success) {
      closeMenus()
    } else {
      setLogoutError(result.error || 'Unable to log out. Please try again.')
    }
    setLoggingOut(false)
  }

  const isStudent = status === 'authenticated' && user?.role === 'USER'
  const isAgency = status === 'authenticated' && user?.role === 'AGENCY'

  useEffect(() => {
    if (!isAgency) return undefined

    const controller = new AbortController()
    fetch(`${API_BASE_URL}/api/agency/mine`, {
      method: 'GET',
      credentials: 'include',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    })
      .then(async (response) => {
        const result = await response.json().catch(() => ({}))
        if (response.ok && result.success === true && typeof result.agency?.name === 'string') {
          setAgencyAccount({
            userId: user.id,
            name: result.agency.name,
            verificationStatus: result.agency.verificationStatus,
          })
        }
      })
      .catch(() => {})

    return () => controller.abort()
  }, [isAgency, user?.id])

  const agencyAccountName = agencyAccount.userId === user?.id ? agencyAccount.name : ''
  const agencyIsApproved = agencyAccount.userId === user?.id && agencyAccount.verificationStatus === 'APPROVED'

  useEffect(() => {
    const handleScroll = () => setScrolled(window.scrollY > 8)

    window.addEventListener('scroll', handleScroll, { passive: true })
    return () => window.removeEventListener('scroll', handleScroll)
  }, [])

  useEffect(() => {
    const handleOutsideClick = (event) => {
      if (dropRef.current && !dropRef.current.contains(event.target)) {
        setExploreOpen(false)
      }
    }

    document.addEventListener('mousedown', handleOutsideClick)
    return () => document.removeEventListener('mousedown', handleOutsideClick)
  }, [])

  const navLinkClass = ({ isActive }) =>
    `whitespace-nowrap text-[15px] font-medium transition-colors duration-200 ${
      isActive
        ? 'text-[#0B603A]'
        : 'text-slate-600 hover:text-[#0B603A]'
    }`

  return (
    <nav
      className={`sticky top-0 z-50 w-full border-b border-gray-200 bg-white transition-shadow duration-200 ${
        scrolled ? 'shadow-sm' : ''
      }`}
    >
      <div className="mx-auto grid h-[76px] w-full max-w-[1600px] grid-cols-[1fr_auto_1fr] items-center px-6 sm:px-8 lg:px-10">

        {/* Left: FuturePath logo */}
        <Link
          to="/"
          onClick={closeMenus}
          className="flex w-fit shrink-0 items-center justify-self-start"
          aria-label="FuturePath home"
        >
          <img
            src={futurePathLogo}
            alt="FuturePath"
            className="block h-12 w-auto max-w-[230px] object-contain"
          />
        </Link>

        {/* Center: Main navigation */}
        <div className="hidden items-center justify-self-center gap-7 lg:flex xl:gap-9">
          <NavLink
            to="/"
            end
            className={({ isActive }) =>
              `border-b-2 pb-1 ${navLinkClass({ isActive })} ${
                isActive ? 'border-[#0B603A]' : 'border-transparent'
              }`
            }
          >
            Home
          </NavLink>

          {/* Explore dropdown */}
          <div className="relative" ref={dropRef}>
            <button
              type="button"
              onClick={() => setExploreOpen((open) => !open)}
              aria-expanded={exploreOpen}
              className="flex items-center gap-1 whitespace-nowrap text-[15px] font-medium text-slate-600 transition-colors hover:text-[#0B603A]"
            >
              Explore
              <ChevronDown
                size={15}
                className={`transition-transform duration-200 ${
                  exploreOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            {exploreOpen && (
              <div className="absolute left-0 top-full z-50 mt-4 w-[460px] rounded-2xl border border-gray-100 bg-white p-4 shadow-xl">
                <div className="grid grid-cols-2 gap-1">
                  {EXPLORE_ITEMS.map((item) => {
                    const Icon = item.icon

                    return (
                      <Link
                        key={item.label}
                        to={item.to}
                        onClick={closeMenus}
                        className="group flex items-start gap-3 rounded-xl p-3 transition-colors hover:bg-gray-50"
                      >
                        <div
                          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${item.color}`}
                        >
                          <Icon size={17} />
                        </div>

                        <div>
                          <div className="text-sm font-semibold text-gray-900 transition-colors group-hover:text-[#0B603A]">
                            {item.label}
                          </div>
                          <div className="mt-0.5 text-xs text-gray-400">
                            {item.desc}
                          </div>
                        </div>
                      </Link>
                    )
                  })}
                </div>
              </div>
            )}
          </div>

          <NavLink to="/agencies" className={navLinkClass}>
            Agencies
          </NavLink>

          <NavLink to="/stories" className={navLinkClass}>
            Stories
          </NavLink>

          <NavLink
            to="/report"
            className={({ isActive }) =>
              `whitespace-nowrap text-[15px] font-medium transition-colors ${
                isActive
                  ? 'text-red-700'
                  : 'text-red-500 hover:text-red-600'
              }`
            }
          >
            Report Scam
          </NavLink>
        </div>

        {/* Right: session-aware account actions */}
        <div className="hidden shrink-0 items-center justify-self-end gap-5 lg:flex">
          {status === 'loading' ? (
            <span className="text-xs text-slate-400" role="status">Checking session…</span>
          ) : status === 'error' ? (
            <button
              type="button"
              onClick={() => refreshSession()}
              className="text-sm font-medium text-red-700 hover:underline"
            >
              Retry session check
            </button>
          ) : isStudent || isAgency ? (
            <div className="relative">
              <button
                type="button"
                onClick={() => setAccountOpen((open) => !open)}
                aria-expanded={accountOpen}
                className="flex max-w-48 items-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-emerald-50 hover:text-[#0B603A] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800"
              >
                <span className="max-w-36 truncate">{isAgency ? agencyAccountName || user.name || 'Agency account' : user.name || 'My account'}</span>
                <ChevronDown size={15} className={accountOpen ? 'rotate-180' : ''} />
              </button>
              {accountOpen && (
                <div className="absolute right-0 top-full z-50 mt-2 w-56 rounded-xl border border-gray-100 bg-white p-3 shadow-xl">
                  <p className="break-words px-2 py-2 text-sm font-semibold text-slate-800">
                    {isAgency ? agencyAccountName || user.name || 'Agency account' : user.name || 'Student account'}
                  </p>
                  {isAgency ? (
                    <>
                      <Link
                        to="/agency/dashboard"
                        onClick={closeMenus}
                        className="block rounded-lg px-2 py-2 text-sm font-medium text-[#075C36] hover:bg-emerald-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-emerald-800"
                      >
                        Agency dashboard
                      </Link>
                      <Link
                        to="/agency/profile"
                        onClick={closeMenus}
                        className="block rounded-lg px-2 py-2 text-sm font-medium text-slate-600 hover:bg-gray-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-emerald-800"
                      >
                        Business profile
                      </Link>
                      {agencyIsApproved && (
                        <Link
                          to="/agency/enquiries"
                          onClick={closeMenus}
                          className="block rounded-lg px-2 py-2 text-sm font-medium text-slate-600 hover:bg-gray-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-emerald-800"
                        >
                          My enquiries
                        </Link>
                      )}
                      <Link
                        to="/agency/application-status"
                        onClick={closeMenus}
                        className="block rounded-lg px-2 py-2 text-sm font-medium text-slate-600 hover:bg-gray-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-emerald-800"
                      >
                        Application status
                      </Link>
                    </>
                  ) : (
                    <>
                      <Link
                        to="/student/profile"
                        onClick={closeMenus}
                        className="block rounded-lg px-2 py-2 text-sm font-medium text-slate-600 hover:bg-gray-50"
                      >
                        Profile
                      </Link>
                      <Link
                        to="/student/dashboard"
                        onClick={closeMenus}
                        className="block rounded-lg px-2 py-2 text-sm font-medium text-[#075C36] hover:bg-emerald-50"
                      >
                        Student dashboard
                      </Link>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={handleLogout}
                    disabled={loggingOut}
                    className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-sm font-medium text-slate-600 hover:bg-gray-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-emerald-800 disabled:opacity-60"
                  >
                    <LogOut size={16} />
                    {loggingOut ? 'Logging out…' : 'Log out'}
                  </button>
                </div>
              )}
            </div>
          ) : (
            <>
              <Link
                to="/login"
                className="whitespace-nowrap text-[15px] font-medium text-slate-700 transition-colors hover:text-[#0B603A]"
              >
                Login
              </Link>

              <Link
                to="/register"
                className="whitespace-nowrap rounded-lg bg-[#0B603A] px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#084B2D]"
              >
                Sign Up
              </Link>
            </>
          )}
          {logoutError && <span className="text-xs text-red-700" role="alert">{logoutError}</span>}
        </div>

        {/* Mobile menu button */}
        <button
          type="button"
          onClick={() => setMobileOpen((open) => !open)}
          className="col-start-3 flex h-10 w-10 items-center justify-self-end rounded-lg text-slate-700 hover:bg-gray-100 lg:hidden"
          aria-label={mobileOpen ? 'Close menu' : 'Open menu'}
          aria-expanded={mobileOpen}
        >
          {mobileOpen ? <X size={23} /> : <Menu size={23} />}
        </button>
      </div>

      {/* Mobile navigation */}
      {mobileOpen && (
        <div className="border-t border-gray-100 bg-white px-5 py-4 shadow-lg lg:hidden">
          <div className="flex flex-col gap-1">
            <NavLink
              to="/"
              end
              onClick={closeMenus}
              className={({ isActive }) =>
                `rounded-lg px-3 py-2.5 text-sm font-medium ${
                  isActive
                    ? 'bg-green-50 text-[#0B603A]'
                    : 'text-slate-600 hover:bg-gray-50'
                }`
              }
            >
              Home
            </NavLink>

            <button
              type="button"
              onClick={() => setExploreOpen((open) => !open)}
              className="flex items-center justify-between rounded-lg px-3 py-2.5 text-left text-sm font-medium text-slate-600 hover:bg-gray-50"
            >
              Explore
              <ChevronDown
                size={16}
                className={`transition-transform ${
                  exploreOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            {exploreOpen && (
              <div className="ml-3 flex flex-col border-l-2 border-green-100 pl-3">
                {EXPLORE_ITEMS.map((item) => (
                  <Link
                    key={item.label}
                    to={item.to}
                    onClick={closeMenus}
                    className="rounded-lg px-3 py-2 text-sm text-slate-600 hover:bg-green-50 hover:text-[#0B603A]"
                  >
                    {item.label}
                  </Link>
                ))}
              </div>
            )}

            <NavLink
              to="/agencies"
              onClick={closeMenus}
              className={({ isActive }) =>
                `rounded-lg px-3 py-2.5 text-sm font-medium ${
                  isActive
                    ? 'bg-green-50 text-[#0B603A]'
                    : 'text-slate-600 hover:bg-gray-50'
                }`
              }
            >
              Agencies
            </NavLink>

            <NavLink
              to="/stories"
              onClick={closeMenus}
              className={({ isActive }) =>
                `rounded-lg px-3 py-2.5 text-sm font-medium ${
                  isActive
                    ? 'bg-green-50 text-[#0B603A]'
                    : 'text-slate-600 hover:bg-gray-50'
                }`
              }
            >
              Stories
            </NavLink>

            <NavLink
              to="/report"
              onClick={closeMenus}
              className="rounded-lg px-3 py-2.5 text-sm font-medium text-red-500 hover:bg-red-50"
            >
              Report Scam
            </NavLink>

            {status === 'loading' ? (
              <p className="mt-2 border-t border-gray-100 pt-4 text-center text-sm text-slate-500" role="status">
                Checking session…
              </p>
            ) : status === 'error' ? (
              <button
                type="button"
                onClick={() => refreshSession()}
                className="mt-2 border-t border-gray-100 pt-4 text-center text-sm font-medium text-red-700 hover:underline"
              >
                Retry session check
              </button>
            ) : isStudent || isAgency ? (
              <div className="mt-2 border-t border-gray-100 pt-4">
                <p className="mb-3 break-words px-3 text-sm font-semibold text-slate-800">
                  {isAgency ? agencyAccountName || user.name || 'Agency account' : user.name || 'Student account'}
                </p>
                {isAgency ? (
                  <>
                      <Link
                      to="/agency/dashboard"
                      onClick={closeMenus}
                        className="mb-2 flex w-full items-center justify-center rounded-lg bg-emerald-50 px-4 py-2.5 text-sm font-semibold text-[#075C36] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-emerald-800"
                    >
                      Agency dashboard
                    </Link>
                      <Link
                      to="/agency/profile"
                      onClick={closeMenus}
                        className="mb-2 flex w-full items-center justify-center rounded-lg border border-gray-200 px-4 py-2.5 text-sm font-medium text-slate-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-emerald-800"
                    >
                      Business profile
                    </Link>
                    {agencyIsApproved && (
                      <Link
                        to="/agency/enquiries"
                        onClick={closeMenus}
                        className="mb-2 flex w-full items-center justify-center rounded-lg border border-gray-200 px-4 py-2.5 text-sm font-medium text-slate-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-emerald-800"
                      >
                        My enquiries
                      </Link>
                    )}
                    <Link
                      to="/agency/application-status"
                      onClick={closeMenus}
                      className="mb-2 flex w-full items-center justify-center rounded-lg border border-gray-200 px-4 py-2.5 text-sm font-medium text-slate-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-emerald-800"
                    >
                      Application status
                    </Link>
                  </>
                ) : (
                  <>
                    <Link
                      to="/student/profile"
                      onClick={closeMenus}
                      className="mb-2 flex w-full items-center justify-center rounded-lg border border-gray-200 px-4 py-2.5 text-sm font-medium text-slate-700"
                    >
                      Profile
                    </Link>
                    <Link
                      to="/student/dashboard"
                      onClick={closeMenus}
                      className="mb-2 flex w-full items-center justify-center rounded-lg bg-emerald-50 px-4 py-2.5 text-sm font-semibold text-[#075C36]"
                    >
                      Student dashboard
                    </Link>
                  </>
                )}
                <button
                  type="button"
                  onClick={handleLogout}
                  disabled={loggingOut}
                  className="flex w-full items-center justify-center gap-2 rounded-lg border border-gray-200 px-4 py-2.5 text-sm font-medium text-slate-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-emerald-800 disabled:opacity-60"
                >
                  <LogOut size={16} />
                  {loggingOut ? 'Logging out…' : 'Log out'}
                </button>
              </div>
            ) : (
              <div className="mt-2 flex gap-3 border-t border-gray-100 pt-4">
                <Link
                  to="/login"
                  onClick={closeMenus}
                  className="flex-1 rounded-lg border border-gray-200 px-4 py-2.5 text-center text-sm font-medium text-slate-700"
                >
                  Login
                </Link>

                <Link
                  to="/register"
                  onClick={closeMenus}
                  className="flex-1 rounded-lg bg-[#0B603A] px-4 py-2.5 text-center text-sm font-semibold text-white hover:bg-[#084B2D]"
                >
                  Sign Up
                </Link>
              </div>
            )}
            {logoutError && <p className="mt-3 text-sm text-red-700" role="alert">{logoutError}</p>}
          </div>
        </div>
      )}
    </nav>
  )
}
