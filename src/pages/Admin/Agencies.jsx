import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Building2, ChevronLeft, ChevronRight, ExternalLink, Search } from 'lucide-react'
import API_BASE_URL from '../../config/api'

const PAGE_SIZE = 10
const STATUS_FILTERS = [
  { value: 'ALL', label: 'All agencies' },
  { value: 'PENDING', label: 'Pending' },
  { value: 'APPROVED', label: 'Approved' },
  { value: 'REJECTED', label: 'Rejected' },
]

const STATUS_STYLES = {
  PENDING: 'bg-amber-100 text-amber-900',
  APPROVED: 'bg-emerald-100 text-emerald-900',
  REJECTED: 'bg-red-100 text-red-900',
}

function formatSubmittedDate(value) {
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
      <td colSpan={4} className="px-5 py-5">
        <div className="h-5 animate-pulse rounded bg-slate-100" />
      </td>
    </tr>
  ))
}

export default function Agencies() {
  const [agencies, setAgencies] = useState([])
  const [pagination, setPagination] = useState({
    page: 1,
    pageSize: PAGE_SIZE,
    total: 0,
    totalPages: 1,
  })
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('ALL')
  const [page, setPage] = useState(1)
  const [retryCount, setRetryCount] = useState(0)
  const [loadState, setLoadState] = useState('loading')

  useEffect(() => {
    const controller = new AbortController()
    const params = new URLSearchParams({ status, page: String(page), pageSize: String(PAGE_SIZE) })
    if (search.trim()) params.set('q', search.trim())

    const timer = setTimeout(async () => {
      setLoadState('loading')
      try {
        const response = await fetch(`${API_BASE_URL}/api/admin/agencies?${params}`, {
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
          !Array.isArray(body.agencies) ||
          !body.pagination
        ) {
          throw new Error('Could not load the agency directory.')
        }
        setAgencies(body.agencies)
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
  }, [page, search, status, retryCount])

  function updateSearch(value) {
    setSearch(value)
    setPage(1)
  }

  function updateStatus(value) {
    setStatus(value)
    setPage(1)
  }

  const firstRow = pagination.total === 0 ? 0 : (pagination.page - 1) * pagination.pageSize + 1
  const lastRow = Math.min(pagination.page * pagination.pageSize, pagination.total)

  return (
    <div className="min-w-0 space-y-6 text-slate-900">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Agency Directory</h1>
          <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-600 sm:text-base">
            View agency records and their current verification status. Verification decisions are managed in the review workflow.
          </p>
        </div>
        <Link
          to="/admin/agency-verification"
          className="inline-flex items-center gap-2 rounded-lg bg-[#075D3A] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#064E32] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2"
        >
          Open verification workflow <ExternalLink size={16} aria-hidden="true" />
        </Link>
      </header>

      <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap gap-2" role="group" aria-label="Filter agencies by verification status">
            {STATUS_FILTERS.map((item) => (
              <button
                key={item.value}
                type="button"
                aria-pressed={status === item.value}
                onClick={() => updateStatus(item.value)}
                className={`rounded-full border px-3 py-2 text-sm font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 ${
                  status === item.value
                    ? 'border-[#064E32] bg-[#064E32] text-white'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-emerald-50'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          <label className="relative min-w-0 w-full lg:max-w-sm">
            <span className="sr-only">Search agencies by name or country</span>
            <Search size={18} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" aria-hidden="true" />
            <input
              type="search"
              value={search}
              onChange={(event) => updateSearch(event.target.value)}
              placeholder="Search agency or countryâ€¦"
              className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-10 pr-3 text-sm outline-none transition placeholder:text-slate-400 focus:border-emerald-700 focus:ring-2 focus:ring-emerald-100"
            />
          </label>
        </div>
      </section>

      {loadState === 'error' && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          <p>The agency directory could not be loaded. Please retry.</p>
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
          <table className="w-full min-w-[700px] border-collapse text-left">
            <thead className="bg-[#EEF3FF] text-xs uppercase tracking-wider text-slate-700">
              <tr>
                <th scope="col" className="px-5 py-4 font-bold">Agency</th>
                <th scope="col" className="px-4 py-4 font-bold">Country</th>
                <th scope="col" className="px-4 py-4 font-bold">Verification</th>
                <th scope="col" className="px-4 py-4 font-bold">Submitted</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loadState === 'loading' && <LoadingRows />}
              {loadState === 'success' && agencies.map((agency) => (
                <tr key={agency.id} className="hover:bg-emerald-50/50">
                  <td className="px-5 py-4">
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-emerald-900" aria-hidden="true">
                        <Building2 size={17} />
                      </span>
                      <span className="min-w-0 break-words text-sm font-semibold text-slate-900">{agency.name || 'Name unavailable'}</span>
                    </div>
                  </td>
                  <td className="max-w-48 break-words px-4 py-4 text-sm text-slate-700">{agency.country || 'Not provided'}</td>
                  <td className="px-4 py-4">
                    <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${STATUS_STYLES[agency.verificationStatus] || 'bg-slate-100 text-slate-700'}`}>
                      {agency.verificationStatus || 'Unavailable'}
                    </span>
                  </td>
                  <td className="whitespace-nowrap px-4 py-4 text-sm text-slate-600">{formatSubmittedDate(agency.submittedAt)}</td>
                </tr>
              ))}
              {loadState === 'success' && agencies.length === 0 && (
                <tr>
                  <td colSpan={4} className="px-6 py-16 text-center text-sm text-slate-500">
                    <Building2 className="mx-auto mb-3 text-slate-300" size={32} aria-hidden="true" />
                    {search.trim() || status !== 'ALL' ? 'No agencies match these filters.' : 'No agency records are available.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="flex flex-col gap-3 border-t border-slate-100 bg-white px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-slate-600">
            Showing <span className="font-semibold text-slate-900">{firstRow}â€“{lastRow}</span> of{' '}
            <span className="font-semibold">{pagination.total}</span> agencies
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={loadState !== 'success' || pagination.page <= 1}
              onClick={() => setPage((current) => Math.max(1, current - 1))}
              className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 disabled:cursor-not-allowed disabled:opacity-40"
              aria-label="Previous page of agencies"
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
              aria-label="Next page of agencies"
            >
              <ChevronRight size={17} />
            </button>
          </div>
        </div>
      </section>
    </div>
  )
}
