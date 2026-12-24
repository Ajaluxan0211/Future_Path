import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  ExternalLink,
  GitCompare,
  GraduationCap,
  MapPin,
  Search,
  Sparkles,
  X,
} from 'lucide-react'
import {
  formatUniversityTuition,
  getUniversityInitials,
  requestUniversityData,
} from './universityApi'

const PAGE_SIZE = 12

function makeQuery(values) {
  const params = new URLSearchParams()
  Object.entries(values).forEach(([key, value]) => {
    if (value !== '' && value !== null && value !== undefined) params.set(key, String(value))
  })
  return params.toString()
}

function UniversitySkeleton() {
  return (
    <article className="animate-pulse overflow-hidden rounded-2xl border border-gray-200 bg-white" aria-hidden="true">
      <div className="h-24 bg-gray-100" />
      <div className="space-y-3 p-5">
        <div className="h-4 w-1/3 rounded bg-gray-100" />
        <div className="h-5 w-4/5 rounded bg-gray-100" />
        <div className="h-4 w-2/3 rounded bg-gray-100" />
        <div className="h-8 w-full rounded bg-gray-100" />
      </div>
    </article>
  )
}

function ErrorPanel({ title, message, onRetry }) {
  return (
    <div className="rounded-2xl border border-red-200 bg-white p-8 text-center" role="alert">
      <h2 className="font-semibold text-gray-900">{title}</h2>
      <p className="mt-2 text-sm text-gray-500">{message}</p>
      <button
        type="button"
        onClick={onRetry}
        className="mt-4 rounded-lg bg-[#0D5C3A] px-5 py-2.5 text-sm font-semibold text-white hover:opacity-90"
      >
        Retry
      </button>
    </div>
  )
}

function RankingLabel({ university }) {
  if (university.ranking == null) return <span>Ranking not listed</span>
  return (
    <span>
      #{university.ranking}
      {university.rankingSource ? ` · ${university.rankingSource}` : ''}
      {university.rankingYear ? ` ${university.rankingYear}` : ''}
    </span>
  )
}

function UniversityCard({ university, country }) {
  const fields = Array.isArray(university.fieldsOfStudy) ? university.fieldsOfStudy : []

  return (
    <article className="min-w-0 max-w-full overflow-hidden rounded-2xl border border-gray-100 bg-white transition-shadow hover:shadow-lg">
      <div className="flex h-24 items-center justify-center bg-[#0D5C3A]">
        <span className="text-3xl font-bold tracking-wide text-white opacity-90">
          {getUniversityInitials(university.name)}
        </span>
      </div>
      <div className="min-w-0 p-5">
        <div className="mb-2 flex min-w-0 flex-wrap items-center justify-between gap-2">
          <span className="inline-flex min-w-0 max-w-full items-start gap-1.5 text-xs text-gray-500">
            <MapPin size={13} className="mt-0.5 shrink-0" />
            {country?.flag && <span aria-hidden="true">{country.flag}</span>}
            <span className="min-w-0 [overflow-wrap:anywhere]">{university.country?.name || country?.name || 'Country not listed'}</span>
          </span>
          <span className="max-w-full whitespace-normal break-words rounded-full bg-blue-50 px-2.5 py-1 text-xs font-semibold text-blue-700 [overflow-wrap:anywhere]">
            <RankingLabel university={university} />
          </span>
        </div>

        <h2 className="mb-3 min-w-0 max-w-full whitespace-normal break-words text-base font-bold leading-snug text-gray-900 [overflow-wrap:anywhere]">{university.name}</h2>

        <dl className="space-y-2 text-xs">
          <div className="flex items-start justify-between gap-3">
            <dt className="shrink-0 text-gray-400">Tuition range</dt>
            <dd className="min-w-0 max-w-full text-right font-semibold text-gray-700 [overflow-wrap:anywhere]">{formatUniversityTuition(university)}</dd>
          </div>
          <div className="flex items-start justify-between gap-3">
            <dt className="shrink-0 text-gray-400">English requirement</dt>
            <dd className="min-w-0 max-w-full text-right font-semibold text-gray-700 [overflow-wrap:anywhere]">
              {university.englishRequirement || (university.ieltsOverallMin != null ? `IELTS ${university.ieltsOverallMin} minimum` : 'Not listed')}
            </dd>
          </div>
        </dl>

        {fields.length > 0 && (
          <div className="mt-4 flex flex-wrap gap-1.5">
            {fields.slice(0, 3).map((field) => (
              <span key={field} className="min-w-0 max-w-full whitespace-normal break-words rounded-md bg-[#EBF7F1] px-2 py-1 text-xs font-medium text-[#0D5C3A] [overflow-wrap:anywhere]">
                {field}
              </span>
            ))}
            {fields.length > 3 && <span className="px-1 py-1 text-xs text-gray-400">+{fields.length - 3}</span>}
          </div>
        )}

        <div className="mt-4 flex min-w-0 items-center justify-between gap-3 border-t border-gray-100 pt-4">
          {university.website ? (
            <a
              href={university.website}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-w-0 max-w-full items-center gap-1.5 text-xs font-semibold text-gray-500 hover:text-gray-900"
              onClick={(event) => event.stopPropagation()}
            >
              <ExternalLink size={13} /> Official website
            </a>
          ) : <span className="text-xs text-gray-400">Website not listed</span>}
          <Link
            to={`/universities/${encodeURIComponent(university.id)}`}
            className="inline-flex shrink-0 items-center gap-1 text-sm font-semibold text-[#0D5C3A] hover:opacity-80"
          >
            Details <ArrowRight size={14} />
          </Link>
        </div>
      </div>
    </article>
  )
}

function FilterInput({ label, value, onChange, placeholder, type = 'text', min, max }) {
  return (
    <label className="block min-w-0 flex-1">
      <span className="sr-only">{label}</span>
      <input
        type={type}
        min={min}
        max={max}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        aria-label={label}
                className="w-full rounded-lg border border-gray-200 bg-white px-3 py-2.5 text-sm text-gray-700 outline-none transition-colors focus:border-green-700 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-1"
      />
    </label>
  )
}

function FilterSelect({ label, value, onChange, children, disabled = false }) {
  return (
    <label className="block min-w-0 flex-1">
      <span className="sr-only">{label}</span>
      <select
        value={value}
        onChange={(event) => onChange(event.target.value)}
        disabled={disabled}
        aria-label={label}
                className="min-w-0 max-w-full w-full appearance-none rounded-lg border border-gray-200 bg-white px-3 py-2.5 text-sm text-gray-700 outline-none transition-colors focus:border-green-700 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-1 disabled:cursor-wait disabled:bg-gray-50 disabled:text-gray-400"
      >
        {children}
      </select>
    </label>
  )
}

export default function Universities() {
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const [search, setSearch] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [field, setField] = useState('')
  const [debouncedField, setDebouncedField] = useState('')
  const [countryId, setCountryId] = useState(searchParams.get('countryId') || '')
  const [minRanking, setMinRanking] = useState('')
  const [maxRanking, setMaxRanking] = useState('')
  const [sortBy, setSortBy] = useState('ranking')
  const [page, setPage] = useState(1)
  const [universities, setUniversities] = useState([])
  const [pagination, setPagination] = useState({ total: 0, totalPages: 0 })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [retryList, setRetryList] = useState(0)
  const [countries, setCountries] = useState([])
  const [countriesLoading, setCountriesLoading] = useState(true)
  const [countriesError, setCountriesError] = useState('')
  const [retryCountries, setRetryCountries] = useState(0)

  const rankingError = (minRanking && (!Number.isInteger(Number(minRanking)) || Number(minRanking) < 1))
    ? 'Minimum ranking must be a positive whole number.'
    : (maxRanking && (!Number.isInteger(Number(maxRanking)) || Number(maxRanking) < 1))
      ? 'Maximum ranking must be a positive whole number.'
      : (minRanking && maxRanking && Number(minRanking) > Number(maxRanking))
        ? 'Minimum ranking cannot exceed maximum ranking.'
        : ''

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(search.trim()), 300)
    return () => window.clearTimeout(timer)
  }, [search])

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedField(field.trim()), 300)
    return () => window.clearTimeout(timer)
  }, [field])

  useEffect(() => {
    const controller = new AbortController()

    async function loadCountries() {
      setCountriesLoading(true)
      setCountriesError('')
      try {
        const body = await requestUniversityData('/api/countries', { signal: controller.signal })
        if (!controller.signal.aborted) setCountries(Array.isArray(body?.countries) ? body.countries : [])
      } catch (requestError) {
        if (!controller.signal.aborted && requestError.name !== 'AbortError') {
          setCountriesError('Country filters could not be loaded.')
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
    if (rankingError) return () => controller.abort()

    const params = makeQuery({
      page,
      pageSize: PAGE_SIZE,
      q: debouncedSearch,
      countryId,
      field: debouncedField,
      minRanking,
      maxRanking,
      sortBy,
    })

    async function loadUniversities() {
      setLoading(true)
      setError('')
      try {
        const body = await requestUniversityData('/api/universities?' + params, { signal: controller.signal })
        if (controller.signal.aborted) return
        setUniversities(Array.isArray(body?.universities) ? body.universities : [])
        setPagination(body?.pagination || { total: 0, totalPages: 0 })
      } catch (requestError) {
        if (!controller.signal.aborted && requestError.name !== 'AbortError') {
          setError(requestError.message)
          setUniversities([])
          setPagination({ total: 0, totalPages: 0 })
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false)
      }
    }

    void loadUniversities()
    return () => controller.abort()
  }, [page, debouncedSearch, countryId, debouncedField, minRanking, maxRanking, rankingError, sortBy, retryList])

  const countryById = useMemo(() => new Map(countries.map((country) => [country.id, country])), [countries])
  const fieldsOnPage = useMemo(() => [...new Set(universities.flatMap((university) => (
    Array.isArray(university.fieldsOfStudy) ? university.fieldsOfStudy : []
  )))].sort((first, second) => first.localeCompare(second)), [universities])
  const totalPages = Math.max(1, Number(pagination.totalPages) || 0)
  const rangeStart = pagination.total ? (page - 1) * PAGE_SIZE + 1 : 0
  const rangeEnd = Math.min(page * PAGE_SIZE, pagination.total || 0)
  const activeFilters = [
    debouncedSearch && `Search: ${debouncedSearch}`,
    countryById.get(countryId)?.name,
    debouncedField && `Field: ${debouncedField}`,
    minRanking && `Rank from ${minRanking}`,
    maxRanking && `Rank up to ${maxRanking}`,
  ].filter(Boolean)

  function clearFilters() {
    setSearch('')
    setDebouncedSearch('')
    setField('')
    setDebouncedField('')
    setCountryId('')
    setMinRanking('')
    setMaxRanking('')
    setSortBy('ranking')
    setPage(1)
    setSearchParams({}, { replace: true })
  }

  function setFilter(setter, value) {
    setter(value)
    setPage(1)
  }

  function changeCountry(value) {
    setCountryId(value)
    setPage(1)
    const nextParams = new URLSearchParams(searchParams)
    if (value) nextParams.set('countryId', value)
    else nextParams.delete('countryId')
    setSearchParams(nextParams, { replace: true })
  }

  return (
    <div className="min-h-screen bg-[#F0F7F4]">
      <header className="border-b border-gray-200 bg-white px-5 pb-5 pt-7 sm:px-8">
        <div className="mx-auto max-w-7xl">
          <h1 className="mb-1 text-2xl font-bold text-[#0D5C3A]">Explore Universities</h1>
          <p className="mb-5 text-xs font-bold uppercase tracking-widest text-gray-400">
            Explore published university records in active countries
          </p>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-[minmax(220px,1.6fr)_repeat(5,minmax(115px,1fr))]">
            <label className="relative block min-w-0">
              <span className="sr-only">Search universities by name</span>
              <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
              <input
                value={search}
                onChange={(event) => { setSearch(event.target.value); setPage(1) }}
                placeholder="Search university name..."
                aria-label="Search universities by name"
                className="w-full rounded-lg border border-gray-200 bg-white py-2.5 pl-9 pr-3 text-sm text-gray-800 outline-none transition-colors focus:border-green-700 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-1"
              />
            </label>

            <FilterSelect label="Filter by country" value={countryId} onChange={changeCountry} disabled={countriesLoading}>
              <option value="">All countries</option>
              {countries.map((country) => <option key={country.id} value={country.id}>{country.name}</option>)}
            </FilterSelect>
            <FilterInput
              label="Filter by exact field of study"
              value={field}
              onChange={(value) => { setField(value); setPage(1) }}
              placeholder="Field of study (exact match)"
            />
            <FilterInput label="Minimum ranking" value={minRanking} onChange={(value) => setFilter(setMinRanking, value)} placeholder="Min rank" type="number" min="1" />
            <FilterInput label="Maximum ranking" value={maxRanking} onChange={(value) => setFilter(setMaxRanking, value)} placeholder="Max rank" type="number" min="1" />
            <FilterSelect label="Sort universities" value={sortBy} onChange={(value) => setFilter(setSortBy, value)}>
              <option value="ranking">Ranking</option>
              <option value="name">Name</option>
              <option value="recent">Recently updated</option>
            </FilterSelect>
          </div>

          {countriesError && (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900" role="alert">
              <span>{countriesError} The country filter may be unavailable.</span>
              <button type="button" onClick={() => setRetryCountries((count) => count + 1)} className="font-semibold underline">Retry countries</button>
            </div>
          )}

          {activeFilters.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 pt-3">
              {activeFilters.map((filter) => (
                <span key={filter} className="inline-flex min-w-0 max-w-full whitespace-normal break-words rounded-full bg-[#EBF7F1] px-3 py-1.5 text-xs font-semibold text-[#0D5C3A] [overflow-wrap:anywhere]">{filter}</span>
              ))}
              <button type="button" onClick={clearFilters} className="inline-flex items-center gap-1 text-xs text-gray-500 underline hover:text-gray-800">
                <X size={12} /> Clear filters
              </button>
            </div>
          )}
        </div>
      </header>

      <main className="mx-auto grid max-w-7xl grid-cols-1 gap-6 px-5 py-6 sm:px-8 lg:grid-cols-[minmax(0,1fr)_16rem]">
        <section className="min-w-0" aria-label="University results">
          <p className="mb-4 text-sm text-gray-500" aria-live="polite">
            {loading ? 'Loading universities…' : <>Showing <span className="font-bold text-gray-900">{rangeStart}–{rangeEnd}</span> of <span className="font-bold text-gray-900">{pagination.total || 0}</span> universities</>}
          </p>

          {rankingError ? (
            <div className="rounded-2xl border border-amber-200 bg-white p-8 text-center" role="alert">
              <h2 className="font-semibold text-gray-900">Check the ranking range</h2>
              <p className="mt-2 text-sm text-gray-500">{rankingError}</p>
            </div>
          ) : error ? (
            <ErrorPanel title="Universities could not be loaded" message={error} onRetry={() => setRetryList((count) => count + 1)} />
          ) : loading ? (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3" aria-label="Loading universities" role="status">
              <UniversitySkeleton /><UniversitySkeleton /><UniversitySkeleton />
            </div>
          ) : universities.length === 0 ? (
            <div className="rounded-2xl border border-gray-200 bg-white p-10 text-center sm:p-16">
              <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-[#EBF7F1] text-[#0D5C3A]"><Search size={21} /></div>
              <h2 className="font-semibold text-gray-900">No universities found</h2>
              <p className="mb-4 mt-1 text-sm text-gray-500">Try changing your search or filters.</p>
              <button type="button" onClick={clearFilters} className="rounded-lg bg-[#0D5C3A] px-5 py-2 text-sm font-semibold text-white hover:opacity-90">Clear filters</button>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {universities.map((university) => (
                <UniversityCard
                  key={university.id}
                  university={university}
                  country={countryById.get(university.countryId)}
                />
              ))}
            </div>
          )}

          {!error && !loading && pagination.total > 0 && (
            <nav className="mt-5 flex items-center justify-between rounded-xl border border-gray-200 bg-white px-4 py-3" aria-label="University pages">
              <button type="button" onClick={() => setPage((current) => Math.max(1, current - 1))} disabled={page <= 1} className="rounded-lg border border-gray-200 px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40">Previous</button>
              <span className="text-sm text-gray-500">Page {page} of {totalPages}</span>
              <button type="button" onClick={() => setPage((current) => Math.min(totalPages, current + 1))} disabled={page >= totalPages} className="rounded-lg border border-gray-200 px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40">Next</button>
            </nav>
          )}
        </section>

        <aside className="flex min-w-0 flex-col gap-4">
          <section className="min-w-0 max-w-full rounded-2xl border border-gray-200 bg-white p-5">
            <div className="mb-3 flex items-center gap-2">
              <MapPin size={16} className="text-[#0D5C3A]" />
              <h2 className="text-sm font-bold text-gray-900">Browse countries</h2>
            </div>
            {countries.length > 0 ? (
              <div className="flex min-w-0 max-w-full flex-wrap gap-2">
                {countries.slice(0, 8).map((country) => (
                  <button key={country.id} type="button" onClick={() => setFilter(setCountryId, country.id)} className="min-w-0 max-w-full whitespace-normal break-words rounded-full border border-gray-200 px-3 py-1.5 text-left text-xs text-gray-600 hover:border-green-700 hover:text-[#0D5C3A] [overflow-wrap:anywhere]">
                    {country.flag ? `${country.flag} ` : ''}{country.name}
                  </button>
                ))}
              </div>
            ) : <p className="text-xs leading-5 text-gray-500">Active destinations will appear here when available.</p>}
          </section>

          <section className="rounded-2xl border border-gray-200 bg-white p-5">
            <div className="mb-3 flex items-center gap-2">
              <BookOpen size={16} className="text-[#0D5C3A]" />
              <h2 className="text-sm font-bold text-gray-900">Fields in these results</h2>
            </div>
            {fieldsOnPage.length > 0 ? (
              <div className="flex min-w-0 max-w-full flex-wrap gap-2">
                {fieldsOnPage.slice(0, 12).map((item) => (
                  <button key={item} type="button" onClick={() => { setField(item); setPage(1) }} className="min-w-0 max-w-full whitespace-normal break-words rounded-full bg-[#EBF7F1] px-3 py-1.5 text-left text-xs font-semibold text-[#0D5C3A] hover:opacity-80 [overflow-wrap:anywhere]">
                    {item}
                  </button>
                ))}
              </div>
            ) : <p className="text-xs leading-5 text-gray-500">Fields will appear here as they are provided in published university records.</p>}
          </section>

          <section className="rounded-2xl p-5 text-center" style={{ backgroundColor: '#0D5C3A' }}>
            <Sparkles size={19} className="mx-auto mb-2 text-white" />
            <div className="mb-2 text-sm font-bold leading-snug text-white">Find your best university match</div>
            <p className="mb-4 text-xs leading-relaxed text-[#A8DFC4]">Use the eligibility checker to review your study options.</p>
            <button type="button" onClick={() => navigate('/eligibility')} className="w-full rounded-lg bg-white py-2.5 text-xs font-bold text-[#0D5C3A] hover:bg-gray-50">Check eligibility</button>
          </section>

          <section className="rounded-2xl border border-gray-200 bg-white p-5">
            <div className="mb-2 flex items-center gap-2">
              <GitCompare size={15} className="text-[#0D5C3A]" />
              <h2 className="text-sm font-bold text-gray-900">Compare destinations</h2>
            </div>
            <p className="mb-3 text-xs leading-relaxed text-gray-400">Compare country information side by side.</p>
            <button type="button" onClick={() => navigate('/compare')} className="w-full rounded-xl border-2 border-dashed border-gray-200 py-4 text-xs font-medium text-gray-500 transition-colors hover:border-gray-300 hover:text-gray-700">
              Open country comparison
            </button>
          </section>
        </aside>
      </main>
    </div>
  )
}

function DetailRow({ label, value }) {
  if (value === null || value === undefined || value === '') return null
  return (
    <div className="grid gap-1 border-b border-gray-100 py-3 last:border-0 sm:grid-cols-[10rem_minmax(0,1fr)] sm:gap-4">
      <dt className="text-sm text-gray-500">{label}</dt>
      <dd className="break-words text-sm font-semibold text-gray-900">{value}</dd>
    </div>
  )
}

function UniversityDetailSkeleton() {
  return (
    <main className="mx-auto max-w-6xl px-5 py-8 sm:px-8" role="status" aria-label="Loading university details">
      <div className="animate-pulse rounded-2xl border border-gray-200 bg-white p-6 sm:p-8">
        <div className="h-4 w-28 rounded bg-gray-100" />
        <div className="mt-6 h-8 max-w-lg rounded bg-gray-100" />
        <div className="mt-3 h-4 max-w-sm rounded bg-gray-100" />
        <div className="mt-8 h-40 rounded-xl bg-gray-100" />
      </div>
    </main>
  )
}

function RelatedCourseSkeleton() {
  return <div className="h-20 animate-pulse rounded-xl bg-gray-100" aria-hidden="true" />
}

export function UniversityDetail() {
  const { id } = useParams()
  const [retry, setRetry] = useState(0)
  const [retryCourses, setRetryCourses] = useState(0)
  const detailKey = `${id}:${retry}`
  const [detailResult, setDetailResult] = useState({ key: '', status: 'loading', university: null, error: null })
  const detailIsCurrent = detailResult.key === detailKey
  const detailLoading = !detailIsCurrent || detailResult.status === 'loading'
  const university = detailIsCurrent && detailResult.status === 'success' ? detailResult.university : null
  const courseKey = `${id}:${retryCourses}`
  const [courseResult, setCourseResult] = useState({ key: '', status: 'loading', courses: [], error: null })
  const coursesAreCurrent = courseResult.key === courseKey
  const universityId = university?.id

  useEffect(() => {
    const controller = new AbortController()

    async function loadUniversity() {
      try {
        const body = await requestUniversityData(`/api/universities/${encodeURIComponent(id)}`, { signal: controller.signal })
        if (!controller.signal.aborted) {
          setDetailResult({ key: detailKey, status: 'success', university: body?.university || null, error: null })
        }
      } catch (requestError) {
        if (!controller.signal.aborted && requestError.name !== 'AbortError') {
          setDetailResult({ key: detailKey, status: 'error', university: null, error: requestError })
        }
      }
    }

    void loadUniversity()
    return () => controller.abort()
  }, [id, retry, detailKey])

  useEffect(() => {
    if (!universityId || detailResult.key !== detailKey) return undefined
    const controller = new AbortController()
    const params = new URLSearchParams({ universityId, page: '1', pageSize: '12' })

    async function loadRelatedCourses() {
      try {
        const body = await requestUniversityData('/api/courses?' + params.toString(), { signal: controller.signal })
        if (!controller.signal.aborted) {
          setCourseResult({ key: courseKey, status: 'success', courses: Array.isArray(body?.courses) ? body.courses : [], error: null })
        }
      } catch (requestError) {
        if (!controller.signal.aborted && requestError.name !== 'AbortError') {
          setCourseResult({ key: courseKey, status: 'error', courses: [], error: requestError })
        }
      }
    }

    void loadRelatedCourses()
    return () => controller.abort()
  }, [universityId, detailResult.key, detailKey, courseKey])

  if (detailLoading) return <UniversityDetailSkeleton />

  if (detailResult.status === 'error' || !university) {
    const notFound = detailResult.error?.status === 404 || (!detailResult.error && !university)
    return (
      <main className="min-h-[60vh] bg-[#F0F7F4] px-5 py-14 sm:px-8">
        <section className="mx-auto max-w-3xl rounded-2xl border border-gray-200 bg-white p-8 text-center sm:p-12" role={notFound ? 'status' : 'alert'}>
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-[#EBF7F1] text-[#0D5C3A]"><GraduationCap size={24} /></div>
          <h1 className="text-xl font-bold text-gray-900">{notFound ? 'University not found' : 'University details could not be loaded'}</h1>
          <p className="mx-auto mt-2 max-w-lg text-sm leading-6 text-gray-500">
            {notFound ? 'This university is not publicly available. It may have been unpublished or its country may no longer be active.' : detailResult.error?.message}
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            {!notFound && <button type="button" onClick={() => setRetry((count) => count + 1)} className="rounded-lg bg-[#0D5C3A] px-5 py-2.5 text-sm font-semibold text-white hover:opacity-90">Retry</button>}
            <Link to="/universities" className="inline-flex items-center gap-2 rounded-lg border border-gray-200 px-5 py-2.5 text-sm font-semibold text-gray-700 hover:bg-gray-50"><ArrowLeft size={15} /> Browse universities</Link>
          </div>
        </section>
      </main>
    )
  }

  const ranking = university.ranking == null ? 'Not listed' : `#${university.ranking}`
  const tuition = formatUniversityTuition(university)
  const relatedCourses = coursesAreCurrent && courseResult.status === 'success' ? courseResult.courses : []
  const relatedCoursesLoading = !coursesAreCurrent || courseResult.status === 'loading'
  const relatedCoursesError = coursesAreCurrent && courseResult.status === 'error'

  return (
    <div className="min-h-screen bg-[#F0F7F4]">
      <div className="border-b border-gray-100 bg-white">
        <div className="mx-auto flex max-w-6xl items-center gap-2 px-5 py-3 text-sm text-gray-500 sm:px-8">
          <Link to="/universities" className="hover:text-gray-900">Universities</Link>
          <span aria-hidden="true">/</span>
          <span className="truncate font-semibold text-gray-800">{university.name}</span>
        </div>
      </div>

      <main className="mx-auto max-w-6xl px-5 py-6 sm:px-8 sm:py-8">
        <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
          <section className="min-w-0 overflow-hidden rounded-2xl border border-gray-200 bg-white">
            <div className="flex min-h-32 items-center justify-center bg-[#0D5C3A] sm:min-h-40">
              <span className="text-4xl font-bold tracking-wide text-white">{getUniversityInitials(university.name)}</span>
            </div>
            <div className="p-5 sm:p-8">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="inline-flex items-center gap-1.5 text-sm text-gray-500">
                    <MapPin size={14} />
                    {university.country?.name || 'Country not listed'}
                    {university.country?.code ? ` (${university.country.code})` : ''}
                  </p>
                  <h1 className="mt-1 break-words text-2xl font-bold text-gray-900 sm:text-3xl">{university.name}</h1>
                </div>
                <span className="rounded-full bg-blue-50 px-3 py-1 text-sm font-bold text-blue-700">{ranking}</span>
              </div>

              <dl className="mt-7">
                <DetailRow label="Country" value={university.country?.name || 'Not listed'} />
                {university.country?.code && <DetailRow label="Country code" value={university.country.code} />}
                <DetailRow label="Ranking" value={ranking} />
                <DetailRow label="Ranking source" value={university.rankingSource || 'Not listed'} />
                <DetailRow label="Ranking year" value={university.rankingYear ?? 'Not listed'} />
                <DetailRow label="Tuition range" value={tuition} />
                <DetailRow label="IELTS overall minimum" value={university.ieltsOverallMin == null ? 'Not listed' : university.ieltsOverallMin} />
                <DetailRow label="English requirements" value={university.englishRequirement || 'Not listed'} />
                {university.website && (
                  <div className="grid gap-1 border-b border-gray-100 py-3 last:border-0 sm:grid-cols-[10rem_minmax(0,1fr)] sm:gap-4">
                    <dt className="text-sm text-gray-500">Official website</dt>
                    <dd className="break-words text-sm font-semibold">
                      <a href={university.website} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 text-[#0D5C3A] underline underline-offset-2 hover:opacity-80">
                        {university.website} <ExternalLink size={13} />
                      </a>
                    </dd>
                  </div>
                )}
              </dl>

              {Array.isArray(university.fieldsOfStudy) && university.fieldsOfStudy.length > 0 && (
                <section className="mt-6 border-t border-gray-100 pt-5">
                  <h2 className="mb-3 text-base font-bold text-gray-900">Fields of study</h2>
                  <div className="flex flex-wrap gap-2">
                    {university.fieldsOfStudy.map((field) => <span key={field} className="rounded-full bg-[#EBF7F1] px-3 py-1.5 text-xs font-semibold text-[#0D5C3A]">{field}</span>)}
                  </div>
                </section>
              )}

              <section className="mt-6 border-t border-gray-100 pt-5">
                <h2 className="mb-2 text-base font-bold text-gray-900">About</h2>
                {university.description ? (
                  <p className="whitespace-pre-line break-words text-sm leading-6 text-gray-600">{university.description}</p>
                ) : <p className="text-sm text-gray-500">A description was not provided for this university.</p>}
              </section>

              <section className="mt-6 border-t border-gray-100 pt-5">
                <div className="mb-3 flex items-center gap-2">
                  <BookOpen size={17} className="text-[#0D5C3A]" />
                  <h2 className="text-base font-bold text-gray-900">Published courses</h2>
                </div>
                {relatedCoursesError ? (
                  <div className="rounded-xl border border-red-200 bg-red-50 p-4" role="alert">
                    <p className="text-sm text-red-800">Related courses could not be loaded.</p>
                    <button type="button" onClick={() => setRetryCourses((count) => count + 1)} className="mt-2 text-sm font-semibold text-red-900 underline">Retry</button>
                  </div>
                ) : relatedCoursesLoading ? (
                  <div className="grid gap-2 sm:grid-cols-2" role="status" aria-label="Loading related courses"><RelatedCourseSkeleton /><RelatedCourseSkeleton /></div>
                ) : relatedCourses.length > 0 ? (
                  <ul className="grid gap-2 sm:grid-cols-2">
                    {relatedCourses.map((course) => (
                      <li key={course.id}>
                        <Link to={`/courses/${encodeURIComponent(course.id)}`} className="block rounded-xl border border-gray-200 bg-gray-50 px-4 py-3 transition-colors hover:border-green-700 hover:bg-[#F6FBF8]">
                          <span className="block text-sm font-semibold text-gray-800">{course.title}</span>
                          <span className="mt-1 block text-xs text-gray-500">{[course.subject, course.category].filter(Boolean).join(' · ')}</span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                ) : <p className="text-sm text-gray-500">No published courses are associated with this university.</p>}
              </section>

              <div className="mt-7 flex flex-wrap gap-3 border-t border-gray-100 pt-5">
                <Link to="/universities" className="inline-flex items-center gap-2 rounded-lg border border-gray-200 px-5 py-3 text-sm font-semibold text-gray-700 hover:bg-gray-50"><ArrowLeft size={15} /> All universities</Link>
              </div>
            </div>
          </section>

          <aside className="rounded-2xl border border-gray-200 bg-white p-5 sm:p-6">
            <h2 className="mb-4 text-base font-bold text-gray-900">University summary</h2>
            <dl>
              <DetailRow label="Country" value={university.country?.name || 'Not listed'} />
              <DetailRow label="Ranking" value={ranking} />
              <DetailRow label="Tuition range" value={tuition} />
              <DetailRow label="IELTS minimum" value={university.ieltsOverallMin ?? 'Not listed'} />
            </dl>
            {university.website && (
              <a href={university.website} target="_blank" rel="noopener noreferrer" className="mt-4 inline-flex items-center gap-2 rounded-lg bg-[#0D5C3A] px-4 py-2.5 text-sm font-semibold text-white hover:opacity-90">
                Official website <ExternalLink size={14} />
              </a>
            )}
            <p className="mt-4 text-xs leading-5 text-gray-400">Details are displayed as provided in the published university record.</p>
          </aside>
        </div>
      </main>
    </div>
  )
}
