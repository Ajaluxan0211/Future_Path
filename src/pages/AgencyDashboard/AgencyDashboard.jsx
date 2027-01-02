import { useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { ArrowRight, Building2, ClipboardCheck, ExternalLink, Globe2, Inbox, RefreshCw, UserRound } from 'lucide-react'
import API_BASE_URL from '../../config/api'
import useAuth from '../../auth/useAuth'

const API_URL = `${API_BASE_URL}/api/agency/mine`

const STATUS_COPY = {
  PENDING: {
    label: 'Pending verification',
    description: 'Your application is awaiting administrator review. Your agency is not publicly listed while it is pending.',
    className: 'border-amber-200 bg-amber-50 text-amber-950',
  },
  APPROVED: {
    label: 'Approved',
    description: 'Your agency has been approved and is eligible for visibility in the public agency directory.',
    className: 'border-emerald-200 bg-emerald-50 text-emerald-950',
  },
  REJECTED: {
    label: 'Rejected',
    description: 'Your application was not approved. Your agency is not publicly listed.',
    className: 'border-red-200 bg-red-50 text-red-950',
  },
}

function formatSubmissionDate(value) {
  if (!value) return ''
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString()
}

export default function AgencyDashboard() {
  const { user, refreshSession } = useAuth()
  const location = useLocation()
  const [agency, setAgency] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [retryCount, setRetryCount] = useState(0)
  const [enquiryTotalResult, setEnquiryTotalResult] = useState({ key: '', total: null })

  useEffect(() => {
    const controller = new AbortController()

    async function loadAgency() {
      try {
        const response = await fetch(API_URL, {
          method: 'GET',
          credentials: 'include',
          cache: 'no-store',
          headers: { Accept: 'application/json' },
          signal: controller.signal,
        })
        const result = await response.json().catch(() => ({}))

        if (response.status === 401) {
          await refreshSession()
          throw new Error('Your session has expired. Please sign in again.')
        }
        if (response.status === 404) {
          throw new Error('No agency application is linked to this account. If you believe this is an error, contact the site owner.')
        }
        if (!response.ok || result.success !== true || !result.agency) {
          throw new Error(response.status >= 500
            ? 'Could not load your agency information. Please try again.'
            : result.message || 'Could not load your agency information.')
        }

        setAgency(result.agency)
      } catch (requestError) {
        if (requestError.name !== 'AbortError') {
          setError(requestError.message || 'Could not load your agency information. Please try again.')
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false)
      }
    }

    loadAgency()
    return () => controller.abort()
  }, [refreshSession, retryCount])

  useEffect(() => {
    if (agency?.verificationStatus !== 'APPROVED') {
      return undefined
    }

    const controller = new AbortController()
    let active = true
    const requestKey = `APPROVED:${retryCount}`

    async function loadEnquiryTotal() {
      try {
        const response = await fetch(`${API_BASE_URL}/api/agency/enquiries?page=1&pageSize=1`, {
          method: 'GET',
          credentials: 'include',
          cache: 'no-store',
          headers: { Accept: 'application/json' },
          signal: controller.signal,
        })
        const result = await response.json().catch(() => ({}))
        if (
          !response.ok ||
          result.success !== true ||
          !Number.isInteger(result.pagination?.total)
        ) {
          return
        }
        if (active) setEnquiryTotalResult({ key: requestKey, total: result.pagination.total })
      } catch (requestError) {
        if (requestError.name !== 'AbortError' && active) setEnquiryTotalResult({ key: requestKey, total: null })
      }
    }

    void loadEnquiryTotal()
    return () => {
      active = false
      controller.abort()
    }
  }, [agency?.verificationStatus, retryCount])

  const enquiryTotal = enquiryTotalResult.key === `APPROVED:${retryCount}`
    ? enquiryTotalResult.total
    : null

  const statusDetails = STATUS_COPY[agency?.verificationStatus] || {
    label: 'Status unavailable',
    description: 'The application status is not available. Retry to check the current status.',
    className: 'border-slate-200 bg-slate-50 text-slate-900',
  }
  const submittedDate = formatSubmissionDate(agency?.submittedAt)
  const publicProfilePath = agency?.verificationStatus === 'APPROVED' && typeof agency.id === 'string' && agency.id.trim()
    ? `/agencies/${encodeURIComponent(agency.id)}`
    : null

  function retry() {
    setAgency(null)
    setError('')
    setLoading(true)
    setRetryCount((count) => count + 1)
  }

  return (
    <main className="min-w-0 space-y-6" aria-labelledby="agency-dashboard-title">
      {location.state?.registrationSubmitted && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-900" role="status">
          Your agency application was submitted successfully. Its current status is shown below.
        </div>
      )}

      <section className="overflow-hidden rounded-2xl bg-[#075C36] px-5 py-7 text-white shadow-sm sm:px-8 sm:py-9">
        <p className="text-sm font-semibold text-emerald-100">Agency workspace</p>
        <h1 id="agency-dashboard-title" className="mt-2 break-words text-2xl font-extrabold tracking-tight sm:text-3xl">
          Welcome, {agency?.name || user?.name || 'Agency account'}
        </h1>
        <p className="mt-3 max-w-2xl break-words text-sm leading-6 text-emerald-50 sm:text-base">
          Review your application status and access the public FuturePath website.
        </p>
      </section>

      {loading ? (
        <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6" aria-label="Loading agency information">
          <div className="h-5 w-48 animate-pulse rounded bg-slate-100" />
          <div className="h-20 animate-pulse rounded-xl bg-slate-100" />
          <div className="h-16 animate-pulse rounded-xl bg-slate-100" />
        </section>
      ) : error ? (
        <section className="rounded-2xl border border-red-200 bg-white p-5 shadow-sm sm:p-6" role="alert">
          <h2 className="font-bold text-red-900">Agency information unavailable</h2>
          <p className="mt-2 break-words text-sm leading-6 text-red-800">{error}</p>
          <button
            type="button"
            onClick={retry}
            className="mt-4 inline-flex items-center gap-2 rounded-lg bg-emerald-800 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800"
          >
            <RefreshCw size={16} /> Retry
          </button>
        </section>
      ) : agency ? (
        <>
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6" aria-labelledby="agency-status-title">
            <div className={`rounded-xl border p-4 sm:p-5 ${statusDetails.className}`}>
              <div className="flex min-w-0 items-start gap-3">
                <Building2 className="mt-0.5 shrink-0" size={20} />
                <div className="min-w-0 flex-1">
                  <h2 id="agency-status-title" className="break-words text-lg font-bold">{statusDetails.label}</h2>
                  <p className="mt-1 break-words text-sm leading-6">{statusDetails.description}</p>
                  {agency.verificationStatus === 'REJECTED' && agency.rejectionReason && (
                    <p className="mt-3 break-words text-sm"><span className="font-semibold">Review reason:</span> {agency.rejectionReason}</p>
                  )}
                  {submittedDate && <p className="mt-3 text-xs">Application submitted {submittedDate}.</p>}
                </div>
              </div>
            </div>

            <dl className="mt-5 grid min-w-0 gap-4 sm:grid-cols-2">
              <div className="min-w-0 rounded-xl bg-slate-50 p-4">
                <dt className="text-xs font-bold uppercase tracking-wide text-slate-500">Agency</dt>
                <dd className="mt-1 break-words text-sm font-semibold text-slate-900">{agency.name || 'Name unavailable'}</dd>
              </div>
              <div className="min-w-0 rounded-xl bg-slate-50 p-4">
                <dt className="text-xs font-bold uppercase tracking-wide text-slate-500">Account email</dt>
                <dd className="mt-1 break-all text-sm font-semibold text-slate-900">{user?.email || 'Email unavailable'}</dd>
              </div>
            </dl>
          </section>

          <section className="grid min-w-0 gap-4 sm:grid-cols-2" aria-label="Agency shortcuts">
            {agency.verificationStatus === 'APPROVED' && (
              <Link to="/agency/enquiries" className="group flex min-w-0 items-start gap-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm hover:border-emerald-200 hover:shadow-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800">
                <Inbox className="shrink-0 text-emerald-800" size={21} />
                <span className="min-w-0 flex-1">
                  <span className="block break-words font-bold text-slate-900">My enquiries</span>
                  <span className="mt-1 block text-sm leading-5 text-slate-500">
                    {enquiryTotal === null
                      ? 'View and update enquiries sent to your approved agency.'
                      : `${enquiryTotal} visible ${enquiryTotal === 1 ? 'enquiry' : 'enquiries'} to review.`}
                  </span>
                </span>
                <ArrowRight className="shrink-0 text-slate-400 group-hover:text-emerald-800" size={18} />
              </Link>
            )}

            <Link to="/agency/profile" className="group flex min-w-0 items-start gap-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm hover:border-emerald-200 hover:shadow-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800">
              <UserRound className="shrink-0 text-emerald-800" size={21} />
              <span className="min-w-0 flex-1">
                <span className="block break-words font-bold text-slate-900">Business profile</span>
                <span className="mt-1 block text-sm leading-5 text-slate-500">Review your profile and, when approved, update permitted details.</span>
              </span>
              <ArrowRight className="shrink-0 text-slate-400 group-hover:text-emerald-800" size={18} />
            </Link>

            <Link to="/agency/application-status" className="group flex min-w-0 items-start gap-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm hover:border-emerald-200 hover:shadow-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800">
              <ClipboardCheck className="shrink-0 text-emerald-800" size={21} />
              <span className="min-w-0 flex-1">
                <span className="block break-words font-bold text-slate-900">Application status</span>
                <span className="mt-1 block text-sm leading-5 text-slate-500">View the full status details for your application.</span>
              </span>
              <ArrowRight className="shrink-0 text-slate-400 group-hover:text-emerald-800" size={18} />
            </Link>

            {publicProfilePath ? (
              <Link to={publicProfilePath} className="group flex min-w-0 items-start gap-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm hover:border-emerald-200 hover:shadow-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800">
                <Globe2 className="shrink-0 text-emerald-800" size={21} />
                <span className="min-w-0 flex-1">
                  <span className="block break-words font-bold text-slate-900">Public agency profile</span>
                  <span className="mt-1 block text-sm leading-5 text-slate-500">Open the profile shown in the public agency directory.</span>
                </span>
                <ExternalLink className="shrink-0 text-slate-400 group-hover:text-emerald-800" size={17} />
              </Link>
            ) : (
              <Link to="/agencies" className="group flex min-w-0 items-start gap-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm hover:border-emerald-200 hover:shadow-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800">
                <Globe2 className="shrink-0 text-emerald-800" size={21} />
                <span className="min-w-0 flex-1">
                  <span className="block break-words font-bold text-slate-900">Public agency directory</span>
                  <span className="mt-1 block text-sm leading-5 text-slate-500">Browse currently approved agencies.</span>
                </span>
                <ArrowRight className="shrink-0 text-slate-400 group-hover:text-emerald-800" size={18} />
              </Link>
            )}
          </section>
        </>
      ) : null}
    </main>
  )
}
