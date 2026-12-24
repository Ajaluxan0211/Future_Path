import { useEffect, useState } from 'react'
import { ChevronLeft, ChevronRight, Search, Users as UsersIcon } from 'lucide-react'
import API_BASE_URL from '../../config/api'

const PAGE_SIZE = 10
const ROLE_FILTERS = [
  { value: 'ALL', label: 'All accounts' },
  { value: 'USER', label: 'Students' },
  { value: 'AGENCY', label: 'Agencies' },
  { value: 'ADMIN', label: 'Administrators' },
]

const ROLE_LABELS = {
  USER: 'Student',
  AGENCY: 'Agency',
  ADMIN: 'Admin',
}

function getInitials(name = '') {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase()
}

function formatRegistrationDate(value) {
  if (!value) return 'Unavailable'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return 'Unavailable'
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: '2-digit',
    year: 'numeric',
  })
}

function LoadingRows() {
  return Array.from({ length: 5 }, (_, index) => (
    <tr key={index} aria-hidden="true">
      <td colSpan={3} className="px-5 py-5">
        <div className="h-5 animate-pulse rounded bg-slate-100" />
      </td>
    </tr>
  ))
}

export default function Users() {
  const [users, setUsers] = useState([])
  const [pagination, setPagination] = useState({
    page: 1,
    pageSize: PAGE_SIZE,
    total: 0,
    totalPages: 1,
  })
  const [search, setSearch] = useState('')
  const [role, setRole] = useState('ALL')
  const [page, setPage] = useState(1)
  const [retryCount, setRetryCount] = useState(0)
  const [loadState, setLoadState] = useState('loading')

  useEffect(() => {
    const controller = new AbortController()
    const params = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE), role })
    if (search.trim()) params.set('q', search.trim())

    const timer = setTimeout(async () => {
      setLoadState('loading')
      try {
        const response = await fetch(`${API_BASE_URL}/api/admin/users?${params}`, {
          method: 'GET',
          credentials: 'include',
          cache: 'no-store',
          headers: { Accept: 'application/json' },
          signal: controller.signal,
        })
        const body = await response.json().catch(() => null)
        if (
          !response.ok ||
          body?.success !== true ||
          !Array.isArray(body.users) ||
          !body.pagination
        ) {
          throw new Error('Could not load registered user accounts.')
        }
        setUsers(body.users)
        setPagination(body.pagination)
        setLoadState('success')
      } catch (error) {
        if (error.name === 'AbortError') return
        setLoadState('error')
      }
    }, search ? 250 : 0)

    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [page, role, search, retryCount])

  function updateSearch(value) {
    setSearch(value)
    setPage(1)
  }

  function updateRole(value) {
    setRole(value)
    setPage(1)
  }

  const firstRow = pagination.total === 0 ? 0 : (pagination.page - 1) * pagination.pageSize + 1
  const lastRow = Math.min(pagination.page * pagination.pageSize, pagination.total)

  return (
    <div className="min-w-0 space-y-6 text-slate-900">
      <header>
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Users</h1>
          {loadState === 'success' && (
            <span className="rounded-full bg-emerald-100 px-3 py-1 text-xs font-semibold text-emerald-900">
              {pagination.total.toLocaleString()} accounts
            </span>
          )}
        </div>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-600 sm:text-base">
          View registered account names, email addresses, roles and registration dates.
        </p>
      </header>

      <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap gap-2" role="group" aria-label="Filter users by role">
            {ROLE_FILTERS.map((item) => (
              <button
                key={item.value}
                type="button"
                aria-pressed={role === item.value}
                onClick={() => updateRole(item.value)}
                className={`rounded-full border px-3 py-2 text-sm font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 ${
                  role === item.value
                    ? 'border-[#064E32] bg-[#064E32] text-white'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-emerald-50'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          <label className="relative min-w-0 w-full lg:max-w-sm">
            <span className="sr-only">Search users by name or email</span>
            <Search size={18} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" aria-hidden="true" />
            <input
              type="search"
              value={search}
              onChange={(event) => updateSearch(event.target.value)}
              placeholder="Search name or emailâ€¦"
              className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-10 pr-3 text-sm outline-none transition placeholder:text-slate-400 focus:border-emerald-700 focus:ring-2 focus:ring-emerald-100"
            />
          </label>
        </div>
      </section>

      {loadState === 'error' && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          <p>Registered accounts could not be loaded. Please retry.</p>
          <button
            type="button"
            onClick={() => setRetryCount((count) => count + 1)}
            className="mt-3 rounded-lg bg-red-800 px-3 py-2 font-semibold text-white hover:bg-red-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-700 focus-visible:ring-offset-2"
          >
            Retry
          </button>
        </div>
      )}

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[620px] border-collapse text-left">
            <thead className="bg-[#EEF3FF] text-xs uppercase tracking-wider text-slate-700">
              <tr>
                <th scope="col" className="px-5 py-4 font-bold">Account</th>
                <th scope="col" className="px-4 py-4 font-bold">Role</th>
                <th scope="col" className="px-4 py-4 font-bold">Registered</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loadState === 'loading' && <LoadingRows />}
              {loadState === 'success' && users.map((user) => (
                <tr key={user.id} className="hover:bg-emerald-50/50">
                  <td className="px-5 py-4">
                    <div className="flex min-w-0 items-center gap-3">
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-xs font-bold text-emerald-900" aria-hidden="true">
                        {getInitials(user.name)}
                      </div>
                      <div className="min-w-0">
                        <p className="break-words text-sm font-semibold text-slate-900">{user.name || 'Name unavailable'}</p>
                        <p className="break-all text-xs text-slate-600">{user.email || 'Email unavailable'}</p>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-4 text-sm text-slate-700">{ROLE_LABELS[user.role] || 'Role unavailable'}</td>
                  <td className="whitespace-nowrap px-4 py-4 text-sm text-slate-600">{formatRegistrationDate(user.createdAt)}</td>
                </tr>
              ))}
              {loadState === 'success' && users.length === 0 && (
                <tr>
                  <td colSpan={3} className="px-6 py-16 text-center text-sm text-slate-500">
                    <UsersIcon className="mx-auto mb-3 text-slate-300" size={32} aria-hidden="true" />
                    {search.trim() || role !== 'ALL' ? 'No accounts match these filters.' : 'No registered accounts are available.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="flex flex-col gap-3 border-t border-slate-100 bg-white px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-slate-600">
            Showing <span className="font-semibold text-slate-900">{firstRow}â€“{lastRow}</span> of{' '}
            <span className="font-semibold">{pagination.total}</span> accounts
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={loadState !== 'success' || pagination.page <= 1}
              onClick={() => setPage((current) => Math.max(1, current - 1))}
              className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 disabled:cursor-not-allowed disabled:opacity-40"
              aria-label="Previous page of users"
            >
              <ChevronLeft size={17} />
            </button>
            <span className="min-w-20 text-center text-sm text-slate-600" aria-live="polite">
              Page {pagination.page} of {pagination.totalPages}
            </span>
            <button
              type="button"
              disabled={loadState !== 'success' || pagination.page >= pagination.totalPages}
              onClick={() => setPage((current) => current + 1)}
              className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 disabled:cursor-not-allowed disabled:opacity-40"
              aria-label="Next page of users"
            >
              <ChevronRight size={17} />
            </button>
          </div>
        </div>
      </section>
    </div>
  )
}
