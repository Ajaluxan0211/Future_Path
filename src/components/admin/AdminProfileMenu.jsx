
import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Moon,
  ExternalLink,
  LogOut,
  ChevronDown,
  X,
  Sun,
} from 'lucide-react'
import useAuth from '../../auth/useAuth'

function getInitials(name) {
  return (name || 'Administrator')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase()
}

export default function AdminProfileMenu() {
  const [open, setOpen] = useState(false)
  const [showLogout, setShowLogout] = useState(false)
  const [loggingOut, setLoggingOut] = useState(false)
  const [logoutError, setLogoutError] = useState('')

  const [darkMode, setDarkMode] = useState(
    () => localStorage.getItem('admin-dark-mode') === 'true'
  )

  const menuRef = useRef(null)
  const profileButtonRef = useRef(null)
  const cancelLogoutRef = useRef(null)
  const loggingOutRef = useRef(false)
  const navigate = useNavigate()
  const { user, logout } = useAuth()
  const displayName = user?.name?.trim() || 'Administrator'
  const displayEmail = user?.email || 'Email unavailable'

  useEffect(() => {
    loggingOutRef.current = loggingOut
  }, [loggingOut])

  // Apply dark mode to the whole application and save preference.
  useEffect(() => {
    document.body.classList.toggle('admin-dark', darkMode)

    localStorage.setItem('admin-dark-mode', String(darkMode))
  }, [darkMode])

  // Close dropdown when clicking outside.
  useEffect(() => {
    function handleOutsideClick(event) {
      if (
        menuRef.current &&
        !menuRef.current.contains(event.target)
      ) {
        setOpen(false)
      }
    }

    document.addEventListener('mousedown', handleOutsideClick)
    return () => document.removeEventListener('mousedown', handleOutsideClick)
  }, [])

  useEffect(() => {
    if (!open || showLogout) return undefined

    function handleEscape(event) {
      if (event.key !== 'Escape') return
      setOpen(false)
      profileButtonRef.current?.focus()
    }

    document.addEventListener('keydown', handleEscape)
    return () => document.removeEventListener('keydown', handleEscape)
  }, [open, showLogout])

  useEffect(() => {
    if (!showLogout) return undefined
    cancelLogoutRef.current?.focus()

    function handleDialogKeyDown(event) {
      if (event.key === 'Escape' && !loggingOutRef.current) {
        event.preventDefault()
        setShowLogout(false)
        profileButtonRef.current?.focus()
        return
      }
      if (event.key !== 'Tab') return

      const focusable = Array.from(
        document.querySelectorAll('[data-admin-logout-dialog] button:not([disabled])'),
      )
      if (!focusable.length) {
        event.preventDefault()
        return
      }
      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }

    document.addEventListener('keydown', handleDialogKeyDown)
    return () => document.removeEventListener('keydown', handleDialogKeyDown)
  }, [showLogout])

  function closeLogoutDialog() {
    if (loggingOut) return
    setShowLogout(false)
    profileButtonRef.current?.focus()
  }

  async function confirmLogout() {
    if (loggingOut) return

    setLoggingOut(true)
    setLogoutError('')
    try {
      const result = await logout()
      if (result.success) {
        setShowLogout(false)
        setOpen(false)
        navigate('/admin/login', { replace: true })
      } else {
        setLogoutError(result.error || 'Unable to log out. Please try again.')
      }
    } catch {
      setLogoutError('Unable to log out. Please try again.')
    } finally {
      setLoggingOut(false)
    }
  }

  function menuAction(path) {
    setOpen(false)
    navigate(path)
  }

  const supportItems = [
    {
      label: 'View Public Website',
      icon: ExternalLink,
      path: '/',
    },
  ]

  return (
    <>
      <div className="relative" ref={menuRef}>
        {/* Admin profile button */}
        <button
          ref={profileButtonRef}
          type="button"
          onClick={() => setOpen((value) => !value)}
          aria-expanded={open}
          aria-label={open ? 'Close admin profile menu' : 'Open admin profile menu'}
          aria-controls="admin-profile-menu"
          className="flex min-h-11 max-w-[min(350px,calc(100vw-24px))] items-center gap-2 rounded-xl p-1.5 transition hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
        >
          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-emerald-100 text-sm font-semibold text-emerald-800">
            {getInitials(displayName)}
          </span>

          <span className="hidden min-w-0 text-left sm:block">
            <span className="block max-w-40 truncate text-sm font-semibold text-slate-900">
              {displayName}
            </span>

            <span className="block max-w-40 truncate text-xs text-slate-500">
              {displayEmail}
            </span>
          </span>

          <ChevronDown
            size={16}
            className={`hidden text-slate-500 transition sm:block ${
              open ? 'rotate-180' : ''
            }`}
          />
        </button>

        {/* Profile dropdown */}
        <nav id="admin-profile-menu" aria-label="Administrator account" className={`admin-profile-menu absolute right-0 top-full z-[80] mt-2 max-h-[calc(100dvh-110px)] w-[min(350px,calc(100vw-24px))] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl ${open ? 'flex' : 'hidden'}`}>
            {/* Profile header */}
            <div className="shrink-0 bg-[#eef3ff] p-4">
              <p className="mb-3 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                Signed-in account
              </p>
              <div className="flex items-center gap-3">
                <div className="relative flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[#006747] text-lg font-bold text-white" aria-hidden="true">
                  {getInitials(displayName)}

                  <span className="absolute bottom-0 right-0 h-3.5 w-3.5 rounded-full border-2 border-white bg-emerald-400" />
                </div>

                <div className="min-w-0 flex-1">
                  <h3 className="text-sm font-semibold text-slate-900">
                    {displayName}
                  </h3>

                  <p className="break-all text-xs text-slate-600">
                    {displayEmail}
                  </p>
                </div>

                <span className="shrink-0 rounded-full bg-blue-100 px-2 py-1 text-[9px] font-bold text-blue-900">
                  ADMIN
                </span>
              </div>
            </div>

            {/* Main menu - scrollable */}
            <div className="min-h-0 flex-1 overflow-y-auto p-2">
              {/* Dark mode switch */}
              <button
                type="button"
                role="switch"
                aria-checked={darkMode}
                onClick={() => setDarkMode((value) => !value)}
                className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm text-slate-800 transition hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
              >
                {darkMode ? (
                  <Sun
                    size={18}
                    className="shrink-0 text-slate-500"
                  />
                ) : (
                  <Moon
                    size={18}
                    className="shrink-0 text-slate-500"
                  />
                )}

                <span>
                  {darkMode ? 'Light Mode' : 'Dark Mode'}
                </span>

                <span
                  className={`ml-auto flex h-5 w-10 shrink-0 items-center rounded-full p-1 transition ${
                    darkMode ? 'bg-emerald-700' : 'bg-blue-100'
                  }`}
                >
                  <span
                    className={`h-3 w-3 rounded-full bg-white shadow transition ${
                      darkMode ? 'translate-x-5' : ''
                    }`}
                  />
                </span>
              </button>

              {supportItems.map(({ label, icon: Icon, path }) => (
                <button
                  key={label}
                  type="button"
                  onClick={() => menuAction(path)}
                  className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm text-slate-800 transition hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
                >
                  <Icon
                    size={18}
                    className="shrink-0 text-slate-500"
                  />

                  <span>{label}</span>
                </button>
              ))}
            </div>

            {/* Fixed logout section */}
            <div className="shrink-0 border-t border-slate-200 bg-white p-2">
              <button
                type="button"
                onClick={() => {
                  setOpen(false)
                  setLogoutError('')
                  setShowLogout(true)
                }}
                className="flex min-h-11 w-full items-center gap-3 rounded-xl bg-red-100 px-3 py-2.5 text-sm font-semibold text-red-800 transition hover:bg-red-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-700"
              >
                <LogOut size={18} />
                Log out everywhere
              </button>
            </div>

            {/* Footer */}
            <div className="shrink-0 bg-[#eef3ff] py-2 text-center text-[9px] font-bold tracking-[0.12em] text-slate-700">
              FUTUREPATH ADMIN
            </div>
        </nav>
      </div>

      {/* Logout confirmation modal */}
      {showLogout && (
        <div className="fixed inset-0 z-[200] flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-sm">
          <div
            data-admin-logout-dialog
            role="dialog"
            aria-modal="true"
            aria-labelledby="logout-title"
            className="w-full max-w-[480px] rounded-2xl bg-white p-6 shadow-2xl sm:p-7"
          >
            <div className="flex items-start gap-4">
              <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-red-100 text-red-700">
                <LogOut size={26} />
              </div>

              <div className="min-w-0 flex-1">
                <h2
                  id="logout-title"
                  className="text-lg font-bold text-slate-900"
                >
                  Log out of FuturePath Admin everywhere?
                </h2>

                <p className="mt-2 text-sm leading-6 text-slate-600">
                  A current session signs this account out everywhere. A stale browser session is cleared without invalidating newer sign-ins.
                </p>

                <p className="mt-2 text-xs leading-5 text-slate-400">
                  Confirming this will invalidate all active sessions for this account.
                </p>
                {logoutError && (
                  <p className="mt-3 text-sm text-red-700" role="alert">
                    {logoutError}
                  </p>
                )}
              </div>

              <button
                type="button"
                onClick={closeLogoutDialog}
                disabled={loggingOut}
                aria-label="Close logout confirmation"
                className="flex min-h-11 min-w-11 items-center justify-center rounded-lg p-1 text-slate-400 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 disabled:opacity-60"
              >
                <X size={18} />
              </button>
            </div>

            <div className="mt-6 flex flex-wrap justify-end gap-3">
              <button
                ref={cancelLogoutRef}
                type="button"
                onClick={closeLogoutDialog}
                disabled={loggingOut}
                className="min-h-11 rounded-xl bg-[#e9efff] px-5 py-2.5 text-sm font-semibold text-slate-900 hover:bg-blue-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 disabled:opacity-60"
              >
                Cancel
              </button>

              <button
                type="button"
                onClick={confirmLogout}
                disabled={loggingOut}
                className="flex min-h-11 items-center gap-2 rounded-xl bg-red-700 px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-red-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-700 focus-visible:ring-offset-2 disabled:cursor-wait disabled:opacity-70"
              >
                <LogOut size={16} />
                {loggingOut ? 'Logging out…' : 'Log out everywhere'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
