import { useEffect, useState } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import {
  ArrowLeft,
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

function LoadingState() {
  return (
    <main className="min-h-screen bg-[#F0F7F4] px-5 py-8 sm:px-8">
      <div className="mx-auto max-w-4xl animate-pulse">
        <div className="mb-6 h-4 w-40 rounded bg-gray-200" />
        <div className="rounded-2xl border border-gray-200 bg-white p-6 sm:p-8">
          <div className="mb-4 h-8 w-2/3 rounded bg-gray-200" />
          <div className="mb-8 h-4 w-1/3 rounded bg-gray-100" />
          <div className="mb-3 h-5 w-44 rounded bg-gray-200" />
          <div className="mb-2 h-4 w-full rounded bg-gray-100" />
          <div className="mb-8 h-4 w-5/6 rounded bg-gray-100" />
          <div className="h-12 w-52 rounded-xl bg-gray-200" />
        </div>
      </div>
    </main>
  )
}

function RequestState({ notFound, message, onRetry, backToList }) {
  return (
    <main className="flex min-h-[60vh] items-center justify-center bg-[#F0F7F4] px-5 py-10">
      <section className="w-full max-w-lg rounded-2xl border border-gray-200 bg-white p-7 text-center shadow-sm sm:p-9" role={notFound ? undefined : 'alert'}>
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-[#EBF7F1] text-[#0D5C3A]">
          <Award size={22} />
        </div>
        <h1 className="text-xl font-bold text-gray-900">{notFound ? 'Scholarship unavailable' : 'Scholarship information could not be loaded'}</h1>
        <p className="mt-2 text-sm leading-6 text-gray-600">{message}</p>
        {!notFound && (
          <button type="button" onClick={onRetry} className="mt-5 inline-flex items-center gap-2 rounded-lg bg-[#0D5C3A] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#094a2e]">
            <RotateCw size={15} /> Retry
          </button>
        )}
        <div className="mt-5 flex flex-wrap justify-center gap-x-5 gap-y-2 text-sm font-semibold">
          <Link to={backToList} className="inline-flex items-center gap-2 text-[#0D5C3A] hover:underline"><ArrowLeft size={15} /> Scholarships</Link>
        </div>
      </section>
    </main>
  )
}

function InfoSection({ title, children }) {
  return (
    <section className="rounded-2xl border border-gray-200 bg-white p-5 sm:p-7">
      <h2 className="mb-3 text-lg font-bold text-gray-900">{title}</h2>
      {children}
    </section>
  )
}

export default function ScholarshipApply() {
  const { id } = useParams()
  const location = useLocation()
  const [attempt, setAttempt] = useState(0)
  const [request, setRequest] = useState({ id: '', attempt: -1, loading: true, scholarship: null, error: null })
  const backToList = `/scholarships${location.search || ''}`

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
  if (!isCurrentRequest || request.loading) return <LoadingState />

  if (request.error || !request.scholarship) {
    const notFound = request.error?.status === 404 || (!request.error && !request.scholarship)
    return (
      <RequestState
        notFound={notFound}
        message={notFound
          ? 'This scholarship may have been archived or is no longer publicly available.'
          : request.error?.message}
        onRetry={() => setAttempt((value) => value + 1)}
        backToList={backToList}
      />
    )
  }

  const scholarship = request.scholarship
  const applicationUrl = safeApplicationUrl(scholarship.applicationUrl)
  const amount = formatFundingAmount(scholarship)
  const deadline = formatScholarshipDeadline(scholarship.deadline)
  const countries = Array.isArray(scholarship.countries) ? scholarship.countries : []
  const universities = Array.isArray(scholarship.universities) ? scholarship.universities : []
  const hasScholarshipDetails = Boolean(
    scholarship.eligibility
    || scholarship.applicationInformation
    || countries.length
    || scholarship.isGlobal
    || universities.length,
  )

  return (
    <main className="min-h-screen bg-[#F0F7F4] px-5 py-6 sm:px-8 sm:py-9">
      <div className="mx-auto max-w-5xl">
        <Link to={`/scholarships/${encodeURIComponent(id)}${location.search || ''}`} className="mb-5 inline-flex items-center gap-2 text-sm font-semibold text-gray-500 transition-colors hover:text-[#0D5C3A]">
          <ArrowLeft size={16} /> Back to scholarship details
        </Link>

        <header className="mb-5 rounded-2xl border border-gray-200 bg-white p-5 shadow-sm sm:p-8">
          <div className="flex min-w-0 items-start gap-4 sm:gap-5">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#EBF7F1] text-[#0D5C3A] sm:h-16 sm:w-16">
              {amount ? <CircleDollarSign size={26} /> : <Award size={27} />}
            </div>
            <div className="min-w-0 flex-1">
              <div className="mb-2 flex flex-wrap gap-2">
                {scholarship.isGlobal && <span className="rounded-full bg-[#ECFDF5] px-3 py-1 text-xs font-bold text-[#047857]">Worldwide</span>}
                {scholarship.fundingType && <span className="rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700">{scholarship.fundingType}</span>}
              </div>
              <h1 className="break-words text-2xl font-bold leading-tight text-gray-900 sm:text-3xl">Application information</h1>
              <p className="mt-2 break-words text-base font-semibold text-gray-700 sm:text-lg">{scholarship.name}</p>
              {scholarship.provider && <p className="mt-1 text-sm text-gray-500">Provider: {scholarship.provider}</p>}
              <div className="mt-4 flex flex-wrap gap-2">
                {amount && <span className="inline-flex items-center gap-1.5 rounded-lg bg-[#EBF7F1] px-3 py-2 text-sm font-bold text-[#0D5C3A]"><CircleDollarSign size={15} />{amount}</span>}
                {deadline && <span className="inline-flex items-center gap-1.5 rounded-lg bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-900"><CalendarDays size={15} />Deadline {deadline}</span>}
              </div>
            </div>
          </div>
        </header>

        <div className="grid min-w-0 grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_19rem]">
          <div className="flex min-w-0 flex-col gap-5">
            <InfoSection title="Applying through the provider">
              <p className="text-sm leading-6 text-gray-600">
                Follow the scholarship provider’s official instructions for eligibility, required materials, and submission. FuturePath does not submit or manage this application on your behalf.
              </p>
              {applicationUrl ? (
                <a href={applicationUrl} target="_blank" rel="noopener noreferrer" className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#0D5C3A] px-5 py-3 text-sm font-bold text-white transition-colors hover:bg-[#094a2e] sm:w-auto">
                  Open provider application site <ExternalLink size={16} />
                </a>
              ) : (
                <p className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm leading-6 text-amber-950">
                  {scholarship.applicationUrl
                    ? 'The listed application address could not be opened safely. An online application link is currently unavailable here.'
                    : 'An online application link is currently unavailable for this scholarship.'}
                  {' '}Please follow the official instructions provided by the scholarship provider.
                </p>
              )}
            </InfoSection>

            {hasScholarshipDetails ? (
              <InfoSection title="Published scholarship information">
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
                  {(countries.length > 0 || scholarship.isGlobal) && (
                    <div>
                      <h3 className="mb-2 text-sm font-semibold text-gray-800">Eligible countries</h3>
                      {scholarship.isGlobal ? (
                        <p className="inline-flex items-center gap-2 text-sm text-gray-700"><Globe2 size={16} className="text-[#0D5C3A]" />Worldwide</p>
                      ) : (
                        <ul className="flex flex-wrap gap-2">
                          {countries.map((relation) => relation.country?.name && (
                            <li key={relation.countryId} className="inline-flex items-center gap-1.5 rounded-full border border-gray-200 px-3 py-1.5 text-sm text-gray-700">
                              <MapPin size={14} className="text-[#0D5C3A]" />
                              {relation.country.name}{relation.country.code ? ` (${relation.country.code})` : ''}
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  )}
                  {universities.length > 0 && (
                    <div>
                      <h3 className="mb-2 text-sm font-semibold text-gray-800">Associated universities</h3>
                      <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        {universities.map((relation) => relation.university && (
                          <li key={relation.universityId}>
                            <Link to={`/universities/${encodeURIComponent(relation.university.id)}`} className="flex min-w-0 items-start gap-2 rounded-xl border border-gray-200 p-3 text-sm transition-colors hover:border-[#0D5C3A]">
                              <GraduationCap size={17} className="mt-0.5 shrink-0 text-[#0D5C3A]" />
                              <span className="min-w-0">
                                <span className="block break-words font-semibold text-gray-800">{relation.university.name}</span>
                                {relation.university.country?.name && <span className="mt-1 block text-xs text-gray-500">{relation.university.country.name}</span>}
                              </span>
                            </Link>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              </InfoSection>
            ) : (
              <InfoSection title="Scholarship information">
                <p className="text-sm leading-6 text-gray-600">Additional eligibility and application details have not been published for this scholarship.</p>
              </InfoSection>
            )}
          </div>

          <aside className="min-w-0">
            <section className="rounded-2xl border border-gray-200 bg-white p-5 sm:p-6 lg:sticky lg:top-6">
              <h2 className="mb-2 text-base font-bold text-gray-900">About this page</h2>
              <p className="text-sm leading-6 text-gray-600">
                This page provides information published for the scholarship. Any application is made through the provider, not submitted by FuturePath.
              </p>
              {(amount || deadline || scholarship.fundingType || scholarship.provider) && (
                <dl className="mt-4 divide-y divide-gray-100 border-t border-gray-100">
                  {scholarship.provider && <div className="flex items-start justify-between gap-3 py-3"><dt className="text-sm text-gray-500">Provider</dt><dd className="break-words text-right text-sm font-semibold text-gray-900">{scholarship.provider}</dd></div>}
                  {scholarship.fundingType && <div className="flex items-start justify-between gap-3 py-3"><dt className="text-sm text-gray-500">Funding type</dt><dd className="break-words text-right text-sm font-semibold text-gray-900">{scholarship.fundingType}</dd></div>}
                  {amount && <div className="flex items-start justify-between gap-3 py-3"><dt className="text-sm text-gray-500">Funding</dt><dd className="break-words text-right text-sm font-semibold text-gray-900">{amount}</dd></div>}
                  {deadline && <div className="flex items-start justify-between gap-3 py-3"><dt className="text-sm text-gray-500">Deadline</dt><dd className="text-right text-sm font-semibold text-gray-900">{deadline}</dd></div>}
                </dl>
              )}
            </section>
          </aside>
        </div>
      </div>
    </main>
  )
}
