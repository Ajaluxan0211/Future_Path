
import { useLocation } from 'react-router-dom'
import AdminProfileMenu from './AdminProfileMenu'

export default function AdminTopbar({ onMenuClick, menuTriggerRef, menuExpanded }) {
  const location = useLocation()

  const currentPage =
    location.pathname === '/admin'
      ? 'Dashboard'
      : location.pathname
          .split('/')
          .filter(Boolean)
          .pop()
          ?.replaceAll('-', ' ')
          .replace(/\b\w/g, (char) => char.toUpperCase()) ||
        'Dashboard'

  const today = new Date().toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  })

  return (
    <header className="sticky top-0 z-20 flex min-h-[76px] items-center justify-between gap-4 border-b border-slate-200 bg-white px-5 md:px-7">
      {/* LEFT SIDE: Menu and page title */}
      <div className="flex min-w-0 items-center gap-4">
        <button
          ref={menuTriggerRef}
          type="button"
          onClick={onMenuClick}
          aria-label={menuExpanded ? 'Close admin navigation' : 'Open admin navigation'}
          aria-expanded={menuExpanded}
          aria-controls="mobile-admin-sidebar"
          className="flex min-h-11 min-w-11 items-center justify-center rounded-lg p-2 text-slate-600 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 lg:hidden"
        >
          <span className="text-xl">☰</span>
        </button>

        <div className="min-w-[105px]">
          <p className="text-xs text-slate-400">
            FuturePath / Admin
          </p>

          <h2 className="truncate text-sm font-semibold text-slate-900">
            {currentPage}
          </h2>
        </div>

      </div>

      {/* RIGHT SIDE: Date and authenticated admin profile */}
      <div className="flex shrink-0 items-center gap-3 md:gap-5">
        {/* Current date */}
        <p className="hidden text-xs text-slate-500 xl:block">
          {today}
        </p>

        {/* Divider */}
        <div className="hidden h-9 border-l border-slate-200 sm:block" />

        {/* Single admin profile with dropdown */}
        <AdminProfileMenu />
      </div>
    </header>
  )
}
