import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowRight, Globe2, Search } from 'lucide-react'
import API_URL from '../../config/api'
import heroBackground from '../../assets/agency-hero-bg.png'

const INITIAL_DATA = {
  loading: true,
  countries: [],
  courses: [],
  counts: {
    countries: null,
    courses: null,
    universities: null,
    visas: null,
    scholarships: null,
    agencies: null,
  },
  failed: [],
}

const CATALOGS = [
  { key: 'courses', path: '/api/courses?page=1&pageSize=100', collection: 'courses' },
  { key: 'universities', path: '/api/universities?page=1&pageSize=1', collection: 'universities' },
  { key: 'visas', path: '/api/visas?page=1&pageSize=1', collection: 'visas' },
  { key: 'scholarships', path: '/api/scholarships?page=1&pageSize=1', collection: 'scholarships' },
]

const SECTIONS = [
  { title: 'Countries', description: 'Browse active destinations.', to: '/countries' },
  { title: 'Courses', description: 'Search published course records.', to: '/courses' },
  { title: 'Visas', description: 'Review published visa information.', to: '/visas' },
  { title: 'Scholarships', description: 'Explore published scholarship records.', to: '/scholarships' },
]

async function fetchPublicData(path, signal) {
  let response
  try {
    response = await fetch(`${API_URL}${path}`, {
      signal,
      credentials: 'omit',
      headers: { Accept: 'application/json' },
    })
  } catch (error) {
    if (error?.name === 'AbortError') throw error
    throw new Error('Public information could not be loaded.', { cause: error })
  }

  const body = await response.json().catch(() => null)
  if (!response.ok || body?.success === false) {
    throw new Error('Public information could not be loaded.')
  }
  return body
}

function getCountryImage(country) {
  const value = typeof country?.image === 'string' ? country.image.trim() : ''
  if (!value) return ''
  if (value.startsWith('/')) return value

  try {
    const url = new URL(value)
    return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password
      ? url.toString()
      : ''
  } catch {
    return ''
  }
}

function getTotal(body, collection) {
  const total = Number(body?.pagination?.total)
  if (Number.isFinite(total)) return total
  return Array.isArray(body?.[collection]) ? body[collection].length : null
}

export default function Home() {
  const navigate = useNavigate()
  const [query, setQuery] = useState('')
  const [suggestionsOpen, setSuggestionsOpen] = useState(false)
  const [retry, setRetry] = useState(0)
  const [data, setData] = useState(INITIAL_DATA)
  const searchRef = useRef(null)

  useEffect(() => {
    const controller = new AbortController()

    async function loadHomeData() {
      setData((current) => ({ ...current, loading: true }))
      const requests = [
        ['countries', '/api/countries'],
        ['agencies', '/api/agency/public'],
        ...CATALOGS.map(({ key, path }) => [key, path]),
      ]
      const results = await Promise.allSettled(
        requests.map(([, path]) => fetchPublicData(path, controller.signal)),
      )
      if (controller.signal.aborted) return

      const bodies = Object.fromEntries(requests.map(([key], index) => [
        key,
        results[index].status === 'fulfilled' ? results[index].value : null,
      ]))
      const failed = requests
        .filter((_, index) => results[index].status === 'rejected')
        .map(([key]) => key)
      const countries = Array.isArray(bodies.countries?.countries) ? bodies.countries.countries : []
      const courses = Array.isArray(bodies.courses?.courses) ? bodies.courses.courses : []
      const agencies = Array.isArray(bodies.agencies?.agencies) ? bodies.agencies.agencies : null

      setData({
        loading: false,
        countries,
        courses,
        failed,
        counts: {
          countries: bodies.countries ? countries.length : null,
          courses: getTotal(bodies.courses, 'courses'),
          universities: getTotal(bodies.universities, 'universities'),
          visas: getTotal(bodies.visas, 'visas'),
          scholarships: getTotal(bodies.scholarships, 'scholarships'),
          agencies: agencies?.length ?? null,
        },
      })
    }

    void loadHomeData()
    return () => controller.abort()
  }, [retry])

  const courseSuggestions = useMemo(() => {
    const options = data.courses.flatMap((course) => [
      { label: course.title, type: 'Course' },
      { label: course.subject, type: 'Subject' },
      { label: course.category, type: 'Category' },
    ])
    const seen = new Set()
    return options.filter((option) => {
      const label = typeof option.label === 'string' ? option.label.trim() : ''
      const key = label.toLocaleLowerCase()
      if (!label || seen.has(key)) return false
      seen.add(key)
      option.label = label
      return true
    })
  }, [data.courses])

  const filteredSuggestions = useMemo(() => {
    if (query.trim().length < 2) return []
    return courseSuggestions
      .filter((option) => option.label.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()))
      .slice(0, 5)
  }, [courseSuggestions, query])

  const quickTags = useMemo(() => courseSuggestions
    .filter((option) => option.type !== 'Course')
    .slice(0, 5), [courseSuggestions])

  function handleSearch(searchValue = query) {
    if (!searchValue.trim()) return
    navigate(`/courses?q=${encodeURIComponent(searchValue.trim())}`)
    setSuggestionsOpen(false)
  }

  const stats = [
    ['Active countries', data.counts.countries],
    ['Published courses', data.counts.courses],
    ['Published universities', data.counts.universities],
    ['Published visas', data.counts.visas],
    ['Published scholarships', data.counts.scholarships],
    ['Approved agencies', data.counts.agencies],
  ]

  return (
    <div className="bg-white">
      <section
        className="px-4 py-14 sm:px-6 sm:py-16"
        style={{
          backgroundColor: '#E8F5EE',
          backgroundImage: `url(${heroBackground})`,
          backgroundSize: 'cover',
          backgroundPosition: 'center',
          backgroundRepeat: 'no-repeat',
          minHeight: '650px',
        }}
      >
        <div className="mx-auto max-w-3xl text-center">
          <div
            className="mb-7 inline-flex max-w-full whitespace-normal rounded-full border px-4 py-1.5 text-xs font-medium"
            style={{ backgroundColor: '#C6E8D6', color: '#0D5C3A', borderColor: '#A8D5BC' }}
          >
            Sri Lanka's study and travel information platform
          </div>

          <h1 className="mb-5 text-3xl font-bold leading-tight tracking-tight sm:text-5xl" style={{ color: '#0D2B1F' }}>
            Study, work, or travel abroad — the right way
          </h1>

          <p className="mx-auto mb-10 max-w-lg text-base leading-relaxed text-gray-600">
            Browse published information about courses, universities, visas, scholarships and agencies.
          </p>

          <div className="relative mx-auto max-w-2xl" ref={searchRef}>
            <form
              className="flex min-w-0 items-center overflow-hidden rounded-xl border border-gray-200 bg-white shadow-md"
              onSubmit={(event) => { event.preventDefault(); handleSearch() }}
            >
              <div className="shrink-0 pl-4 pr-2"><Search size={16} className="text-gray-400" /></div>
              <input
                value={query}
                onChange={(event) => { setQuery(event.target.value); setSuggestionsOpen(true) }}
                onFocus={() => setSuggestionsOpen(true)}
                onBlur={() => window.setTimeout(() => setSuggestionsOpen(false), 150)}
                placeholder="Search courses, subjects or categories..."
                aria-label="Search published courses"
                className="min-w-0 flex-1 bg-transparent py-3.5 text-sm text-gray-800 outline-none placeholder:text-gray-400"
              />
              <button type="submit" className="m-1.5 shrink-0 rounded-lg px-4 py-2.5 text-sm font-semibold text-white hover:opacity-90 sm:px-6" style={{ backgroundColor: '#0D5C3A' }}>
                Search
              </button>
            </form>

            {suggestionsOpen && filteredSuggestions.length > 0 && (
              <div className="absolute left-0 right-0 z-40 mt-1.5 overflow-hidden rounded-xl border border-gray-100 bg-white text-left shadow-lg">
                {filteredSuggestions.map((suggestion) => (
                  <button
                    key={`${suggestion.type}-${suggestion.label}`}
                    type="button"
                    onMouseDown={() => { setQuery(suggestion.label); handleSearch(suggestion.label) }}
                    className="flex w-full min-w-0 items-center justify-between gap-3 px-4 py-3 text-left text-sm transition-colors hover:bg-gray-50"
                  >
                    <span className="min-w-0 break-words text-gray-800 [overflow-wrap:anywhere]">{suggestion.label}</span>
                    <span className="shrink-0 rounded-full bg-gray-100 px-2 py-0.5 text-xs text-gray-500">{suggestion.type}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {quickTags.length > 0 && (
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
              <span className="text-xs font-semibold tracking-wide text-gray-600">EXPLORE:</span>
              {quickTags.map((tag) => (
                <button
                  key={`${tag.type}-${tag.label}`}
                  type="button"
                  onClick={() => handleSearch(tag.label)}
                  className="max-w-full whitespace-normal break-words rounded-full border border-gray-300 bg-white px-3 py-1.5 text-left text-xs text-gray-700 transition-all hover:border-gray-400 hover:bg-gray-50 [overflow-wrap:anywhere]"
                >
                  {tag.label}
                </button>
              ))}
            </div>
          )}
        </div>
      </section>

      <section className="border-b border-gray-200 bg-white" aria-label="Published catalog counts">
        <div className="mx-auto grid max-w-6xl grid-cols-2 divide-gray-200 sm:grid-cols-3 sm:divide-x lg:grid-cols-6">
          {stats.map(([label, value]) => (
            <div key={label} className="min-w-0 border-b border-gray-100 px-2 py-5 text-center last:border-0 sm:border-0 sm:py-7">
              <div className="mb-1 text-xl font-bold text-[#0D5C3A] sm:text-2xl" aria-live="polite">
                {data.loading ? '…' : value === null ? 'Unavailable' : value.toLocaleString()}
              </div>
              <div className="break-words text-xs text-gray-600 [overflow-wrap:anywhere]">{label}</div>
            </div>
          ))}
        </div>
        {!data.loading && data.failed.length > 0 && (
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-center gap-2 px-4 pb-4 text-center text-xs text-gray-500">
            Some live counts are unavailable.
            <button type="button" onClick={() => setRetry((attempt) => attempt + 1)} className="font-semibold text-emerald-800 underline">Retry</button>
          </div>
        )}
      </section>

      <section className="bg-white px-4 py-12 sm:px-6 sm:py-14">
        <div className="mx-auto max-w-5xl">
          <div className="mb-6 flex min-w-0 flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div className="min-w-0">
              <h2 className="mb-1 text-2xl font-bold text-gray-900">Choose your country</h2>
              <p className="text-sm text-gray-600">Active destinations available in the current country directory.</p>
            </div>
            <Link to="/countries" className="inline-flex max-w-full items-center gap-1 whitespace-normal text-sm font-semibold text-emerald-800 sm:shrink-0">
              View all destinations <ArrowRight size={14} className="shrink-0" />
            </Link>
          </div>

          {data.loading ? (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4" role="status" aria-label="Loading countries">
              {[1, 2, 3, 4].map((item) => <div key={item} className="h-48 animate-pulse rounded-2xl border border-gray-100 bg-gray-50" />)}
            </div>
          ) : data.failed.includes('countries') ? (
            <div className="rounded-2xl border border-red-200 bg-white p-6 text-center" role="alert">
              <p className="text-sm text-gray-700">Active destinations could not be loaded.</p>
              <button type="button" onClick={() => setRetry((attempt) => attempt + 1)} className="mt-3 rounded-lg bg-emerald-800 px-4 py-2 text-sm font-semibold text-white">Retry</button>
            </div>
          ) : data.countries.length === 0 ? (
            <p className="rounded-2xl border border-gray-200 bg-gray-50 p-6 text-center text-sm text-gray-600">No active destinations are currently available.</p>
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {data.countries.slice(0, 4).map((country) => {
                const image = getCountryImage(country)
                return (
                  <article key={country.id} className="min-w-0 overflow-hidden rounded-2xl border border-gray-200 bg-white transition-shadow hover:shadow-md">
                    <div className="relative flex h-32 items-center justify-center overflow-hidden bg-emerald-50">
                      <Globe2 size={30} className="text-emerald-800" aria-hidden="true" />
                      {image && <img src={image} alt={country.name || 'Country'} loading="lazy" className="absolute inset-0 h-full w-full object-cover" onError={(event) => { event.currentTarget.style.display = 'none' }} />}
                    </div>
                    <div className="min-w-0 p-4">
                      {country.code && <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-gray-500">{country.code}</div>}
                      <h3 className="break-words text-lg font-bold text-gray-900 [overflow-wrap:anywhere]">{country.name}</h3>
                      {country.region && <p className="mt-1 break-words text-xs text-emerald-800 [overflow-wrap:anywhere]">{country.region}</p>}
                      {country.description && <p className="mt-2 line-clamp-3 break-words text-sm leading-5 text-gray-600 [overflow-wrap:anywhere]">{country.description}</p>}
                      <nav className="mt-4 grid grid-cols-2 gap-2 border-t border-gray-100 pt-3 text-xs font-semibold" aria-label={`Explore ${country.name}`}>
                        <Link to={`/courses?countryId=${encodeURIComponent(country.id)}`} className="min-w-0 break-words rounded-md bg-gray-50 px-2 py-2 text-center text-gray-700 hover:bg-emerald-50">Courses</Link>
                        <Link to={`/universities?countryId=${encodeURIComponent(country.id)}`} className="min-w-0 break-words rounded-md bg-gray-50 px-2 py-2 text-center text-gray-700 hover:bg-emerald-50">Universities</Link>
                        <Link to={`/visas?country=${encodeURIComponent(country.name || '')}`} className="min-w-0 break-words rounded-md bg-gray-50 px-2 py-2 text-center text-gray-700 hover:bg-emerald-50">Visas</Link>
                        <Link to={`/scholarships?countryId=${encodeURIComponent(country.id)}`} className="min-w-0 break-words rounded-md bg-gray-50 px-2 py-2 text-center text-gray-700 hover:bg-emerald-50">Scholarships</Link>
                      </nav>
                    </div>
                  </article>
                )
              })}
            </div>
          )}
        </div>
      </section>

      <section className="border-y border-gray-200 bg-[#F7FAF8] px-4 py-12 sm:px-6 sm:py-16">
        <div className="mx-auto max-w-5xl">
          <h2 className="mb-8 text-center text-2xl font-bold text-gray-900">Explore FuturePath</h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {SECTIONS.map((section) => (
              <Link key={section.to} to={section.to} className="min-w-0 rounded-xl border border-gray-200 bg-white p-5 transition-colors hover:border-emerald-300 hover:bg-emerald-50">
                <h3 className="font-semibold text-gray-900">{section.title}</h3>
                <p className="mt-1 break-words text-sm text-gray-600 [overflow-wrap:anywhere]">{section.description}</p>
              </Link>
            ))}
          </div>
        </div>
      </section>

      <section className="bg-white px-4 py-10 sm:px-6 sm:py-14">
        <div className="mx-auto max-w-2xl rounded-2xl border border-gray-200 bg-gray-50 p-6 text-center sm:p-8">
          <h2 className="text-xl font-bold text-gray-900">Report a concern</h2>
          <p className="mb-5 mt-2 text-sm leading-relaxed text-gray-600">Use the report form to share a concern for review.</p>
          <Link to="/report" className="inline-flex items-center gap-2 rounded-lg border border-gray-300 bg-white px-5 py-2.5 text-sm font-semibold text-gray-700 transition-colors hover:bg-gray-100">
            Open report form <ArrowRight size={14} />
          </Link>
        </div>
      </section>
    </div>
  )
}
