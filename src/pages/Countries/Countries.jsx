import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, Globe2, RotateCcw, Search, SlidersHorizontal, X } from 'lucide-react'
import API_BASE_URL from '../../config/api'

const COUNTRY_API_URL = `${API_BASE_URL}/api/countries`
const EMPTY_COUNTRIES = []

const countryImageFiles = import.meta.glob('../../assets/countries/*.{png,jpg,jpeg,webp}', {
  eager: true,
  import: 'default',
})

const countryImages = Object.fromEntries(Object.entries(countryImageFiles).map(([path, imageUrl]) => {
  const filename = path.split('/').pop()
  return [filename.replace(/\.[^.]+$/, '').toLowerCase(), imageUrl]
}))

function getCountryImage(country) {
  if (typeof country?.image !== 'string' || !country.image.trim()) return ''

  const imageValue = country.image.trim()
  if (/^https?:\/\//i.test(imageValue)) {
    try {
      const url = new URL(imageValue)
      if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return ''
      return url.toString()
    } catch {
      return ''
    }
  }

  const filename = imageValue.split(/[\\/]/).pop() || ''
  const key = filename.replace(/\.[^.]+$/, '').toLowerCase()
  return countryImages[key] || ''
}

async function fetchActiveCountries(signal) {
  let response
  try {
    response = await fetch(COUNTRY_API_URL, {
      signal,
      credentials: 'omit',
      headers: { Accept: 'application/json' },
    })
  } catch (error) {
    if (error?.name === 'AbortError') throw error
    throw new Error('Countries could not be loaded. Check your connection and try again.', { cause: error })
  }

  const body = await response.json().catch(() => null)
  if (!response.ok || body?.success === false) {
    throw new Error('Countries could not be loaded. Please try again.')
  }
  return Array.isArray(body?.countries) ? body.countries : []
}

function CountrySkeleton() {
  return (
    <div className="animate-pulse overflow-hidden rounded-2xl border border-gray-100 bg-white">
      <div className="h-40 bg-emerald-50" />
      <div className="space-y-3 p-5">
        <div className="h-5 w-2/3 rounded bg-gray-200" />
        <div className="h-4 w-1/3 rounded bg-gray-100" />
        <div className="h-4 w-full rounded bg-gray-100" />
        <div className="h-4 w-5/6 rounded bg-gray-100" />
        <div className="h-8 w-full rounded bg-gray-200" />
      </div>
    </div>
  )
}

function CountryCard({ country }) {
  const imageUrl = getCountryImage(country)
  const countryId = encodeURIComponent(country.id)
  const countryName = encodeURIComponent(country.name)

  return (
    <article className="group min-w-0 max-w-full overflow-hidden rounded-2xl border border-gray-100 bg-white transition-shadow hover:shadow-lg">
      <div className="relative flex h-40 items-center justify-center overflow-hidden bg-emerald-50">
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-emerald-800">
          <Globe2 size={30} />
          {country.code && <span className="text-sm font-bold tracking-widest">{country.code}</span>}
        </div>
        {imageUrl && (
          <img
            src={imageUrl}
            alt={`${country.name}`}
            loading="lazy"
            className="relative z-10 h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
            onError={(event) => { event.currentTarget.style.display = 'none' }}
          />
        )}
      </div>

      <div className="min-w-0 p-4 sm:p-5">
        <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-1">
          {country.code && <span className="shrink-0 text-xs font-semibold uppercase tracking-wide text-gray-400">{country.code}</span>}
          <h2 className="min-w-0 max-w-full whitespace-normal break-words text-lg font-bold text-gray-900 [overflow-wrap:anywhere]">{country.name}</h2>
        </div>
        {country.region && <p className="mt-1 max-w-full text-xs font-medium text-emerald-800 [overflow-wrap:anywhere]">{country.region}</p>}
        {country.description && <p className="mt-3 line-clamp-4 whitespace-pre-line break-words text-sm leading-6 text-gray-600 [overflow-wrap:anywhere]">{country.description}</p>}

        {Array.isArray(country.tags) && country.tags.length > 0 && (
          <div className="mt-4 flex flex-wrap gap-1.5">
            {country.tags.filter(Boolean).map((tag) => (
              <span key={tag} className="min-w-0 max-w-full whitespace-normal break-words rounded-md border border-gray-200 bg-gray-50 px-2 py-1 text-xs text-gray-600 [overflow-wrap:anywhere]">{tag}</span>
            ))}
          </div>
        )}

        <nav className="mt-5 grid min-w-0 grid-cols-2 gap-2 border-t border-gray-100 pt-4 text-xs font-semibold sm:text-sm" aria-label={`Explore ${country.name}`}>
          <Link to={`/courses?countryId=${countryId}`} className="inline-flex min-w-0 max-w-full items-center justify-between gap-1 whitespace-normal rounded-lg bg-gray-50 px-3 py-2 text-left text-gray-700 hover:bg-emerald-50 hover:text-emerald-900"><span className="min-w-0">Courses</span><ArrowRight size={13} className="shrink-0" /></Link>
          <Link to={`/universities?countryId=${countryId}`} className="inline-flex min-w-0 max-w-full items-center justify-between gap-1 whitespace-normal rounded-lg bg-gray-50 px-3 py-2 text-left text-gray-700 hover:bg-emerald-50 hover:text-emerald-900"><span className="min-w-0">Universities</span><ArrowRight size={13} className="shrink-0" /></Link>
          <Link to={`/visas?country=${countryName}`} className="inline-flex min-w-0 max-w-full items-center justify-between gap-1 whitespace-normal rounded-lg bg-gray-50 px-3 py-2 text-left text-gray-700 hover:bg-emerald-50 hover:text-emerald-900"><span className="min-w-0">Visas</span><ArrowRight size={13} className="shrink-0" /></Link>
          <Link to={`/scholarships?countryId=${countryId}`} className="inline-flex min-w-0 max-w-full items-center justify-between gap-1 whitespace-normal rounded-lg bg-gray-50 px-3 py-2 text-left text-gray-700 hover:bg-emerald-50 hover:text-emerald-900"><span className="min-w-0">Scholarships</span><ArrowRight size={13} className="shrink-0" /></Link>
        </nav>
      </div>
    </article>
  )
}

export default function Countries() {
  const [attempt, setAttempt] = useState(0)
  const [request, setRequest] = useState({ attempt: -1, loading: true, countries: EMPTY_COUNTRIES, error: '' })
  const [search, setSearch] = useState('')
  const [region, setRegion] = useState('')

  useEffect(() => {
    const controller = new AbortController()

    async function loadCountries() {
      try {
        const countries = await fetchActiveCountries(controller.signal)
        if (!controller.signal.aborted) setRequest({ attempt, loading: false, countries, error: '' })
      } catch (error) {
        if (!controller.signal.aborted && error?.name !== 'AbortError') {
          setRequest({ attempt, loading: false, countries: EMPTY_COUNTRIES, error: error.message })
        }
      }
    }

    void loadCountries()
    return () => controller.abort()
  }, [attempt])

  const isCurrentRequest = request.attempt === attempt
  const loading = !isCurrentRequest || request.loading
  const countries = isCurrentRequest ? request.countries : EMPTY_COUNTRIES
  const error = isCurrentRequest ? request.error : ''
  const regions = useMemo(() => [...new Set(countries.map((country) => country.region).filter(Boolean))].sort((a, b) => a.localeCompare(b)), [countries])
  const filteredCountries = useMemo(() => {
    const query = search.trim().toLocaleLowerCase()
    return countries.filter((country) => {
      const searchable = [country.name, country.code, country.region, country.description]
        .filter(Boolean)
        .join(' ')
        .toLocaleLowerCase()
      return (!query || searchable.includes(query)) && (!region || country.region === region)
    })
  }, [countries, region, search])
  const hasFilters = Boolean(search.trim() || region)

  function clearFilters() {
    setSearch('')
    setRegion('')
  }

  return (
    <main className="min-h-screen bg-[#F0F7F4] pb-12">
      <header className="border-b border-gray-200 bg-white">
        <div className="mx-auto max-w-7xl px-5 py-8 sm:px-8 sm:py-10">
          <p className="text-xs font-bold uppercase tracking-widest text-emerald-800">FuturePath destinations</p>
          <div className="mt-2 flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
            <div>
              <h1 className="text-3xl font-bold text-gray-900 sm:text-4xl">Explore countries</h1>
              <p className="mt-2 max-w-2xl text-sm leading-6 text-gray-500">Browse active destinations and explore their published courses, universities, visas, and scholarships.</p>
            </div>

            <div className="grid w-full grid-cols-1 gap-2 sm:grid-cols-[minmax(200px,1fr)_minmax(160px,0.7fr)_auto] lg:max-w-3xl">
              <label className="relative block min-w-0">
                <span className="sr-only">Search countries</span>
                <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search countries..." aria-label="Search countries" className="w-full rounded-lg border border-gray-200 bg-white py-2.5 pl-9 pr-3 text-sm outline-none focus:border-emerald-600 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-1" />
              </label>
              <label className="min-w-0">
                <span className="sr-only">Filter countries by region</span>
                <select value={region} onChange={(event) => setRegion(event.target.value)} aria-label="Filter countries by region" className="w-full rounded-lg border border-gray-200 bg-white px-3 py-2.5 text-sm text-gray-700 outline-none focus:border-emerald-600 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-1">
                  <option value="">All regions</option>
                  {regions.map((item) => <option key={item} value={item}>{item}</option>)}
                </select>
              </label>
              {hasFilters && <button type="button" onClick={clearFilters} className="inline-flex items-center justify-center gap-2 rounded-lg border border-gray-200 px-3 py-2.5 text-sm font-semibold text-gray-600 hover:bg-gray-50"><X size={14} />Clear</button>}
            </div>
          </div>
        </div>
      </header>

      <section className="mx-auto max-w-7xl px-5 py-6 sm:px-8 sm:py-8">
        {!loading && !error && <p className="mb-4 text-sm text-gray-500" aria-live="polite">Showing {filteredCountries.length} of {countries.length} active {countries.length === 1 ? 'country' : 'countries'}</p>}

        {loading ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4" role="status" aria-label="Loading countries">
            {[1, 2, 3, 4].map((item) => <CountrySkeleton key={item} />)}
          </div>
        ) : error ? (
          <div className="mx-auto max-w-xl rounded-2xl border border-red-200 bg-white p-8 text-center" role="alert">
            <h2 className="text-lg font-bold text-gray-900">Countries could not be loaded</h2>
            <p className="mt-2 text-sm text-gray-600">{error}</p>
            <button type="button" onClick={() => setAttempt((value) => value + 1)} className="mt-5 inline-flex items-center gap-2 rounded-lg bg-emerald-800 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-900"><RotateCcw size={15} />Retry</button>
          </div>
        ) : filteredCountries.length === 0 ? (
          <div className="rounded-2xl border border-gray-200 bg-white px-6 py-16 text-center">
            <Globe2 size={34} className="mx-auto text-gray-300" />
            <h2 className="mt-4 text-lg font-bold text-gray-900">{countries.length ? 'No countries match your filters' : 'No active countries are available'}</h2>
            <p className="mt-2 text-sm text-gray-500">{countries.length ? 'Try another search or region.' : 'Please check again later.'}</p>
            {hasFilters && <button type="button" onClick={clearFilters} className="mt-5 inline-flex items-center gap-2 rounded-lg border border-gray-200 px-4 py-2.5 text-sm font-semibold text-emerald-800 hover:bg-emerald-50"><SlidersHorizontal size={15} />Clear filters</button>}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {filteredCountries.map((country) => <CountryCard key={country.id} country={country} />)}
          </div>
        )}
      </section>
    </main>
  )
}
