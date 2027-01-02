import { useEffect, useState } from 'react'
import {
  AlertTriangle,
  Archive,
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  FileText,
  Pencil,
  Plus,
  Search,
  TrendingUp,
  X,
} from 'lucide-react'
import API_URL from '../../config/api'
import useDialogFocus from '../../hooks/useDialogFocus'

const pageSize = 15
const inputClass = 'w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none transition focus:border-[#087653] focus:ring-2 focus:ring-[#087653]/10'
const labelClass = 'mb-1.5 block text-xs font-semibold text-slate-600'

function safeMessage(status) {
  if (status === 401) return 'Your session has expired. Sign in again and retry.'
  if (status === 403) return 'Administrator access is required for this action.'
  if (status === 404) return 'This visa record could not be found. Refresh the list and retry.'
  if (status === 409) return 'A visa with this name and country already exists.'
  if (status === 400) return 'Some visa details are invalid. Review the fields and retry.'
  return 'The request could not be completed. Please try again.'
}

async function apiRequest(path, options = {}) {
  let response
  try {
    response = await fetch(API_URL + path, {
      ...options,
      credentials: 'include',
      cache: 'no-store',
      headers: {
        ...(options.body ? { 'Content-Type': 'application/json' } : {}),
        ...options.headers,
      },
    })
  } catch (error) {
    if (error?.name === 'AbortError') throw error
    throw new Error('Unable to reach the service. Check your connection and retry.', { cause: error })
  }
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
    .replace(/^-+|-+$/g, '') || 'visa'
}

function StatCard({ icon: Icon, label, value, note, iconColor = 'bg-emerald-100 text-[#087653]' }) {
  return (
    <div className="rounded-2xl border border-slate-100 bg-white p-4 shadow-sm sm:p-5">
      <div className="flex items-start justify-between gap-2">
        <div className={'rounded-xl p-2.5 ' + iconColor}><Icon size={19} /></div>
        <span className="rounded-full bg-emerald-50 px-2 py-1 text-[10px] font-semibold text-[#087653]">{note}</span>
      </div>
      <p className="mt-3 text-2xl font-bold tracking-tight text-[#075b3b] sm:text-3xl">{value}</p>
      <p className="mt-1 text-xs text-slate-500">{label}</p>
    </div>
  )
}

function emptyForm() {
  return {
    id: null,
    slug: '',
    name: '',
    countryId: '',
    category: '',
    summary: '',
    feeAmount: '',
    feeCurrency: '',
    processingMin: '',
    processingMax: '',
    processingUnit: '',
    workRights: '',
    postStudyWork: '',
    status: 'DRAFT',
    requirements: [],
    steps: [],
  }
}

function toForm(visa) {
  if (!visa) return emptyForm()
  return {
    id: visa.id,
    slug: visa.slug || '',
    name: visa.name || '',
    countryId: visa.countryId || '',
    category: visa.category || '',
    summary: visa.summary || '',
    feeAmount: visa.feeAmount == null ? '' : String(visa.feeAmount),
    feeCurrency: visa.feeCurrency || '',
    processingMin: visa.processingMin == null ? '' : String(visa.processingMin),
    processingMax: visa.processingMax == null ? '' : String(visa.processingMax),
    processingUnit: visa.processingUnit || '',
    workRights: visa.workRights || '',
    postStudyWork: visa.postStudyWork || '',
    status: visa.status || 'DRAFT',
    requirements: (visa.requirements || []).map((item) => ({
      kind: item.kind || 'REQUIREMENT',
      title: item.title || '',
      details: item.details || '',
      isRequired: item.isRequired ?? true,
    })),
    steps: (visa.steps || []).map((item) => ({
      title: item.title || '',
      description: item.description || '',
    })),
  }
}

function formatProcessing(visa) {
  if (visa.processingMin == null && visa.processingMax == null) return 'â€”'
  const min = visa.processingMin
  const max = visa.processingMax ?? min
  const range = min === max ? String(min) : String(min) + 'â€“' + String(max)
  const unit = (visa.processingUnit || '').toLowerCase()
  return range + (unit ? ' ' + unit + (min === 1 && max === 1 ? '' : 's') : '')
}

function formatFee(visa) {
  if (visa.feeAmount == null) return 'â€”'
  return (visa.feeCurrency || '') + ' ' + Number(visa.feeAmount).toLocaleString()
}

function reorder(list, index, offset) {
  const target = index + offset
  if (target < 0 || target >= list.length) return list
  const next = [...list]
  const [item] = next.splice(index, 1)
  next.splice(target, 0, item)
  return next
}

export default function Visas() {
  const [visas, setVisas] = useState([])
  const [countries, setCountries] = useState([])
  const [search, setSearch] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [countryFilter, setCountryFilter] = useState('')
  const [categoryFilter, setCategoryFilter] = useState('')
  const [statusFilter, setStatusFilter] = useState('UNARCHIVED')
  const [sortBy, setSortBy] = useState('recent')
  const [page, setPage] = useState(1)
  const [pagination, setPagination] = useState({ total: 0, totalPages: 0 })
  const [metrics, setMetrics] = useState(null)
  const [selectedVisa, setSelectedVisa] = useState(null)
  const [showAddForm, setShowAddForm] = useState(false)
  const [loading, setLoading] = useState(true)
  const [countriesLoading, setCountriesLoading] = useState(true)
  const [saving, setSaving] = useState(false)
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

  useEffect(() => {
    const controller = new AbortController()
    const params = queryString({
      page,
      pageSize,
      q: debouncedSearch,
      countryId: countryFilter,
      category: categoryFilter.trim(),
      status: statusFilter,
      sortBy,
    })
    apiRequest('/api/admin/visas?' + params, { signal: controller.signal })
      .then((body) => {
        setVisas(Array.isArray(body?.visas) ? body.visas : [])
        setPagination(body?.pagination || { total: 0, totalPages: 0 })
        setError('')
        setLoading(false)
      })
      .catch((requestError) => {
        if (requestError.name !== 'AbortError') {
          setError(requestError.message)
          setLoading(false)
        }
      })
    return () => controller.abort()
  }, [page, debouncedSearch, countryFilter, categoryFilter, statusFilter, sortBy, refreshKey])

  useEffect(() => {
    const controller = new AbortController()
    Promise.all(['ALL', 'DRAFT', 'PUBLISHED', 'ARCHIVED'].map((status) => {
      const params = queryString({ page: 1, pageSize: 1, status })
      return apiRequest('/api/admin/visas?' + params, { signal: controller.signal })
    }))
      .then((responses) => {
        setMetrics({
          total: responses[0]?.pagination?.total ?? 0,
          drafts: responses[1]?.pagination?.total ?? 0,
          published: responses[2]?.pagination?.total ?? 0,
          archived: responses[3]?.pagination?.total ?? 0,
        })
      })
      .catch(() => {
        if (!controller.signal.aborted) setMetrics(null)
      })
    return () => controller.abort()
  }, [refreshKey])

  function changeFilter(setter, value) {
    setter(value)
    setPage(1)
    setLoading(true)
  }

  function resetFilters() {
    setSearch('')
    setCountryFilter('')
    setCategoryFilter('')
    setStatusFilter('UNARCHIVED')
    setSortBy('recent')
    setPage(1)
    setLoading(true)
  }

  function openAdd() {
    if (countriesLoading || countryError) return
    setSelectedVisa(emptyForm())
    setShowAddForm(true)
    setNotice(null)
  }

  async function openEdit(visa) {
    setOpening(true)
    setNotice(null)
    try {
      const body = await apiRequest('/api/admin/visas/' + encodeURIComponent(visa.id))
      setSelectedVisa(toForm(body?.visa))
      setShowAddForm(false)
    } catch (requestError) {
      setNotice({ type: 'error', text: requestError.message })
    } finally {
      setOpening(false)
    }
  }

  function closeEditor() {
    if (saving) return
    setSelectedVisa(null)
    setShowAddForm(false)
  }

  const editorDialogRef = useDialogFocus(Boolean(selectedVisa), closeEditor)

  function updateSelected(field, value) {
    setSelectedVisa((current) => ({ ...current, [field]: value }))
  }

  function updateChild(kind, index, field, value) {
    const key = kind === 'step' ? 'steps' : 'requirements'
    setSelectedVisa((current) => ({
      ...current,
      [key]: current[key].map((item, itemIndex) =>
        itemIndex === index ? { ...item, [field]: value } : item,
      ),
    }))
  }

  function moveChild(kind, index, offset) {
    const key = kind === 'step' ? 'steps' : 'requirements'
    setSelectedVisa((current) => ({ ...current, [key]: reorder(current[key], index, offset) }))
  }

  function removeChild(kind, index) {
    const key = kind === 'step' ? 'steps' : 'requirements'
    setSelectedVisa((current) => ({
      ...current,
      [key]: current[key].filter((_, itemIndex) => itemIndex !== index),
    }))
  }

  function buildPayload() {
    const name = selectedVisa.name.trim()
    if (!name || !selectedVisa.countryId || !selectedVisa.category.trim()) {
      return { error: 'Visa name, active country and category are required.' }
    }
    let feeAmount = null
    if (selectedVisa.feeAmount !== '') {
      feeAmount = Number(selectedVisa.feeAmount)
      if (!Number.isFinite(feeAmount) || feeAmount < 0) {
        return { error: 'Enter a valid non-negative visa fee.' }
      }
    }
    const currency = selectedVisa.feeCurrency.trim().toUpperCase()
    if ((feeAmount !== null) !== Boolean(currency)) {
      return { error: 'Enter both the visa fee and its currency, or leave both blank.' }
    }
    if (currency && !/^[A-Z]{3}$/.test(currency)) {
      return { error: 'Enter a three-letter fee currency code.' }
    }
    const processingMin = selectedVisa.processingMin === '' ? null : Number(selectedVisa.processingMin)
    const processingMax = selectedVisa.processingMax === '' ? null : Number(selectedVisa.processingMax)
    for (const value of [processingMin, processingMax]) {
      if (value !== null && (!Number.isInteger(value) || value < 1 || value > 100000)) {
        return { error: 'Processing time values must be positive whole numbers.' }
      }
    }
    if (processingMin !== null && processingMax !== null && processingMin > processingMax) {
      return { error: 'Minimum processing time cannot exceed the maximum.' }
    }
    const hasProcessing = processingMin !== null || processingMax !== null
    if (hasProcessing && !selectedVisa.processingUnit) {
      return { error: 'Select a processing time unit.' }
    }
    const requirements = selectedVisa.requirements.map((item, index) => ({
      kind: item.kind,
      title: item.title.trim(),
      details: item.details.trim() || null,
      isRequired: Boolean(item.isRequired),
      sortOrder: index,
    }))
    if (requirements.some((item) => !item.title)) {
      return { error: 'Each requirement or document needs a title, or remove the empty row.' }
    }
    const steps = selectedVisa.steps.map((item, index) => ({
      title: item.title.trim(),
      description: item.description.trim(),
      sortOrder: index,
    }))
    if (steps.some((item) => !item.title || !item.description)) {
      return { error: 'Each application step needs a title and description, or remove the empty row.' }
    }
    const payload = {
      name,
      slug: selectedVisa.slug || slugify(name),
      countryId: selectedVisa.countryId,
      category: selectedVisa.category.trim(),
      summary: selectedVisa.summary.trim() || null,
      feeAmount,
      feeCurrency: feeAmount === null ? null : currency,
      processingMin,
      processingMax,
      processingUnit: hasProcessing ? selectedVisa.processingUnit : null,
      workRights: selectedVisa.workRights.trim() || null,
      postStudyWork: selectedVisa.postStudyWork.trim() || null,
      requirements,
      steps,
    }
    if (selectedVisa.id) payload.status = selectedVisa.status
    return { payload }
  }

  async function saveVisa(event) {
    event.preventDefault()
    if (!selectedVisa || saving) return
    const { payload, error: validationError } = buildPayload()
    if (validationError) {
      setNotice({ type: 'error', text: validationError })
      return
    }
    setSaving(true)
    setNotice(null)
    try {
      const isCreate = !selectedVisa.id
      await apiRequest(
        isCreate
          ? '/api/admin/visas'
          : '/api/admin/visas/' + encodeURIComponent(selectedVisa.id),
        {
          method: isCreate ? 'POST' : 'PATCH',
          body: JSON.stringify(payload),
        },
      )
      setSelectedVisa(null)
      setShowAddForm(false)
      setNotice({
        type: 'success',
        text: isCreate ? 'Visa record created as a draft.' : 'Visa changes saved successfully.',
      })
      setLoading(true)
      setRefreshKey((current) => current + 1)
    } catch (requestError) {
      setNotice({ type: 'error', text: requestError.message })
    } finally {
      setSaving(false)
    }
  }

  async function archiveVisa(visa) {
    const confirmed = window.confirm(
      'Archive â€œ' + visa.name + 'â€? It will be hidden from public visa listings.',
    )
    if (!confirmed) return
    setNotice(null)
    try {
      await apiRequest('/api/admin/visas/' + encodeURIComponent(visa.id), { method: 'DELETE' })
      setNotice({ type: 'success', text: 'Visa record archived successfully.' })
      setLoading(true)
      setRefreshKey((current) => current + 1)
    } catch (requestError) {
      setNotice({ type: 'error', text: requestError.message })
    }
  }

  async function exportData() {
    try {
      let currentPage = 1
      let totalPages = 1
      const allVisas = []
      while (currentPage <= totalPages) {
        const params = queryString({
          page: currentPage,
          pageSize: 100,
          q: debouncedSearch,
          countryId: countryFilter,
          category: categoryFilter.trim(),
          status: statusFilter,
          sortBy,
        })
        const body = await apiRequest('/api/admin/visas?' + params)
        allVisas.push(...(Array.isArray(body?.visas) ? body.visas : []))
        totalPages = body?.pagination?.totalPages || 1
        currentPage += 1
      }
      const rows = [
        ['Visa Name', 'Country', 'Category', 'Fee Amount', 'Fee Currency', 'Processing Minimum', 'Processing Maximum', 'Processing Unit', 'Work Rights', 'Post-Study Work', 'Status', 'Requirements', 'Documents', 'Application Steps'],
        ...allVisas.map((visa) => [
          visa.name,
          visa.country?.name || '',
          visa.category,
          visa.feeAmount ?? '',
          visa.feeCurrency || '',
          visa.processingMin ?? '',
          visa.processingMax ?? '',
          visa.processingUnit || '',
          visa.workRights || '',
          visa.postStudyWork || '',
          visa.status,
          (visa.requirements || []).filter((item) => item.kind === 'REQUIREMENT').map((item) => item.title).join('; '),
          (visa.requirements || []).filter((item) => item.kind === 'DOCUMENT').map((item) => item.title).join('; '),
          (visa.steps || []).map((item) => item.title).join('; '),
        ]),
      ]
      const csv = rows
        .map((row) => row.map((value) => '"' + String(value ?? '').replaceAll('"', '""') + '"').join(','))
        .join('\n')
      const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }))
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = 'visa-management.csv'
      anchor.click()
      URL.revokeObjectURL(url)
    } catch (requestError) {
      setNotice({ type: 'error', text: requestError.message })
    }
  }

  const totalPages = Math.max(1, pagination.totalPages || 0)
  const rangeStart = pagination.total ? (page - 1) * pageSize + 1 : 0
  const rangeEnd = Math.min(page * pageSize, pagination.total || 0)
  const activeCountries = countries.filter((country) => country.status === 'ACTIVE')
  const selectedCountry = countries.find((country) => country.id === selectedVisa?.countryId)

  return (
    <div className="min-h-full text-slate-900">
      <div className="mb-5 flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
        <div>
          <div className="flex items-center gap-3">
            <span className="rounded-xl bg-white p-2.5 text-[#087653] shadow-sm"><FileText size={21} /></span>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-2xl font-bold tracking-tight">Visa Management</h1>
                <span className="rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-semibold text-[#087653]">
                  {metrics ? metrics.total.toLocaleString() + ' visa records' : 'Visa records'}
                </span>
              </div>
              <p className="mt-1 text-sm text-slate-600">Manage visa categories, official requirements, fees and application steps.</p>
            </div>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <button onClick={exportData} className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold hover:bg-slate-50">
            <Download size={16} /> Export Data
          </button>
          <button onClick={openAdd} disabled={countriesLoading || Boolean(countryError)} className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#087653] px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-[#065d40] disabled:opacity-50">
            <Plus size={17} /> Add Visa Type
          </button>
        </div>
      </div>

      <div className="mb-5 grid grid-cols-2 gap-3 xl:grid-cols-4">
        <StatCard icon={FileText} label="Total Visa Types" value={metrics ? metrics.total.toLocaleString() : 'â€”'} note="All statuses" />
        <StatCard icon={AlertTriangle} label="Draft Visa Types" value={metrics ? metrics.drafts.toLocaleString() : 'â€”'} note="Needs review" iconColor="bg-amber-100 text-amber-800" />
        <StatCard icon={TrendingUp} label="Published Visa Types" value={metrics ? metrics.published.toLocaleString() : 'â€”'} note="Publicly eligible" iconColor="bg-blue-100 text-blue-700" />
        <StatCard icon={Archive} label="Archived Visa Types" value={metrics ? metrics.archived.toLocaleString() : 'â€”'} note="Hidden from public" iconColor="bg-slate-100 text-slate-700" />
      </div>

      {notice && (
        <div className={'mb-4 flex items-center justify-between rounded-xl border px-4 py-3 text-sm ' + (notice.type === 'success' ? 'border-emerald-200 bg-emerald-50 text-[#075b3b]' : 'border-red-200 bg-red-50 text-red-800')} role="status">
          <span>{notice.text}</span>
          <button onClick={() => setNotice(null)} aria-label="Dismiss message"><X size={16} /></button>
        </div>
      )}

      <div className="mb-4 grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-[minmax(220px,1fr)_auto_minmax(150px,auto)_auto_auto_auto]">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={17} />
          <input
            value={search}
            onChange={(event) => { setSearch(event.target.value); setPage(1); setLoading(true) }}
            placeholder="Search visa name, category or summary..."
            className={inputClass + ' pl-10'}
          />
        </div>
        <select value={countryFilter} onChange={(event) => changeFilter(setCountryFilter, event.target.value)} className={inputClass} aria-label="Filter by country">
          <option value="">All Countries</option>
          {countries.map((country) => <option key={country.id} value={country.id}>{country.name}{country.status === 'INACTIVE' ? ' (inactive)' : ''}</option>)}
        </select>
        <input
          value={categoryFilter}
          onChange={(event) => changeFilter(setCategoryFilter, event.target.value)}
          placeholder="Visa category"
          aria-label="Filter by visa category"
          className={inputClass}
        />
        <select value={statusFilter} onChange={(event) => changeFilter(setStatusFilter, event.target.value)} className={inputClass} aria-label="Filter by status">
          <option value="UNARCHIVED">Unarchived</option>
          <option value="DRAFT">DRAFT</option>
          <option value="PUBLISHED">PUBLISHED</option>
          <option value="ARCHIVED">ARCHIVED</option>
          <option value="ALL">All Statuses</option>
        </select>
        <select value={sortBy} onChange={(event) => changeFilter(setSortBy, event.target.value)} className={inputClass} aria-label="Sort visa records">
          <option value="recent">Recently Updated</option>
          <option value="name">Name Aâ€“Z</option>
          <option value="category">Category</option>
        </select>
        <button onClick={resetFilters} className={inputClass + ' px-3'}>Clear Filters</button>
      </div>

      {(error || countryError) && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-100 bg-red-50 px-4 py-3 text-sm text-red-800">
          <span>{error || countryError}</span>
          {error && <button onClick={() => { setLoading(true); setRefreshKey((current) => current + 1) }} className="font-semibold underline">Retry</button>}
        </div>
      )}

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1000px] border-collapse text-left text-xs">
            <thead className="bg-[#eef3ff] text-[10px] uppercase tracking-wider text-slate-700">
              <tr>
                <th className="px-3 py-4 font-bold">Visa Type</th>
                <th className="px-3 py-4 font-bold">Country</th>
                <th className="px-3 py-4 font-bold">Category</th>
                <th className="px-3 py-4 font-bold">Gov. Fee</th>
                <th className="px-3 py-4 font-bold">Processing</th>
                <th className="px-3 py-4 font-bold">Work Rights</th>
                <th className="px-3 py-4 font-bold">Requirements / Steps</th>
                <th className="px-3 py-4 font-bold">Status</th>
                <th className="px-3 py-4 font-bold">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr><td colSpan={9} className="px-4 py-12 text-center text-sm text-slate-500">Loading visa recordsâ€¦</td></tr>
              ) : visas.length === 0 ? (
                <tr><td colSpan={9} className="px-4 py-12 text-center text-sm text-slate-500">No visa types match your filters.</td></tr>
              ) : visas.map((visa) => (
                <tr key={visa.id} className="transition hover:bg-emerald-50/40">
                  <td className="px-3 py-3.5">
                    <p className="max-w-48 font-semibold text-slate-900">{visa.name}</p>
                    <p className="mt-1 text-[10px] text-slate-500">
                      {(visa.requirements || []).filter((item) => item.kind === 'REQUIREMENT').length} requirements Â· {(visa.requirements || []).filter((item) => item.kind === 'DOCUMENT').length} documents Â· {(visa.steps || []).length} steps
                    </p>
                  </td>
                  <td className="px-3 py-3.5">
                    {visa.country?.flag && <span className="mr-1.5">{visa.country.flag}</span>}
                    {visa.country?.name || 'â€”'}
                    {visa.country?.status === 'INACTIVE' && <span className="mt-1 block text-[10px] text-amber-700">Inactive country</span>}
                  </td>
                  <td className="px-3 py-3.5">
                    <span className="rounded-full bg-slate-100 px-2 py-1 text-[10px] font-semibold text-slate-700">{visa.category}</span>
                  </td>
                  <td className="px-3 py-3.5 font-medium">{formatFee(visa)}</td>
                  <td className="px-3 py-3.5">{formatProcessing(visa)}</td>
                  <td className="max-w-[190px] px-3 py-3.5 text-slate-600">{visa.workRights || 'â€”'}</td>
                  <td className="px-3 py-3.5 text-slate-600">
                    {(visa.requirements || []).length} items Â· {(visa.steps || []).length} steps
                  </td>
                  <td className="px-3 py-3.5">
                    <span className={'rounded-full px-2 py-1 text-[10px] font-semibold ' + (visa.status === 'PUBLISHED' ? 'bg-emerald-100 text-emerald-800' : visa.status === 'ARCHIVED' ? 'bg-slate-200 text-slate-700' : 'bg-amber-100 text-amber-800')}>
                      {visa.status}
                    </span>
                  </td>
                  <td className="whitespace-nowrap px-3 py-3.5">
                    <div className="flex items-center gap-1">
                      <button disabled={opening} onClick={() => openEdit(visa)} className="rounded-lg p-2 text-[#087653] hover:bg-emerald-50 disabled:opacity-40" aria-label={'Edit ' + visa.name}>
                        <Pencil size={15} />
                      </button>
                      {visa.status !== 'ARCHIVED' && (
                        <button onClick={() => archiveVisa(visa)} className="rounded-lg px-2 py-1 text-[10px] font-semibold text-red-700 hover:bg-red-50">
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
        <div className="flex flex-col gap-3 border-t border-slate-100 px-4 py-3 text-xs text-slate-500 sm:flex-row sm:items-center sm:justify-between">
          <span>Showing {rangeStart}â€“{rangeEnd} of {pagination.total.toLocaleString()} visa types</span>
          <div className="flex items-center gap-2">
            <button disabled={page <= 1 || loading} onClick={() => { setPage((current) => current - 1); setLoading(true) }} className="rounded-lg border border-slate-200 px-3 py-2 disabled:opacity-40" aria-label="Previous page"><ChevronLeft size={14} /></button>
            <span className="rounded-lg bg-[#075b3b] px-3 py-2 font-semibold text-white">{page} / {totalPages}</span>
            <button disabled={page >= totalPages || loading} onClick={() => { setPage((current) => current + 1); setLoading(true) }} className="rounded-lg border border-slate-200 px-3 py-2 disabled:opacity-40" aria-label="Next page"><ChevronRight size={14} /></button>
          </div>
        </div>
      </div>

      {selectedVisa && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <button type="button" aria-label="Close visa editor" aria-hidden="true" tabIndex={-1} onClick={closeEditor} className="absolute inset-0 bg-slate-950/30" />
          <aside ref={editorDialogRef} role="dialog" aria-modal="true" aria-labelledby="visa-editor-title" tabIndex={-1} className="relative flex h-full w-full max-w-xl flex-col bg-white shadow-2xl">
            <div className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-100 bg-[#f3f6ff] px-5 py-4">
              <div>
                <h2 id="visa-editor-title" className="font-bold text-slate-900">{showAddForm ? 'Add Visa Type' : 'Edit Visa Type'}</h2>
                <p className="mt-1 text-xs text-slate-500">
                  {showAddForm ? 'New records are saved as drafts.' : 'Update verified visa information.'}
                </p>
              </div>
              <button type="button" onClick={closeEditor} aria-label="Close panel" className="flex min-h-11 min-w-11 items-center justify-center rounded-lg p-2 hover:bg-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-800"><X size={18} /></button>
            </div>

            <form onSubmit={saveVisa} className="flex min-h-0 flex-1 flex-col">
              <div className="flex-1 space-y-5 overflow-y-auto p-5">
                <div>
                  <label className={labelClass}>Visa Name *</label>
                  <input required maxLength={200} className={inputClass} value={selectedVisa.name} onChange={(event) => updateSelected('name', event.target.value)} />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className={labelClass}>Country *</label>
                    <select required className={inputClass} value={selectedVisa.countryId} onChange={(event) => updateSelected('countryId', event.target.value)}>
                      <option value="">Select an active country</option>
                      {activeCountries.map((country) => <option key={country.id} value={country.id}>{country.name}</option>)}
                      {selectedCountry?.status !== 'ACTIVE' && selectedCountry && (
                        <option value={selectedCountry.id} disabled>{selectedCountry.name} (inactive)</option>
                      )}
                    </select>
                    {countriesLoading && <span className="mt-1 block text-[10px] text-slate-500">Loading active countriesâ€¦</span>}
                    {!countriesLoading && activeCountries.length === 0 && <span className="mt-1 block text-[10px] text-red-700">No active countries are available.</span>}
                  </div>
                  <div>
                    <label className={labelClass}>Visa Category *</label>
                    <input required maxLength={60} className={inputClass} value={selectedVisa.category} onChange={(event) => updateSelected('category', event.target.value)} placeholder="Use the official category name" />
                  </div>
                </div>
                <div>
                  <label className={labelClass}>Summary</label>
                  <textarea rows={3} maxLength={20000} className={inputClass} value={selectedVisa.summary} onChange={(event) => updateSelected('summary', event.target.value)} />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className={labelClass}>Application Fee</label>
                    <input type="number" min="0" step="0.01" className={inputClass} value={selectedVisa.feeAmount} onChange={(event) => updateSelected('feeAmount', event.target.value)} />
                  </div>
                  <div>
                    <label className={labelClass}>Fee Currency</label>
                    <input maxLength={3} className={inputClass} value={selectedVisa.feeCurrency} onChange={(event) => updateSelected('feeCurrency', event.target.value.toUpperCase())} placeholder="e.g. AUD" />
                  </div>
                </div>
                <div>
                  <label className={labelClass}>Processing Time</label>
                  <div className="grid grid-cols-3 gap-2">
                    <input aria-label="Minimum processing time" type="number" min="1" step="1" className={inputClass} value={selectedVisa.processingMin} onChange={(event) => updateSelected('processingMin', event.target.value)} placeholder="Minimum" />
                    <input aria-label="Maximum processing time" type="number" min="1" step="1" className={inputClass} value={selectedVisa.processingMax} onChange={(event) => updateSelected('processingMax', event.target.value)} placeholder="Maximum" />
                    <select aria-label="Processing time unit" className={inputClass} value={selectedVisa.processingUnit} onChange={(event) => updateSelected('processingUnit', event.target.value)}>
                      <option value="">Unit</option>
                      <option value="DAY">Days</option>
                      <option value="WEEK">Weeks</option>
                      <option value="MONTH">Months</option>
                    </select>
                  </div>
                </div>
                <div>
                  <label className={labelClass}>Work Rights</label>
                  <textarea rows={3} maxLength={10000} className={inputClass} value={selectedVisa.workRights} onChange={(event) => updateSelected('workRights', event.target.value)} />
                </div>
                <div>
                  <label className={labelClass}>Post-Study Work Information</label>
                  <textarea rows={3} maxLength={10000} className={inputClass} value={selectedVisa.postStudyWork} onChange={(event) => updateSelected('postStudyWork', event.target.value)} />
                </div>

                <section className="space-y-3 rounded-xl border border-slate-200 p-4">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-semibold text-slate-800">Requirements & Documents</h3>
                      <p className="mt-1 text-[10px] text-slate-500">Use verified source wording. Reordering is saved with the visa record.</p>
                    </div>
                    <button type="button" onClick={() => updateSelected('requirements', [...selectedVisa.requirements, { kind: 'REQUIREMENT', title: '', details: '', isRequired: true }])} className="rounded-lg bg-emerald-50 px-3 py-2 text-xs font-semibold text-[#087653]">
                      Add Item
                    </button>
                  </div>
                  {selectedVisa.requirements.length === 0 && <p className="text-xs text-slate-500">No requirements or documents added.</p>}
                  {selectedVisa.requirements.map((item, index) => (
                    <div key={index} className="space-y-2 rounded-lg bg-slate-50 p-3">
                      <div className="grid grid-cols-[1fr_auto] gap-2">
                        <select aria-label={'Requirement type ' + (index + 1)} className={inputClass} value={item.kind} onChange={(event) => updateChild('requirement', index, 'kind', event.target.value)}>
                          <option value="REQUIREMENT">Requirement</option>
                          <option value="DOCUMENT">Document</option>
                        </select>
                        <div className="flex gap-1">
                          <button type="button" disabled={index === 0} onClick={() => moveChild('requirement', index, -1)} className="rounded-md px-2 text-slate-600 disabled:opacity-30" aria-label="Move item up">â†‘</button>
                          <button type="button" disabled={index === selectedVisa.requirements.length - 1} onClick={() => moveChild('requirement', index, 1)} className="rounded-md px-2 text-slate-600 disabled:opacity-30" aria-label="Move item down">â†“</button>
                          <button type="button" onClick={() => removeChild('requirement', index)} className="rounded-md px-2 text-red-700" aria-label="Delete item"><X size={15} /></button>
                        </div>
                      </div>
                      <input maxLength={200} className={inputClass} value={item.title} onChange={(event) => updateChild('requirement', index, 'title', event.target.value)} placeholder={item.kind === 'DOCUMENT' ? 'Document name' : 'Requirement title'} />
                      <textarea rows={2} maxLength={10000} className={inputClass} value={item.details} onChange={(event) => updateChild('requirement', index, 'details', event.target.value)} placeholder="Details (optional)" />
                      <label className="flex items-center gap-2 text-xs text-slate-600">
                        <input type="checkbox" checked={item.isRequired} onChange={(event) => updateChild('requirement', index, 'isRequired', event.target.checked)} className="accent-[#087653]" />
                        Required
                      </label>
                    </div>
                  ))}
                </section>

                <section className="space-y-3 rounded-xl border border-slate-200 p-4">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-semibold text-slate-800">Application Steps</h3>
                      <p className="mt-1 text-[10px] text-slate-500">Add only verified steps in the order applicants should follow.</p>
                    </div>
                    <button type="button" onClick={() => updateSelected('steps', [...selectedVisa.steps, { title: '', description: '' }])} className="rounded-lg bg-emerald-50 px-3 py-2 text-xs font-semibold text-[#087653]">
                      Add Step
                    </button>
                  </div>
                  {selectedVisa.steps.length === 0 && <p className="text-xs text-slate-500">No application steps added.</p>}
                  {selectedVisa.steps.map((step, index) => (
                    <div key={index} className="space-y-2 rounded-lg bg-slate-50 p-3">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-slate-600">Step {index + 1}</span>
                        <div className="flex gap-1">
                          <button type="button" disabled={index === 0} onClick={() => moveChild('step', index, -1)} className="rounded-md px-2 text-slate-600 disabled:opacity-30" aria-label="Move step up">â†‘</button>
                          <button type="button" disabled={index === selectedVisa.steps.length - 1} onClick={() => moveChild('step', index, 1)} className="rounded-md px-2 text-slate-600 disabled:opacity-30" aria-label="Move step down">â†“</button>
                          <button type="button" onClick={() => removeChild('step', index)} className="rounded-md px-2 text-red-700" aria-label="Delete step"><X size={15} /></button>
                        </div>
                      </div>
                      <input maxLength={200} className={inputClass} value={step.title} onChange={(event) => updateChild('step', index, 'title', event.target.value)} placeholder="Step title" />
                      <textarea rows={3} maxLength={10000} className={inputClass} value={step.description} onChange={(event) => updateChild('step', index, 'description', event.target.value)} placeholder="Verified step description" />
                    </div>
                  ))}
                </section>

                {selectedVisa.id && (
                  <div>
                    <label className={labelClass}>Status</label>
                    <select className={inputClass} value={selectedVisa.status} disabled={selectedVisa.status === 'ARCHIVED'} onChange={(event) => updateSelected('status', event.target.value)}>
                      <option value="DRAFT">DRAFT</option>
                      <option value="PUBLISHED">PUBLISHED</option>
                    </select>
                  </div>
                )}
                <div className="rounded-xl bg-blue-50 p-3 text-xs leading-5 text-blue-900">
                  Confirm fees, processing times, work rights and statutory requirements with an official immigration source before publishing.
                </div>
              </div>

              <div className="sticky bottom-0 flex gap-2 border-t border-slate-100 bg-white p-4">
                <button type="button" disabled={saving} onClick={closeEditor} className="flex-1 rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50">
                  Discard
                </button>
                {selectedVisa.status !== 'ARCHIVED' && (
                  <button type="submit" disabled={saving} className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#075b3b] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#06482f] disabled:opacity-50">
                    <Check size={16} />{saving ? 'Savingâ€¦' : showAddForm ? 'Create Draft' : 'Save Changes'}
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
