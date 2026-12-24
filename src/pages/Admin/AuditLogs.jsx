import { useEffect, useMemo, useRef, useState } from 'react'
import { ChevronDown, ChevronLeft, ChevronRight, ClipboardList, RefreshCw, Search, ShieldCheck } from 'lucide-react'
import useAuth from '../../auth/useAuth'
import API_BASE_URL from '../../config/api'
import {
  ACTION_RESOURCE_TYPES,
  AUDIT_ACTIONS,
  AUDIT_OUTCOMES,
  AUDIT_PAGE_SIZES,
  AUDIT_RESOURCE_TYPES,
  buildAuditQuery,
  formatAuditAction,
  formatAuditResourceType,
  getApprovedMetadataEntries,
  shortAuditIdentifier,
  validateAuditFilters,
} from './auditLogsUtils'

const DEFAULT_FILTERS = Object.freeze({
  action: '',
  resourceType: '',
  outcome: '',
  actorUserId: '',
  resourceId: '',
  fromDate: '',
  toDate: '',
  pageSize: 25,
})

const FIELD_CLASS = 'w-full min-w-0 rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none transition focus:border-emerald-700 focus:ring-2 focus:ring-emerald-100'
const BUTTON_CLASS = 'inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 disabled:cursor-not-allowed disabled:opacity-50'

function localDateInput(value) {
  const year = value.getFullYear()
  const month = String(value.getMonth() + 1).padStart(2, '0')
  const day = String(value.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function formatTimestamp(value) {
  if (typeof value !== 'string') return 'Date unavailable'
  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) return 'Date unavailable'
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date)
}

function formatRangeBound(value) {
  if (typeof value !== 'string') return 'Unavailable'
  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) return 'Unavailable'
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date)
}

function OutcomeBadge({ outcome }) {
  const styles = {
    SUCCEEDED: 'border-emerald-200 bg-emerald-50 text-emerald-900',
    FAILED: 'border-amber-200 bg-amber-50 text-amber-900',
    DENIED: 'border-rose-200 bg-rose-50 text-rose-900',
  }
  return (
    <span className={`inline-flex whitespace-nowrap rounded-full border px-2.5 py-1 text-xs font-semibold ${styles[outcome] || 'border-slate-200 bg-slate-50 text-slate-800'}`}>
      {outcome || 'Unknown'}
    </span>
  )
}

function MetadataDetails({ event }) {
  if (event.metadataWithheld === true) {
    return <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950">Metadata is unavailable because it did not satisfy the audit response policy.</p>
  }

  const entries = getApprovedMetadataEntries(event.metadata)
  if (!entries.length) {
    return <p className="text-sm text-slate-500">No approved metadata was recorded for this event.</p>
  }

  return (
    <dl className="grid min-w-0 gap-3 sm:grid-cols-2">
      {entries.map((entry) => (
        <div key={entry.key} className="min-w-0 rounded-lg bg-slate-50 p-3">
          <dt className="text-xs font-semibold text-slate-500">{entry.label}</dt>
          <dd className="mt-1 break-words text-sm text-slate-900">{entry.value}</dd>
        </div>
      ))}
    </dl>
  )
}

function EventDetails({ event }) {
  const details = [
    ['Event ID', event.id || 'Unavailable'],
    ['Administrator ID', event.actorUserId || 'Unavailable'],
    ['Action', event.action || 'Unrecognized'],
    ['Resource type', event.resourceType || 'Unrecognized'],
    ['Resource ID', event.resourceId || 'Not linked'],
    ['Outcome', event.outcome || 'Unknown'],
    ['Correlation ID', event.correlationId || 'Not available'],
    ['Timestamp', formatTimestamp(event.createdAt)],
  ]

  return (
    <section className="min-w-0 space-y-4 rounded-xl border border-slate-200 bg-white p-4 sm:p-5" aria-label="Audit event details">
      <h3 className="text-sm font-bold text-slate-900">Event details</h3>
      <dl className="grid min-w-0 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {details.map(([label, value]) => (
          <div key={label} className="min-w-0">
            <dt className="text-xs font-semibold text-slate-500">{label}</dt>
            <dd className="mt-1 break-all font-mono text-xs text-slate-900">{value}</dd>
          </div>
        ))}
      </dl>
      {event.action === 'agency.document.read' && (
        <p className="rounded-lg border border-blue-200 bg-blue-50 p-3 text-sm text-blue-950">
          This event records authorized access initiation after document validation. It does not confirm a completed download or that the document was viewed.
        </p>
      )}
      <div className="space-y-2">
        <h4 className="text-xs font-bold uppercase tracking-wide text-slate-500">Approved metadata</h4>
        <MetadataDetails event={event} />
      </div>
    </section>
  )
}

function LoadingState() {
  return (
    <div className="space-y-3" role="status" aria-live="polite" aria-label="Loading audit events">
      <span className="sr-only">Loading audit events</span>
      {Array.from({ length: 4 }, (_, index) => (
        <div key={index} aria-hidden="true" className="h-24 animate-pulse rounded-xl border border-slate-100 bg-white" />
      ))}
    </div>
  )
}

function safeRequestError(status, pageIndex) {
  if (status === 401) return 'Your administrator session has expired. Sign in again.'
  if (status === 403) return 'Administrator access is required to view audit events.'
  if (status === 400 && pageIndex > 0) return 'This page cursor is invalid or expired. Return to the first page and retry.'
  if (status === 400) return 'The audit request was rejected. Review the selected filters and date range.'
  if (status === 429) return 'Audit events cannot be loaded right now. Wait briefly, then retry.'
  return 'Audit events could not be loaded. Check your connection and retry.'
}

function eventKey(event, index) {
  return event.id || `event-${index}`
}

function EventSummary({ event, expanded, detailsId, onToggle }) {
  return (
    <>
      <div className="min-w-0">
        <p className="break-words text-sm font-semibold text-slate-900">{formatAuditAction(event.action)}</p>
        <p className="mt-1 text-xs text-slate-500">{formatTimestamp(event.createdAt)}</p>
      </div>
      <div className="min-w-0">
        <p className="text-xs font-semibold text-slate-500">Resource</p>
        <p className="mt-1 break-words text-sm text-slate-800">{formatAuditResourceType(event.resourceType)}</p>
        <p className="break-all font-mono text-xs text-slate-500" title={event.resourceId || undefined}>{shortAuditIdentifier(event.resourceId, 18)}</p>
      </div>
      <div className="min-w-0">
        <p className="text-xs font-semibold text-slate-500">Administrator ID</p>
        <p className="mt-1 break-all font-mono text-xs text-slate-800" title={event.actorUserId || undefined}>{shortAuditIdentifier(event.actorUserId, 18)}</p>
      </div>
      <div className="flex min-w-0 items-center justify-between gap-3 sm:justify-start">
        <OutcomeBadge outcome={event.outcome} />
        <button
          type="button"
          aria-expanded={expanded}
          aria-controls={detailsId}
          aria-label={`${expanded ? 'Hide' : 'Show'} details for ${formatAuditAction(event.action)}`}
          onClick={onToggle}
          className={`${BUTTON_CLASS} min-h-11 px-3`}
        >
          {expanded ? 'Hide details' : 'Details'}
        </button>
      </div>
    </>
  )
}

export default function AuditLogs() {
  const { status, user, invalidateSession } = useAuth()
  if (status !== 'authenticated' || user?.role !== 'ADMIN') {
    return <div className="min-h-24" role="status">Verifying administrator access…</div>
  }
  return <AuditLogsContent key={user.id} invalidateSession={invalidateSession} />
}

function AuditLogsContent({ invalidateSession }) {
  const [draftFilters, setDraftFilters] = useState({ ...DEFAULT_FILTERS })
  const [appliedFilters, setAppliedFilters] = useState({ ...DEFAULT_FILTERS })
  const [validationError, setValidationError] = useState('')
  const [cursorByPage, setCursorByPage] = useState([null])
  const [pageIndex, setPageIndex] = useState(0)
  const [refreshCount, setRefreshCount] = useState(0)
  const [retryCount, setRetryCount] = useState(0)
  const [loadState, setLoadState] = useState('loading')
  const [events, setEvents] = useState([])
  const [pagination, setPagination] = useState(null)
  const [effectiveRange, setEffectiveRange] = useState(null)
  const [errorMessage, setErrorMessage] = useState('')
  const [expandedKey, setExpandedKey] = useState('')
  const requestSequence = useRef(0)

  const currentCursor = cursorByPage[pageIndex] || null
  const queryString = useMemo(
    () => buildAuditQuery(appliedFilters, currentCursor),
    [appliedFilters, currentCursor],
  )

  useEffect(() => {
    const controller = new AbortController()
    const requestId = ++requestSequence.current

    async function loadEvents() {
      try {
        const response = await fetch(`${API_BASE_URL}/api/admin/audit-logs?${queryString}`, {
          method: 'GET',
          credentials: 'include',
          cache: 'no-store',
          headers: { Accept: 'application/json' },
          signal: controller.signal,
        })

        if (response.status === 401) {
          if (requestId === requestSequence.current && !controller.signal.aborted) invalidateSession()
          throw Object.assign(new Error('Authentication required.'), { status: 401 })
        }

        const body = await response.json().catch(() => null)
        const validResponse = response.ok &&
          body?.success === true &&
          Array.isArray(body.events) &&
          Number.isInteger(body.pagination?.pageSize) &&
          typeof body.pagination?.hasMore === 'boolean' &&
          (body.pagination.nextCursor === null || typeof body.pagination.nextCursor === 'string') &&
          typeof body.effectiveRange?.from === 'string' &&
          typeof body.effectiveRange?.to === 'string' &&
          body.effectiveRange.fromInclusive === true &&
          body.effectiveRange.toExclusive === true
        if (!validResponse) throw Object.assign(new Error('Audit request failed.'), { status: response.status })
        if (requestId !== requestSequence.current || controller.signal.aborted) return

        setEvents(body.events)
        setPagination(body.pagination)
        setEffectiveRange(body.effectiveRange)
        setLoadState('success')
      } catch (error) {
        if (controller.signal.aborted || error?.name === 'AbortError' || requestId !== requestSequence.current) return
        setEvents([])
        setPagination(null)
        setLoadState('error')
        setErrorMessage(error?.status
          ? safeRequestError(error.status, pageIndex)
          : 'Audit events could not be loaded. Check your connection and retry.')
      }
    }

    loadEvents()
    return () => controller.abort()
  }, [queryString, pageIndex, refreshCount, retryCount, invalidateSession])

  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'your local timezone'
  const yesterday = new Date()
  yesterday.setDate(yesterday.getDate() - 1)
  const latestAllowedEndDate = localDateInput(yesterday)

  function updateDraft(field, value) {
    setDraftFilters((current) => ({ ...current, [field]: value }))
    setValidationError('')
  }

  function applyFilters(event) {
    event.preventDefault()
    const message = validateAuditFilters(draftFilters)
    if (message) {
      setValidationError(message)
      return
    }

    setValidationError('')
    setAppliedFilters({ ...draftFilters })
    setCursorByPage([null])
    setPageIndex(0)
    setEvents([])
    setPagination(null)
    setEffectiveRange(null)
    setErrorMessage('')
    setLoadState('loading')
    setExpandedKey('')
    setRefreshCount((count) => count + 1)
  }

  function resetFilters() {
    setDraftFilters({ ...DEFAULT_FILTERS })
    setAppliedFilters({ ...DEFAULT_FILTERS })
    setValidationError('')
    setCursorByPage([null])
    setPageIndex(0)
    setEvents([])
    setPagination(null)
    setEffectiveRange(null)
    setErrorMessage('')
    setLoadState('loading')
    setExpandedKey('')
    setRefreshCount((count) => count + 1)
  }

  function refreshEvents() {
    setCursorByPage([null])
    setPageIndex(0)
    setEvents([])
    setPagination(null)
    setEffectiveRange(null)
    setLoadState('loading')
    setExpandedKey('')
    setRefreshCount((count) => count + 1)
  }

  function goToNextPage() {
    if (loadState !== 'success' || !pagination?.hasMore || !pagination.nextCursor) return
    const nextIndex = pageIndex + 1
    setCursorByPage((current) => [...current.slice(0, nextIndex), pagination.nextCursor])
    setPageIndex(nextIndex)
    setEvents([])
    setPagination(null)
    setLoadState('loading')
    setExpandedKey('')
  }

  function goToPreviousPage() {
    if (pageIndex < 1 || loadState === 'loading') return
    setPageIndex((current) => current - 1)
    setEvents([])
    setPagination(null)
    setLoadState('loading')
    setExpandedKey('')
  }

  const hasAppliedFilters = Boolean(
    appliedFilters.action || appliedFilters.resourceType || appliedFilters.outcome ||
    appliedFilters.actorUserId || appliedFilters.resourceId || appliedFilters.fromDate || appliedFilters.toDate,
  )

  return (
    <div className="min-w-0 max-w-full space-y-5 overflow-hidden text-slate-900 sm:space-y-6">
      <header className="flex min-w-0 flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 items-start gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-900">
            <ClipboardList size={22} aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Audit Logs</h1>
            <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-600">
              Read-only records of supported administrative changes and authorized sensitive access. The API returns identifiers and policy-approved metadata.
            </p>
          </div>
        </div>
        <button type="button" onClick={refreshEvents} disabled={loadState === 'loading'} className={`${BUTTON_CLASS} shrink-0`}>
          <RefreshCw size={16} aria-hidden="true" className={loadState === 'loading' ? 'animate-spin' : ''} />
          Refresh
        </button>
      </header>

      <form onSubmit={applyFilters} className="min-w-0 space-y-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
        <div className="flex items-center gap-2">
          <Search size={17} className="text-emerald-800" aria-hidden="true" />
          <h2 className="text-base font-bold text-slate-900">Filters</h2>
        </div>
        <div className="grid min-w-0 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <label className="min-w-0 space-y-1.5 text-sm font-semibold text-slate-700">
            Action
            <span className="relative block">
              <select
                value={draftFilters.action}
                onChange={(event) => {
                  const action = event.target.value
                  setDraftFilters((current) => ({ ...current, action, resourceType: action ? ACTION_RESOURCE_TYPES[action] : current.resourceType }))
                  setValidationError('')
                }}
                className={`${FIELD_CLASS} appearance-none pr-9`}
              >
                <option value="">All supported actions</option>
                {AUDIT_ACTIONS.map((action) => <option key={action} value={action}>{formatAuditAction(action)}</option>)}
              </select>
              <ChevronDown size={15} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-slate-500" aria-hidden="true" />
            </span>
          </label>

          <label className="min-w-0 space-y-1.5 text-sm font-semibold text-slate-700">
            Resource type
            <span className="relative block">
              <select
                value={draftFilters.resourceType}
                onChange={(event) => {
                  const resourceType = event.target.value
                  setDraftFilters((current) => ({
                    ...current,
                    resourceType,
                    action: current.action && resourceType && ACTION_RESOURCE_TYPES[current.action] !== resourceType ? '' : current.action,
                  }))
                  setValidationError('')
                }}
                className={`${FIELD_CLASS} appearance-none pr-9`}
              >
                <option value="">All resource types</option>
                {AUDIT_RESOURCE_TYPES.map((resourceType) => <option key={resourceType} value={resourceType}>{formatAuditResourceType(resourceType)}</option>)}
              </select>
              <ChevronDown size={15} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-slate-500" aria-hidden="true" />
            </span>
            <span className="block text-xs font-normal text-slate-500">Selecting a type clears an incompatible action.</span>
          </label>

          <label className="min-w-0 space-y-1.5 text-sm font-semibold text-slate-700">
            Outcome
            <span className="relative block">
              <select value={draftFilters.outcome} onChange={(event) => updateDraft('outcome', event.target.value)} className={`${FIELD_CLASS} appearance-none pr-9`}>
                <option value="">All outcomes</option>
                {AUDIT_OUTCOMES.map((outcome) => <option key={outcome} value={outcome}>{outcome}</option>)}
              </select>
              <ChevronDown size={15} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-slate-500" aria-hidden="true" />
            </span>
          </label>

          <label className="min-w-0 space-y-1.5 text-sm font-semibold text-slate-700">
            Administrator ID
            <input value={draftFilters.actorUserId} onChange={(event) => updateDraft('actorUserId', event.target.value)} maxLength={128} autoComplete="off" spellCheck="false" placeholder="Exact account ID" className={FIELD_CLASS} />
          </label>
          <label className="min-w-0 space-y-1.5 text-sm font-semibold text-slate-700">
            Resource ID
            <input value={draftFilters.resourceId} onChange={(event) => updateDraft('resourceId', event.target.value)} maxLength={128} autoComplete="off" spellCheck="false" placeholder="Exact resource ID" className={FIELD_CLASS} />
          </label>
          <label className="min-w-0 space-y-1.5 text-sm font-semibold text-slate-700">
            Start date (inclusive)
            <input type="date" value={draftFilters.fromDate} max={latestAllowedEndDate} onChange={(event) => updateDraft('fromDate', event.target.value)} className={FIELD_CLASS} />
          </label>
          <label className="min-w-0 space-y-1.5 text-sm font-semibold text-slate-700">
            End date (inclusive)
            <input type="date" value={draftFilters.toDate} max={latestAllowedEndDate} onChange={(event) => updateDraft('toDate', event.target.value)} className={FIELD_CLASS} />
          </label>
          <label className="min-w-0 space-y-1.5 text-sm font-semibold text-slate-700">
            Records per page
            <span className="relative block">
              <select value={draftFilters.pageSize} onChange={(event) => updateDraft('pageSize', Number(event.target.value))} className={`${FIELD_CLASS} appearance-none pr-9`}>
                {AUDIT_PAGE_SIZES.map((pageSize) => <option key={pageSize} value={pageSize}>{pageSize}</option>)}
              </select>
              <ChevronDown size={15} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-slate-500" aria-hidden="true" />
            </span>
          </label>
        </div>
        <p className="text-xs leading-5 text-slate-500">
          Without dates, the API shows the latest 30 days. Dates use your local calendar; the end date is converted to the following local midnight. Choose a past end date because future bounds are rejected. Ranges are limited to 366 days.
        </p>
        {validationError && <p className="text-sm text-rose-800" role="alert">{validationError}</p>}
        <div className="flex flex-col gap-2 border-t border-slate-100 pt-4 sm:flex-row sm:items-center">
          <button type="submit" className="inline-flex min-h-11 items-center justify-center rounded-lg bg-emerald-900 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2">
            Apply filters
          </button>
          <button type="button" onClick={resetFilters} className={BUTTON_CLASS}>Clear filters</button>
        </div>
      </form>

      <section className="min-w-0 space-y-3" aria-labelledby="audit-results-heading">
        <div className="flex min-w-0 flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <h2 id="audit-results-heading" className="text-base font-bold text-slate-900">Audit events</h2>
            {effectiveRange && (
              <p className="mt-1 break-words text-xs leading-5 text-slate-600">
                Effective range ({timezone}): {formatRangeBound(effectiveRange.from)} inclusive to {formatRangeBound(effectiveRange.to)} exclusive.
              </p>
            )}
          </div>
          {loadState === 'success' && <p className="shrink-0 text-sm text-slate-600">Showing {events.length} {events.length === 1 ? 'record' : 'records'} · page {pageIndex + 1}</p>}
        </div>

        {loadState === 'loading' && <LoadingState />}

        {loadState === 'error' && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 p-5" role="alert">
            <h3 className="font-semibold text-rose-950">Could not load audit events</h3>
            <p className="mt-1 text-sm text-rose-900">{errorMessage}</p>
            <div className="mt-4 flex flex-wrap gap-2">
              <button type="button" onClick={() => { setLoadState('loading'); setErrorMessage(''); setRetryCount((count) => count + 1) }} className="min-h-10 rounded-lg bg-rose-900 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-700 focus-visible:ring-offset-2">Retry</button>
              {pageIndex > 0 && <button type="button" onClick={() => { setCursorByPage([null]); setPageIndex(0); setEvents([]); setPagination(null); setLoadState('loading') }} className={BUTTON_CLASS}>Return to first page</button>}
            </div>
          </div>
        )}

        {loadState === 'success' && events.length === 0 && (
          <div className="rounded-xl border border-slate-200 bg-white px-5 py-10 text-center" role="status">
            <ShieldCheck size={24} className="mx-auto text-emerald-800" aria-hidden="true" />
            <h3 className="mt-3 font-semibold text-slate-900">{hasAppliedFilters ? 'No matching audit events' : 'No events in the selected range'}</h3>
            <p className="mx-auto mt-1 max-w-xl text-sm leading-6 text-slate-600">
              {hasAppliedFilters ? 'No records matched the applied filters and date range. Clear filters or adjust the date range to search again.' : 'The API returned no audit events for the current date range. This does not indicate whether records exist outside that range.'}
            </p>
          </div>
        )}

        {loadState === 'success' && events.length > 0 && (
          <>
            <div className="space-y-3 lg:hidden">
              {events.map((event, index) => {
                const key = eventKey(event, index)
                const detailsId = `audit-details-mobile-${pageIndex}-${index}`
                const expanded = expandedKey === key
                return (
                  <article key={key} className="min-w-0 space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                    <EventSummary event={event} expanded={expanded} detailsId={detailsId} onToggle={() => setExpandedKey(expanded ? '' : key)} />
                    {expanded && <div id={detailsId}><EventDetails event={event} /></div>}
                  </article>
                )
              })}
            </div>

            <div className="hidden min-w-0 overflow-x-auto rounded-xl border border-slate-200 bg-white lg:block">
              <table className="w-full min-w-[850px] border-collapse text-left">
                <caption className="sr-only">Administrative audit events in the selected range</caption>
                <thead className="bg-slate-50 text-xs font-bold uppercase tracking-wide text-slate-600">
                  <tr>
                    <th scope="col" className="px-4 py-3">Date and action</th>
                    <th scope="col" className="px-4 py-3">Resource</th>
                    <th scope="col" className="px-4 py-3">Administrator ID</th>
                    <th scope="col" className="px-4 py-3">Outcome</th>
                    <th scope="col" className="px-4 py-3">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {events.map((event, index) => {
                    const key = eventKey(event, index)
                    const detailsId = `audit-details-desktop-${pageIndex}-${index}`
                    const expanded = expandedKey === key
                    return (
                      <FragmentRow
                        key={key}
                        event={event}
                        detailsId={detailsId}
                        expanded={expanded}
                        onToggle={() => setExpandedKey(expanded ? '' : key)}
                      />
                    )
                  })}
                </tbody>
              </table>
            </div>

            {pagination && (
              <nav aria-label="Audit event pages" className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-3 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-sm text-slate-600">Page {pageIndex + 1}; total matching pages are not calculated.</p>
                <div className="flex items-center gap-2">
                  <button type="button" onClick={goToPreviousPage} disabled={pageIndex === 0 || loadState === 'loading'} className={BUTTON_CLASS}>
                    <ChevronLeft size={16} aria-hidden="true" /> Previous
                  </button>
                  <button type="button" onClick={goToNextPage} disabled={!pagination.hasMore || !pagination.nextCursor || loadState === 'loading'} className={BUTTON_CLASS}>
                    Next <ChevronRight size={16} aria-hidden="true" />
                  </button>
                </div>
              </nav>
            )}
          </>
        )}
      </section>
    </div>
  )
}

function FragmentRow({ event, detailsId, expanded, onToggle }) {
  return (
    <>
      <tr className="align-top">
        <td className="max-w-xs px-4 py-4">
          <p className="text-xs text-slate-500">{formatTimestamp(event.createdAt)}</p>
          <p className="mt-1 break-words text-sm font-semibold text-slate-900">{formatAuditAction(event.action)}</p>
        </td>
        <td className="max-w-xs px-4 py-4">
          <p className="text-sm text-slate-800">{formatAuditResourceType(event.resourceType)}</p>
          <p className="mt-1 break-all font-mono text-xs text-slate-500" title={event.resourceId || undefined}>{shortAuditIdentifier(event.resourceId, 22)}</p>
        </td>
        <td className="max-w-xs break-all px-4 py-4 font-mono text-xs text-slate-800" title={event.actorUserId || undefined}>{shortAuditIdentifier(event.actorUserId, 22)}</td>
        <td className="px-4 py-4"><OutcomeBadge outcome={event.outcome} /></td>
        <td className="px-4 py-4">
          <button type="button" aria-expanded={expanded} aria-controls={detailsId} onClick={onToggle} className={BUTTON_CLASS}>
            {expanded ? 'Hide details' : 'Details'}
          </button>
        </td>
      </tr>
      {expanded && <tr id={detailsId}><td colSpan={5} className="bg-slate-50 p-4"><EventDetails event={event} /></td></tr>}
    </>
  )
}
