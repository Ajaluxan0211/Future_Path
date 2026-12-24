import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  ArrowRight,
  Award,
  BookOpen,
  Building,
  Calendar,
  CheckSquare,
  Clock,
  GraduationCap,
  Search,
  Shield,
  TrendingUp,
  X,
} from 'lucide-react'
import Footer from '../../components/Footer'
import {
  formatCourseTuition,
  formatDuration,
  getCourseUniversityNames,
  requestCourseData,
} from './courseApi'

const PAGE_SIZE = 12

const QUICK_LINKS = [
  { label: 'Scholarship Finder', icon: Award, to: '/scholarships' },
  { label: 'Eligibility Checker', icon: CheckSquare, to: '/eligibility' },
  { label: 'Approved Agencies', icon: Building, to: '/agencies' },
]

function makeQuery(values) {
  const params = new URLSearchParams()
  Object.entries(values).forEach(([key, value]) => {
    if (value !== '' && value !== null && value !== undefined) params.set(key, String(value))
  })
  return params.toString()
}

function uniqueValues(items) {
  return [...new Set(items.map((value) => String(value || '').trim()).filter(Boolean))]
    .sort((first, second) => first.localeCompare(second))
}

function CourseSkeleton() {
  return (
    <div className="animate-pulse rounded-2xl border border-gray-200 bg-white p-5" aria-hidden="true">
      <div className="h-5 w-2/3 rounded bg-gray-100" />
      <div className="mt-3 h-4 w-1/2 rounded bg-gray-100" />
      <div className="mt-5 flex gap-3">
        <div className="h-7 w-28 rounded-full bg-gray-100" />
        <div className="h-7 w-24 rounded-full bg-gray-100" />
        <div className="h-7 w-32 rounded-full bg-gray-100" />
      </div>
      <div className="mt-5 h-4 w-full rounded bg-gray-100" />
      <div className="mt-2 h-4 w-4/5 rounded bg-gray-100" />
    </div>
  )
}

function FilterSelect({ label, value, onChange, children, disabled = false }) {
  return (
    <label className="block min-w-0 flex-1 text-xs font-semibold text-gray-500">
      <span className="sr-only">{label}</span>
      <select
        value={value}
        onChange={(event) => onChange(event.target.value)}
        disabled={disabled}
        aria-label={label}
  className="min-w-0 max-w-full w-full appearance-none rounded-lg border border-gray-200 bg-white px-3 py-2.5 text-sm font-normal text-gray-700 outline-none transition-colors focus:border-green-700 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-1 disabled:cursor-wait disabled:bg-gray-50 disabled:text-gray-400"
      >
        {children}
      </select>
    </label>
  )
}

function CourseCard({ course }) {
  const universities = getCourseUniversityNames(course)
  const tuition = formatCourseTuition(course)
  const duration = formatDuration(course)

  return (
    <article className="min-w-0 max-w-full rounded-2xl border border-gray-200 bg-white transition-shadow hover:shadow-md">
      <div className="p-5 sm:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex min-w-0 items-start gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-gray-100 bg-[#E8F5EE] text-[#0D5C3A]">
              <GraduationCap size={21} />
            </div>
            <div className="min-w-0">
              <h2 className="min-w-0 max-w-full whitespace-normal break-words text-base font-bold leading-snug text-gray-900 [overflow-wrap:anywhere] sm:text-lg">{course.title}</h2>
              <p className="mt-1 max-w-full break-words text-sm text-gray-500 [overflow-wrap:anywhere]">
                {universities.length ? universities.join(' · ') : 'University information not listed'}
                <span className="mx-2 text-gray-300">·</span>
                {course.country?.name || 'Country information not listed'}
              </p>
            </div>
          </div>
          <div className="sm:shrink-0 sm:text-right">
            <p className="text-base font-bold text-gray-900">{tuition}</p>
            <p className="mt-1 text-xs text-gray-400">Tuition information</p>
          </div>
        </div>

        <div className="mt-4 flex min-w-0 max-w-full flex-wrap gap-2">
          <span className="min-w-0 max-w-full whitespace-normal break-words rounded-full bg-[#EBF7F1] px-3 py-1 text-xs font-semibold text-[#0D5C3A] [overflow-wrap:anywhere]">
            Category: {course.category}
          </span>
          <span className="min-w-0 max-w-full whitespace-normal break-words rounded-full bg-gray-100 px-3 py-1 text-xs font-semibold text-gray-600 [overflow-wrap:anywhere]">
            Subject: {course.subject}
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-gray-100 px-3 py-1 text-xs text-gray-600">
            <Clock size={13} /> {duration}
          </span>
          {course.englishRequirement && (
            <span className="inline-flex min-w-0 max-w-full items-center gap-1.5 whitespace-normal rounded-full bg-gray-100 px-3 py-1 text-xs text-gray-600 [overflow-wrap:anywhere]">
              <Shield size={13} /> {course.englishRequirement}
            </span>
          )}
          {course.intake && (
            <span className="inline-flex min-w-0 max-w-full items-center gap-1.5 whitespace-normal rounded-full bg-gray-100 px-3 py-1 text-xs text-gray-600 [overflow-wrap:anywhere]">
              <Calendar size={13} /> {course.intake}
            </span>
          )}
        </div>

        {course.entryRequirements && (
          <p className="mt-4 whitespace-pre-line break-words text-sm leading-6 text-gray-600">
            <span className="font-semibold text-gray-700">Entry requirements: </span>
            {course.entryRequirements}
          </p>
        )}

        <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-gray-100 pt-4">
          <Link
            to={`/courses/${encodeURIComponent(course.id)}`}
            className="inline-flex min-w-0 max-w-full items-center gap-2 rounded-lg border border-gray-200 px-4 py-2 text-xs font-semibold text-gray-700 transition-colors hover:bg-gray-50"
          >
            View details <ArrowRight size={14} />
          </Link>
          <Link
            to={`/courses/${encodeURIComponent(course.id)}/apply`}
            className="ml-auto inline-flex min-w-0 max-w-full items-center justify-center rounded-lg bg-[#0D5C3A] px-5 py-2 text-xs font-bold text-white transition-opacity hover:opacity-90"
          >
            Apply now
          </Link>
        </div>
      </div>
    </article>
  )
}

export default function CourseCatalog() {
  const [searchParams, setSearchParams] = useSearchParams()
  const queryParam = searchParams.get('q') || ''
  const countryIdParam = searchParams.get('countryId') || ''
  const [search, setSearch] = useState(queryParam)
  const [previousQueryParam, setPreviousQueryParam] = useState(queryParam)
  const [debouncedSearch, setDebouncedSearch] = useState(queryParam.trim())
  const [countryId, setCountryId] = useState(countryIdParam)
  const [category, setCategory] = useState('')
  const [subject, setSubject] = useState('')
  const [universityId, setUniversityId] = useState('')
  const [sortBy, setSortBy] = useState('tuition')
  const [page, setPage] = useState(1)
  const [courses, setCourses] = useState([])
  const [pagination, setPagination] = useState({ total: 0, totalPages: 0 })
  const [countries, setCountries] = useState([])
  const [filterOptions, setFilterOptions] = useState({ categories: [], subjects: [], universities: [] })
  const [filterOptionsLoading, setFilterOptionsLoading] = useState(true)
  const [filterOptionsError, setFilterOptionsError] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [retryList, setRetryList] = useState(0)
  const [retryOptions, setRetryOptions] = useState(0)

  if (queryParam !== previousQueryParam) {
    setPreviousQueryParam(queryParam)
    setSearch(queryParam)
    setPage(1)
  }

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(search.trim()), 300)
    return () => window.clearTimeout(timer)
  }, [search])

  useEffect(() => {
    const controller = new AbortController()

    async function loadFilterOptions() {
      setFilterOptionsLoading(true)
      setFilterOptionsError('')
      try {
        const countryBody = await requestCourseData('/api/countries', { signal: controller.signal })
        if (controller.signal.aborted) return
        setCountries(Array.isArray(countryBody?.countries) ? countryBody.countries : [])

        let currentPage = 1
        let totalPages = 1
        const allCourses = []
        while (currentPage <= totalPages) {
          const params = new URLSearchParams({ page: String(currentPage), pageSize: '100' })
          const body = await requestCourseData('/api/courses?' + params.toString(), { signal: controller.signal })
          if (controller.signal.aborted) return
          allCourses.push(...(Array.isArray(body?.courses) ? body.courses : []))
          totalPages = Math.max(1, Number(body?.pagination?.totalPages) || 1)
          currentPage += 1
        }

        const universities = new Map()
        allCourses.forEach((course) => {
          (course.universities || []).forEach((relation) => {
            const university = relation?.university
            if (university?.id && university?.name) universities.set(university.id, university)
          })
        })
        setFilterOptions({
          categories: uniqueValues(allCourses.map((course) => course.category)),
          subjects: uniqueValues(allCourses.map((course) => course.subject)),
          universities: [...universities.values()].sort((first, second) => first.name.localeCompare(second.name)),
        })
      } catch (requestError) {
        if (!controller.signal.aborted && requestError.name !== 'AbortError') {
          setFilterOptionsError(requestError.message)
        }
      } finally {
        if (!controller.signal.aborted) setFilterOptionsLoading(false)
      }
    }

    void loadFilterOptions()
    return () => controller.abort()
  }, [retryOptions])

  useEffect(() => {
    const controller = new AbortController()
    const params = makeQuery({
      page,
      pageSize: PAGE_SIZE,
      q: debouncedSearch,
      countryId,
      category,
      subject,
      universityId,
    })

    async function loadCourses() {
      setLoading(true)
      setError('')
      try {
        const body = await requestCourseData('/api/courses?' + params, { signal: controller.signal })
        if (controller.signal.aborted) return
        setCourses(Array.isArray(body?.courses) ? body.courses : [])
        setPagination(body?.pagination || { total: 0, totalPages: 0 })
      } catch (requestError) {
        if (!controller.signal.aborted && requestError.name !== 'AbortError') {
          setError(requestError.message)
          setCourses([])
          setPagination({ total: 0, totalPages: 0 })
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false)
      }
    }

    void loadCourses()
    return () => controller.abort()
  }, [page, debouncedSearch, countryId, category, subject, universityId, retryList])

  const totalPages = Math.max(1, Number(pagination.totalPages) || 0)
  const rangeStart = pagination.total ? (page - 1) * PAGE_SIZE + 1 : 0
  const rangeEnd = Math.min(page * PAGE_SIZE, pagination.total || 0)

  const sortedCourses = useMemo(() => {
    const results = [...courses]
    if (sortBy === 'tuition') {
      results.sort((first, second) => {
        const firstAmount = first.tuitionAmount == null ? Number.POSITIVE_INFINITY : Number(first.tuitionAmount)
        const secondAmount = second.tuitionAmount == null ? Number.POSITIVE_INFINITY : Number(second.tuitionAmount)
        return firstAmount - secondAmount
      })
    } else if (sortBy === 'english') {
      const score = (course) => Number(String(course.englishRequirement || '').match(/[0-9]+(?:\.[0-9]+)?/)?.[0]) || Number.POSITIVE_INFINITY
      results.sort((first, second) => score(first) - score(second))
    }
    return results
  }, [courses, sortBy])

  function updateSearch(value) {
    setSearch(value)
    setPage(1)
    const nextParams = new URLSearchParams(searchParams)
    if (value.trim()) nextParams.set('q', value)
    else nextParams.delete('q')
    setSearchParams(nextParams, { replace: true })
  }

  function changeFilter(setter, value) {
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

  function clearFilters() {
    setSearch('')
    setDebouncedSearch('')
    setCountryId('')
    setCategory('')
    setSubject('')
    setUniversityId('')
    setPage(1)
    setSearchParams({}, { replace: true })
  }

  const activeFilters = [
    debouncedSearch && { key: 'search', label: `Search: ${debouncedSearch}` },
    countries.find((country) => country.id === countryId) && { key: 'country', label: countries.find((country) => country.id === countryId)?.name },
    category && { key: 'category', label: `Category: ${category}` },
    subject && { key: 'subject', label: `Subject: ${subject}` },
    filterOptions.universities.find((university) => university.id === universityId) && {
      key: 'university',
      label: filterOptions.universities.find((university) => university.id === universityId)?.name,
    },
  ].filter(Boolean)

  function removeFilter(key) {
    if (key === 'search') updateSearch('')
    if (key === 'country') changeCountry('')
    if (key === 'category') changeFilter(setCategory, '')
    if (key === 'subject') changeFilter(setSubject, '')
    if (key === 'university') changeFilter(setUniversityId, '')
  }

  return (
    <div className="min-h-screen bg-[#F0F7F4]">
      <header className="border-b border-gray-200 bg-white px-5 pb-4 pt-7 sm:px-8">
        <div className="mx-auto max-w-7xl">
          <h1 className="mb-1 text-2xl font-bold text-gray-900">Find the right course</h1>
          <p className="mb-5 text-xs font-bold uppercase tracking-widest text-gray-400">
            Explore published courses from active destinations
          </p>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-[minmax(250px,1.5fr)_repeat(4,minmax(135px,1fr))]">
            <label className="relative block min-w-0">
              <span className="sr-only">Search courses</span>
              <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
              <input
                value={search}
                onChange={(event) => updateSearch(event.target.value)}
                onKeyDown={(event) => { if (event.key === 'Enter') setPage(1) }}
                placeholder="Search course name or subject..."
                aria-label="Search courses by name or subject"
                className="w-full rounded-lg border border-gray-200 bg-white py-2.5 pl-9 pr-3 text-sm text-gray-800 outline-none transition-colors focus:border-green-700 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-1"
              />
            </label>

            <FilterSelect label="Filter by country" value={countryId} onChange={changeCountry}>
              <option value="">All Countries</option>
              {countries.map((country) => <option key={country.id} value={country.id}>{country.name}</option>)}
            </FilterSelect>
            <FilterSelect label="Filter by category" value={category} onChange={(value) => changeFilter(setCategory, value)} disabled={filterOptionsLoading}>
              <option value="">All Categories</option>
              {filterOptions.categories.map((item) => <option key={item} value={item}>{item}</option>)}
            </FilterSelect>
            <FilterSelect label="Filter by subject" value={subject} onChange={(value) => changeFilter(setSubject, value)} disabled={filterOptionsLoading}>
              <option value="">All Subjects</option>
              {filterOptions.subjects.map((item) => <option key={item} value={item}>{item}</option>)}
            </FilterSelect>
            <FilterSelect label="Filter by university" value={universityId} onChange={(value) => changeFilter(setUniversityId, value)} disabled={filterOptionsLoading}>
              <option value="">All Universities</option>
              {filterOptions.universities.map((university) => <option key={university.id} value={university.id}>{university.name}</option>)}
            </FilterSelect>
          </div>

          {filterOptionsError && (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900" role="alert">
              <span>{filterOptionsError} Filter choices may be incomplete.</span>
              <button type="button" onClick={() => setRetryOptions((count) => count + 1)} className="font-semibold underline">Retry filters</button>
            </div>
          )}

          {activeFilters.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 pt-3">
              {activeFilters.map((filter) => (
                <span key={filter.key} className="inline-flex items-center gap-1.5 rounded-full bg-[#EBF7F1] px-3 py-1.5 text-xs font-semibold text-[#0D5C3A]">
                  {filter.label}
                  <button type="button" onClick={() => removeFilter(filter.key)} aria-label={`Remove ${filter.label} filter`} className="hover:opacity-70">
                    <X size={12} strokeWidth={3} />
                  </button>
                </span>
              ))}
              <button type="button" onClick={clearFilters} className="text-xs text-gray-500 underline hover:text-gray-800">Clear all filters</button>
            </div>
          )}
        </div>
      </header>

      <main className="mx-auto grid max-w-7xl grid-cols-1 gap-6 px-5 py-6 sm:px-8 lg:grid-cols-[minmax(0,1fr)_16rem]">
        <section className="min-w-0" aria-label="Course results">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-gray-500" aria-live="polite">
              {loading ? 'Loading courses…' : <>Showing <span className="font-bold text-gray-900">{rangeStart}–{rangeEnd}</span> of <span className="font-bold text-gray-900">{pagination.total || 0}</span> courses</>}
            </p>
            <div className="flex items-center gap-3">
              <span className="text-xs font-bold uppercase tracking-wide text-gray-400">Sort this page:</span>
              <button type="button" onClick={() => setSortBy('tuition')} className="text-xs font-bold transition-colors" style={{ color: sortBy === 'tuition' ? '#0D5C3A' : '#9CA3AF', textDecoration: sortBy === 'tuition' ? 'underline' : 'none' }}>Tuition</button>
              <button type="button" onClick={() => setSortBy('english')} className="text-xs font-bold transition-colors" style={{ color: sortBy === 'english' ? '#0D5C3A' : '#9CA3AF', textDecoration: sortBy === 'english' ? 'underline' : 'none' }}>English requirement</button>
            </div>
          </div>

          {error ? (
            <div className="rounded-2xl border border-red-200 bg-white p-8 text-center" role="alert">
              <h2 className="font-semibold text-gray-900">Courses could not be loaded</h2>
              <p className="mt-2 text-sm text-gray-500">{error}</p>
              <button type="button" onClick={() => setRetryList((count) => count + 1)} className="mt-4 rounded-lg bg-[#0D5C3A] px-5 py-2.5 text-sm font-semibold text-white hover:opacity-90">Retry</button>
            </div>
          ) : loading ? (
            <div className="flex flex-col gap-4" aria-label="Loading course results" role="status">
              <CourseSkeleton /><CourseSkeleton /><CourseSkeleton />
            </div>
          ) : sortedCourses.length === 0 ? (
            <div className="rounded-2xl border border-gray-200 bg-white p-10 text-center sm:p-16">
              <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-[#EBF7F1] text-[#0D5C3A]"><Search size={21} /></div>
              <h2 className="font-semibold text-gray-900">No courses found</h2>
              <p className="mb-4 mt-1 text-sm text-gray-500">Try changing your search or filters.</p>
              <button type="button" onClick={clearFilters} className="rounded-lg bg-[#0D5C3A] px-5 py-2 text-sm font-semibold text-white hover:opacity-90">Clear filters</button>
            </div>
          ) : (
            <div className="flex flex-col gap-4">
              {sortedCourses.map((course) => <CourseCard key={course.id} course={course} />)}
            </div>
          )}

          {!error && !loading && pagination.total > 0 && (
            <nav className="mt-5 flex items-center justify-between rounded-xl border border-gray-200 bg-white px-4 py-3" aria-label="Course pages">
              <button type="button" onClick={() => setPage((current) => Math.max(1, current - 1))} disabled={page <= 1} className="rounded-lg border border-gray-200 px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40">Previous</button>
              <span className="text-sm text-gray-500">Page {page} of {totalPages}</span>
              <button type="button" onClick={() => setPage((current) => Math.min(totalPages, current + 1))} disabled={page >= totalPages} className="rounded-lg border border-gray-200 px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40">Next</button>
            </nav>
          )}
        </section>

        <aside className="flex flex-col gap-4">
          <section className="rounded-2xl border border-gray-200 bg-white p-5">
            <div className="mb-3 flex items-center gap-2">
              <TrendingUp size={16} className="text-[#0D5C3A]" />
              <h2 className="text-sm font-bold text-gray-900">Course information</h2>
            </div>
            <p className="text-sm leading-6 text-gray-600">Tuition, duration, entry requirements, English requirements, and intake are shown when they are provided in the course record.</p>
            <p className="mt-3 text-xs leading-5 text-gray-400">Only published courses in active countries are listed.</p>
          </section>

          <section className="rounded-2xl border border-gray-200 bg-white p-5">
            <h2 className="mb-3 text-sm font-bold text-gray-900">Quick Links</h2>
            {QUICK_LINKS.map(({ label, icon: Icon, to }) => (
              <Link key={label} to={to} className="group flex w-full items-center gap-3 rounded-lg border-b border-gray-50 px-1 py-2.5 last:border-0 hover:bg-gray-50">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#F0F7F4]"><Icon size={13} className="text-[#0D5C3A]" /></span>
                <span className="flex-1 text-sm text-gray-600 group-hover:text-gray-900">{label}</span>
                <ArrowRight size={13} className="text-gray-300 group-hover:text-gray-500" />
              </Link>
            ))}
          </section>

          <section className="rounded-2xl p-5 text-center" style={{ backgroundColor: '#0D5C3A' }}>
            <div className="mb-2 text-sm font-bold leading-snug text-white">Need help planning your studies?</div>
            <p className="mb-4 text-xs leading-relaxed text-[#A8DFC4]">Browse admin-approved agency listings for study planning support.</p>
            <Link to="/agencies" className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-white px-4 py-2.5 text-xs font-bold text-[#0D5C3A] hover:opacity-90">
              Explore agencies <BookOpen size={14} />
            </Link>
          </section>
        </aside>
      </main>
      <Footer />
    </div>
  )
}
