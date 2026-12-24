import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  MapPin,
  RotateCw,
  Search,
  X,
} from 'lucide-react'
import {
  formatProcessingTime,
  formatVisaFee,
  getActiveCountries,
  getVisas,
} from './visaApi'

const PAGE_SIZE = 12
const EMPTY_PAGINATION = { page: 1, pageSize: PAGE_SIZE, total: 0, totalPages: 0 }

function VisaSkeleton() {
  return (
    <div className="animate-pulse rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
      <div className="mb-4 h-4 w-1/3 rounded bg-gray-200" />
      <div className="mb-3 h-6 w-2/3 rounded bg-gray-200" />
      <div className="mb-2 h-4 w-full rounded bg-gray-100" />
      <div className="mb-5 h-4 w-4/5 rounded bg-gray-100" />
      <div className="mb-5 flex gap-2"><div className="h-8 w-24 rounded-lg bg-gray-100" /><div className="h-8 w-28 rounded-lg bg-gray-100" /></div>
      <div className="h-9 w-32 rounded-lg bg-gray-200" />
    </div>
  )
}

function VisaCard({ visa }) {
  const fee = formatVisaFee(visa)
  const processing = formatProcessingTime(visa)
  const requirements = Array.isArray(visa.requirements) ? visa.requirements : []
  const requirementCount = requirements.filter((item) => item.kind === 'REQUIREMENT').length
  const documentCount = requirements.filter((item) => item.kind === 'DOCUMENT').length
  const stepCount = Array.isArray(visa.steps) ? visa.steps.length : 0

  return (
    <article className="flex min-w-0 flex-col rounded-2xl border border-gray-200 bg-white p-5 shadow-sm transition-shadow hover:shadow-md">
      <div className="mb-3 flex min-w-0 flex-wrap items-center gap-2 text-xs font-semibold text-gray-500">
        <span className="inline-flex min-w-0 max-w-full items-start gap-1.5 [overflow-wrap:anywhere]"><MapPin size={14} className="mt-0.5 shrink-0 text-[#0D5C3A]" /><span className="min-w-0">{visa.country?.name || 'Country not listed'}</span></span>
        {visa.country?.code && <span className="rounded-full bg-gray-100 px-2 py-1 text-[10px] uppercase tracking-wide text-gray-600">{visa.country.code}</span>}
      </div>

      <div className="mb-2 flex flex-wrap items-start justify-between gap-2">
        <h2 className="min-w-0 max-w-full whitespace-normal break-words text-lg font-bold text-gray-900 [overflow-wrap:anywhere]">{visa.name}</h2>
        {visa.category && <span className="min-w-0 max-w-full whitespace-normal break-words rounded-full bg-[#EBF7F1] px-2.5 py-1 text-[11px] font-semibold text-[#0D5C3A] [overflow-wrap:anywhere]">{visa.category}</span>}
      </div>

      {visa.summary && <p className="mb-4 max-w-full whitespace-pre-line break-words text-sm leading-6 text-gray-600 [overflow-wrap:anywhere]">{visa.summary}</p>}

      {(fee || processing) && (
        <dl className="mb-4 grid grid-cols-1 gap-2 rounded-xl bg-[#F7FAF8] p-3 text-sm sm:grid-cols-2">
          {fee && <div><dt className="text-xs text-gray-500">Visa fee</dt><dd className="mt-0.5 font-semibold text-gray-900">{fee}</dd></div>}
          {processing && <div><dt className="text-xs text-gray-500">Processing time</dt><dd className="mt-0.5 font-semibold text-gray-900">{processing}</dd></div>}
        </dl>
      )}

      {(visa.workRights || visa.postStudyWork) && (
        <div className="mb-4 space-y-1.5 text-xs text-gray-600">
          {visa.workRights && <p><span className="font-semibold text-gray-800">Work rights:</span> {visa.workRights}</p>}
          {visa.postStudyWork && <p><span className="font-semibold text-gray-800">Post-study work:</span> {visa.postStudyWork}</p>}
        </div>
      )}

      <p className="mt-auto border-t border-gray-100 pt-3 text-xs text-gray-500">
        {requirementCount} requirements · {documentCount} documents · {stepCount} process steps
      </p>
      <Link
        to={`/visas/${encodeURIComponent(visa.id)}`}
        className="mt-4 inline-flex w-fit items-center gap-2 rounded-lg bg-[#0D5C3A] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#094a2e] focus:outline-none focus:ring-2 focus:ring-[#0D5C3A] focus:ring-offset-2"
      >
        View visa details <ArrowRight size={15} />
      </Link>
    </article>
  )
}

function ErrorPanel({ title, message, onRetry }) {
  return (
    <div className="rounded-2xl border border-red-200 bg-white p-8 text-center" role="alert">
      <h2 className="font-semibold text-gray-900">{title}</h2>
      <p className="mt-2 text-sm text-gray-600">{message}</p>
      <button
        type="button"
        onClick={onRetry}
        className="mt-4 inline-flex items-center gap-2 rounded-lg bg-[#0D5C3A] px-4 py-2 text-sm font-semibold text-white hover:bg-[#094a2e]"
      >
        <RotateCw size={14} /> Retry
      </button>
    </div>
  )
}

function normalize(value) {
  return String(value || '').trim().toLocaleLowerCase()
}

export default function Visas() {
  const [searchParams, setSearchParams] = useSearchParams()
  const countryParam = searchParams.get('country')?.trim() || ''
  const [search, setSearch] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [category, setCategory] = useState('')
  const [debouncedCategory, setDebouncedCategory] = useState('')
  const [page, setPage] = useState(1)
  const [visas, setVisas] = useState([])
  const [countries, setCountries] = useState([])
  const [pagination, setPagination] = useState(EMPTY_PAGINATION)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [retryList, setRetryList] = useState(0)
  const [countriesLoading, setCountriesLoading] = useState(true)
  const [countriesError, setCountriesError] = useState('')
  const [retryCountries, setRetryCountries] = useState(0)

  const selectedCountry = useMemo(() => {
    const requested = normalize(countryParam)
    if (!requested) return null
    return countries.find((country) => (
      normalize(country.name) === requested
      || normalize(country.id) === requested
      || normalize(country.code) === requested
    )) || null
  }, [countries, countryParam])

  const countryMissing = Boolean(countryParam && !countriesLoading && !countriesError && !selectedCountry)
  const countryCannotResolve = Boolean(countryParam && !countriesLoading && countriesError)
  const categories = useMemo(() => {
    const values = visas.map((visa) => visa.category).filter(Boolean)
    if (category.trim()) values.push(category.trim())
    return [...new Set(values)].sort((first, second) => first.localeCompare(second))
  }, [visas, category])

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(search.trim()), 300)
    return () => window.clearTimeout(timer)
  }, [search])

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedCategory(category.trim()), 300)
    return () => window.clearTimeout(timer)
  }, [category])

  useEffect(() => {
    const controller = new AbortController()

    async function loadCountries() {
      try {
        const body = await getActiveCountries({ signal: controller.signal })
        if (!controller.signal.aborted) {
          setCountries(Array.isArray(body?.countries) ? body.countries : [])
        }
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

    if ((countryParam && countriesLoading) || countryMissing || countryCannotResolve) {
      return () => controller.abort()
    }

    const params = {
      page,
      pageSize: PAGE_SIZE,
      q: debouncedSearch,
      countryId: selectedCountry?.id || '',
      category: debouncedCategory,
    }

    async function loadVisas() {
      setLoading(true)
      setError('')
      try {
        const body = await getVisas(params, { signal: controller.signal })
        if (controller.signal.aborted) return
        setVisas(Array.isArray(body?.visas) ? body.visas : [])
        setPagination(body?.pagination || EMPTY_PAGINATION)
      } catch (requestError) {
        if (!controller.signal.aborted && requestError?.name !== 'AbortError') {
          setVisas([])
          setPagination(EMPTY_PAGINATION)
          setError(requestError.message)
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false)
      }
    }

    void loadVisas()
    return () => controller.abort()
  }, [
    countryCannotResolve,
    countryMissing,
    countryParam,
    countriesLoading,
    debouncedCategory,
    debouncedSearch,
    page,
    retryList,
    selectedCountry?.id,
  ])

  function changeCountry(countryId) {
    const next = new URLSearchParams(searchParams)
    const match = countries.find((country) => country.id === countryId)
    if (match) next.set('country', match.name)
    else next.delete('country')
    setSearchParams(next, { replace: true })
    setPage(1)
  }

  function clearFilters() {
    setSearch('')
    setDebouncedSearch('')
    setCategory('')
    setDebouncedCategory('')
    setPage(1)
    const next = new URLSearchParams(searchParams)
    next.delete('country')
    setSearchParams(next, { replace: true })
  }

  function retryCountryLoad() {
    setCountriesLoading(true)
    setCountriesError('')
    setRetryCountries((count) => count + 1)
  }

  const hasFilters = Boolean(search.trim() || category.trim() || countryParam)
  const listLoading = Boolean(countryParam && countriesLoading)
    || (loading && !countryMissing && !countryCannotResolve)
  const totalPages = Math.max(1, Number(pagination.totalPages) || 0)
  const rangeStart = pagination.total ? (page - 1) * PAGE_SIZE + 1 : 0
  const rangeEnd = Math.min(page * PAGE_SIZE, Number(pagination.total) || 0)

  return (
    <div className="min-h-screen bg-[#F0F7F4]">
      <header className="border-b border-gray-200 bg-white px-5 pb-5 pt-7 sm:px-8">
        <div className="mx-auto max-w-7xl">
          <h1 className="mb-1 text-2xl font-bold text-[#0D5C3A]">Visa information</h1>
          <p className="mb-5 text-xs font-bold uppercase tracking-widest text-gray-400">
            Browse published visa records for active destinations
          </p>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-[minmax(220px,1.6fr)_repeat(2,minmax(160px,1fr))]">
            <label className="relative block min-w-0">
              <span className="sr-only">Search visas</span>
              <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
              <input
                value={search}
                onChange={(event) => { setSearch(event.target.value); setPage(1) }}
                placeholder="Search visa name or information..."
                aria-label="Search visas"
                className="w-full rounded-lg border border-gray-200 bg-white py-2.5 pl-9 pr-3 text-sm text-gray-800 outline-none transition-colors focus:border-green-700 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-1"
              />
            </label>

            <label className="min-w-0">
              <span className="sr-only">Filter by country</span>
              <select
                value={selectedCountry?.id || ''}
                onChange={(event) => changeCountry(event.target.value)}
                disabled={countriesLoading || Boolean(countriesError)}
                aria-label="Filter by country"
                className="min-w-0 max-w-full w-full rounded-lg border border-gray-200 bg-white px-3 py-2.5 text-sm text-gray-700 outline-none focus:border-green-700 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-1 disabled:bg-gray-50"
              >
                <option value="">All active countries</option>
                {countries.map((country) => <option key={country.id} value={country.id}>{country.name}</option>)}
              </select>
            </label>

            <label className="min-w-0">
              <span className="sr-only">Filter by exact visa category</span>
              <input
                list="visa-category-options"
                value={category}
                onChange={(event) => { setCategory(event.target.value); setPage(1) }}
                placeholder="Visa category..."
                aria-label="Filter by exact visa category"
                className="w-full rounded-lg border border-gray-200 bg-white px-3 py-2.5 text-sm text-gray-700 outline-none focus:border-green-700 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-1"
              />
              <datalist id="visa-category-options">
                {categories.map((item) => <option key={item} value={item} />)}
              </datalist>
            </label>
          </div>

          {countriesError && (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900" role="alert">
              <span>{countriesError} The country filter may be unavailable.</span>
              <button type="button" onClick={retryCountryLoad} className="font-semibold underline">Retry countries</button>
            </div>
          )}

          {hasFilters && (
            <div className="flex flex-wrap items-center gap-2 pt-3">
              {search.trim() && <span className="min-w-0 max-w-full whitespace-normal break-words rounded-full bg-[#EBF7F1] px-3 py-1.5 text-xs font-semibold text-[#0D5C3A] [overflow-wrap:anywhere]">Search: {search.trim()}</span>}
              {selectedCountry && <span className="min-w-0 max-w-full whitespace-normal break-words rounded-full bg-[#EBF7F1] px-3 py-1.5 text-xs font-semibold text-[#0D5C3A] [overflow-wrap:anywhere]">{selectedCountry.name}</span>}
              {countryParam && !selectedCountry && <span className="min-w-0 max-w-full whitespace-normal break-words rounded-full bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-900 [overflow-wrap:anywhere]">Destination unavailable</span>}
              {category.trim() && <span className="min-w-0 max-w-full whitespace-normal break-words rounded-full bg-[#EBF7F1] px-3 py-1.5 text-xs font-semibold text-[#0D5C3A] [overflow-wrap:anywhere]">Category: {category.trim()}</span>}
              <button type="button" onClick={clearFilters} className="inline-flex items-center gap-1 text-xs text-gray-500 underline hover:text-gray-800">
                <X size={12} /> Clear filters
              </button>
            </div>
          )}
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-5 py-6 sm:px-8">
        <p className="mb-4 text-sm text-gray-500" aria-live="polite">
          {listLoading ? 'Loading visa records…' : <>Showing <span className="font-bold text-gray-900">{rangeStart}–{rangeEnd}</span> of <span className="font-bold text-gray-900">{pagination.total || 0}</span> visa records</>}
        </p>

        {countryCannotResolve ? (
          <ErrorPanel
            title="Destination filter is unavailable"
            message="Active countries could not be loaded, so this destination link cannot be applied yet."
            onRetry={retryCountryLoad}
          />
        ) : countryMissing ? (
          <div className="rounded-2xl border border-gray-200 bg-white p-10 text-center sm:p-16">
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-[#EBF7F1] text-[#0D5C3A]"><MapPin size={21} /></div>
            <h2 className="font-semibold text-gray-900">This destination is not available</h2>
            <p className="mb-4 mt-1 text-sm text-gray-500">The country link does not match an active country.</p>
            <button type="button" onClick={clearFilters} className="rounded-lg bg-[#0D5C3A] px-5 py-2 text-sm font-semibold text-white hover:bg-[#094a2e]">Show all visas</button>
          </div>
        ) : error ? (
          <ErrorPanel title="Visa information could not be loaded" message={error} onRetry={() => setRetryList((count) => count + 1)} />
        ) : listLoading ? (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3" aria-label="Loading visa records" role="status">
            <VisaSkeleton /><VisaSkeleton /><VisaSkeleton />
          </div>
        ) : visas.length === 0 ? (
          <div className="rounded-2xl border border-gray-200 bg-white p-10 text-center sm:p-16">
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-[#EBF7F1] text-[#0D5C3A]"><Search size={21} /></div>
            <h2 className="font-semibold text-gray-900">No visa records found</h2>
            <p className="mb-4 mt-1 text-sm text-gray-500">Try a different search or category, or clear your filters.</p>
            <button type="button" onClick={clearFilters} className="rounded-lg bg-[#0D5C3A] px-5 py-2 text-sm font-semibold text-white hover:bg-[#094a2e]">Clear filters</button>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3" aria-label="Visa results">
            {visas.map((visa) => <VisaCard key={visa.id} visa={visa} />)}
          </div>
        )}

        {!error && !listLoading && !countryMissing && !countryCannotResolve && pagination.total > 0 && (
          <nav className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-gray-200 bg-white px-4 py-3" aria-label="Visa pages">
            <button
              type="button"
              onClick={() => setPage((current) => Math.max(1, current - 1))}
              disabled={page <= 1}
              className="inline-flex items-center gap-1 rounded-lg border border-gray-200 px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40"
            ><ChevronLeft size={16} /> Previous</button>
            <span className="text-sm text-gray-500">Page {page} of {totalPages}</span>
            <button
              type="button"
              onClick={() => setPage((current) => Math.min(totalPages, current + 1))}
              disabled={page >= totalPages}
              className="inline-flex items-center gap-1 rounded-lg border border-gray-200 px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40"
            >Next <ChevronRight size={16} /></button>
          </nav>
        )}
      </main>
    </div>
  )
}
