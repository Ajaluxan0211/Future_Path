import { useEffect, useState } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import {
  ArrowLeft,
  ArrowUpRight,
  Award,
  CalendarDays,
  CircleDollarSign,
  ExternalLink,
  Globe2,
  GraduationCap,
  MapPin,
  RotateCw,
} from 'lucide-react'
import {
  formatFundingAmount,
  formatScholarshipDeadline,
  getScholarship,
  safeApplicationUrl,
} from '../Scholarships/scholarshipApi'

function DetailSkeleton() {
  return (
    <div className="mx-auto max-w-6xl animate-pulse px-5 py-8 sm:px-8">
      <div className="mb-6 h-4 w-36 rounded bg-gray-200" />
      <div className="rounded-2xl border border-gray-200 bg-white p-6 sm:p-8">
        <div className="mb-4 h-7 w-2/3 rounded bg-gray-200" />
        <div className="mb-8 h-4 w-1/3 rounded bg-gray-100" />
        <div className="mb-3 h-5 w-40 rounded bg-gray-200" />
        <div className="mb-2 h-4 w-full rounded bg-gray-100" />
        <div className="mb-8 h-4 w-5/6 rounded bg-gray-100" />
        <div className="h-20 rounded-xl bg-gray-100" />
      </div>
    </div>
  )
}

function RetryState({ notFound, message, onRetry, backHref }) {
  return (
    <main className="flex min-h-[55vh] items-center justify-center bg-[#F0F7F4] px-5 py-12">
      <section className="w-full max-w-lg rounded-2xl border border-gray-200 bg-white p-8 text-center shadow-sm" role={notFound ? undefined : 'alert'}>
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-[#EBF7F1] text-[#0D5C3A]">
          {notFound ? <Award size={22} /> : <RotateCw size={21} />}
        </div>
        <h1 className="text-xl font-bold text-gray-900">{notFound ? 'Scholarship not found' : 'Scholarship details could not be loaded'}</h1>
        <p className="mt-2 text-sm leading-6 text-gray-600">{message}</p>
        {!notFound && (
          <button type="button" onClick={onRetry} className="mt-5 inline-flex items-center gap-2 rounded-lg bg-[#0D5C3A] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#094a2e]">
            <RotateCw size={15} /> Try again
          </button>
        )}
        <div className={notFound ? 'mt-5' : 'mt-4'}>
          <Link to={backHref} className="inline-flex items-center gap-2 text-sm font-semibold text-[#0D5C3A] hover:underline">
            <ArrowLeft size={15} /> Back to scholarships
          </Link>
        </div>
      </section>
    </main>
  )
}

function DetailSection({ title, children }) {
  return (
    <section className="rounded-2xl border border-gray-200 bg-white p-5 sm:p-7">
      <h2 className="mb-4 text-lg font-bold text-gray-900">{title}</h2>
      {children}
    </section>
  )
}

export default function ScholarshipDetail() {
  const { id } = useParams()
  const location = useLocation()
  const [attempt, setAttempt] = useState(0)
  const [request, setRequest] = useState({ id: '', attempt: -1, loading: true, scholarship: null, error: null })
  const backHref = `/scholarships${location.search || ''}`

  useEffect(() => {
    const controller = new AbortController()

    async function loadScholarship() {
      try {
        const body = await getScholarship(id, { signal: controller.signal })
        if (!controller.signal.aborted) {
          setRequest({ id, attempt, loading: false, scholarship: body?.scholarship || null, error: null })
        }
      } catch (error) {
        if (!controller.signal.aborted && error?.name !== 'AbortError') {
          setRequest({ id, attempt, loading: false, scholarship: null, error })
        }
      }
    }

    void loadScholarship()
    return () => controller.abort()
  }, [attempt, id])

  const isCurrentRequest = request.id === id && request.attempt === attempt
  if (!isCurrentRequest || request.loading) return <DetailSkeleton />
  if (request.error || !request.scholarship) {
    const notFound = request.error?.status === 404 || (!request.error && !request.scholarship)
    return (
      <RetryState
        notFound={notFound}
        message={notFound ? 'This scholarship may have been removed or is not publicly available.' : request.error?.message}
        onRetry={() => setAttempt((value) => value + 1)}
        backHref={backHref}
      />
    )
  }

  const scholarship = request.scholarship
  const amount = formatFundingAmount(scholarship)
  const deadline = formatScholarshipDeadline(scholarship.deadline)
  const applicationUrl = safeApplicationUrl(scholarship.applicationUrl)
  const countries = Array.isArray(scholarship.countries) ? scholarship.countries : []
  const universities = Array.isArray(scholarship.universities) ? scholarship.universities : []
  const hasDetails = Boolean(scholarship.eligibility || scholarship.applicationInformation)

  return (
    <main className="min-h-screen bg-[#F0F7F4] px-5 py-6 sm:px-8 sm:py-9">
      <div className="mx-auto max-w-6xl">
        <Link to={backHref} className="mb-5 inline-flex items-center gap-2 text-sm font-semibold text-gray-500 transition-colors hover:text-[#0D5C3A]">
          <ArrowLeft size={16} /> Back to scholarships
        </Link>

        <header className="mb-6 rounded-2xl border border-gray-200 bg-white p-5 shadow-sm sm:p-8">
          <div className="flex min-w-0 items-start gap-4 sm:gap-5">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#EBF7F1] text-[#0D5C3A] sm:h-16 sm:w-16">
              {amount ? <CircleDollarSign size={26} /> : <Award size={27} />}
            </div>
            <div className="min-w-0 flex-1">
              <div className="mb-2 flex flex-wrap items-center gap-2">
                {scholarship.isGlobal && <span className="rounded-full bg-[#ECFDF5] px-3 py-1 text-xs font-bold text-[#047857]">Worldwide</span>}
                {scholarship.fundingType && <span className="rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700">{scholarship.fundingType}</span>}
              </div>
              <h1 className="break-words text-2xl font-bold leading-tight text-gray-900 sm:text-3xl">{scholarship.name}</h1>
              {scholarship.provider && <p className="mt-2 text-sm text-gray-600">Provided by {scholarship.provider}</p>}

              <div className="mt-4 flex flex-wrap gap-2">
                {amount && <span className="inline-flex items-center gap-1.5 rounded-lg bg-[#EBF7F1] px-3 py-2 text-sm font-bold text-[#0D5C3A]"><CircleDollarSign size={15} />{amount}</span>}
                {deadline && <span className="inline-flex items-center gap-1.5 rounded-lg bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-900"><CalendarDays size={15} />Deadline {deadline}</span>}
              </div>
            </div>
          </div>
        </header>

        <div className="grid min-w-0 grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_19rem]">
          <div className="flex min-w-0 flex-col gap-5">
            {hasDetails && (
              <DetailSection title="Scholarship information">
                <div className="flex flex-col gap-5">
                  {scholarship.eligibility && (
                    <div>
                      <h3 className="mb-2 text-sm font-semibold text-gray-800">Eligibility</h3>
                      <p className="whitespace-pre-line break-words text-sm leading-6 text-gray-600">{scholarship.eligibility}</p>
                    </div>
                  )}
                  {scholarship.applicationInformation && (
                    <div>
                      <h3 className="mb-2 text-sm font-semibold text-gray-800">Application information</h3>
                      <p className="whitespace-pre-line break-words text-sm leading-6 text-gray-600">{scholarship.applicationInformation}</p>
                    </div>
                  )}
                </div>
              </DetailSection>
            )}

            {(countries.length > 0 || scholarship.isGlobal) && (
              <DetailSection title="Eligible countries">
                {scholarship.isGlobal ? (
                  <p className="inline-flex items-center gap-2 text-sm text-gray-700"><Globe2 size={16} className="text-[#0D5C3A]" />Worldwide</p>
                ) : (
                  <ul className="flex flex-wrap gap-2">
                    {countries.map((relation) => relation.country?.name && (
                      <li key={relation.countryId} className="inline-flex items-center gap-1.5 rounded-full border border-gray-200 px-3 py-1.5 text-sm text-gray-700">
                        <MapPin size={14} className="text-[#0D5C3A]" />{relation.country.name}{relation.country.code ? ` (${relation.country.code})` : ''}
                      </li>
                    ))}
                  </ul>
                )}
              </DetailSection>
            )}

            {universities.length > 0 && (
              <DetailSection title="Associated universities">
                <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {universities.map((relation) => relation.university && (
                    <li key={relation.universityId}>
                      <Link to={`/universities/${encodeURIComponent(relation.university.id)}`} className="flex h-full min-w-0 items-start gap-3 rounded-xl border border-gray-200 p-4 transition-colors hover:border-[#0D5C3A] hover:bg-[#F7FBF8]">
                        <GraduationCap size={18} className="mt-0.5 shrink-0 text-[#0D5C3A]" />
                        <span className="min-w-0">
                          <span className="block break-words text-sm font-semibold text-gray-900">{relation.university.name}</span>
                          {relation.university.country?.name && <span className="mt-1 block text-xs text-gray-500">{relation.university.country.name}</span>}
                        </span>
                        <ArrowUpRight size={15} className="ml-auto shrink-0 text-gray-400" />
                      </Link>
                    </li>
                  ))}
                </ul>
              </DetailSection>
            )}

            {!hasDetails && countries.length === 0 && !scholarship.isGlobal && universities.length === 0 && (
              <DetailSection title="Scholarship information">
                <p className="text-sm text-gray-600">No additional information has been provided for this scholarship.</p>
              </DetailSection>
            )}
          </div>

          <aside className="min-w-0">
            <section className="rounded-2xl border border-gray-200 bg-white p-5 sm:p-6 lg:sticky lg:top-6">
              <h2 className="border-b border-gray-100 pb-4 text-base font-bold text-gray-900">At a glance</h2>
              <dl className="divide-y divide-gray-100">
                {amount && <div className="flex items-start justify-between gap-3 py-3"><dt className="text-sm text-gray-500">Funding</dt><dd className="break-words text-right text-sm font-semibold text-gray-900">{amount}</dd></div>}
                {scholarship.fundingType && <div className="flex items-start justify-between gap-3 py-3"><dt className="text-sm text-gray-500">Funding type</dt><dd className="break-words text-right text-sm font-semibold text-gray-900">{scholarship.fundingType}</dd></div>}
                {deadline && <div className="flex items-start justify-between gap-3 py-3"><dt className="text-sm text-gray-500">Deadline</dt><dd className="text-right text-sm font-semibold text-gray-900">{deadline}</dd></div>}
                {scholarship.isGlobal && <div className="flex items-start justify-between gap-3 py-3"><dt className="text-sm text-gray-500">Availability</dt><dd className="text-right text-sm font-semibold text-gray-900">Worldwide</dd></div>}
                {scholarship.provider && <div className="flex items-start justify-between gap-3 py-3"><dt className="text-sm text-gray-500">Provider</dt><dd className="break-words text-right text-sm font-semibold text-gray-900">{scholarship.provider}</dd></div>}
              </dl>
              {applicationUrl && (
                <a href={applicationUrl} target="_blank" rel="noreferrer" className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#0D5C3A] px-4 py-3 text-sm font-bold text-white transition-colors hover:bg-[#094a2e]">
                  Visit application site <ExternalLink size={15} />
                </a>
              )}
              {!applicationUrl && scholarship.applicationUrl && <p className="mt-4 text-xs leading-5 text-gray-500">An application link is listed but is not available as a safe web address.</p>}
              {!amount && !deadline && !scholarship.fundingType && !scholarship.provider && !applicationUrl && <p className="pt-4 text-sm text-gray-500">No additional summary details are available.</p>}
              <div className="mt-5 border-t border-gray-100 pt-4">
                <h3 className="mb-3 text-sm font-semibold text-gray-800">Explore further</h3>
                <div className="flex flex-col gap-2.5 text-sm">
                  <Link to="/eligibility" className="font-semibold text-[#0D5C3A] hover:underline">Check your eligibility</Link>
                  <Link to="/agencies" className="font-semibold text-[#0D5C3A] hover:underline">Browse education agencies</Link>
                </div>
              </div>
            </section>
          </aside>
        </div>
      </div>
    </main>
  )
}
