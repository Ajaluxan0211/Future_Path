import { useEffect, useMemo, useState } from 'react'
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Globe,
  GraduationCap,
  Plus,
  RotateCcw,
  Search,
  Star,
  Trophy,
  Upload,
  X,
} from 'lucide-react'
import API_URL from '../../config/api'
import useDialogFocus from '../../hooks/useDialogFocus'

const pageSize = 12
const inputClass =
  'mt-2 w-full rounded-xl border border-slate-200 bg-[#EEF3FF] px-4 py-3 text-sm outline-none focus:border-emerald-500 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-1'

function safeMessage(status) {
  if (status === 401) return 'Your session has expired. Sign in again and retry.'
  if (status === 403) return 'Administrator access is required for this action.'
  if (status === 404) return 'This university could not be found. Refresh the list and retry.'
  if (status === 409) return 'A university with this name and country already exists.'
  if (status === 400) return 'Some university details are invalid. Review the fields and retry.'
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

function queryString(values) {
  const params = new URLSearchParams()
  Object.entries(values).forEach(([key, value]) => {
    if (value !== '' && value !== null && value !== undefined) {
      params.set(key, String(value))
    }
  })
  return params.toString()
}

function slugify(value) {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'university'
}

function StatCard({ icon: Icon, value, label, note, tone = 'green' }) {
  const tones = {
    green: 'bg-emerald-100 text-emerald-800',
    red: 'bg-red-50 text-red-800',
    blue: 'bg-blue-100 text-blue-800',
    mint: 'bg-green-100 text-green-800',
  }
  return (
    <div className="min-w-0 rounded-xl border border-slate-100 bg-white p-4 shadow-sm sm:p-5">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-2xl font-bold tracking-tight text-emerald-950 sm:text-3xl">{value}</p>
          <p className="mt-1 text-sm font-medium text-slate-800">{label}</p>
        </div>
        <div className={'rounded-xl p-2.5 ' + tones[tone]}>
          <Icon size={19} />
        </div>
      </div>
      <p className="mt-3 text-xs text-emerald-800">{note}</p>
    </div>
  )
}

function toForm(university = null) {
  if (!university) {
    return {
      id: null,
      slug: '',
      name: '',
      countryId: '',
      ranking: '',
      rankingSource: '',
      rankingYear: '',
      fieldsText: '',
      tuitionMin: '',
      tuitionMax: '',
      tuitionCurrency: '',
      ieltsOverallMin: '',
      englishRequirement: '',
      website: '',
      description: '',
      status: 'DRAFT',
    }
  }
  return {
    id: university.id,
    slug: university.slug || '',
    name: university.name || '',
    countryId: university.countryId || '',
    ranking: university.ranking == null ? '' : String(university.ranking),
    rankingSource: university.rankingSource || '',
    rankingYear: university.rankingYear == null ? '' : String(university.rankingYear),
    fieldsText: (university.fieldsOfStudy || []).join(', '),
    tuitionMin: university.tuitionMin == null ? '' : String(university.tuitionMin),
    tuitionMax: university.tuitionMax == null ? '' : String(university.tuitionMax),
    tuitionCurrency: university.tuitionCurrency || '',
    ieltsOverallMin: university.ieltsOverallMin == null ? '' : String(university.ieltsOverallMin),
    englishRequirement: university.englishRequirement || '',
    website: university.website || '',
    description: university.description || '',
    status: university.status || 'DRAFT',
  }
}

function formatTuition(university) {
  if (university.tuitionMin == null && university.tuitionMax == null) return 'â€”'
  const minimum = university.tuitionMin == null ? 'â€”' : Number(university.tuitionMin).toLocaleString()
  const maximum = university.tuitionMax == null ? 'â€”' : Number(university.tuitionMax).toLocaleString()
  const range = minimum === maximum ? minimum : minimum + 'â€“' + maximum
  return (university.tuitionCurrency ? university.tuitionCurrency + ' ' : '') + range
}

export default function UniversitiesIntegrated() {
  const [universities, setUniversities] = useState([])
  const [countries, setCountries] = useState([])
  const [search, setSearch] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [countryFilter, setCountryFilter] = useState('')
  const [fieldFilter, setFieldFilter] = useState('')
  const [rankingFilter, setRankingFilter] = useState('')
  const [statusFilter, setStatusFilter] = useState('UNARCHIVED')
  const [sortBy, setSortBy] = useState('ranking')
  const [page, setPage] = useState(1)
  const [pagination, setPagination] = useState({ total: 0, totalPages: 0 })
  const [metrics, setMetrics] = useState(null)
  const [selected, setSelected] = useState([])
  const [editing, setEditing] = useState(null)
  const [showEditor, setShowEditor] = useState(false)
  const [loading, setLoading] = useState(true)
  const [countriesLoading, setCountriesLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [bulkSaving, setBulkSaving] = useState(false)
  const [opening, setOpening] = useState(false)
  const [error, setError] = useState('')
  const [countryError, setCountryError] = useState('')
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
      .catch((requestError) => {
        if (requestError.name !== 'AbortError') {
          setCountryError(requestError.message)
          setCountriesLoading(false)
        }
      })
    return () => controller.abort()
  }, [])

  const rankingRange = useMemo(() => {
    if (rankingFilter === 'TOP50') return { minRanking: 1, maxRanking: 50 }
    if (rankingFilter === 'TOP100') return { minRanking: 1, maxRanking: 100 }
    if (rankingFilter === 'TOP200') return { minRanking: 1, maxRanking: 200 }
    return {}
  }, [rankingFilter])

  useEffect(() => {
    const controller = new AbortController()
    const params = queryString({
      page,
      pageSize,
      q: debouncedSearch,
      countryId: countryFilter,
      field: fieldFilter.trim(),
      ...rankingRange,
      status: statusFilter,
      sortBy,
    })
    apiRequest('/api/admin/universities?' + params, { signal: controller.signal })
      .then((body) => {
        setUniversities(Array.isArray(body?.universities) ? body.universities : [])
        setPagination(body?.pagination || { total: 0, totalPages: 0 })
        setError('')
        setLoading(false)
        setSelected([])
      })
      .catch((requestError) => {
        if (requestError.name !== 'AbortError') {
          setError(requestError.message)
          setLoading(false)
        }
      })
    return () => controller.abort()
  }, [page, debouncedSearch, countryFilter, fieldFilter, rankingRange, statusFilter, sortBy, refreshKey])

  useEffect(() => {
    const controller = new AbortController()
    const queries = [
      { status: 'ALL' },
      { status: 'DRAFT' },
      { status: 'PUBLISHED' },
      { status: 'ALL', minRanking: 1, maxRanking: 100 },
    ]
    Promise.all(queries.map((query) => {
      const params = queryString({ page: 1, pageSize: 1, ...query })
      return apiRequest('/api/admin/universities?' + params, { signal: controller.signal })
    }))
      .then((responses) => {
        setMetrics({
          total: responses[0]?.pagination?.total ?? 0,
          drafts: responses[1]?.pagination?.total ?? 0,
          published: responses[2]?.pagination?.total ?? 0,
          top100: responses[3]?.pagination?.total ?? 0,
        })
      })
      .catch(() => {
        if (!controller.signal.aborted) setMetrics(null)
      })
    return () => controller.abort()
  }, [refreshKey])

  const activeCountries = useMemo(
    () => countries.filter((item) => item.status === 'ACTIVE'),
    [countries],
  )

  function changeFilter(setter, value) {
    setter(value)
    setPage(1)
    setLoading(true)
  }

  function resetFilters() {
    setSearch('')
    setCountryFilter('')
    setFieldFilter('')
    setRankingFilter('')
    setStatusFilter('UNARCHIVED')
    setSortBy('ranking')
    setPage(1)
    setLoading(true)
  }

  function toggleSelected(id) {
    setSelected((current) =>
      current.includes(id) ? current.filter((item) => item !== id) : [...current, id],
    )
  }

  function toggleAll() {
    setSelected((current) => {
      const visibleIds = universities.map((item) => item.id)
      return visibleIds.length > 0 && visibleIds.every((id) => current.includes(id))
        ? current.filter((id) => !visibleIds.includes(id))
        : [...new Set([...current, ...visibleIds])]
    })
  }

  function closeEditor() {
    if (saving) return
    setShowEditor(false)
    setEditing(null)
  }

  const editorDialogRef = useDialogFocus(Boolean(showEditor && editing), closeEditor)

  function openAdd() {
    if (countriesLoading || countryError) return
    setNotice(null)
    setEditing(toForm())
    setShowEditor(true)
  }

  async function openEdit(university) {
    setOpening(true)
    setNotice(null)
    try {
      const body = await apiRequest('/api/admin/universities/' + encodeURIComponent(university.id))
      setEditing(toForm(body?.university))
      setShowEditor(true)
    } catch (requestError) {
      setNotice({ type: 'error', text: requestError.message })
    } finally {
      setOpening(false)
    }
  }

  function updateField(field, value) {
    setEditing((current) => ({ ...current, [field]: value }))
  }

  function buildPayload() {
    const name = editing.name.trim()
    if (!name || !editing.countryId) {
      return { error: 'University name and an active country are required.' }
    }
    const numericFields = [
      ['ranking', 1, 1000000, true],
      ['rankingYear', 1, 2200, true],
      ['tuitionMin', 0, Number.MAX_SAFE_INTEGER, false],
      ['tuitionMax', 0, Number.MAX_SAFE_INTEGER, false],
      ['ieltsOverallMin', 0, 9, false],
    ]
    const numbers = {}
    for (const [field, min, max, integer] of numericFields) {
      const value = editing[field]
      if (value === '') {
        numbers[field] = null
        continue
      }
      const number = Number(value)
      if (!Number.isFinite(number) || number < min || number > max || (integer && !Number.isInteger(number))) {
        return { error: 'Review the ranking, tuition, and IELTS numeric fields.' }
      }
      numbers[field] = number
    }
    if (
      numbers.tuitionMin != null &&
      numbers.tuitionMax != null &&
      numbers.tuitionMin > numbers.tuitionMax
    ) {
      return { error: 'Tuition minimum cannot exceed tuition maximum.' }
    }
    const hasTuition = numbers.tuitionMin != null || numbers.tuitionMax != null
    if (hasTuition && !editing.tuitionCurrency) {
      return { error: 'Select a currency when entering tuition values.' }
    }
    if (hasTuition && !/^[A-Za-z]{3}$/.test(editing.tuitionCurrency)) {
      return { error: 'Enter a three-letter tuition currency code.' }
    }
    const fieldsOfStudy = [...new Set(
      editing.fieldsText.split(',').map((item) => item.trim()).filter(Boolean),
    )]
    if (fieldsOfStudy.length > 100 || fieldsOfStudy.some((item) => item.length > 100)) {
      return { error: 'Fields of study must be 100 characters each or fewer.' }
    }
    const payload = {
      name,
      slug: editing.slug || slugify(name),
      countryId: editing.countryId,
      ranking: numbers.ranking,
      rankingSource: editing.rankingSource.trim() || null,
      rankingYear: numbers.rankingYear,
      fieldsOfStudy,
      tuitionMin: numbers.tuitionMin,
      tuitionMax: numbers.tuitionMax,
      tuitionCurrency: hasTuition ? editing.tuitionCurrency.toUpperCase() : null,
      ieltsOverallMin: numbers.ieltsOverallMin,
      englishRequirement: editing.englishRequirement.trim() || null,
      website: editing.website.trim() || null,
      description: editing.description.trim() || null,
    }
    if (editing.id) payload.status = editing.status
    return { payload }
  }

  async function saveUniversity(event) {
    event.preventDefault()
    if (!editing || saving) return
    const { payload, error: validationError } = buildPayload()
    if (validationError) {
      setNotice({ type: 'error', text: validationError })
      return
    }
    setSaving(true)
    setNotice(null)
    try {
      const isCreate = !editing.id
      await apiRequest(
        isCreate
          ? '/api/admin/universities'
          : '/api/admin/universities/' + encodeURIComponent(editing.id),
        {
          method: isCreate ? 'POST' : 'PATCH',
          body: JSON.stringify(payload),
        },
      )
      setShowEditor(false)
      setEditing(null)
      setNotice({
        type: 'success',
        text: isCreate ? 'University created as a draft.' : 'University changes saved successfully.',
      })
      setLoading(true)
      setRefreshKey((current) => current + 1)
    } catch (requestError) {
      setNotice({ type: 'error', text: requestError.message })
    } finally {
      setSaving(false)
    }
  }

  async function archiveUniversity(university) {
    const confirmed = window.confirm(
      'Archive â€œ' + university.name + 'â€? It will be hidden from public university listings.',
    )
    if (!confirmed) return
    setNotice(null)
    try {
      await apiRequest('/api/admin/universities/' + encodeURIComponent(university.id), {
        method: 'DELETE',
      })
      setNotice({ type: 'success', text: 'University archived successfully.' })
      setLoading(true)
      setRefreshKey((current) => current + 1)
    } catch (requestError) {
      setNotice({ type: 'error', text: requestError.message })
    }
  }

  async function moveSelectedToDraft() {
    if (bulkSaving || selected.length === 0) return
    setBulkSaving(true)
    setNotice(null)
    const results = await Promise.allSettled(
      selected.map((id) =>
        apiRequest('/api/admin/universities/' + encodeURIComponent(id), {
          method: 'PATCH',
          body: JSON.stringify({ status: 'DRAFT' }),
        }),
      ),
    )
    const succeeded = results.filter((result) => result.status === 'fulfilled').length
    const failed = results.length - succeeded
    setNotice({
      type: failed ? 'error' : 'success',
      text: failed
        ? succeeded + ' record(s) moved to draft; ' + failed + ' could not be updated.'
        : succeeded + ' selected university/universities moved to draft.',
    })
    setBulkSaving(false)
    setLoading(true)
    setRefreshKey((current) => current + 1)
  }

  async function exportCsv() {
    try {
      let currentPage = 1
      let totalPages = 1
      const rows = []
      while (currentPage <= totalPages) {
        const params = queryString({
          page: currentPage,
          pageSize: 100,
          q: debouncedSearch,
          countryId: countryFilter,
          field: fieldFilter.trim(),
          ...rankingRange,
          status: statusFilter,
          sortBy,
        })
        const body = await apiRequest('/api/admin/universities?' + params)
        rows.push(...(Array.isArray(body?.universities) ? body.universities : []))
        totalPages = body?.pagination?.totalPages || 1
        currentPage += 1
      }
      const csvRows = [
        ['University', 'Country', 'Ranking', 'Ranking Source', 'Ranking Year', 'Fields of Study', 'Tuition Min', 'Tuition Max', 'Currency', 'IELTS Minimum', 'English Requirement', 'Website', 'Status'],
        ...rows.map((item) => [
          item.name,
          item.country?.name || '',
          item.ranking ?? '',
          item.rankingSource || '',
          item.rankingYear ?? '',
          (item.fieldsOfStudy || []).join('; '),
          item.tuitionMin ?? '',
          item.tuitionMax ?? '',
          item.tuitionCurrency || '',
          item.ieltsOverallMin ?? '',
          item.englishRequirement || '',
          item.website || '',
          item.status,
        ]),
      ]
      const csv = csvRows
        .map((row) =>
          row.map((value) => '"' + String(value ?? '').replaceAll('"', '""') + '"').join(','),
        )
        .join('\n')
      const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }))
      const link = document.createElement('a')
      link.href = url
      link.download = 'universities.csv'
      link.click()
      URL.revokeObjectURL(url)
    } catch (requestError) {
      setNotice({ type: 'error', text: requestError.message })
    }
  }

  const totalPages = Math.max(1, pagination.totalPages || 0)
  const rangeStart = pagination.total ? (page - 1) * pageSize + 1 : 0
  const rangeEnd = Math.min(page * pageSize, pagination.total || 0)
  const activeCountry = countries.find((item) => item.id === editing?.countryId)
  const isArchived = editing?.status === 'ARCHIVED'

  return (
    <div className="min-w-0 space-y-5">
      {notice && (
        <div
          role="status"
          className={
            'flex items-center justify-between rounded-xl border px-4 py-3 text-sm ' +
            (notice.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : 'border-red-200 bg-red-50 text-red-800')
          }
        >
          <span>{notice.text}</span>
          <button onClick={() => setNotice(null)} aria-label="Dismiss notification"><X size={17} /></button>
        </div>
      )}

      <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div className="flex items-start gap-3">
          <div className="rounded-xl bg-emerald-100 p-3 text-emerald-900">
            <GraduationCap size={23} />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-950 sm:text-2xl">University Management</h1>
            <p className="mt-1 text-sm text-slate-600">
              Manage university profiles, rankings and admissions requirements.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={exportCsv}
            className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Upload size={16} />Export CSV
          </button>
          <button
            onClick={openAdd}
            disabled={countriesLoading || Boolean(countryError)}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#075B3A] px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-[#06492F] disabled:opacity-50"
          >
            <Plus size={17} />Add University
          </button>
        </div>
      </header>

      <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard icon={GraduationCap} value={metrics ? metrics.total.toLocaleString() : 'â€”'} label="Total Universities" note="All statuses" />
        <StatCard icon={CalendarDays} value={metrics ? metrics.drafts.toLocaleString() : 'â€”'} label="Draft Universities" note="Needs review" tone="red" />
        <StatCard icon={Globe} value={metrics ? metrics.published.toLocaleString() : 'â€”'} label="Published Universities" note="Publicly eligible" tone="blue" />
        <StatCard icon={Trophy} value={metrics ? metrics.top100.toLocaleString() : 'â€”'} label="Ranked in Top 100" note="Based on stored rank" tone="mint" />
      </section>

      <section className="rounded-xl border border-slate-100 bg-white p-3 shadow-sm">
        <div className="flex flex-col gap-2 lg:flex-row lg:flex-wrap">
          <div className="relative min-w-0 flex-1">
            <Search size={17} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
            <input
              value={search}
              onChange={(event) => {
                setSearch(event.target.value)
                setPage(1)
                setLoading(true)
              }}
              placeholder="Search name, ranking source, website or details..."
              className="w-full rounded-lg border border-transparent bg-[#EEF3FF] py-2.5 pl-10 pr-3 text-sm outline-none focus:border-emerald-300 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-1"
            />
          </div>
          <select value={countryFilter} onChange={(event) => changeFilter(setCountryFilter, event.target.value)} className="rounded-lg bg-[#EEF3FF] px-3 py-2.5 text-sm outline-none" aria-label="Filter by country">
            <option value="">All Countries</option>
            {countries.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
          <select value={rankingFilter} onChange={(event) => changeFilter(setRankingFilter, event.target.value)} className="rounded-lg bg-[#EEF3FF] px-3 py-2.5 text-sm outline-none" aria-label="Filter by ranking">
            <option value="">All Rankings</option>
            <option value="TOP50">Top 50</option>
            <option value="TOP100">Top 100</option>
            <option value="TOP200">Top 200</option>
          </select>
          <input
            value={fieldFilter}
            onChange={(event) => changeFilter(setFieldFilter, event.target.value)}
            placeholder="Field of study"
            aria-label="Filter by field of study"
            className="min-w-[150px] rounded-lg bg-[#EEF3FF] px-3 py-2.5 text-sm outline-none"
          />
          <select value={statusFilter} onChange={(event) => changeFilter(setStatusFilter, event.target.value)} className="rounded-lg bg-[#EEF3FF] px-3 py-2.5 text-sm outline-none" aria-label="Filter by status">
            <option value="UNARCHIVED">Unarchived</option>
            <option value="DRAFT">Draft</option>
            <option value="PUBLISHED">Published</option>
            <option value="ARCHIVED">Archived</option>
            <option value="ALL">All Statuses</option>
          </select>
          <select value={sortBy} onChange={(event) => changeFilter(setSortBy, event.target.value)} className="rounded-lg bg-[#EEF3FF] px-3 py-2.5 text-sm outline-none" aria-label="Sort universities">
            <option value="ranking">QS Rank</option>
            <option value="name">Name A-Z</option>
            <option value="recent">Recently Updated</option>
          </select>
          <button onClick={resetFilters} title="Reset filters" aria-label="Reset filters" className="rounded-lg bg-[#EEF3FF] p-2.5 text-slate-700 hover:bg-blue-100">
            <RotateCcw size={17} />
          </button>
        </div>
      </section>

      {(error || countryError) && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-100 bg-red-50 px-4 py-3 text-sm text-red-800">
          <span>{error || countryError}</span>
          {error && (
            <button
              onClick={() => { setLoading(true); setRefreshKey((current) => current + 1) }}
              className="font-semibold underline"
            >
              Retry
            </button>
          )}
        </div>
      )}

      <section className="overflow-hidden rounded-xl border border-slate-100 bg-white shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1050px] border-collapse text-left">
            <thead className="bg-[#EEF3FF] text-[11px] uppercase tracking-wide text-slate-700">
              <tr>
                <th className="w-12 px-4 py-4">
                  <input type="checkbox" aria-label="Select all universities" checked={universities.length > 0 && universities.every((item) => selected.includes(item.id))} onChange={toggleAll} />
                </th>
                <th className="px-3 py-4 font-semibold">University</th>
                <th className="px-3 py-4 font-semibold">Country</th>
                <th className="px-3 py-4 font-semibold">QS Rank / Source</th>
                <th className="px-3 py-4 font-semibold">Fields of Study</th>
                <th className="px-3 py-4 font-semibold">Tuition Range</th>
                <th className="px-3 py-4 font-semibold">English</th>
                <th className="px-3 py-4 font-semibold">Featured</th>
                <th className="px-3 py-4 font-semibold">Status</th>
                <th className="px-3 py-4 font-semibold">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-blue-50">
              {loading ? (
                <tr><td colSpan={10} className="px-4 py-12 text-center text-sm text-slate-500">Loading universitiesâ€¦</td></tr>
              ) : universities.length === 0 ? (
                <tr><td colSpan={10} className="px-4 py-12 text-center text-sm text-slate-500">No universities match your filters.</td></tr>
              ) : universities.map((university, index) => (
                <tr key={university.id} className="transition hover:bg-emerald-50/40">
                  <td className="px-4 py-4">
                    <input type="checkbox" aria-label={'Select ' + university.name} checked={selected.includes(university.id)} onChange={() => toggleSelected(university.id)} />
                  </td>
                  <td className="px-3 py-4">
                    <div className="flex items-center gap-3">
                      <div className={'hidden h-9 w-9 shrink-0 items-center justify-center rounded-lg font-bold text-emerald-900 sm:flex ' + (index % 2 ? 'bg-blue-100' : 'bg-emerald-100')}>
                        {university.name.split(' ').map((part) => part[0]).slice(0, 2).join('')}
                      </div>
                      <div className="max-w-[220px]">
                        <p className="font-semibold text-slate-900">{university.name}</p>
                        {university.website ? (
                          <a href={university.website} target="_blank" rel="noreferrer" className="mt-1 block truncate text-xs text-blue-700 hover:underline">
                            {university.website}
                          </a>
                        ) : <p className="mt-1 text-xs text-slate-500">Website not provided</p>}
                      </div>
                    </div>
                  </td>
                  <td className="px-3 py-4 text-sm text-slate-800">
                    {university.country?.flag && <span className="mr-1.5">{university.country.flag}</span>}
                    <span>{university.country?.name || 'â€”'}</span>
                    {university.country?.status === 'INACTIVE' && <span className="ml-1 block text-xs text-amber-700">Inactive country</span>}
                  </td>
                  <td className="px-3 py-4">
                    {university.ranking == null ? (
                      <span className="text-sm text-slate-500">Unranked</span>
                    ) : (
                      <>
                        <span className={'rounded-full px-2 py-1 text-xs font-semibold ' + (university.ranking <= 50 ? 'bg-blue-100 text-slate-800' : 'bg-slate-100 text-slate-700')}>
                          #{university.ranking}
                        </span>
                        <p className="mt-1 text-xs text-slate-500">
                          {[university.rankingSource, university.rankingYear].filter(Boolean).join(' Â· ') || 'Source not provided'}
                        </p>
                      </>
                    )}
                  </td>
                  <td className="max-w-[200px] px-3 py-4 text-sm text-slate-700">
                    {(university.fieldsOfStudy || []).length
                      ? (university.fieldsOfStudy || []).slice(0, 3).join(', ') + ((university.fieldsOfStudy || []).length > 3 ? 'â€¦' : '')
                      : 'â€”'}
                  </td>
                  <td className="whitespace-nowrap px-3 py-4 text-sm font-medium text-emerald-950">{formatTuition(university)}</td>
                  <td className="px-3 py-4 text-sm text-slate-800">
                    {university.ieltsOverallMin == null ? 'â€”' : 'IELTS ' + Number(university.ieltsOverallMin).toLocaleString()}
                    {university.englishRequirement && <p className="mt-1 max-w-[150px] text-xs text-slate-500">{university.englishRequirement}</p>}
                  </td>
                  <td className="px-3 py-4">
                    <span title="Featured status is not supported by the current API" className="inline-flex items-center gap-1 text-xs text-slate-400">
                      <Star size={16} aria-hidden="true" />Unavailable
                    </span>
                  </td>
                  <td className="px-3 py-4">
                    <span className={'rounded-full px-3 py-1 text-[11px] font-bold uppercase ' + (university.status === 'PUBLISHED' ? 'bg-emerald-200 text-emerald-900' : university.status === 'ARCHIVED' ? 'bg-slate-200 text-slate-700' : 'bg-amber-100 text-amber-800')}>
                      {university.status}
                    </span>
                  </td>
                  <td className="whitespace-nowrap px-3 py-4">
                    <div className="flex items-center gap-1">
                      <button disabled={opening} onClick={() => openEdit(university)} className="rounded-lg px-2 py-1 text-sm font-semibold text-emerald-800 hover:bg-emerald-50 disabled:opacity-50">
                        Edit
                      </button>
                      {university.status !== 'ARCHIVED' && (
                        <button onClick={() => archiveUniversity(university)} className="rounded-lg px-2 py-1 text-xs font-semibold text-red-700 hover:bg-red-50">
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

        <footer className="flex flex-col gap-3 border-t border-slate-100 bg-[#F7F9FF] px-4 py-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs text-slate-700">
            Showing {rangeStart}â€“{rangeEnd} of {pagination.total.toLocaleString()} universities
            {selected.length > 0 && <span> Â· {selected.length} selected</span>}
          </p>
          <div className="flex items-center gap-2">
            <button disabled={page <= 1 || loading} onClick={() => { setPage((current) => current - 1); setLoading(true) }} className="rounded-lg p-2 text-slate-700 disabled:opacity-40" aria-label="Previous page">
              <ChevronLeft size={16} />
            </button>
            <span className="rounded-lg bg-[#075B3A] px-3 py-2 text-sm font-semibold text-white">{page} / {totalPages}</span>
            <button disabled={page >= totalPages || loading} onClick={() => { setPage((current) => current + 1); setLoading(true) }} className="rounded-lg bg-[#EEF3FF] p-2 text-slate-700 disabled:opacity-40" aria-label="Next page">
              <ChevronRight size={16} />
            </button>
          </div>
        </footer>
      </section>

      {selected.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-3">
          <p className="text-sm font-medium text-emerald-900">{selected.length} university/universities selected</p>
          <button
            disabled={bulkSaving}
            onClick={moveSelectedToDraft}
            className="rounded-lg bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-800 hover:bg-amber-100 disabled:opacity-50"
          >
            {bulkSaving ? 'Updatingâ€¦' : 'Move selected to Draft'}
          </button>
        </div>
      )}

      {showEditor && editing && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <button type="button" aria-label="Close university editor" aria-hidden="true" tabIndex={-1} onClick={closeEditor} className="absolute inset-0 bg-slate-950/30" />
          <div ref={editorDialogRef} role="dialog" aria-modal="true" aria-labelledby="university-editor-title" tabIndex={-1} className="relative flex h-full w-full max-w-xl flex-col bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 px-6 py-5">
              <div>
                <h2 id="university-editor-title" className="text-lg font-bold text-slate-950">{editing.id ? 'Edit University' : 'Add University'}</h2>
                <p className="mt-1 text-sm text-slate-500">
                  {editing.id ? 'Update profile and ranking information' : 'New universities start as drafts.'}
                </p>
              </div>
              <button type="button" onClick={closeEditor} className="flex min-h-11 min-w-11 items-center justify-center rounded-lg p-2 text-slate-500 hover:bg-slate-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-800" aria-label="Close">
                <X size={19} />
              </button>
            </div>
            <form onSubmit={saveUniversity} className="flex min-h-0 flex-1 flex-col">
              <div className="flex-1 space-y-5 overflow-y-auto p-6">
                {isArchived && (
                  <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
                    This university is archived and cannot be edited here.
                  </div>
                )}
                <label className="block text-sm font-medium text-slate-700">
                  University Name *
                  <input required disabled={isArchived} value={editing.name} onChange={(event) => updateField('name', event.target.value)} className={inputClass} />
                </label>
                <label className="block text-sm font-medium text-slate-700">
                  Country *
                  <select required disabled={isArchived} value={editing.countryId} onChange={(event) => updateField('countryId', event.target.value)} className={inputClass}>
                    <option value="">Select an active country</option>
                    {activeCountries.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                    {activeCountry?.status !== 'ACTIVE' && activeCountry && (
                      <option value={activeCountry.id} disabled>{activeCountry.name} (inactive)</option>
                    )}
                  </select>
                  {countriesLoading && <span className="mt-1 block text-xs text-slate-500">Loading active countriesâ€¦</span>}
                  {!countriesLoading && activeCountries.length === 0 && (
                    <span className="mt-1 block text-xs text-red-700">No active countries are available.</span>
                  )}
                </label>
                <div className="grid grid-cols-2 gap-4">
                  <label className="block text-sm font-medium text-slate-700">
                    QS Rank
                    <input disabled={isArchived} name="ranking" type="number" min="1" step="1" value={editing.ranking} onChange={(event) => updateField('ranking', event.target.value)} className={inputClass} />
                  </label>
                  <label className="block text-sm font-medium text-slate-700">
                    Ranking Year
                    <input disabled={isArchived} type="number" min="1" max="2200" step="1" value={editing.rankingYear} onChange={(event) => updateField('rankingYear', event.target.value)} className={inputClass} />
                  </label>
                </div>
                <label className="block text-sm font-medium text-slate-700">
                  Ranking Source
                  <input disabled={isArchived} value={editing.rankingSource} onChange={(event) => updateField('rankingSource', event.target.value)} className={inputClass} placeholder="Source for the entered rank" />
                </label>
                <label className="block text-sm font-medium text-slate-700">
                  Fields of Study
                  <input disabled={isArchived} value={editing.fieldsText} onChange={(event) => updateField('fieldsText', event.target.value)} className={inputClass} placeholder="Separate fields with commas" />
                  <span className="mt-1 block text-xs text-slate-500">Enter only verified fields for this university.</span>
                </label>
                <div className="grid grid-cols-2 gap-4">
                  <label className="block text-sm font-medium text-slate-700">
                    Tuition Minimum
                    <input disabled={isArchived} type="number" min="0" step="0.01" value={editing.tuitionMin} onChange={(event) => updateField('tuitionMin', event.target.value)} className={inputClass} />
                  </label>
                  <label className="block text-sm font-medium text-slate-700">
                    Tuition Maximum
                    <input disabled={isArchived} type="number" min="0" step="0.01" value={editing.tuitionMax} onChange={(event) => updateField('tuitionMax', event.target.value)} className={inputClass} />
                  </label>
                </div>
                <label className="block text-sm font-medium text-slate-700">
                  Tuition Currency
                  <input disabled={isArchived || (editing.tuitionMin === '' && editing.tuitionMax === '')} maxLength={3} value={editing.tuitionCurrency} onChange={(event) => updateField('tuitionCurrency', event.target.value.toUpperCase())} className={inputClass} placeholder="e.g. AUD" />
                </label>
                <div className="grid grid-cols-2 gap-4">
                  <label className="block text-sm font-medium text-slate-700">
                    IELTS Overall Minimum
                    <input disabled={isArchived} type="number" min="0" max="9" step="0.5" value={editing.ieltsOverallMin} onChange={(event) => updateField('ieltsOverallMin', event.target.value)} className={inputClass} />
                  </label>
                  <label className="block text-sm font-medium text-slate-700">
                    English Requirement
                    <input disabled={isArchived} value={editing.englishRequirement} onChange={(event) => updateField('englishRequirement', event.target.value)} className={inputClass} />
                  </label>
                </div>
                <label className="block text-sm font-medium text-slate-700">
                  University Website
                  <input disabled={isArchived} type="url" value={editing.website} onChange={(event) => updateField('website', event.target.value)} className={inputClass} placeholder="https://" />
                </label>
                <label className="block text-sm font-medium text-slate-700">
                  Description
                  <textarea disabled={isArchived} rows={4} value={editing.description} onChange={(event) => updateField('description', event.target.value)} className={inputClass} />
                </label>
                {editing.id && (
                  <label className="block text-sm font-medium text-slate-700">
                    Status
                    <select disabled={isArchived} value={editing.status} onChange={(event) => updateField('status', event.target.value)} className={inputClass}>
                      <option value="DRAFT">DRAFT</option>
                      <option value="PUBLISHED">PUBLISHED</option>
                    </select>
                  </label>
                )}
                <div className="rounded-xl border border-slate-200 bg-[#EEF3FF] p-4">
                  <span className="block text-sm font-semibold text-slate-800">Featured University</span>
                  <span className="mt-1 block text-xs text-slate-500">
                    Featured status is not supported by the current backend API.
                  </span>
                  <input type="checkbox" disabled className="mt-3 h-4 w-4 accent-emerald-700" aria-label="Featured status is not supported" />
                </div>
              </div>
              <div className="flex justify-end gap-3 border-t border-slate-100 p-5">
                <button type="button" disabled={saving} onClick={closeEditor} className="rounded-xl border border-slate-200 px-5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50">
                  Discard
                </button>
                {!isArchived && (
                  <button type="submit" disabled={saving} className="rounded-xl bg-[#075B3A] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#06492F] disabled:opacity-50">
                    {saving ? 'Savingâ€¦' : editing.id ? 'Save Changes' : 'Create Draft'}
                  </button>
                )}
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
