import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, ArrowRight, Inbox, RefreshCw } from 'lucide-react'
import API_BASE_URL from '../../config/api'
import useAuth from '../../auth/useAuth'

const ENQUIRIES_API = `${API_BASE_URL}/api/agency/enquiries`
const PAGE_SIZE = 10

const STATUS_PRESENTATION = {
  NEW: { label: 'New', className: 'bg-blue-50 text-blue-700 ring-blue-200' },
  IN_PROGRESS: { label: 'In progress', className: 'bg-amber-50 text-amber-800 ring-amber-200' },
  RESPONDED: { label: 'Responded', className: 'bg-emerald-50 text-emerald-800 ring-emerald-200' },
  CLOSED: { label: 'Closed', className: 'bg-slate-100 text-slate-700 ring-slate-200' },
}

const NEXT_STATUS_ACTION = {
  NEW: { status: 'IN_PROGRESS', label: 'Start handling' },
  IN_PROGRESS: { status: 'RESPONDED', label: 'Mark as responded' },
  RESPONDED: { status: 'CLOSED', label: 'Close enquiry' },
}

function formatDate(value) {
  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) return 'Date unavailable'
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(date)
}

function statusLabel(status) {
  return STATUS_PRESENTATION[status]?.label || 'Status unavailable'
}

function statusClass(status) {
  return STATUS_PRESENTATION[status]?.className || 'bg-slate-100 text-slate-700 ring-slate-200'
}

async function readResponse(response) {
  const payload = await response.json().catch(() => ({}))
  if (!response.ok || payload.success !== true) {
    const message = response.status === 401
      ? 'Your session has expired. Sign in again to access agency enquiries.'
      : response.status === 403
        ? 'An approved agency account is required to access private enquiries.'
        : response.status >= 500
          ? 'The request could not be completed. Please try again.'
          : typeof payload.message === 'string'
            ? payload.message
            : 'The request could not be completed. Please try again.'
    const error = new Error(message)
    error.status = response.status
    throw error
  }
  return payload
}

function EnquirySkeleton() {
  return (
    <div className="space-y-4" role="status" aria-live="polite" aria-label="Loading agency enquiries">
      {[0, 1].map((item) => (
        <div key={item} className="animate-pulse rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="h-5 w-48 rounded bg-slate-100" />
          <div className="mt-4 h-4 w-32 rounded bg-slate-100" />
          <div className="mt-5 h-16 rounded bg-slate-100" />
        </div>
      ))}
      <span className="sr-only">Loading enquiriesâ€¦</span>
    </div>
  )
}

function EmptyState({ filtered, onClear }) {
  return (
    <section className="rounded-2xl border border-dashed border-slate-300 bg-white px-5 py-12 text-center">
      <Inbox size={34} className="mx-auto text-slate-400" />
      <h2 className="mt-4 text-lg font-bold text-slate-900">{filtered ? 'No enquiries match this status' : 'No enquiries received yet'}</h2>
      <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-slate-500">
        {filtered
          ? 'Choose another status or clear the filter to view your other enquiries.'
          : 'Enquiries submitted to your approved agency will appear here.'}
      </p>
      {filtered && (
        <button type="button" onClick={onClear} className="mt-5 inline-flex items-center gap-2 rounded-lg border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800">
          Clear status filter
        </button>
      )}
    </section>
  )
}

export default function AgencyEnquiries() {
  const { refreshSession } = useAuth()
  const [page, setPage] = useState(1)
  const [statusFilter, setStatusFilter] = useState('ALL')
  const [listAttempt, setListAttempt] = useState(0)
  const [listResult, setListResult] = useState({ key: '', enquiries: [], pagination: null, error: '' })
  const [selectedId, setSelectedId] = useState('')
  const [detailAttempt, setDetailAttempt] = useState(0)
  const [detailResult, setDetailResult] = useState({ key: '', enquiry: null, error: '' })
  const [updating, setUpdating] = useState(false)
  const [updateError, setUpdateError] = useState('')
  const [updateMessage, setUpdateMessage] = useState('')

  const listKey = `${page}:${statusFilter}:${listAttempt}`
  const detailKey = selectedId ? `${selectedId}:${detailAttempt}` : ''

  useEffect(() => {
    const controller = new AbortController()
    let active = true

    async function loadEnquiries() {
      const query = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE) })
      if (statusFilter !== 'ALL') query.set('status', statusFilter)

      try {
        const response = await fetch(`${ENQUIRIES_API}?${query}`, {
          method: 'GET',
          credentials: 'include',
          cache: 'no-store',
          headers: { Accept: 'application/json' },
          signal: controller.signal,
        })
        const payload = await readResponse(response)
        if (
          !Array.isArray(payload.enquiries) ||
          !payload.pagination ||
          !Number.isInteger(payload.pagination.page) ||
          !Number.isInteger(payload.pagination.total) ||
          !Number.isInteger(payload.pagination.totalPages)
        ) {
          throw new Error('The enquiry list response was incomplete. Please retry.')
        }
        if (active) {
          setListResult({ key: listKey, enquiries: payload.enquiries, pagination: payload.pagination, error: '' })
        }
      } catch (error) {
        if (active && error?.name !== 'AbortError') {
          if (error?.status === 401) void refreshSession()
          setListResult({ key: listKey, enquiries: [], pagination: null, error: error?.message || 'Enquiries could not be loaded. Please retry.' })
        }
      }
    }

    void loadEnquiries()
    return () => {
      active = false
      controller.abort()
    }
  }, [listKey, page, refreshSession, statusFilter])

  useEffect(() => {
    if (!selectedId) return undefined
    const controller = new AbortController()
    let active = true

    async function loadDetail() {
      try {
        const response = await fetch(`${ENQUIRIES_API}/${encodeURIComponent(selectedId)}`, {
          method: 'GET',
          credentials: 'include',
          cache: 'no-store',
          headers: { Accept: 'application/json' },
          signal: controller.signal,
        })
        const payload = await readResponse(response)
        if (!payload.enquiry || payload.enquiry.id !== selectedId) {
          throw new Error('Enquiry details could not be loaded. Please retry.')
        }
        if (active) setDetailResult({ key: detailKey, enquiry: payload.enquiry, error: '' })
      } catch (error) {
        if (active && error?.name !== 'AbortError') {
          if (error?.status === 401) void refreshSession()
          setDetailResult({ key: detailKey, enquiry: null, error: error?.message || 'Enquiry details could not be loaded. Please retry.' })
        }
      }
    }

    void loadDetail()
    return () => {
      active = false
      controller.abort()
    }
  }, [detailKey, refreshSession, selectedId])

  const listIsCurrent = listResult.key === listKey
  const listLoading = !listIsCurrent
  const listError = listIsCurrent ? listResult.error : ''
  const enquiries = listIsCurrent ? listResult.enquiries : []
  const pagination = listIsCurrent ? listResult.pagination : null
  const detailIsCurrent = detailResult.key === detailKey
  const detailLoading = Boolean(selectedId) && !detailIsCurrent
  const detailError = detailIsCurrent ? detailResult.error : ''
  const selectedEnquiry = detailIsCurrent ? detailResult.enquiry : null

  function changeFilter(event) {
    setStatusFilter(event.target.value)
    setPage(1)
    setSelectedId('')
    setUpdateError('')
    setUpdateMessage('')
  }

  async function updateStatus() {
    const action = NEXT_STATUS_ACTION[selectedEnquiry?.status]
    if (!action || updating) return

    setUpdating(true)
    setUpdateError('')
    setUpdateMessage('')

    try {
      const response = await fetch(`${ENQUIRIES_API}/${encodeURIComponent(selectedEnquiry.id)}/status`, {
        method: 'PATCH',
        credentials: 'include',
        cache: 'no-store',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: action.status }),
      })
      const payload = await readResponse(response)
      if (!payload.enquiry || payload.enquiry.id !== selectedEnquiry.id || payload.enquiry.status !== action.status) {
        throw new Error('The enquiry status was not updated. Refresh and try again.')
      }

      setDetailResult({ key: `${selectedId}:${detailAttempt + 1}`, enquiry: payload.enquiry, error: '' })
      setDetailAttempt((value) => value + 1)
      setListAttempt((value) => value + 1)
      setUpdateMessage(action.status === 'RESPONDED'
        ? 'Status marked as responded. FuturePath did not send an email or notification.'
        : `Enquiry status updated to ${statusLabel(action.status)}.`)
    } catch (error) {
      if (error?.status === 401) void refreshSession()
      setUpdateError(error?.message || 'The enquiry status could not be updated. Please retry.')
    } finally {
      setUpdating(false)
    }
  }

  return (
    <main className="mx-auto min-w-0 max-w-5xl space-y-5" aria-labelledby="agency-enquiries-title">
      <header className="flex min-w-0 flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-[#075C36]">Agency account</p>
          <h1 id="agency-enquiries-title" className="mt-1 break-words text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
            Received enquiries
          </h1>
          <p className="mt-2 max-w-2xl break-words text-sm leading-6 text-slate-500">
            Review enquiries addressed to your approved agency and update their handling status.
          </p>
        </div>
        <Link to="/agency/profile" className="inline-flex shrink-0 items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-semibold text-[#075C36] hover:bg-emerald-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800">
          <ArrowLeft size={15} /> Profile settings
        </Link>
      </header>

      <section className="flex min-w-0 flex-wrap items-end justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5" aria-label="Enquiry filters">
        <div className="min-w-0 flex-1 sm:max-w-xs">
          <label htmlFor="agency-enquiry-status" className="block text-sm font-semibold text-slate-700">Filter by status</label>
          <select
            id="agency-enquiry-status"
            value={statusFilter}
            onChange={changeFilter}
            className="mt-1.5 min-h-11 w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-emerald-800"
          >
            <option value="ALL">All enquiries</option>
            <option value="NEW">New</option>
            <option value="IN_PROGRESS">In progress</option>
            <option value="RESPONDED">Responded</option>
            <option value="CLOSED">Closed</option>
          </select>
        </div>
        {pagination && (
          <p className="text-sm text-slate-600" aria-live="polite">
            {pagination.total} {pagination.total === 1 ? 'enquiry' : 'enquiries'}
            {statusFilter !== 'ALL' ? ` with status ${statusLabel(statusFilter).toLowerCase()}` : ' available'}
          </p>
        )}
      </section>

      {listLoading ? (
        <EnquirySkeleton />
      ) : listError ? (
        <section className="rounded-2xl border border-red-200 bg-white p-6 text-center shadow-sm" role="alert">
          <h2 className="font-bold text-slate-900">Enquiries unavailable</h2>
          <p className="mt-2 break-words text-sm text-slate-600">{listError}</p>
          <button type="button" onClick={() => setListAttempt((value) => value + 1)} className="mt-5 inline-flex items-center gap-2 rounded-lg bg-[#0B603A] px-4 py-2.5 text-sm font-bold text-white hover:bg-[#084B2D] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800">
            <RefreshCw size={16} /> Retry
          </button>
        </section>
      ) : enquiries.length === 0 ? (
        <EmptyState filtered={statusFilter !== 'ALL'} onClear={() => changeFilter({ target: { value: 'ALL' } })} />
      ) : (
        <div className="space-y-4">
          {enquiries.map((enquiry) => (
            <article key={enquiry.id} className="min-w-0 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
              <div className="flex min-w-0 flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <p className="min-w-0 break-words text-xs font-semibold uppercase tracking-wide text-slate-400 [overflow-wrap:anywhere]">{enquiry.subject || 'No subject provided'}</p>
                  <h2 className="mt-1 break-words text-lg font-bold text-slate-900">{enquiry.contactName || 'Contact name unavailable'}</h2>
                  <p className="mt-1 break-all text-sm text-slate-600">{enquiry.email || 'Contact email unavailable'}</p>
                  {enquiry.phone && <p className="mt-1 break-words text-sm text-slate-600">{enquiry.phone}</p>}
                </div>
                <div className="flex max-w-full flex-wrap items-center gap-2">
                  <span className={`max-w-full break-words rounded-full px-3 py-1 text-xs font-bold ring-1 ring-inset ${statusClass(enquiry.status)}`}>
                    {statusLabel(enquiry.status)}
                  </span>
                  <time className="text-xs text-slate-500" dateTime={enquiry.submittedAt}>{formatDate(enquiry.submittedAt)}</time>
                </div>
              </div>
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
                <p className="text-xs text-slate-500">Enquiry received {formatDate(enquiry.submittedAt)}</p>
                <button
                  type="button"
                  aria-expanded={selectedId === enquiry.id && detailIsCurrent && Boolean(selectedEnquiry)}
                  onClick={() => {
                    setUpdateError('')
                    setUpdateMessage('')
                    setDetailAttempt(0)
                    setSelectedId((current) => current === enquiry.id ? '' : enquiry.id)
                  }}
                  className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-emerald-800 px-3.5 py-2 text-sm font-semibold text-emerald-900 hover:bg-emerald-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800"
                >
                  {selectedId === enquiry.id ? 'Hide details' : 'View details'} <ArrowRight size={15} />
                </button>
              </div>
            </article>
          ))}
        </div>
      )}

      {selectedId && (
        <section className="min-w-0 rounded-2xl border border-emerald-200 bg-white p-5 shadow-sm sm:p-6" aria-labelledby="agency-enquiry-detail-title" aria-live="polite">
          {detailLoading ? (
            <div className="space-y-3" role="status" aria-label="Loading enquiry details">
              <div className="h-5 w-52 animate-pulse rounded bg-slate-100" />
              <div className="h-24 animate-pulse rounded-xl bg-slate-100" />
            </div>
          ) : detailError ? (
            <div role="alert">
              <h2 className="font-bold text-slate-900">Enquiry details unavailable</h2>
              <p className="mt-2 break-words text-sm text-slate-600">{detailError}</p>
              <button type="button" onClick={() => setDetailAttempt((value) => value + 1)} className="mt-4 inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3.5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800">
                <RefreshCw size={15} /> Retry details
              </button>
            </div>
          ) : selectedEnquiry ? (
            <>
              <div className="flex min-w-0 flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">Enquiry details</p>
                  <h2 id="agency-enquiry-detail-title" className="mt-1 break-words text-xl font-bold text-slate-900">{selectedEnquiry.subject || 'No subject provided'}</h2>
                </div>
                <span className={`max-w-full break-words rounded-full px-3 py-1 text-xs font-bold ring-1 ring-inset ${statusClass(selectedEnquiry.status)}`}>
                  {statusLabel(selectedEnquiry.status)}
                </span>
              </div>

              <dl className="mt-5 grid min-w-0 gap-4 border-y border-slate-100 py-4 sm:grid-cols-2">
                <div className="min-w-0">
                  <dt className="text-xs font-semibold uppercase tracking-wide text-slate-400">Contact name</dt>
                  <dd className="mt-1 break-words text-sm font-semibold text-slate-800">{selectedEnquiry.contactName || 'Unavailable'}</dd>
                </div>
                <div className="min-w-0">
                  <dt className="text-xs font-semibold uppercase tracking-wide text-slate-400">Contact email</dt>
                  <dd className="mt-1 break-all text-sm font-semibold text-slate-800">{selectedEnquiry.email || 'Unavailable'}</dd>
                </div>
                {selectedEnquiry.phone && (
                  <div className="min-w-0">
                    <dt className="text-xs font-semibold uppercase tracking-wide text-slate-400">Phone</dt>
                    <dd className="mt-1 break-words text-sm font-semibold text-slate-800">{selectedEnquiry.phone}</dd>
                  </div>
                )}
                <div className="min-w-0">
                  <dt className="text-xs font-semibold uppercase tracking-wide text-slate-400">Submitted</dt>
                  <dd className="mt-1 break-words text-sm text-slate-700">{formatDate(selectedEnquiry.submittedAt)}</dd>
                </div>
              </dl>

              <div className="mt-4">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-400">Message</h3>
                <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-6 text-slate-700">{selectedEnquiry.message || 'Message unavailable'}</p>
              </div>

              {updateMessage && <p className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-sm text-emerald-900" role="status">{updateMessage}</p>}
              {updateError && <p className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-800" role="alert">{updateError}</p>}

              {NEXT_STATUS_ACTION[selectedEnquiry.status] && (
                <div className="mt-5 flex min-w-0 flex-wrap items-center gap-3 border-t border-slate-100 pt-4">
                  <button type="button" onClick={updateStatus} disabled={updating} className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-[#0B603A] px-4 py-2.5 text-sm font-bold text-white hover:bg-[#084B2D] disabled:cursor-wait disabled:opacity-60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800">
                    {updating ? 'Savingâ€¦' : NEXT_STATUS_ACTION[selectedEnquiry.status].label}
                  </button>
                  <p className="min-w-0 flex-1 basis-full text-xs leading-5 text-slate-500">
                    Updating status records handling progress only. It does not send a reply, email or notification.
                  </p>
                </div>
              )}
            </>
          ) : null}
        </section>
      )}

      {pagination && pagination.totalPages > 1 && (
        <nav className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3" aria-label="Agency enquiry pages">
          <p className="text-sm text-slate-600">Page {pagination.page} of {pagination.totalPages}<span className="ml-2 text-slate-400">({pagination.total} enquiries)</span></p>
          <div className="flex gap-2">
            <button type="button" onClick={() => setPage((current) => Math.max(1, current - 1))} disabled={page <= 1 || listLoading} className="inline-flex min-h-11 items-center gap-1 rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800 disabled:cursor-not-allowed disabled:opacity-50">
              Previous
            </button>
            <button type="button" onClick={() => setPage((current) => Math.min(pagination.totalPages, current + 1))} disabled={page >= pagination.totalPages || listLoading} className="inline-flex min-h-11 items-center gap-1 rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800 disabled:cursor-not-allowed disabled:opacity-50">
              Next <ArrowRight size={14} />
            </button>
          </div>
        </nav>
      )}
    </main>
  )
}
