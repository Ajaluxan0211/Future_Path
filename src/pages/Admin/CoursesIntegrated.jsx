import { useEffect, useMemo, useState } from 'react'
import {
  AlertTriangle,
  BookOpen,
  CheckCircle,
  Eye,
  Pencil,
  Plus,
  Search,
  SlidersHorizontal,
  Upload,
  X,
} from 'lucide-react'
import API_URL from '../../config/api'
import useDialogFocus from '../../hooks/useDialogFocus'

const inputClass =
  'mt-1.5 w-full rounded-xl border border-slate-200 bg-[#EFF4FF] px-3 py-2.5 text-sm text-slate-800 outline-none transition focus:border-[#087653] focus:ring-2 focus:ring-emerald-100'
const pageSize = 12

function Field({ label, children }) {
  return (
    <label className="block min-w-0 text-sm font-medium text-slate-700">
      {label}
      {children}
    </label>
  )
}

function MetricCard({ label, value, note, icon: Icon, color }) {
  return (
    <div className="rounded-2xl border border-slate-100 bg-white p-4 shadow-sm sm:p-5">
      <div className="flex items-start justify-between gap-2">
        <div className={'rounded-xl p-2.5 ' + color}>
          <Icon size={20} />
        </div>
        <span className="rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-medium text-emerald-800">
          {note}
        </span>
      </div>
      <p className="mt-4 text-2xl font-bold text-[#075B3B]">{value}</p>
      <p className="mt-1 text-sm text-slate-500">{label}</p>
      <div className="mt-4 h-1.5 rounded-full bg-slate-100">
        <div className="h-1.5 w-3/4 rounded-full bg-[#087653]" />
      </div>
    </div>
  )
}

function safeMessage(status) {
  if (status === 401) return 'Your session has expired. Sign in again and retry.'
  if (status === 403) return 'Administrator access is required for this action.'
  if (status === 404) return 'This course could not be found. Refresh the list and retry.'
  if (status === 409) return 'A course with this title and country already exists.'
  if (status === 400) return 'Some course details are invalid. Review the fields and retry.'
  return 'The request could not be completed. Please try again.'
}

async function apiRequest(path, options = {}) {
  const response = await fetch(API_URL + path, {
    ...options,
    credentials: 'include',
    cache: 'no-store',
    headers: {
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...options.headers,
    },
  })
  const body = await response.json().catch(() => null)
  if (!response.ok) {
    const error = new Error(safeMessage(response.status))
    error.status = response.status
    throw error
  }
  return body
}

function slugify(value) {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'course'
}

function parseDuration(value) {
  if (!value.trim()) {
    return { durationMin: null, durationMax: null, durationUnit: null }
  }
  const match = value.match(
    /^\s*(\d+(?:\.\d+)?)\s*(?:-\s*(\d+(?:\.\d+)?))?\s*(days?|weeks?|months?|years?)\s*$/i,
  )
  if (!match) return null
  const unit = match[3].toLowerCase().replace(/s$/, '').toUpperCase()
  return {
    durationMin: Number(match[1]),
    durationMax: Number(match[2] || match[1]),
    durationUnit: unit,
  }
}

function formatDuration(course) {
  if (course.durationMin == null) return 'â€”'
  const min = Number(course.durationMin)
  const max = course.durationMax == null ? min : Number(course.durationMax)
  const quantity = min === max ? String(min) : min + 'â€“' + max
  const unit = (course.durationUnit || '').toLowerCase()
  return quantity + ' ' + unit + (min === 1 && max === 1 ? '' : 's')
}

function universityNames(course) {
  return (course.universities || [])
    .map((relation) => relation.university?.name)
    .filter(Boolean)
    .join(', ') || 'â€”'
}

function toForm(course = null) {
  if (!course) {
    return {
      id: null,
      slug: '',
      title: '',
      category: '',
      subject: '',
      countryId: '',
      universityIds: [],
      duration: '',
      englishRequirement: '',
      tuitionAmount: '',
      tuitionCurrency: 'USD',
      intake: '',
      status: 'DRAFT',
    }
  }
  return {
    id: course.id,
    slug: course.slug,
    title: course.title || '',
    category: course.category || '',
    subject: course.subject || '',
    countryId: course.countryId || '',
    universityIds: (course.universities || [])
      .map((relation) => relation.university?.id)
      .filter(Boolean),
    duration: formatDuration(course) === 'â€”' ? '' : formatDuration(course),
    englishRequirement: course.englishRequirement || '',
    tuitionAmount: course.tuitionAmount == null ? '' : String(course.tuitionAmount),
    tuitionCurrency: course.tuitionCurrency || 'USD',
    intake: course.intake || '',
    status: course.status || 'DRAFT',
  }
}

function queryString(values) {
  const params = new URLSearchParams()
  Object.entries(values).forEach(([key, value]) => {
    if (value !== '' && value !== null && value !== undefined) {
      params.set(key, String(value))
    }
  })
  return params.toString()
}

export default function CoursesIntegrated() {
  const [courses, setCourses] = useState([])
  const [countries, setCountries] = useState([])
  const [universityOptions, setUniversityOptions] = useState([])
  const [countriesLoading, setCountriesLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [countryFilter, setCountryFilter] = useState('')
  const [categoryFilter, setCategoryFilter] = useState('')
  const [subjectFilter, setSubjectFilter] = useState('')
  const [statusFilter, setStatusFilter] = useState('UNARCHIVED')
  const [page, setPage] = useState(1)
  const [pagination, setPagination] = useState({ total: 0, totalPages: 0 })
  const [metrics, setMetrics] = useState(null)
  const [selectedIds, setSelectedIds] = useState([])
  const [drawerMode, setDrawerMode] = useState('')
  const [editingCourse, setEditingCourse] = useState(null)
  const [loading, setLoading] = useState(true)
  const [listError, setListError] = useState('')
  const [countryError, setCountryError] = useState('')
  const [universityError, setUniversityError] = useState('')
  const [universityLoading, setUniversityLoading] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const [isOpening, setIsOpening] = useState(false)
  const [notice, setNotice] = useState(null)
  const [refreshKey, setRefreshKey] = useState(0)

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(search.trim()), 300)
    return () => window.clearTimeout(timer)
  }, [search])

  useEffect(() => {
    const controller = new AbortController()
    apiRequest('/api/countries/admin/all', { signal: controller.signal })
      .then((body) => {
        setCountries(Array.isArray(body?.countries) ? body.countries : [])
        setCountriesLoading(false)
      })
      .catch((error) => {
        if (error.name !== 'AbortError') {
          setCountryError(error.message)
          setCountriesLoading(false)
        }
      })
    return () => controller.abort()
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    const params = queryString({
      page,
      pageSize,
      q: debouncedSearch,
      countryId: countryFilter,
      category: categoryFilter.trim(),
      subject: subjectFilter.trim(),
      status: statusFilter,
    })
    apiRequest('/api/admin/courses?' + params, { signal: controller.signal })
      .then((body) => {
        setCourses(Array.isArray(body?.courses) ? body.courses : [])
        setPagination(body?.pagination || { total: 0, totalPages: 0 })
        setListError('')
        setLoading(false)
        setSelectedIds([])
      })
      .catch((error) => {
        if (error.name !== 'AbortError') {
          setListError(error.message)
          setLoading(false)
        }
      })
    return () => controller.abort()
  }, [
    page,
    debouncedSearch,
    countryFilter,
    categoryFilter,
    subjectFilter,
    statusFilter,
    refreshKey,
  ])

  useEffect(() => {
    const controller = new AbortController()
    Promise.all(
      ['ALL', 'DRAFT', 'PUBLISHED', 'ARCHIVED'].map((status) => {
        const params = queryString({ page: 1, pageSize: 1, status })
        return apiRequest('/api/admin/courses?' + params, { signal: controller.signal })
      }),
    )
      .then((responses) => {
        setMetrics({
          total: responses[0]?.pagination?.total ?? 0,
          draft: responses[1]?.pagination?.total ?? 0,
          published: responses[2]?.pagination?.total ?? 0,
          archived: responses[3]?.pagination?.total ?? 0,
        })
      })
      .catch(() => {
        if (!controller.signal.aborted) setMetrics(null)
      })
    return () => controller.abort()
  }, [refreshKey])

  useEffect(() => {
    if (!editingCourse?.countryId || !drawerMode) {
      return undefined
    }
    const controller = new AbortController()
    const loadUniversities = async () => {
      try {
        let currentPage = 1
        let totalPages = 1
        const all = []
        while (currentPage <= totalPages) {
          const params = queryString({
            countryId: editingCourse.countryId,
            page: currentPage,
            pageSize: 100,
            status: 'ALL',
          })
          const body = await apiRequest(
            '/api/admin/universities?' + params,
            { signal: controller.signal },
          )
          all.push(...(Array.isArray(body?.universities) ? body.universities : []))
          totalPages = body?.pagination?.totalPages || 1
          currentPage += 1
        }
        setUniversityOptions(all)
        setUniversityError('')
        setUniversityLoading(false)
      } catch (error) {
        if (error.name !== 'AbortError') {
          setUniversityError(error.message)
          setUniversityLoading(false)
        }
      }
    }
    loadUniversities()
    return () => controller.abort()
  }, [editingCourse?.countryId, drawerMode])

  const activeCountries = useMemo(
    () => countries.filter((country) => country.status === 'ACTIVE'),
    [countries],
  )

  function updateFilter(setter, value) {
    setter(value)
    setPage(1)
    setLoading(true)
  }

  function toggleSelected(id) {
    setSelectedIds((current) =>
      current.includes(id)
        ? current.filter((item) => item !== id)
        : [...current, id],
    )
  }

  function toggleAllVisible(checked) {
    setSelectedIds((current) => {
      const visibleIds = courses.map((course) => course.id)
      if (checked) return [...new Set([...current, ...visibleIds])]
      return current.filter((id) => !visibleIds.includes(id))
    })
  }

  function openAddCourse() {
    if (countriesLoading) return
    if (countryError) {
      setNotice({ type: 'error', text: countryError })
      return
    }
    setNotice(null)
    setUniversityError('')
    setUniversityLoading(true)
    setEditingCourse(toForm())
    setDrawerMode('create')
  }

  async function openCourse(course, mode) {
    setNotice(null)
    setIsOpening(true)
    try {
      const body = await apiRequest('/api/admin/courses/' + encodeURIComponent(course.id))
      setEditingCourse(toForm(body?.course))
      setDrawerMode(mode)
      setUniversityError('')
      setUniversityLoading(Boolean(body?.course?.countryId))
    } catch (error) {
      setNotice({ type: 'error', text: error.message })
    } finally {
      setIsOpening(false)
    }
  }

  function closeDrawer() {
    if (isSaving) return
    setDrawerMode('')
    setEditingCourse(null)
  }

  const drawerDialogRef = useDialogFocus(Boolean(drawerMode && editingCourse), closeDrawer)

  function updateEditing(field, value) {
    setEditingCourse((current) => ({ ...current, [field]: value }))
  }

  function toggleUniversity(id) {
    setEditingCourse((current) => ({
      ...current,
      universityIds: current.universityIds.includes(id)
        ? current.universityIds.filter((item) => item !== id)
        : [...current.universityIds, id],
    }))
  }

  async function saveCourse(event) {
    event.preventDefault()
    if (!editingCourse || isSaving) return
    if (
      !editingCourse.title.trim() ||
      !editingCourse.category.trim() ||
      !editingCourse.subject.trim() ||
      !editingCourse.countryId ||
      editingCourse.universityIds.length === 0
    ) {
      setNotice({
        type: 'error',
        text: 'Complete the required fields and select at least one university.',
      })
      return
    }
    if (
      editingCourse.tuitionAmount !== '' &&
      (!Number.isFinite(Number(editingCourse.tuitionAmount)) ||
        Number(editingCourse.tuitionAmount) < 0)
    ) {
      setNotice({ type: 'error', text: 'Enter a valid non-negative tuition amount.' })
      return
    }
    const duration = parseDuration(editingCourse.duration)
    if (duration === null) {
      setNotice({
        type: 'error',
        text: 'Enter duration as a value and unit, such as â€œ2 Yearsâ€ or â€œ3-4 Yearsâ€.',
      })
      return
    }
    const payload = {
      title: editingCourse.title.trim(),
      slug: editingCourse.slug || slugify(editingCourse.title),
      category: editingCourse.category.trim(),
      subject: editingCourse.subject.trim(),
      countryId: editingCourse.countryId,
      universityIds: editingCourse.universityIds,
      ...duration,
      englishRequirement: editingCourse.englishRequirement.trim() || null,
      tuitionAmount:
        editingCourse.tuitionAmount === '' ? null : Number(editingCourse.tuitionAmount),
      tuitionCurrency:
        editingCourse.tuitionAmount === '' ? null : editingCourse.tuitionCurrency,
      tuitionPeriod: editingCourse.tuitionAmount === '' ? null : 'YEAR',
      intake: editingCourse.intake.trim() || null,
    }
    if (drawerMode !== 'create') payload.status = editingCourse.status
    setIsSaving(true)
    setNotice(null)
    try {
      const isCreate = drawerMode === 'create'
      await apiRequest(
        isCreate
          ? '/api/admin/courses'
          : '/api/admin/courses/' + encodeURIComponent(editingCourse.id),
        {
          method: isCreate ? 'POST' : 'PATCH',
          body: JSON.stringify(payload),
        },
      )
      setDrawerMode('')
      setEditingCourse(null)
      setNotice({
        type: 'success',
        text: isCreate
          ? 'Course created as a draft.'
          : 'Course changes saved successfully.',
      })
      setLoading(true)
      setRefreshKey((current) => current + 1)
    } catch (error) {
      setNotice({ type: 'error', text: error.message })
    } finally {
      setIsSaving(false)
    }
  }

  async function archiveCourse(course) {
    const confirmed = window.confirm(
      'Archive â€œ' + course.title + 'â€? It will be removed from the active course list.',
    )
    if (!confirmed) return
    setNotice(null)
    try {
      await apiRequest('/api/admin/courses/' + encodeURIComponent(course.id), {
        method: 'DELETE',
      })
      setNotice({ type: 'success', text: 'Course archived successfully.' })
      setLoading(true)
      setRefreshKey((current) => current + 1)
    } catch (error) {
      setNotice({ type: 'error', text: error.message })
    }
  }

  async function exportCourses() {
    try {
      let currentPage = 1
      let totalPages = 1
      const allCourses = []
      while (currentPage <= totalPages) {
        const params = queryString({
          page: currentPage,
          pageSize: 100,
          q: debouncedSearch,
          countryId: countryFilter,
          category: categoryFilter.trim(),
          subject: subjectFilter.trim(),
          status: statusFilter,
        })
        const body = await apiRequest('/api/admin/courses?' + params)
        allCourses.push(...(Array.isArray(body?.courses) ? body.courses : []))
        totalPages = body?.pagination?.totalPages || 1
        currentPage += 1
      }
      const header = [
        'Course Title',
        'University',
        'Country',
        'Category',
        'Subject',
        'Duration',
        'Tuition',
        'Currency',
        'English Requirement',
        'Intake',
        'Status',
      ]
      const rows = allCourses.map((course) => [
        course.title,
        universityNames(course),
        course.country?.name || '',
        course.category,
        course.subject,
        formatDuration(course),
        course.tuitionAmount ?? '',
        course.tuitionCurrency ?? '',
        course.englishRequirement ?? '',
        course.intake ?? '',
        course.status,
      ])
      const csv = [header, ...rows]
        .map((row) =>
          row
            .map((value) => '"' + String(value ?? '').replaceAll('"', '""') + '"')
            .join(','),
        )
        .join('\n')
      const url = URL.createObjectURL(
        new Blob([csv], { type: 'text/csv;charset=utf-8;' }),
      )
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = 'agency-courses.csv'
      anchor.click()
      URL.revokeObjectURL(url)
    } catch (error) {
      setNotice({ type: 'error', text: error.message })
    }
  }

  const pageCount = Math.max(1, pagination.totalPages || 0)
  const rangeStart = pagination.total === 0 ? 0 : (page - 1) * pageSize + 1
  const rangeEnd = Math.min(page * pageSize, pagination.total || 0)
  const isReadOnly = drawerMode === 'view'
  const isArchived = editingCourse?.status === 'ARCHIVED'

  return (
    <div className="min-h-full bg-[#F0F7F4] text-slate-900">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="mb-1 flex items-center gap-2 text-xs text-slate-500">
            <span>Agency</span><span>/</span><span>Admin</span><span>/</span>
            <span className="font-semibold text-[#075B3B]">Overview</span>
          </div>
          <div className="flex items-center gap-3">
            <div className="rounded-xl bg-emerald-100 p-2 text-[#087653]">
              <BookOpen size={21} />
            </div>
            <div>
              <h1 className="text-2xl font-bold">Course Management</h1>
              <p className="mt-1 text-sm text-slate-500">
                Manage courses, degrees, and university information.
              </p>
            </div>
          </div>
        </div>
        <div className="flex gap-2">
          <button
            onClick={exportCourses}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold hover:bg-slate-50"
          >
            <Upload size={16} />Export CSV
          </button>
          <button
            onClick={openAddCourse}
            disabled={countriesLoading || Boolean(countryError)}
            className="inline-flex items-center gap-2 rounded-xl bg-[#075B3B] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#06492F] disabled:opacity-50"
          >
            <Plus size={17} />Add Course
          </button>
        </div>
      </div>

      {notice && (
        <div
          role="status"
          className={
            'mb-4 flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm ' +
            (notice.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-red-200 bg-red-50 text-red-800')
          }
        >
          <span>{notice.text}</span>
          <button onClick={() => setNotice(null)} aria-label="Dismiss message">
            <X size={16} />
          </button>
        </div>
      )}

      <div className="mb-5 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard
          label="Total Courses"
          value={metrics ? metrics.total.toLocaleString() : 'â€”'}
          note="All statuses"
          icon={BookOpen}
          color="bg-emerald-100 text-emerald-800"
        />
        <MetricCard
          label="Draft Courses"
          value={metrics ? metrics.draft.toLocaleString() : 'â€”'}
          note="Needs review"
          icon={AlertTriangle}
          color="bg-red-100 text-red-700"
        />
        <MetricCard
          label="Published Courses"
          value={metrics ? metrics.published.toLocaleString() : 'â€”'}
          note="Public catalog"
          icon={CheckCircle}
          color="bg-blue-100 text-blue-800"
        />
        <MetricCard
          label="Archived Courses"
          value={metrics ? metrics.archived.toLocaleString() : 'â€”'}
          note="Not active"
          icon={SlidersHorizontal}
          color="bg-violet-100 text-violet-800"
        />
      </div>

      <section className="overflow-hidden rounded-2xl border border-slate-100 bg-white shadow-sm">
        <div className="grid grid-cols-1 gap-3 border-b border-slate-100 p-4 md:grid-cols-2 xl:grid-cols-5">
          <label className="relative xl:col-span-2">
            <Search
              size={17}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
            />
            <input
              value={search}
              onChange={(event) => {
                setSearch(event.target.value)
                setLoading(true)
                setPage(1)
              }}
              placeholder="Search title, subject, category or university..."
              className="w-full rounded-xl border border-slate-200 bg-[#EFF4FF] py-2.5 pl-9 pr-3 text-sm outline-none focus:border-[#087653] focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-1"
            />
          </label>
          <select
            value={countryFilter}
            onChange={(event) => updateFilter(setCountryFilter, event.target.value)}
            className="rounded-xl border border-slate-200 bg-[#EFF4FF] px-3 py-2.5 text-sm outline-none"
            aria-label="Filter by country"
          >
            <option value="">All Countries</option>
            {countries.map((country) => (
              <option key={country.id} value={country.id}>
                {country.name}
              </option>
            ))}
          </select>
          <label>
            <input
              value={categoryFilter}
              onChange={(event) => updateFilter(setCategoryFilter, event.target.value)}
              placeholder="Filter by category"
              className="w-full rounded-xl border border-slate-200 bg-[#EFF4FF] px-3 py-2.5 text-sm outline-none"
              aria-label="Filter by category"
            />
          </label>
          <label>
            <input
              value={subjectFilter}
              onChange={(event) => updateFilter(setSubjectFilter, event.target.value)}
              placeholder="Filter by subject"
              className="w-full rounded-xl border border-slate-200 bg-[#EFF4FF] px-3 py-2.5 text-sm outline-none"
              aria-label="Filter by subject"
            />
          </label>
          <select
            value={statusFilter}
            onChange={(event) => updateFilter(setStatusFilter, event.target.value)}
            className="rounded-xl border border-slate-200 bg-[#EFF4FF] px-3 py-2.5 text-sm outline-none"
            aria-label="Filter by status"
          >
            <option value="UNARCHIVED">Unarchived Courses</option>
            <option value="DRAFT">Draft</option>
            <option value="PUBLISHED">Published</option>
            <option value="ARCHIVED">Archived</option>
            <option value="ALL">All Statuses</option>
          </select>
        </div>

        {(listError || countryError) && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-red-100 bg-red-50 px-4 py-3 text-sm text-red-800">
            <span>{listError || countryError}</span>
            {listError && (
              <button
                onClick={() => {
                  setLoading(true)
                  setRefreshKey((current) => current + 1)
                }}
                className="font-semibold underline"
              >
                Retry
              </button>
            )}
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full min-w-[850px] text-left text-sm">
            <thead className="bg-[#EDF2FF] text-xs uppercase tracking-wide text-slate-700">
              <tr>
                <th className="px-4 py-4">
                  <input
                    type="checkbox"
                    checked={courses.length > 0 && courses.every((course) => selectedIds.includes(course.id))}
                    onChange={(event) => toggleAllVisible(event.target.checked)}
                    aria-label="Select visible courses"
                  />
                </th>
                <th className="px-4 py-4">Course Title</th>
                <th className="px-4 py-4">University</th>
                <th className="px-4 py-4">Country</th>
                <th className="px-4 py-4">Category</th>
                <th className="px-4 py-4">Tuition / Year</th>
                <th className="px-4 py-4">IELTS</th>
                <th className="px-4 py-4">Status</th>
                <th className="px-4 py-4">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr><td colSpan={9} className="px-4 py-12 text-center text-slate-500">Loading coursesâ€¦</td></tr>
              ) : courses.length === 0 ? (
                <tr><td colSpan={9} className="px-4 py-12 text-center text-slate-500">No courses match your filters.</td></tr>
              ) : courses.map((course) => (
                <tr key={course.id} className="transition hover:bg-slate-50">
                  <td className="px-4 py-4">
                    <input
                      type="checkbox"
                      checked={selectedIds.includes(course.id)}
                      onChange={() => toggleSelected(course.id)}
                      aria-label={'Select ' + course.title}
                    />
                  </td>
                  <td className="px-4 py-4">
                    <p className="font-semibold text-slate-900">{course.title}</p>
                    <p className="mt-1 text-xs text-slate-500">{formatDuration(course)}</p>
                  </td>
                  <td className="max-w-[220px] px-4 py-4 text-slate-700">{universityNames(course)}</td>
                  <td className="px-4 py-4">
                    {course.country?.flag && <span className="mr-1.5">{course.country.flag}</span>}
                    {course.country?.name || 'â€”'}
                  </td>
                  <td className="px-4 py-4">
                    <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs">{course.category}</span>
                    <span className="mt-1 block text-xs text-slate-500">{course.subject}</span>
                  </td>
                  <td className="whitespace-nowrap px-4 py-4 font-medium text-[#075B3B]">
                    {course.tuitionAmount == null
                      ? 'â€”'
                      : (course.tuitionCurrency || '') + ' ' + Number(course.tuitionAmount).toLocaleString()}
                  </td>
                  <td className="px-4 py-4">{course.englishRequirement || 'â€”'}</td>
                  <td className="px-4 py-4">
                    <span
                      className={
                        'inline-flex rounded-full px-2.5 py-1 text-xs font-medium ' +
                        (course.status === 'PUBLISHED'
                          ? 'bg-emerald-100 text-emerald-800'
                          : course.status === 'ARCHIVED'
                            ? 'bg-slate-200 text-slate-700'
                            : 'bg-amber-100 text-amber-800')
                      }
                    >
                      {course.status}
                    </span>
                  </td>
                  <td className="px-4 py-4">
                    <div className="flex items-center gap-2">
                      <button
                        disabled={isOpening}
                        onClick={() => openCourse(course, 'edit')}
                        className="rounded-lg p-2 text-slate-600 hover:bg-emerald-50 hover:text-[#087653] disabled:opacity-40"
                        title="Edit course"
                        aria-label={'Edit ' + course.title}
                      >
                        <Pencil size={16} />
                      </button>
                      <button
                        disabled={isOpening}
                        onClick={() => openCourse(course, 'view')}
                        className="rounded-lg p-2 text-slate-600 hover:bg-blue-50 disabled:opacity-40"
                        title="View course details"
                        aria-label={'View ' + course.title}
                      >
                        <Eye size={16} />
                      </button>
                      {course.status !== 'ARCHIVED' && (
                        <button
                          onClick={() => archiveCourse(course)}
                          className="rounded-lg px-2 py-1 text-xs font-semibold text-red-700 hover:bg-red-50"
                          title="Archive course"
                        >
                          Archive
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 px-4 py-4">
          <div className="text-sm text-slate-500">
            Showing <span className="font-semibold text-slate-800">{rangeStart}â€“{rangeEnd}</span>
            {' '}of {pagination.total || 0} courses
            {selectedIds.length > 0 && (
              <span className="ml-2 text-[#087653]">Â· {selectedIds.length} selected</span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              disabled={page === 1 || loading}
              onClick={() => { setPage((current) => current - 1); setLoading(true) }}
              className="rounded-lg border border-slate-200 px-3 py-2 text-sm disabled:opacity-40"
            >
              Previous
            </button>
            <span className="rounded-lg bg-[#075B3B] px-3 py-2 text-sm font-semibold text-white">{page} / {pageCount}</span>
            <button
              disabled={page >= pageCount || loading}
              onClick={() => { setPage((current) => current + 1); setLoading(true) }}
              className="rounded-lg border border-slate-200 px-3 py-2 text-sm disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      </section>

      {drawerMode && editingCourse && (
        <div className="fixed inset-0 z-[100] flex justify-end">
          <button
            type="button"
            aria-label="Close course panel"
            aria-hidden="true"
            tabIndex={-1}
            onClick={closeDrawer}
            className="absolute inset-0 bg-slate-950/30"
          />
          <aside ref={drawerDialogRef} role="dialog" aria-modal="true" aria-labelledby="course-editor-title" tabIndex={-1} className="relative z-10 flex h-full w-full max-w-xl flex-col bg-white shadow-2xl">
            <div className="flex items-start justify-between border-b border-slate-100 px-5 py-5 sm:px-6">
              <div>
                <h2 id="course-editor-title" className="text-xl font-bold text-slate-900">
                  {drawerMode === 'create' ? 'Add Course' : drawerMode === 'view' ? 'Course Details' : 'Edit Course'}
                </h2>
                <p className="mt-1 text-sm text-slate-500">
                  {drawerMode === 'create' ? 'New courses are saved as drafts.' : 'Update course and university information.'}
                </p>
              </div>
              <button
                type="button"
                onClick={closeDrawer}
                className="flex min-h-11 min-w-11 items-center justify-center rounded-lg p-2 text-slate-500 hover:bg-slate-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-800"
                aria-label="Close"
              >
                <X size={20} />
              </button>
            </div>
            <form onSubmit={saveCourse} className="flex min-h-0 flex-1 flex-col">
              <div className="flex-1 space-y-4 overflow-y-auto p-5 sm:p-6">
                {isArchived && (
                  <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
                    This course is archived. Archived courses cannot be edited here.
                  </div>
                )}
                <Field label="Course Title *">
                  <input
                    required
                    disabled={isReadOnly || isArchived}
                    value={editingCourse.title}
                    onChange={(event) => updateEditing('title', event.target.value)}
                    className={inputClass}
                  />
                </Field>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Country *">
                    <select
                      required
                      disabled={isReadOnly || isArchived}
                      value={editingCourse.countryId}
                      onChange={(event) => {
                        updateEditing('countryId', event.target.value)
                        updateEditing('universityIds', [])
                        setUniversityOptions([])
                        setUniversityError('')
                        setUniversityLoading(true)
                      }}
                      className={inputClass}
                    >
                      <option value="">Select active country</option>
                      {activeCountries.map((country) => (
                        <option key={country.id} value={country.id}>{country.name}</option>
                      ))}
                    </select>
                    {countriesLoading && (
                      <span className="mt-1 block text-xs text-slate-500">
                        Loading active countriesâ€¦
                      </span>
                    )}
                    {!countriesLoading && activeCountries.length === 0 && (
                      <span className="mt-1 block text-xs text-red-700">
                        No active countries are available.
                      </span>
                    )}
                  </Field>
                  <Field label="Category *">
                    <input
                      required
                      disabled={isReadOnly || isArchived}
                      value={editingCourse.category}
                      onChange={(event) => updateEditing('category', event.target.value)}
                      className={inputClass}
                    />
                  </Field>
                </div>
                <Field label="Subject *">
                  <input
                    required
                    disabled={isReadOnly || isArchived}
                    value={editingCourse.subject}
                    onChange={(event) => updateEditing('subject', event.target.value)}
                    className={inputClass}
                  />
                </Field>
                <Field label="Universities *">
                  <div className="mt-1.5 max-h-48 space-y-2 overflow-y-auto rounded-xl border border-slate-200 bg-[#EFF4FF] p-3">
                    {!editingCourse.countryId ? (
                      <p className="text-sm text-slate-500">Select a country to load its universities.</p>
                    ) : universityLoading ? (
                      <p className="text-sm text-slate-500">Loading universitiesâ€¦</p>
                    ) : universityError ? (
                      <p className="text-sm text-red-700">{universityError}</p>
                    ) : universityOptions.length === 0 ? (
                      <p className="text-sm text-slate-500">No universities are available for this country.</p>
                    ) : universityOptions.map((university) => (
                      <label key={university.id} className="flex items-center gap-2 text-sm text-slate-700">
                        <input
                          type="checkbox"
                          disabled={isReadOnly || isArchived}
                          checked={editingCourse.universityIds.includes(university.id)}
                          onChange={() => toggleUniversity(university.id)}
                          className="accent-[#087653]"
                        />
                        <span>{university.name}</span>
                        <span className="ml-auto text-xs text-slate-500">{university.status}</span>
                      </label>
                    ))}
                  </div>
                </Field>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Duration">
                    <input
                      disabled={isReadOnly || isArchived}
                      value={editingCourse.duration}
                      onChange={(event) => updateEditing('duration', event.target.value)}
                      placeholder="2 Years or 3-4 Years"
                      className={inputClass}
                    />
                  </Field>
                  <Field label="IELTS Requirement">
                    <input
                      disabled={isReadOnly || isArchived}
                      value={editingCourse.englishRequirement}
                      onChange={(event) => updateEditing('englishRequirement', event.target.value)}
                      className={inputClass}
                    />
                  </Field>
                </div>
                <div className="grid grid-cols-[1fr_110px] gap-3">
                  <Field label="Tuition per Year">
                    <input
                      disabled={isReadOnly || isArchived}
                      type="number"
                      min="0"
                      step="0.01"
                      value={editingCourse.tuitionAmount}
                      onChange={(event) => updateEditing('tuitionAmount', event.target.value)}
                      className={inputClass}
                    />
                  </Field>
                  <Field label="Currency">
                    <select
                      disabled={isReadOnly || isArchived || editingCourse.tuitionAmount === ''}
                      value={editingCourse.tuitionCurrency}
                      onChange={(event) => updateEditing('tuitionCurrency', event.target.value)}
                      className={inputClass}
                    >
                      {['AUD', 'CAD', 'GBP', 'EUR', 'USD', 'NZD', 'SGD'].map((currency) => (
                        <option key={currency}>{currency}</option>
                      ))}
                    </select>
                  </Field>
                </div>
                <Field label="Available Intake">
                  <input
                    disabled={isReadOnly || isArchived}
                    value={editingCourse.intake}
                    onChange={(event) => updateEditing('intake', event.target.value)}
                    className={inputClass}
                  />
                </Field>
                {drawerMode !== 'create' && (
                  <Field label="Status">
                    <select
                      disabled={isReadOnly || isArchived}
                      value={editingCourse.status}
                      onChange={(event) => updateEditing('status', event.target.value)}
                      className={inputClass}
                    >
                      <option value="DRAFT">DRAFT</option>
                      <option value="PUBLISHED">PUBLISHED</option>
                    </select>
                  </Field>
                )}
                <div className="rounded-xl border border-slate-200 bg-[#EFF4FF] p-4">
                  <span className="block text-sm font-semibold text-slate-800">Featured Course</span>
                  <span className="mt-1 block text-xs text-slate-500">
                    Featured course status is not supported by the current backend API.
                  </span>
                  <input type="checkbox" disabled className="mt-3 h-4 w-4 accent-[#087653]" aria-label="Featured course unavailable" />
                </div>
              </div>
              <div className="flex justify-end gap-3 border-t border-slate-100 bg-white p-4 sm:px-6">
                <button
                  type="button"
                  onClick={closeDrawer}
                  disabled={isSaving}
                  className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  {isReadOnly ? 'Close' : 'Discard'}
                </button>
                {!isReadOnly && !isArchived && (
                  <button
                    type="submit"
                    disabled={isSaving || universityLoading}
                    className="inline-flex items-center gap-2 rounded-xl bg-[#075B3B] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#06492F] disabled:opacity-50"
                  >
                    <CheckCircle size={16} />
                    {isSaving ? 'Savingâ€¦' : drawerMode === 'create' ? 'Create Draft' : 'Save Changes'}
                  </button>
                )}
              </div>
            </form>
          </aside>
        </div>
      )}
    </div>
  )
}
