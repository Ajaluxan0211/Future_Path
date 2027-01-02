import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  ArrowRight,
  Award,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  CircleDollarSign,
  Globe2,
  GraduationCap,
  MapPin,
  RotateCw,
  Search,
  X,
} from 'lucide-react'
import {
  formatFundingAmount,
  formatScholarshipDeadline,
  getActiveCountries,
  getScholarships,
} from './scholarshipApi'

const PAGE_SIZE = 12
const EMPTY_PAGINATION = { page: 1, pageSize: PAGE_SIZE, total: 0, totalPages: 0 }

function normalize(value) {
  return String(value || '').trim().toLocaleLowerCase()
}

function ScholarshipSkeleton() {
  return (
    <div className="animate-pulse rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
      <div className="mb-4 h-4 w-1/3 rounded bg-gray-200" />
      <div className="mb-3 h-6 w-3/4 rounded bg-gray-200" />
      <div className="mb-2 h-4 w-full rounded bg-gray-100" />
      <div className="mb-5 h-4 w-4/5 rounded bg-gray-100" />
      <div className="mb-5 flex gap-2"><div className="h-7 w-24 rounded bg-gray-100" /><div className="h-7 w-28 rounded bg-gray-100" /></div>
      <div className="h-9 w-32 rounded-lg bg-gray-200" />
    </div>
  )
}

function ScholarshipCard({ scholarship, detailHref }) {
  const amount = formatFundingAmount(scholarship)
  const deadline = formatScholarshipDeadline(scholarship.deadline)
  const countries = Array.isArray(scholarship.countries) ? scholarship.countries : []
  const universities = Array.isArray(scholarship.universities) ? scholarship.universities : []

  return (
    <article className="min-w-0 max-w-full rounded-2xl border border-gray-200 bg-white p-5 shadow-sm transition-shadow hover:shadow-md sm:p-6">
      <div className="flex min-w-0 items-start gap-4">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#EBF7F1] text-[#0D5C3A]">
          {amount ? <CircleDollarSign size={21} /> : <Award size={21} />}
        </div>

        <div className="min-w-0 flex-1">
          <div className="mb-1 flex flex-wrap items-start justify-between gap-2">
            <h2 className="min-w-0 max-w-full whitespace-normal break-words text-base font-bold leading-snug text-gray-900 [overflow-wrap:anywhere] sm:text-lg">{scholarship.name}</h2>
            {amount && <span className="shrink-0 text-sm font-bold text-[#0D5C3A] sm:text-base">{amount}</span>}
          </div>

          {scholarship.provider && <p className="mb-3 max-w-full text-sm text-gray-500 [overflow-wrap:anywhere]">{scholarship.provider}</p>}

          <div className="mb-3 flex flex-wrap gap-2">
            {scholarship.isGlobal && <span className="rounded-md bg-[#ECFDF5] px-2.5 py-1 text-[11px] font-bold text-[#047857]">Worldwide</span>}
            {scholarship.fundingType && <span className="min-w-0 max-w-full whitespace-normal break-words rounded-md bg-indigo-50 px-2.5 py-1 text-[11px] font-semibold text-indigo-700 [overflow-wrap:anywhere]">{scholarship.fundingType}</span>}
            {deadline && <span className="inline-flex min-w-0 max-w-full items-start gap-1 whitespace-normal rounded-md bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-800 [overflow-wrap:anywhere]"><CalendarDays size={12} className="mt-0.5 shrink-0" /> Deadline {deadline}</span>}
          </div>

          {(countries.length > 0 || universities.length > 0) && (
            <div className="mb-3 flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-gray-600">
              {countries.map((relation) => relation.country?.name && (
              <span key={`country-${relation.countryId}`} className="inline-flex min-w-0 max-w-full items-start gap-1 [overflow-wrap:anywhere]"><MapPin size={12} className="mt-0.5 shrink-0 text-gray-400" /><span className="min-w-0">{relation.country.name}</span></span>
              ))}
              {universities.map((relation) => relation.university?.name && (
              <span key={`university-${relation.universityId}`} className="inline-flex min-w-0 max-w-full items-start gap-1 [overflow-wrap:anywhere]"><GraduationCap size={13} className="mt-0.5 shrink-0 text-gray-400" /><span className="min-w-0">{relation.university.name}</span></span>
              ))}
            </div>
          )}

          {scholarship.eligibility && <p className="mb-4 whitespace-pre-line text-sm leading-6 text-gray-600">{scholarship.eligibility}</p>}

          <div className="border-t border-gray-100 pt-3">
            <Link to={detailHref} className="inline-flex items-center gap-1.5 text-sm font-bold text-[#0D5C3A] transition-colors hover:text-[#094a2e]">
              View details <ArrowRight size={15} />
            </Link>
          </div>
        </div>
      </div>
    </article>
  )
}

function ErrorPanel({ title, message, onRetry }) {
  return (
    <div className="rounded-2xl border border-red-200 bg-white p-8 text-center" role="alert">
      <h2 className="font-semibold text-gray-900">{title}</h2>
      <p className="mt-2 text-sm text-gray-600">{message}</p>
      <button type="button" onClick={onRetry} className="mt-4 inline-flex items-center gap-2 rounded-lg bg-[#0D5C3A] px-4 py-2 text-sm font-semibold text-white hover:bg-[#094a2e]">
        <RotateCw size={14} /> Retry
      </button>
    </div>
  )
}

export default function Scholarships() {
  const [searchParams, setSearchParams] = useSearchParams()
  const search = searchParams.get('q') || ''
  const countryNameParam = searchParams.get('country') || ''
  const countryIdParam = searchParams.get('countryId') || ''
  const requestedCountry = countryIdParam || countryNameParam
  const fundingType = searchParams.get('fundingType') || ''
  const universityId = searchParams.get('universityId') || ''
  const rawPage = Number(searchParams.get('page') || 1)
  const page = Number.isInteger(rawPage) && rawPage > 0 ? rawPage : 1

  const [debouncedSearch, setDebouncedSearch] = useState(search.trim())
  const [scholarships, setScholarships] = useState([])
  const [countries, setCountries] = useState([])
  const [pagination, setPagination] = useState(EMPTY_PAGINATION)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [retryList, setRetryList] = useState(0)
  const [countriesLoading, setCountriesLoading] = useState(true)
  const [countriesError, setCountriesError] = useState('')
  const [retryCountries, setRetryCountries] = useState(0)

  const selectedCountry = useMemo(() => {
    const requested = normalize(requestedCountry)
    if (!requested) return null
    return countries.find((country) => (
      normalize(country.id) === requested
      || normalize(country.name) === requested
      || normalize(country.code) === requested
    )) || null
  }, [countries, requestedCountry])

  const countryMissing = Boolean(requestedCountry && !countriesLoading && !countriesError && !selectedCountry)
  const countryCannotResolve = Boolean(requestedCountry && !countriesLoading && countriesError)
  const fundingTypes = useMemo(() => {
    const values = scholarships.map((item) => item.fundingType).filter(Boolean)
    if (fundingType.trim()) values.push(fundingType.trim())
    return [...new Set(values)].sort((first, second) => first.localeCompare(second))
  }, [fundingType, scholarships])

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(search.trim()), 300)
    return () => window.clearTimeout(timer)
  }, [search])

  useEffect(() => {
    const controller = new AbortController()

    async function loadCountries() {
      try {
        const body = await getActiveCountries({ signal: controller.signal })
        if (!controller.signal.aborted) setCountries(Array.isArray(body?.countries) ? body.countries : [])
      } catch (requestError) {
        if (!controller.signal.aborted && requestError?.name !== 'AbortError') {
          setCountries([])
          setCountriesError('Active countries could not be loaded. Please retry.')
        }
      } finally {
        if (!controller.signal.aborted) setCountriesLoading(false)
      }
    }

    void loadCountries()
    return () => controller.abort()
  }, [retryCountries])

  useEffect(() => {
    const controller = new AbortController()

    if ((requestedCountry && countriesLoading) || countryMissing || countryCannotResolve) {
      return () => controller.abort()
    }

    async function loadScholarships() {
      setLoading(true)
      setError('')
      try {
        const body = await getScholarships({
          q: debouncedSearch,
          countryId: selectedCountry?.id || '',
          universityId,
          fundingType,
          page,
          pageSize: PAGE_SIZE,
        }, { signal: controller.signal })
        if (controller.signal.aborted) return
        setScholarships(Array.isArray(body?.scholarships) ? body.scholarships : [])
        setPagination(body?.pagination || EMPTY_PAGINATION)
      } catch (requestError) {
        if (!controller.signal.aborted && requestError?.name !== 'AbortError') {
          setScholarships([])
          setPagination(EMPTY_PAGINATION)
          setError(requestError.message)
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false)
      }
    }

    void loadScholarships()
    return () => controller.abort()
  }, [
    countryCannotResolve,
    countryMissing,
    countriesLoading,
    debouncedSearch,
    fundingType,
    page,
    requestedCountry,
    retryList,
    selectedCountry?.id,
    universityId,
  ])

  function updateParams(changes, resetPage = false) {
    const next = new URLSearchParams(searchParams)
    for (const [key, value] of Object.entries(changes)) {
      if (value === '' || value === null || value === undefined) next.delete(key)
      else next.set(key, String(value))
    }
    if (resetPage) next.delete('page')
    setSearchParams(next, { replace: true })
  }

  function chooseCountry(countryId) {
    const match = countries.find((country) => country.id === countryId)
    const next = new URLSearchParams(searchParams)
    next.delete('countryId')
    if (match) next.set('country', match.name)
    else next.delete('country')
    next.delete('page')
    setSearchParams(next, { replace: true })
  }

  function clearFilters() {
    updateParams({ q: '', country: '', countryId: '', fundingType: '', universityId: '' }, true)
  }

  function retryCountryLoad() {
    setCountriesLoading(true)
    setCountriesError('')
    setRetryCountries((count) => count + 1)
  }

  const listLoading = Boolean(requestedCountry && countriesLoading)
    || (!countryMissing && !countryCannotResolve && loading)
  const hasFilters = Boolean(search || requestedCountry || fundingType || universityId)
  const totalPages = Math.max(1, Number(pagination.totalPages) || 0)
  const rangeStart = pagination.total ? (page - 1) * PAGE_SIZE + 1 : 0
  const rangeEnd = Math.min(page * PAGE_SIZE, Number(pagination.total) || 0)
  const queryString = searchParams.toString()

  return (
    <div className="min-h-screen bg-[#F0F7F4]">
      <header className="border-b border-gray-200 bg-white px-5 pb-6 pt-9 sm:px-8 sm:pt-12">
        <div className="mx-auto max-w-7xl text-center">
          <h1 className="mb-2 text-3xl font-bold text-[#0D5C3A] sm:text-4xl">Find Scholarships</h1>
          <p className="mb-7 text-sm text-gray-500">Explore published scholarship opportunities and their available details.</p>

          <div className="mx-auto grid max-w-5xl grid-cols-1 gap-3 text-left sm:grid-cols-2 xl:grid-cols-[minmax(220px,1.6fr)_repeat(2,minmax(160px,1fr))]">
            <label className="relative block min-w-0">
              <span className="sr-only">Search scholarships</span>
              <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
              <input
                value={search}
                onChange={(event) => updateParams({ q: event.target.value }, true)}
                placeholder="Search scholarships or providers..."
                aria-label="Search scholarships"
                className="w-full rounded-lg border border-gray-200 bg-white py-3 pl-10 pr-3 text-sm text-gray-800 outline-none transition-colors focus:border-green-700 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-1"
              />
            </label>

            <label className="min-w-0">
              <span className="sr-only">Filter scholarships by active country</span>
              <select
                value={selectedCountry?.id || ''}
                onChange={(event) => chooseCountry(event.target.value)}
                disabled={countriesLoading || Boolean(countriesError)}
                aria-label="Filter scholarships by active country"
                className="min-w-0 max-w-full w-full rounded-lg border border-gray-200 bg-white px-3 py-3 text-sm text-gray-700 outline-none focus:border-green-700 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-1 disabled:bg-gray-50"
              >
                <option value="">All countries</option>
                {countries.map((country) => <option key={country.id} value={country.id}>{country.name}</option>)}
              </select>
            </label>

            <label className="min-w-0">
              <span className="sr-only">Filter by exact funding type</span>
              <input
                list="scholarship-funding-options"
                value={fundingType}
                onChange={(event) => updateParams({ fundingType: event.target.value }, true)}
                placeholder="Funding type..."
                aria-label="Filter by exact funding type"
                className="w-full rounded-lg border border-gray-200 bg-white px-3 py-3 text-sm text-gray-700 outline-none focus:border-green-700 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-1"
              />
              <datalist id="scholarship-funding-options">
                {fundingTypes.map((type) => <option key={type} value={type} />)}
              </datalist>
            </label>
          </div>

          {countriesError && (
            <div className="mx-auto mt-3 flex max-w-5xl flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-left text-xs text-amber-900" role="alert">
              <span>{countriesError} The country filter may be unavailable.</span>
              <button type="button" onClick={retryCountryLoad} className="font-semibold underline">Retry countries</button>
            </div>
          )}

          {hasFilters && (
            <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-2 pt-3 text-left">
              {search && <span className="min-w-0 max-w-full whitespace-normal break-words rounded-full bg-[#EBF7F1] px-3 py-1.5 text-xs font-semibold text-[#0D5C3A] [overflow-wrap:anywhere]">Search: {search}</span>}
              {selectedCountry && <span className="min-w-0 max-w-full whitespace-normal break-words rounded-full bg-[#EBF7F1] px-3 py-1.5 text-xs font-semibold text-[#0D5C3A] [overflow-wrap:anywhere]">{selectedCountry.name}</span>}
              {requestedCountry && !selectedCountry && <span className="min-w-0 max-w-full whitespace-normal break-words rounded-full bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-900 [overflow-wrap:anywhere]">Country unavailable</span>}
              {fundingType && <span className="min-w-0 max-w-full whitespace-normal break-words rounded-full bg-[#EBF7F1] px-3 py-1.5 text-xs font-semibold text-[#0D5C3A] [overflow-wrap:anywhere]">Funding: {fundingType}</span>}
              {universityId && <span className="rounded-full bg-[#EBF7F1] px-3 py-1.5 text-xs font-semibold text-[#0D5C3A]">University filter</span>}
              <button type="button" onClick={clearFilters} className="inline-flex items-center gap-1 text-xs text-gray-500 underline hover:text-gray-800"><X size={12} /> Clear filters</button>
            </div>
          )}
        </div>
      </header>

      <main className="mx-auto grid max-w-7xl grid-cols-1 gap-6 px-5 py-6 sm:px-8 lg:grid-cols-[minmax(0,1fr)_17rem]">
        <section className="min-w-0" aria-label="Scholarship results">
          <p className="mb-4 text-sm text-gray-500" aria-live="polite">
            {listLoading ? 'Loading scholarships…' : <>Showing <span className="font-bold text-gray-900">{rangeStart}–{rangeEnd}</span> of <span className="font-bold text-gray-900">{pagination.total || 0}</span> scholarships</>}
          </p>

          {countryCannotResolve ? (
            <ErrorPanel title="Country filter is unavailable" message="Active countries could not be loaded, so this country filter cannot be applied yet." onRetry={retryCountryLoad} />
          ) : countryMissing ? (
            <div className="rounded-2xl border border-gray-200 bg-white p-10 text-center sm:p-16">
              <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-[#EBF7F1] text-[#0D5C3A]"><Globe2 size={21} /></div>
              <h2 className="font-semibold text-gray-900">This country is not available</h2>
              <p className="mb-4 mt-1 text-sm text-gray-500">The country filter does not match an active country.</p>
              <button type="button" onClick={clearFilters} className="rounded-lg bg-[#0D5C3A] px-5 py-2 text-sm font-semibold text-white hover:opacity-90">Show all scholarships</button>
            </div>
          ) : error ? (
            <ErrorPanel title="Scholarships could not be loaded" message={error} onRetry={() => setRetryList((count) => count + 1)} />
          ) : listLoading ? (
            <div className="grid grid-cols-1 gap-4" aria-label="Loading scholarships" role="status">
              <ScholarshipSkeleton /><ScholarshipSkeleton /><ScholarshipSkeleton />
            </div>
          ) : scholarships.length === 0 ? (
            <div className="rounded-2xl border border-gray-200 bg-white p-10 text-center sm:p-16">
              <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-[#EBF7F1] text-[#0D5C3A]"><Search size={21} /></div>
              <h2 className="font-semibold text-gray-900">No scholarships found</h2>
              <p className="mb-4 mt-1 text-sm text-gray-500">Try another search or clear the filters.</p>
              <button type="button" onClick={clearFilters} className="rounded-lg bg-[#0D5C3A] px-5 py-2 text-sm font-semibold text-white hover:opacity-90">Clear filters</button>
            </div>
          ) : (
            <div className="flex min-w-0 flex-col gap-4">
              {scholarships.map((scholarship) => (
                <ScholarshipCard
                  key={scholarship.id}
                  scholarship={scholarship}
                  detailHref={`/scholarships/${encodeURIComponent(scholarship.id)}${queryString ? `?${queryString}` : ''}`}
                />
              ))}
            </div>
          )}

          {!error && !listLoading && !countryMissing && !countryCannotResolve && pagination.total > 0 && (
            <nav className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-gray-200 bg-white px-4 py-3" aria-label="Scholarship pages">
              <button type="button" onClick={() => updateParams({ page: page > 2 ? page - 1 : '' })} disabled={page <= 1} className="inline-flex items-center gap-1 rounded-lg border border-gray-200 px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40"><ChevronLeft size={16} /> Previous</button>
              <span className="text-sm text-gray-500">Page {page} of {totalPages}</span>
              <button type="button" onClick={() => updateParams({ page: page + 1 })} disabled={page >= totalPages} className="inline-flex items-center gap-1 rounded-lg border border-gray-200 px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40">Next <ChevronRight size={16} /></button>
            </nav>
          )}
        </section>

        <aside className="flex min-w-0 flex-col gap-4">
          <section className="min-w-0 max-w-full rounded-2xl border border-gray-200 bg-white p-5">
            <div className="mb-1 text-sm font-bold text-gray-900">Published results</div>
            <p className="text-xs text-gray-500">{loading ? 'Loading current results…' : `${Number(pagination.total || 0).toLocaleString()} scholarships match the current filters.`}</p>
          </section>

          <section className="rounded-2xl border border-gray-200 bg-white p-5">
            <div className="mb-3 flex items-center gap-2"><MapPin size={16} className="text-[#0D5C3A]" /><h2 className="text-sm font-bold text-gray-900">Browse active countries</h2></div>
            {countriesLoading ? (
              <div className="space-y-2" role="status" aria-label="Loading countries">{[1, 2, 3].map((item) => <div key={item} className="h-8 animate-pulse rounded bg-gray-100" />)}</div>
            ) : countriesError ? (
              <p className="text-xs text-gray-500">Country choices are temporarily unavailable.</p>
            ) : countries.length === 0 ? (
              <p className="text-xs text-gray-500">No active countries are available.</p>
            ) : (
              <div className="flex min-w-0 max-w-full flex-wrap gap-2">
                {countries.slice(0, 12).map((country) => (
                  <button key={country.id} type="button" onClick={() => chooseCountry(country.id)} className="min-w-0 max-w-full whitespace-normal break-words rounded-full border border-gray-200 px-3 py-1.5 text-left text-xs text-gray-600 hover:border-green-700 hover:text-[#0D5C3A] [overflow-wrap:anywhere]">{country.name}</button>
                ))}
              </div>
            )}
          </section>

          <section className="rounded-2xl border border-gray-200 bg-white p-5">
            <div className="mb-2 flex items-center gap-2"><GraduationCap size={17} className="text-[#0D5C3A]" /><h2 className="text-sm font-bold text-gray-900">Application details</h2></div>
            <p className="text-xs leading-5 text-gray-600">Review each scholarship’s published eligibility and application information. Use the provider’s application link when one is listed.</p>
          </section>
        </aside>
      </main>
    </div>
  )
}
