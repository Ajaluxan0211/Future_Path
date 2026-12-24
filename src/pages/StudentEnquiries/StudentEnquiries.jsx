import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, ArrowRight, Building2, RotateCcw } from 'lucide-react'
import API_BASE_URL from '../../config/api'
import useAuth from '../../auth/useAuth'

const PAGE_SIZE = 10

const STATUS_PRESENTATION = {
  NEW: { label: 'New', className: 'bg-blue-50 text-blue-700 ring-blue-200' },
  IN_PROGRESS: { label: 'In progress', className: 'bg-amber-50 text-amber-800 ring-amber-200' },
  RESPONDED: { label: 'Responded', className: 'bg-emerald-50 text-emerald-800 ring-emerald-200' },
  CLOSED: { label: 'Closed', className: 'bg-slate-100 text-slate-700 ring-slate-200' },
  SPAM: { label: 'Spam', className: 'bg-rose-50 text-rose-700 ring-rose-200' },
}

function formatDate(value) {
  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) return 'Date unavailable'
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date)
}

function EnquirySkeleton() {
  return (
    <div className="space-y-4" role="status" aria-live="polite" aria-label="Loading enquiries">
      {[0, 1].map((item) => (
        <div key={item} className="animate-pulse rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="h-5 w-48 rounded bg-slate-100" />
          <div className="mt-4 h-4 w-32 rounded bg-slate-100" />
          <div className="mt-5 h-16 rounded bg-slate-100" />
        </div>
      ))}
      <span className="sr-only">Loading your enquiriesâ€¦</span>
    </div>
  )
}

function EmptyState() {
  return (
    <section className="rounded-2xl border border-dashed border-slate-300 bg-white px-5 py-12 text-center">
      <Building2 size={34} className="mx-auto text-slate-400" />
      <h2 className="mt-4 text-lg font-bold text-slate-900">No enquiries yet</h2>
      <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-slate-500">
        Enquiries you submit to approved agencies while signed in will appear here.
      </p>
      <Link to="/agencies" className="mt-5 inline-flex items-center gap-2 rounded-lg bg-[#0B603A] px-4 py-2.5 text-sm font-bold text-white hover:bg-[#084B2D]">
        Browse agencies <ArrowRight size={16} />
      </Link>
    </section>
  )
}

export default function StudentEnquiries() {
  const { refreshSession } = useAuth()
  const [page, setPage] = useState(1)
  const [attempt, setAttempt] = useState(0)
  const [request, setRequest] = useState({ page: 0, attempt: -1, enquiries: [], pagination: null, error: '' })

  useEffect(() => {
    const controller = new AbortController()
    let active = true

    async function loadEnquiries() {
      try {
        const query = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE) })
        const response = await fetch(`${API_BASE_URL}/api/student/enquiries?${query}`, {
          method: 'GET',
          credentials: 'include',
          cache: 'no-store',
          headers: { Accept: 'application/json' },
          signal: controller.signal,
        })
        const payload = await response.json().catch(() => ({}))

        if (response.status === 401) {
          if (active) {
            setRequest({ page, attempt, enquiries: [], pagination: null, error: 'Your session has expired. Sign in again to view your enquiries.' })
            void refreshSession()
          }
          return
        }

        if (
          !response.ok ||
          payload.success !== true ||
          !Array.isArray(payload.enquiries) ||
          !payload.pagination ||
          !Number.isInteger(payload.pagination.page) ||
          !Number.isInteger(payload.pagination.totalPages)
        ) {
          const message = response.status < 500 && typeof payload.message === 'string'
            ? payload.message
            : 'Your enquiry history could not be loaded. Please try again.'
          throw new Error(message)
        }

        if (active) {
          setRequest({
            page,
            attempt,
            enquiries: payload.enquiries,
            pagination: payload.pagination,
            error: '',
          })
        }
      } catch (error) {
        if (active && error?.name !== 'AbortError') {
          setRequest({
            page,
            attempt,
            enquiries: [],
            pagination: null,
            error: error?.message || 'Your enquiry history could not be loaded. Please try again.',
          })
        }
      }
    }

    void loadEnquiries()
    return () => {
      active = false
      controller.abort()
    }
  }, [attempt, page, refreshSession])

  const requestIsCurrent = request.page === page && request.attempt === attempt
  const loading = !requestIsCurrent
  const error = requestIsCurrent ? request.error : ''
  const enquiries = requestIsCurrent ? request.enquiries : []
  const pagination = requestIsCurrent ? request.pagination : null

  return (
    <main className="mx-auto max-w-4xl space-y-5" aria-labelledby="student-enquiries-title">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-sm font-semibold text-[#075C36]">Student account</p>
          <h1 id="student-enquiries-title" className="mt-1 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
            My enquiries
          </h1>
          <p className="mt-2 text-sm leading-6 text-slate-500">Review enquiries submitted from your signed-in account.</p>
        </div>
        <Link to="/agencies" className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-semibold text-[#075C36] hover:bg-emerald-50">
          <ArrowLeft size={15} /> Browse agencies
        </Link>
      </header>

      {loading ? (
        <EnquirySkeleton />
      ) : error ? (
        <section className="rounded-2xl border border-red-200 bg-white p-6 text-center shadow-sm" role="alert">
          <h2 className="font-bold text-slate-900">Enquiry history unavailable</h2>
          <p className="mt-2 text-sm text-slate-600">{error}</p>
          <button
            type="button"
            onClick={() => setAttempt((value) => value + 1)}
            className="mt-5 inline-flex items-center gap-2 rounded-lg bg-[#0B603A] px-4 py-2.5 text-sm font-bold text-white hover:bg-[#084B2D]"
          >
            <RotateCcw size={16} /> Retry
          </button>
        </section>
      ) : enquiries.length === 0 ? (
        <EmptyState />
      ) : (
        <>
          <div className="space-y-4">
            {enquiries.map((enquiry) => {
              const status = STATUS_PRESENTATION[enquiry.status]
              return (
                <article key={enquiry.id} className="min-w-0 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">Agency</p>
                      <h2 className="mt-1 break-words text-lg font-bold text-slate-900">
                        {enquiry.agency?.name || 'Agency information unavailable'}
                      </h2>
                      {enquiry.agency?.country && <p className="mt-1 break-words text-sm text-slate-500">{enquiry.agency.country}</p>}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {status ? (
                        <span className={`rounded-full px-3 py-1 text-xs font-bold ring-1 ring-inset ${status.className}`}>{status.label}</span>
                      ) : (
                        <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-bold text-slate-700 ring-1 ring-inset ring-slate-200">{enquiry.status || 'Status unavailable'}</span>
                      )}
                    </div>
                  </div>

                  <div className="mt-5 grid gap-4 border-t border-slate-100 pt-4 sm:grid-cols-2">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">Subject</p>
                      <p className="mt-1 break-words text-sm font-semibold text-slate-800">{enquiry.subject || 'No subject provided'}</p>
                    </div>
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">Submitted</p>
                      <p className="mt-1 text-sm text-slate-700">{formatDate(enquiry.submittedAt)}</p>
                    </div>
                  </div>

                  <div className="mt-4">
                    <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">Your message</p>
                    <p className="mt-1 whitespace-pre-wrap break-words text-sm leading-6 text-slate-700">{enquiry.message || 'Message unavailable'}</p>
                  </div>

                  <div className="mt-4 flex flex-wrap gap-x-5 gap-y-1 border-t border-slate-100 pt-4 text-xs text-slate-500">
                    {enquiry.contactName && <span className="min-w-0 max-w-full break-words">Submitted by {enquiry.contactName}</span>}
                    {enquiry.email && <span className="break-all">Contact email: {enquiry.email}</span>}
                    {enquiry.phone && <span className="min-w-0 max-w-full break-words">Phone: {enquiry.phone}</span>}
                  </div>
                </article>
              )
            })}
          </div>

          {pagination && pagination.totalPages > 1 && (
            <nav className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3" aria-label="Enquiry history pages">
              <p className="text-sm text-slate-600">
                Page {pagination.page} of {pagination.totalPages}
                <span className="ml-2 text-slate-400">({pagination.total} enquiries)</span>
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setPage((current) => Math.max(1, current - 1))}
                  disabled={page <= 1}
                  className="rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Previous
                </button>
                <button
                  type="button"
                  onClick={() => setPage((current) => Math.min(pagination.totalPages, current + 1))}
                  disabled={page >= pagination.totalPages}
                  className="rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Next
                </button>
              </div>
            </nav>
          )}
        </>
      )}
    </main>
  )
}
