import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Building2,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Inbox,
  Mail,
  Phone,
  RefreshCw,
  Search,
  X,
} from 'lucide-react'
import API_URL from '../../config/api'
import useDialogFocus from '../../hooks/useDialogFocus'

const PAGE_SIZE = 15
const STATUSES = ['NEW', 'IN_PROGRESS', 'RESPONDED', 'CLOSED', 'SPAM']
const STATUS_LABELS = {
  NEW: 'New',
  IN_PROGRESS: 'In Progress',
  RESPONDED: 'Responded',
  CLOSED: 'Closed',
  SPAM: 'Spam',
}
const STATUS_STYLES = {
  NEW: 'bg-amber-100 text-amber-800',
  IN_PROGRESS: 'bg-blue-100 text-blue-800',
  RESPONDED: 'bg-emerald-100 text-emerald-800',
  CLOSED: 'bg-slate-200 text-slate-700',
  SPAM: 'bg-red-100 text-red-800',
}
const inputClass =
  'w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none transition focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100'

function safeMessage(status) {
  if (status === 401) return 'Your administrator session has expired. Sign in again.'
  if (status === 403) return 'Administrator access is required to view agency enquiries.'
  if (status === 404) return 'This enquiry is no longer available.'
  if (status === 400) return 'The request could not be validated. Review the selected filters or status.'
  return 'The request could not be completed. Please retry.'
}

async function apiRequest(path, options = {}) {
  let response
  try {
    response = await fetch(API_URL + path, {
      ...options,
      credentials: 'include',
      cache: 'no-store',
      headers: {
        ...(options.body ? { 'Content-Type': 'application/json' } : {}),
        Accept: 'application/json',
        ...options.headers,
      },
    })
  } catch (error) {
    if (error?.name === 'AbortError') throw error
    throw new Error('Unable to reach the service. Check your connection and retry.', { cause: error })
  }

  const body = await response.json().catch(() => null)
  if (!response.ok || body?.success === false) {
    const error = new Error(safeMessage(response.status))
    error.status = response.status
    throw error
  }
  return body
}

function buildQuery(values) {
  const query = new URLSearchParams()
  Object.entries(values).forEach(([key, value]) => {
    if (value !== '' && value !== undefined && value !== null) query.set(key, String(value))
  })
  return query.toString()
}

function formatDate(value) {
  if (!value) return 'Date unavailable'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return 'Date unavailable'
  return new Intl.DateTimeFormat('en', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date)
}

function StatusBadge({ status }) {
  return (
    <span className={'inline-flex whitespace-nowrap rounded-full px-2.5 py-1 text-[11px] font-semibold ' + (STATUS_STYLES[status] || 'bg-slate-100 text-slate-600')}>
      {STATUS_LABELS[status] || status || 'Unknown'}
    </span>
  )
}

function SummaryCard({ label, count, tone }) {
  const toneStyles = {
    emerald: 'bg-emerald-100 text-emerald-800',
    amber: 'bg-amber-100 text-amber-800',
    blue: 'bg-blue-100 text-blue-800',
    slate: 'bg-slate-100 text-slate-700',
    red: 'bg-red-100 text-red-800',
  }

  return (
    <div className="rounded-xl border border-slate-200/80 bg-white p-4 shadow-sm">
      <p className="text-xs font-semibold text-slate-500">{label}</p>
      <p className="mt-2 text-2xl font-bold tracking-tight text-slate-950">
        {count === null ? 'â€”' : Number(count).toLocaleString()}
      </p>
      <span className={'mt-3 inline-flex rounded-full px-2.5 py-1 text-[10px] font-semibold ' + toneStyles[tone]}>
        From saved enquiries
      </span>
    </div>
  )
}

export default function AgencyEnquiries() {
  const [enquiries, setEnquiries] = useState([])
  const [agencies, setAgencies] = useState([])
  const [counts, setCounts] = useState(null)
  const [pagination, setPagination] = useState({ page: 1, pageSize: PAGE_SIZE, total: 0, totalPages: 0 })
  const [search, setSearch] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('ALL')
  const [agencyFilter, setAgencyFilter] = useState('')
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(true)
  const [agencyLoading, setAgencyLoading] = useState(true)
  const [agencyError, setAgencyError] = useState('')
  const [agencyRefreshKey, setAgencyRefreshKey] = useState(0)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState(null)
  const [refreshKey, setRefreshKey] = useState(0)
  const [selectedId, setSelectedId] = useState(null)
  const [detail, setDetail] = useState(null)
  const [detailLoading, setDetailLoading] = useState(false)
  const [detailError, setDetailError] = useState('')
  const [updatingStatus, setUpdatingStatus] = useState(false)
  const detailRequestRef = useRef(0)
  const statusUpdateRef = useRef(false)

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(search.trim()), 300)
    return () => window.clearTimeout(timer)
  }, [search])

  useEffect(() => {
    const controller = new AbortController()
    apiRequest('/api/agency/admin/list?status=ALL', { signal: controller.signal })
      .then((body) => {
        const rows = Array.isArray(body?.agencies) ? body.agencies : []
        setAgencies(rows.map(({ id, name }) => ({ id, name })))
        setAgencyError('')
        setAgencyLoading(false)
      })
      .catch((requestError) => {
        if (requestError.name !== 'AbortError') {
          setAgencyError(requestError.message)
          setAgencyLoading(false)
        }
      })
    return () => controller.abort()
  }, [agencyRefreshKey])

  useEffect(() => {
    const controller = new AbortController()
    const query = buildQuery({
      page,
      pageSize: PAGE_SIZE,
      q: debouncedSearch,
      status: statusFilter,
      agencyId: agencyFilter,
    })

    async function loadEnquiries() {
      try {
        const body = await apiRequest('/api/admin/enquiries?' + query, { signal: controller.signal })
        setEnquiries(Array.isArray(body?.enquiries) ? body.enquiries : [])
        setPagination(body?.pagination || { page, pageSize: PAGE_SIZE, total: 0, totalPages: 0 })
        setCounts(body?.counts || null)
        setError('')
      } catch (requestError) {
        if (requestError.name !== 'AbortError') setError(requestError.message)
      } finally {
        if (!controller.signal.aborted) setLoading(false)
      }
    }

    void loadEnquiries()
    return () => controller.abort()
  }, [page, debouncedSearch, statusFilter, agencyFilter, refreshKey])

  const totalPages = Math.max(pagination.totalPages || 0, 1)
  const rangeStart = pagination.total === 0 ? 0 : (page - 1) * PAGE_SIZE + 1
  const rangeEnd = Math.min(page * PAGE_SIZE, pagination.total)

  const summaryCards = useMemo(() => [
    { label: 'All Enquiries', count: counts?.ALL ?? (counts ? STATUSES.reduce((sum, status) => sum + (counts[status] || 0), 0) : null), tone: 'emerald' },
    { label: 'New', count: counts?.NEW ?? null, tone: 'amber' },
    { label: 'In Progress', count: counts?.IN_PROGRESS ?? null, tone: 'blue' },
    { label: 'Responded', count: counts?.RESPONDED ?? null, tone: 'emerald' },
    { label: 'Closed', count: counts?.CLOSED ?? null, tone: 'slate' },
    { label: 'Spam', count: counts?.SPAM ?? null, tone: 'red' },
  ], [counts])

  function updateFilter(setter, value) {
    setter(value)
    setPage(1)
    setLoading(true)
  }

  function clearFilters() {
    setSearch('')
    setStatusFilter('ALL')
    setAgencyFilter('')
    setPage(1)
    setLoading(true)
  }

  function showNotice(type, text) {
    setNotice({ type, text })
  }

  async function openEnquiry(id) {
    const requestId = detailRequestRef.current + 1
    detailRequestRef.current = requestId
    setSelectedId(id)
    setDetail(null)
    setDetailError('')
    setDetailLoading(true)
    try {
      const body = await apiRequest('/api/admin/enquiries/' + encodeURIComponent(id))
      if (requestId === detailRequestRef.current) setDetail(body?.enquiry || null)
    } catch (requestError) {
      if (requestId === detailRequestRef.current) setDetailError(requestError.message)
    } finally {
      if (requestId === detailRequestRef.current) setDetailLoading(false)
    }
  }

  function closeDetail() {
    if (updatingStatus) return
    detailRequestRef.current += 1
    setSelectedId(null)
    setDetail(null)
    setDetailError('')
  }

  const detailDialogRef = useDialogFocus(Boolean(selectedId), closeDetail)

  async function updateStatus(nextStatus) {
    if (!detail || statusUpdateRef.current || nextStatus === detail.status) return
    statusUpdateRef.current = true
    setUpdatingStatus(true)
    setNotice(null)
    try {
      const body = await apiRequest('/api/admin/enquiries/' + encodeURIComponent(detail.id) + '/status', {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      })
      setDetail((current) => ({ ...current, ...body.enquiry }))
      showNotice('success', 'Enquiry status updated to ' + (STATUS_LABELS[nextStatus] || nextStatus) + '.')
      setPage(1)
      setLoading(true)
      setRefreshKey((current) => current + 1)
    } catch (requestError) {
      showNotice('error', requestError.message)
    } finally {
      statusUpdateRef.current = false
      setUpdatingStatus(false)
    }
  }

  function retryList() {
    setLoading(true)
    setRefreshKey((current) => current + 1)
    if (agencyError) {
      setAgencyLoading(true)
      setAgencyRefreshKey((current) => current + 1)
    }
  }

  return (
    <div className="min-h-full space-y-4 text-slate-900">
      {notice && (
        <div
          className={'fixed right-5 top-5 z-[100] flex max-w-[min(90vw,34rem)] items-center gap-2 rounded-xl px-4 py-3 text-sm font-medium text-white shadow-xl ' + (notice.type === 'success' ? 'bg-emerald-950' : 'bg-red-800')}
          role={notice.type === 'success' ? 'status' : 'alert'}
        >
          <Check size={17} />
          <span>{notice.text}</span>
          <button type="button" onClick={() => setNotice(null)} aria-label="Dismiss message"><X size={15} /></button>
        </div>
      )}

      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="rounded-xl bg-[#dce8f0] p-3 text-emerald-950"><Inbox size={23} /></div>
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Agency Enquiries</h1>
            <p className="mt-1 max-w-2xl text-sm leading-6 text-slate-600">
              Review private messages sent to approved agencies and update their handling status.
            </p>
          </div>
        </div>
        <button type="button" onClick={retryList} disabled={loading} className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50">
          <RefreshCw size={16} className={loading ? 'animate-spin' : ''} />Refresh
        </button>
      </header>

      <section className="grid grid-cols-2 gap-3 sm:grid-cols-3 2xl:grid-cols-6" aria-label="Enquiry counts by status">
        {summaryCards.map((card) => <SummaryCard key={card.label} {...card} />)}
      </section>

      {(error || agencyError) && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-100 bg-red-50 px-4 py-3 text-sm text-red-800" role="alert">
          <span>{error || ('Agency filter options could not be loaded. ' + agencyError)}</span>
          <button type="button" onClick={retryList} className="font-semibold underline">Retry</button>
        </div>
      )}

      <section className="rounded-2xl border border-slate-200/80 bg-white p-3 shadow-sm">
        <div className="grid grid-cols-1 gap-2 md:grid-cols-[minmax(220px,1.5fr)_minmax(150px,0.8fr)_minmax(180px,1fr)_auto]">
          <label className="relative block">
            <Search size={17} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              value={search}
              onChange={(event) => { setSearch(event.target.value); setPage(1); setLoading(true) }}
              placeholder="Search contact, subject or message"
              aria-label="Search enquiries"
              className={inputClass + ' pl-9'}
            />
          </label>
          <select value={statusFilter} onChange={(event) => updateFilter(setStatusFilter, event.target.value)} className={inputClass} aria-label="Filter by status">
            <option value="ALL">All statuses</option>
            {STATUSES.map((status) => <option key={status} value={status}>{STATUS_LABELS[status]}</option>)}
          </select>
          <select value={agencyFilter} onChange={(event) => updateFilter(setAgencyFilter, event.target.value)} className={inputClass} aria-label="Filter by agency" disabled={agencyLoading || Boolean(agencyError)}>
            <option value="">All agencies</option>
            {agencies.map((agency) => <option key={agency.id} value={agency.id}>{agency.name}</option>)}
          </select>
          <button type="button" onClick={clearFilters} className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-50">Clear filters</button>
        </div>
        <p className="mt-2 px-1 text-[11px] text-slate-500">Results are sorted newest first. Search and filters apply across the enquiry list.</p>
      </section>

      <section className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
          <div>
            <h2 className="text-sm font-bold text-slate-900">Inbox</h2>
            <p className="mt-0.5 text-xs text-slate-500">{pagination.total.toLocaleString()} {pagination.total === 1 ? 'enquiry' : 'enquiries'}</p>
          </div>
          {agencyLoading && <span className="text-xs text-slate-500">Loading agency filters...</span>}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] text-left text-sm">
            <thead className="bg-slate-50 text-xs text-slate-500">
              <tr>
                <th className="px-4 py-3 font-semibold">Contact</th>
                <th className="px-4 py-3 font-semibold">Agency</th>
                <th className="px-4 py-3 font-semibold">Subject and message</th>
                <th className="px-4 py-3 font-semibold">Submitted</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                <th className="px-4 py-3 font-semibold">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr><td colSpan={6} className="px-4 py-14 text-center text-sm text-slate-500" role="status">Loading enquiries...</td></tr>
              ) : error ? (
                <tr><td colSpan={6} className="px-4 py-14 text-center text-sm text-slate-500">Enquiries could not be loaded. Use Retry above.</td></tr>
              ) : enquiries.length === 0 ? (
                <tr><td colSpan={6} className="px-4 py-14 text-center text-sm text-slate-500">No enquiries match these filters.</td></tr>
              ) : enquiries.map((enquiry) => (
                <tr key={enquiry.id} className="align-top transition hover:bg-emerald-50/40">
                  <td className="px-4 py-4">
                    <p className="font-semibold text-slate-900">{enquiry.contactName}</p>
                    <p className="mt-1 text-xs text-slate-500">{enquiry.email}</p>
                  </td>
                  <td className="px-4 py-4 text-sm text-slate-700">{enquiry.agency?.name || 'Agency unavailable'}</td>
                  <td className="max-w-[360px] px-4 py-4">
                    <p className="font-medium text-slate-800">{enquiry.subject || 'No subject'}</p>
                    <p className="mt-1 line-clamp-2 whitespace-pre-wrap text-xs leading-5 text-slate-500">{enquiry.message}</p>
                  </td>
                  <td className="whitespace-nowrap px-4 py-4 text-xs text-slate-600">{formatDate(enquiry.submittedAt)}</td>
                  <td className="px-4 py-4"><StatusBadge status={enquiry.status} /></td>
                  <td className="px-4 py-4">
                    <button type="button" onClick={() => openEnquiry(enquiry.id)} className="rounded-lg bg-emerald-950 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-900">View</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="flex flex-col gap-3 border-t border-slate-100 px-4 py-3 text-xs text-slate-500 sm:flex-row sm:items-center sm:justify-between">
          <span>Showing {rangeStart}-{rangeEnd} of {pagination.total.toLocaleString()} enquiries</span>
          <div className="flex items-center gap-2">
            <button type="button" disabled={page <= 1 || loading} onClick={() => { setPage((current) => current - 1); setLoading(true) }} className="rounded-lg border border-slate-200 px-3 py-2 disabled:opacity-40" aria-label="Previous page"><ChevronLeft size={14} /></button>
            <span className="rounded-lg bg-emerald-950 px-3 py-2 font-semibold text-white">{page} / {totalPages}</span>
            <button type="button" disabled={page >= totalPages || loading} onClick={() => { setPage((current) => current + 1); setLoading(true) }} className="rounded-lg border border-slate-200 px-3 py-2 disabled:opacity-40" aria-label="Next page"><ChevronRight size={14} /></button>
          </div>
        </div>
      </section>

      {selectedId && (
        <div className="fixed inset-0 z-50 flex justify-end bg-slate-950/30">
          <button type="button" aria-label="Close enquiry details" aria-hidden="true" tabIndex={-1} onClick={closeDetail} className="absolute inset-0" />
          <aside ref={detailDialogRef} role="dialog" aria-modal="true" aria-labelledby="admin-enquiry-details-title" tabIndex={-1} className="relative z-10 flex h-full w-full max-w-xl flex-col overflow-y-auto bg-white shadow-2xl">
            <div className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-100 bg-[#f3f6ff] px-5 py-4">
              <div>
                <h2 id="admin-enquiry-details-title" className="font-bold text-slate-900">Enquiry details</h2>
                <p className="mt-1 text-xs text-slate-500">Private administrator view</p>
              </div>
              <button type="button" onClick={closeDetail} disabled={updatingStatus} aria-label="Close panel" className="flex min-h-11 min-w-11 items-center justify-center rounded-lg p-2 hover:bg-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-800 disabled:opacity-50"><X size={18} /></button>
            </div>

            {detailLoading ? (
              <div className="flex flex-1 items-center justify-center gap-2 text-sm text-slate-500" role="status"><Clock3 size={17} className="animate-pulse" />Loading enquiry details...</div>
            ) : detailError ? (
              <div className="m-5 rounded-xl border border-red-100 bg-red-50 p-4 text-sm text-red-800" role="alert">
                <p>{detailError}</p>
                <button type="button" onClick={() => openEnquiry(selectedId)} className="mt-3 font-semibold underline">Retry</button>
              </div>
            ) : detail && (
              <div className="flex-1 space-y-5 px-5 py-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-lg font-bold text-slate-950">{detail.contactName}</p>
                    <p className="mt-1 text-xs text-slate-500">Submitted {formatDate(detail.submittedAt)}</p>
                  </div>
                  <StatusBadge status={detail.status} />
                </div>

                <section className="grid gap-3 rounded-xl border border-slate-200 p-4 sm:grid-cols-2">
                  <div className="flex min-w-0 items-start gap-2">
                    <Mail size={16} className="mt-0.5 shrink-0 text-emerald-800" />
                    <div className="min-w-0">
                      <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Email</p>
                      <a href={'mailto:' + detail.email} className="break-all text-sm font-medium text-emerald-900 hover:underline">{detail.email}</a>
                    </div>
                  </div>
                  <div className="flex min-w-0 items-start gap-2">
                    <Phone size={16} className="mt-0.5 shrink-0 text-emerald-800" />
                    <div className="min-w-0">
                      <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Phone</p>
                      {detail.phone ? <a href={'tel:' + detail.phone} className="break-all text-sm font-medium text-emerald-900 hover:underline">{detail.phone}</a> : <p className="text-sm text-slate-500">Not provided</p>}
                    </div>
                  </div>
                  <div className="flex min-w-0 items-start gap-2 sm:col-span-2">
                    <Building2 size={16} className="mt-0.5 shrink-0 text-emerald-800" />
                    <div className="min-w-0">
                      <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Agency</p>
                      <p className="text-sm font-medium text-slate-800">{detail.agency?.name || 'Agency unavailable'}</p>
                    </div>
                  </div>
                </section>

                <section className="space-y-2">
                  <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">Subject</h3>
                  <p className="rounded-xl bg-slate-50 p-3 text-sm font-semibold text-slate-900">{detail.subject || 'No subject provided'}</p>
                </section>

                <section className="space-y-2">
                  <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">Message</h3>
                  <p className="min-h-32 whitespace-pre-wrap break-words rounded-xl bg-slate-50 p-4 text-sm leading-6 text-slate-700">{detail.message}</p>
                </section>

                <section className="space-y-2 border-t border-slate-100 pt-4">
                  <label htmlFor="enquiry-status" className="text-xs font-bold uppercase tracking-wide text-slate-500">Update status</label>
                  <select id="enquiry-status" value={detail.status} disabled={updatingStatus} onChange={(event) => updateStatus(event.target.value)} className={inputClass + ' disabled:opacity-60'}>
                    {STATUSES.map((status) => <option key={status} value={status}>{STATUS_LABELS[status]}</option>)}
                  </select>
                  <p className="text-xs leading-5 text-slate-500">Changing status only updates this record. It does not send an email to the student.</p>
                  {updatingStatus && <p className="text-xs font-medium text-emerald-800" role="status">Updating status...</p>}
                </section>
              </div>
            )}
          </aside>
        </div>
      )}
    </div>
  )
}
