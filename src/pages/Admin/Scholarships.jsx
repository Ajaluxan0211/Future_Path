import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Archive,
  Award,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  CircleDollarSign,
  Download,
  Globe2,
  GraduationCap,
  Pencil,
  Plus,
  Search,
  TrendingUp,
  Upload,
  X,
} from 'lucide-react'
import API_URL from '../../config/api'
import useDialogFocus from '../../hooks/useDialogFocus'

const pageSize = 12
const inputClass =
  'w-full rounded-xl border border-slate-200 bg-[#eff4ff] px-3 py-2.5 text-sm text-slate-800 outline-none transition focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100'

function safeMessage(status) {
  if (status === 401) return 'Your session has expired. Sign in again and retry.'
  if (status === 403) return 'Administrator access is required for this action.'
  if (status === 404) return 'This scholarship could not be found. Refresh the list and retry.'
  if (status === 409) return 'A scholarship with this name already exists.'
  if (status === 400) return 'Some scholarship details or relationships are invalid. Review the form and retry.'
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
    if (value !== '' && value !== null && value !== undefined) params.set(key, String(value))
  })
  return params.toString()
}

function slugify(value) {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'scholarship'
}

function parseCsv(text) {
  const rows = []
  let row = []
  let cell = ''
  let quoted = false
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index]
    if (char === '"') {
      if (quoted && text[index + 1] === '"') {
        cell += '"'
        index += 1
      } else {
        quoted = !quoted
      }
    } else if (char === ',' && !quoted) {
      row.push(cell)
      cell = ''
    } else if ((char === '\n' || char === '\r') && !quoted) {
      if (char === '\r' && text[index + 1] === '\n') index += 1
      row.push(cell)
      if (row.some((value) => value.trim())) rows.push(row)
      row = []
      cell = ''
    } else {
      cell += char
    }
  }
  row.push(cell)
  if (row.some((value) => value.trim())) rows.push(row)
  return rows
}

function emptyScholarship() {
  return {
    id: null,
    slug: '',
    name: '',
    provider: '',
    fundingType: '',
    fundingAmount: '',
    fundingCurrency: '',
    eligibility: '',
    applicationInformation: '',
    applicationUrl: '',
    deadline: '',
    isGlobal: false,
    countryIds: [],
    universityIds: [],
    status: 'DRAFT',
  }
}

function toForm(item) {
  if (!item) return emptyScholarship()
  return {
    id: item.id,
    slug: item.slug || '',
    name: item.name || '',
    provider: item.provider || '',
    fundingType: item.fundingType || '',
    fundingAmount: item.fundingAmount == null ? '' : String(item.fundingAmount),
    fundingCurrency: item.fundingCurrency || '',
    eligibility: item.eligibility || '',
    applicationInformation: item.applicationInformation || '',
    applicationUrl: item.applicationUrl || '',
    deadline: item.deadline ? String(item.deadline).slice(0, 10) : '',
    isGlobal: Boolean(item.isGlobal),
    countryIds: [...new Set((item.countries || []).map((relation) => relation.countryId))],
    universityIds: [...new Set((item.universities || []).map((relation) => relation.universityId))],
    status: item.status || 'DRAFT',
  }
}

function formatDate(value) {
  if (!value) return 'No deadline'
  const datePart = String(value).slice(0, 10)
  const date = new Date(datePart + 'T00:00:00.000Z')
  if (Number.isNaN(date.getTime())) return 'Invalid date'
  return new Intl.DateTimeFormat('en', {
    month: 'short',
    day: '2-digit',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date)
}

function getCountryNames(item) {
  const names = [...new Set((item.countries || []).map((relation) => relation.country?.name).filter(Boolean))]
  if (item.isGlobal) {
    return names.length ? 'Worldwide Â· country links: ' + names.join(', ') : 'Worldwide'
  }
  if (names.length) return names.join(', ')
  const universityCountries = [...new Set((item.universities || []).map((relation) => relation.university?.country?.name).filter(Boolean))]
  return universityCountries.length ? universityCountries.join(', ') + ' (via universities)' : 'â€”'
}

function getUniversityNames(item) {
  return (item.universities || [])
    .map((relation) => relation.university?.name)
    .filter(Boolean)
}

function formatFunding(item) {
  if (item.fundingAmount == null) return 'Amount not specified'
  return (item.fundingCurrency || '') + ' ' + Number(item.fundingAmount).toLocaleString()
}

function MetricCard({ icon: Icon, label, value, note, tone = 'green' }) {
  const tones = {
    green: 'bg-emerald-100 text-emerald-800',
    red: 'bg-amber-100 text-amber-800',
    blue: 'bg-blue-100 text-blue-800',
    mint: 'bg-slate-100 text-slate-700',
  }
  return (
    <div className="rounded-2xl border border-slate-100 bg-white p-4 shadow-sm sm:p-5">
      <div className="flex items-start justify-between gap-2">
        <p className="text-xs font-semibold text-slate-600">{label}</p>
        <span className={'rounded-xl p-2 ' + tones[tone]}><Icon size={18} /></span>
      </div>
      <p className="mt-3 text-3xl font-bold tracking-tight text-emerald-950">{value}</p>
      <p className="mt-2 text-[11px] text-slate-500">{note}</p>
    </div>
  )
}

function StatusBadge({ status }) {
  const styles = {
    DRAFT: 'bg-blue-100 text-blue-700',
    PUBLISHED: 'bg-emerald-100 text-emerald-800',
    ARCHIVED: 'bg-slate-200 text-slate-700',
  }
  return (
    <span className={'inline-flex whitespace-nowrap rounded-full px-2.5 py-1 text-[11px] font-semibold ' + (styles[status] || styles.DRAFT)}>
      {status}
    </span>
  )
}

export default function Scholarships() {
  const [scholarships, setScholarships] = useState([])
  const [countries, setCountries] = useState([])
  const [allUniversities, setAllUniversities] = useState([])
  const [search, setSearch] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [countryFilter, setCountryFilter] = useState('')
  const [universityFilter, setUniversityFilter] = useState('')
  const [fundingTypeFilter, setFundingTypeFilter] = useState('')
  const [statusFilter, setStatusFilter] = useState('UNARCHIVED')
  const [sortBy, setSortBy] = useState('deadline')
  const [page, setPage] = useState(1)
  const [pagination, setPagination] = useState({ total: 0, totalPages: 0 })
  const [metrics, setMetrics] = useState(null)
  const [selectedIds, setSelectedIds] = useState([])
  const [editing, setEditing] = useState(null)
  const [isAdding, setIsAdding] = useState(false)
  const [activeDetailTab, setActiveDetailTab] = useState('Details')
  const [notice, setNotice] = useState(null)
  const [loading, setLoading] = useState(true)
  const [countriesLoading, setCountriesLoading] = useState(true)
  const [universitiesLoading, setUniversitiesLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [importing, setImporting] = useState(false)
  const [bulkUpdating, setBulkUpdating] = useState(false)
  const [opening, setOpening] = useState(false)
  const [error, setError] = useState('')
  const [countriesError, setCountriesError] = useState('')
  const [universitiesError, setUniversitiesError] = useState('')
  const [refreshKey, setRefreshKey] = useState(0)
  const [universitySearch, setUniversitySearch] = useState('')
  const importRef = useRef(null)
  const savingRef = useRef(false)
  const archivingRef = useRef(new Set())
  const [archivingIds, setArchivingIds] = useState([])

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
          setCountriesError(requestError.message)
          setCountriesLoading(false)
        }
      })
    return () => controller.abort()
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    const loadUniversities = async () => {
      try {
        let currentPage = 1
        let totalPages = 1
        const all = []
        while (currentPage <= totalPages) {
          const params = queryString({ page: currentPage, pageSize: 100, status: 'ALL', sortBy: 'name' })
          const body = await apiRequest('/api/admin/universities?' + params, { signal: controller.signal })
          all.push(...(Array.isArray(body?.universities) ? body.universities : []))
          totalPages = body?.pagination?.totalPages || 1
          currentPage += 1
        }
        setAllUniversities(all)
        setUniversitiesLoading(false)
      } catch (requestError) {
        if (requestError.name !== 'AbortError') {
          setUniversitiesError(requestError.message)
          setUniversitiesLoading(false)
        }
      }
    }
    loadUniversities()
    return () => controller.abort()
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    const params = queryString({
      page,
      pageSize,
      q: debouncedSearch,
      countryId: countryFilter,
      universityId: universityFilter,
      fundingType: fundingTypeFilter.trim(),
      status: statusFilter,
      sortBy,
    })
    apiRequest('/api/admin/scholarships?' + params, { signal: controller.signal })
      .then((body) => {
        setScholarships(Array.isArray(body?.scholarships) ? body.scholarships : [])
        setPagination(body?.pagination || { total: 0, totalPages: 0 })
        setError('')
        setLoading(false)
        setSelectedIds([])
      })
      .catch((requestError) => {
        if (requestError.name !== 'AbortError') {
          setError(requestError.message)
          setLoading(false)
        }
      })
    return () => controller.abort()
  }, [page, debouncedSearch, countryFilter, universityFilter, fundingTypeFilter, statusFilter, sortBy, refreshKey])

  useEffect(() => {
    const controller = new AbortController()
    Promise.all(['ALL', 'DRAFT', 'PUBLISHED', 'ARCHIVED'].map((status) => {
      const params = queryString({ page: 1, pageSize: 1, status })
      return apiRequest('/api/admin/scholarships?' + params, { signal: controller.signal })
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

  const filteredUniversityOptions = useMemo(() => {
    const term = universitySearch.trim().toLowerCase()
    if (!term) return allUniversities
    return allUniversities.filter((university) =>
      [university.name, university.country?.name].some((value) => String(value || '').toLowerCase().includes(term)),
    )
  }, [allUniversities, universitySearch])

  function changeFilter(setter, value) {
    setter(value)
    setPage(1)
    setLoading(true)
  }

  function clearFilters() {
    setSearch('')
    setCountryFilter('')
    setUniversityFilter('')
    setFundingTypeFilter('')
    setStatusFilter('UNARCHIVED')
    setSortBy('deadline')
    setPage(1)
    setLoading(true)
  }

  function showNotice(type, message) {
    setNotice({ type, text: message })
  }

  function openAddPanel() {
    setIsAdding(true)
    setEditing(emptyScholarship())
    setActiveDetailTab('Details')
    setUniversitySearch('')
    setNotice(null)
  }

  async function openEdit(item) {
    setOpening(true)
    setNotice(null)
    try {
      const body = await apiRequest('/api/admin/scholarships/' + encodeURIComponent(item.id))
      setEditing(toForm(body?.scholarship))
      setIsAdding(false)
      setActiveDetailTab('Details')
      setUniversitySearch('')
    } catch (requestError) {
      showNotice('error', requestError.message)
    } finally {
      setOpening(false)
    }
  }

  function closeEditor() {
    if (saving) return
    setEditing(null)
    setIsAdding(false)
  }

  const editorDialogRef = useDialogFocus(Boolean(editing), closeEditor)

  function updateField(field, value) {
    setEditing((current) => ({ ...current, [field]: value }))
  }

  function toggleRelation(field, id) {
    setEditing((current) => ({
      ...current,
      [field]: current[field].includes(id)
        ? current[field].filter((item) => item !== id)
        : [...new Set([...current[field], id])],
    }))
  }

  function buildPayload() {
    const name = editing.name.trim()
    if (!name) return { error: 'Scholarship name is required.' }
    const amount = editing.fundingAmount === '' ? null : Number(editing.fundingAmount)
    if (amount !== null && (!Number.isFinite(amount) || amount < 0)) {
      return { error: 'Enter a valid non-negative funding amount.' }
    }
    const currency = editing.fundingCurrency.trim().toUpperCase()
    if ((amount !== null) !== Boolean(currency)) {
      return { error: 'Enter both a funding amount and currency, or leave both blank.' }
    }
    if (currency && !/^[A-Z]{3}$/.test(currency)) {
      return { error: 'Enter a three-letter funding currency code.' }
    }
    const countryIds = [...new Set(editing.countryIds)]
    const universityIds = [...new Set(editing.universityIds)]
    if (!editing.isGlobal && countryIds.length === 0 && universityIds.length === 0) {
      return { error: 'Select Worldwide or associate at least one country or university.' }
    }
    if (editing.deadline && !/^\d{4}-\d{2}-\d{2}$/.test(editing.deadline)) {
      return { error: 'Enter a valid deadline date.' }
    }
    const payload = {
      name,
      slug: editing.slug || slugify(name),
      provider: editing.provider.trim() || null,
      fundingType: editing.fundingType.trim() || null,
      fundingAmount: amount,
      fundingCurrency: amount === null ? null : currency,
      eligibility: editing.eligibility.trim() || null,
      applicationInformation: editing.applicationInformation.trim() || null,
      applicationUrl: editing.applicationUrl.trim() || null,
      deadline: editing.deadline || null,
      isGlobal: Boolean(editing.isGlobal),
      countryIds,
      universityIds,
    }
    if (editing.id) payload.status = editing.status
    return { payload }
  }

  async function saveScholarship(event) {
    event.preventDefault()
    if (!editing || savingRef.current) return
    const { payload, error: validationError } = buildPayload()
    if (validationError) {
      showNotice('error', validationError)
      return
    }
    savingRef.current = true
    setSaving(true)
    setNotice(null)
    try {
      const creating = !editing.id
      await apiRequest(
        creating
          ? '/api/admin/scholarships'
          : '/api/admin/scholarships/' + encodeURIComponent(editing.id),
        {
          method: creating ? 'POST' : 'PATCH',
          body: JSON.stringify(payload),
        },
      )
      setEditing(null)
      setIsAdding(false)
      showNotice('success', creating ? 'Scholarship created as a draft.' : 'Scholarship changes saved successfully.')
      setLoading(true)
      setRefreshKey((current) => current + 1)
    } catch (requestError) {
      showNotice('error', requestError.message)
    } finally {
      savingRef.current = false
      setSaving(false)
    }
  }

  async function archiveScholarship(item) {
    if (archivingRef.current.has(item.id)) return
    const confirmed = window.confirm(
      'Archive â€œ' + item.name + 'â€? It will be hidden from public scholarship listings.',
    )
    if (!confirmed) return
    archivingRef.current.add(item.id)
    setArchivingIds((current) => [...current, item.id])
    setNotice(null)
    try {
      await apiRequest('/api/admin/scholarships/' + encodeURIComponent(item.id), { method: 'DELETE' })
      showNotice('success', 'Scholarship archived successfully.')
      setLoading(true)
      setRefreshKey((current) => current + 1)
    } catch (requestError) {
      showNotice('error', requestError.message)
    } finally {
      archivingRef.current.delete(item.id)
      setArchivingIds((current) => current.filter((id) => id !== item.id))
    }
  }

  function toggleSelected(id) {
    setSelectedIds((current) =>
      current.includes(id) ? current.filter((selectedId) => selectedId !== id) : [...current, id],
    )
  }

  function toggleAll() {
    const visibleIds = scholarships.map((item) => item.id)
    const allVisibleSelected = visibleIds.length > 0 && visibleIds.every((id) => selectedIds.includes(id))
    setSelectedIds((current) =>
      allVisibleSelected
        ? current.filter((id) => !visibleIds.includes(id))
        : [...new Set([...current, ...visibleIds])],
    )
  }

  async function updateSelectedStatus(status) {
    if (bulkUpdating || selectedIds.length === 0) return
    setBulkUpdating(true)
    setNotice(null)
    const results = await Promise.allSettled(
      selectedIds.map((id) =>
        apiRequest('/api/admin/scholarships/' + encodeURIComponent(id), {
          method: 'PATCH',
          body: JSON.stringify({ status }),
        }),
      ),
    )
    const succeeded = results.filter((result) => result.status === 'fulfilled').length
    const failed = results.length - succeeded
    showNotice(failed ? 'error' : 'success',
      failed
        ? succeeded + ' record(s) updated; ' + failed + ' could not be updated.'
        : 'Selected scholarships updated to ' + status + '.',
    )
    setBulkUpdating(false)
    setLoading(true)
    setRefreshKey((current) => current + 1)
  }

  async function loadAllFilteredScholarships() {
    let currentPage = 1
    let totalPages = 1
    const all = []
    while (currentPage <= totalPages) {
      const params = queryString({
        page: currentPage,
        pageSize: 100,
        q: debouncedSearch,
        countryId: countryFilter,
        universityId: universityFilter,
        fundingType: fundingTypeFilter.trim(),
        status: statusFilter,
        sortBy,
      })
      const body = await apiRequest('/api/admin/scholarships?' + params)
      all.push(...(Array.isArray(body?.scholarships) ? body.scholarships : []))
      totalPages = body?.pagination?.totalPages || 1
      currentPage += 1
    }
    return all
  }

  async function exportCSV() {
    try {
      const all = await loadAllFilteredScholarships()
      const rows = [
        ['name', 'slug', 'provider', 'fundingType', 'fundingAmount', 'fundingCurrency', 'eligibility', 'applicationInformation', 'applicationUrl', 'deadline', 'isGlobal', 'countryIds', 'countryNames', 'universityIds', 'universityNames', 'status'],
        ...all.map((item) => [
          item.name,
          item.slug,
          item.provider || '',
          item.fundingType || '',
          item.fundingAmount ?? '',
          item.fundingCurrency || '',
          item.eligibility || '',
          item.applicationInformation || '',
          item.applicationUrl || '',
          item.deadline ? String(item.deadline).slice(0, 10) : '',
          item.isGlobal ? 'true' : 'false',
          (item.countries || []).map((relation) => relation.countryId).join(';'),
          (item.countries || []).map((relation) => relation.country?.name).filter(Boolean).join(';'),
          (item.universities || []).map((relation) => relation.universityId).join(';'),
          getUniversityNames(item).join(';'),
          item.status,
        ]),
      ]
      const csv = rows
        .map((row) => row.map((value) => '"' + String(value ?? '').replaceAll('"', '""') + '"').join(','))
        .join('\n')
      const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }))
      const link = document.createElement('a')
      link.href = url
      link.download = 'agency-scholarships.csv'
      link.click()
      URL.revokeObjectURL(url)
      showNotice('success', 'Scholarship CSV exported.')
    } catch (requestError) {
      showNotice('error', requestError.message)
    }
  }

  async function importCSV(event) {
    const file = event.target.files?.[0]
    if (!file || importing) return
    setImporting(true)
    setNotice(null)
    try {
      const text = await file.text()
      const records = parseCsv(text)
      if (records.length < 2) throw new Error('The CSV file contains no scholarship records.')
      const headers = records[0].map((value, index) =>
        (index === 0 ? value.replace(/^\uFEFF/, '') : value).trim().toLowerCase(),
      )
      const expected = ['name', 'isglobal', 'countryids', 'universityids']
      if (!expected.every((header) => headers.includes(header))) {
        throw new Error('Use the exported CSV columns, including name, isGlobal, countryIds and universityIds.')
      }
      let succeeded = 0
      let failed = 0
      for (const record of records.slice(1)) {
        const row = Object.fromEntries(headers.map((header, index) => [header, record[index] || '']))
        const value = (key) => String(row[key] ?? '').trim()
        const splitIds = (value) => [...new Set(String(value || '').split(/[;|]/).map((id) => id.trim()).filter(Boolean))]
        const isGlobalText = value('isglobal').toLowerCase()
        const payload = {
          name: value('name'),
          slug: value('slug') || slugify(value('name')),
          provider: value('provider') || null,
          fundingType: value('fundingtype') || null,
          fundingAmount: value('fundingamount') === '' ? null : Number(value('fundingamount')),
          fundingCurrency: value('fundingcurrency') || null,
          eligibility: value('eligibility') || null,
          applicationInformation: value('applicationinformation') || null,
          applicationUrl: value('applicationurl') || null,
          deadline: value('deadline') || null,
          isGlobal: isGlobalText === 'true',
          countryIds: splitIds(value('countryids')),
          universityIds: splitIds(value('universityids')),
        }
        try {
          await apiRequest('/api/admin/scholarships', {
            method: 'POST',
            body: JSON.stringify(payload),
          })
          succeeded += 1
        } catch {
          failed += 1
        }
      }
      setLoading(true)
      setRefreshKey((current) => current + 1)
      showNotice(failed ? 'error' : 'success',
        failed
          ? succeeded + ' CSV row(s) imported as drafts; ' + failed + ' row(s) were rejected.'
          : succeeded + ' CSV row(s) imported as drafts.',
      )
    } catch (requestError) {
      showNotice('error', requestError.message)
    } finally {
      setImporting(false)
      event.target.value = ''
    }
  }

  const totalPages = Math.max(1, pagination.totalPages || 0)
  const rangeStart = pagination.total ? (page - 1) * pageSize + 1 : 0
  const rangeEnd = Math.min(page * pageSize, pagination.total || 0)
  const tabs = [
    { label: 'All', value: 'UNARCHIVED', count: metrics ? metrics.total - metrics.archived : null },
    { label: 'Drafts', value: 'DRAFT', count: metrics?.drafts ?? null },
    { label: 'Published', value: 'PUBLISHED', count: metrics?.published ?? null },
    { label: 'Archived', value: 'ARCHIVED', count: metrics?.archived ?? null },
  ]

  return (
    <div className="min-h-screen bg-[#f3f6ff] px-4 py-5 text-slate-900 sm:px-6 lg:px-7">
      {notice && (
        <div className={'fixed right-5 top-5 z-[100] flex max-w-[min(90vw,34rem)] items-center gap-2 rounded-xl px-4 py-3 text-sm font-medium text-white shadow-xl ' + (notice.type === 'success' ? 'bg-emerald-950' : 'bg-red-800')} role="status">
          <Check size={17} />
          <span>{notice.text}</span>
          <button onClick={() => setNotice(null)} aria-label="Dismiss message"><X size={15} /></button>
        </div>
      )}

      <div className="mx-auto max-w-[1600px]">
        <div className="mb-5 flex flex-col justify-between gap-4 xl:flex-row xl:items-center">
          <div className="flex items-start gap-3">
            <div className="rounded-xl bg-[#dce8f0] p-3 text-emerald-950"><Award size={23} /></div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-2xl font-bold tracking-tight">Scholarship Management</h1>
                <span className="rounded-full bg-emerald-100 px-2.5 py-1 text-[11px] font-semibold text-emerald-800">
                  {metrics ? metrics.published.toLocaleString() + ' Published' : 'Scholarships'}
                </span>
              </div>
              <p className="mt-1 max-w-2xl text-sm leading-6 text-slate-600">
                Manage scholarship funding, eligibility, application information and country or university relationships.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={exportCSV} className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold hover:bg-slate-50">
              <Download size={16} />Export CSV
            </button>
            <button type="button" disabled={importing} onClick={() => importRef.current?.click()} className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold hover:bg-slate-50 disabled:opacity-50">
              <Upload size={16} />{importing ? 'Importingâ€¦' : 'Import CSV'}
            </button>
            <input ref={importRef} type="file" accept=".csv,text/csv" className="hidden" onChange={importCSV} />
            <button type="button" onClick={openAddPanel} className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-950 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-900">
              <Plus size={17} />Add Scholarship
            </button>
          </div>
        </div>

        <div className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <MetricCard icon={Award} label="Total Scholarships" value={metrics ? metrics.total.toLocaleString() : 'â€”'} note="All statuses" />
          <MetricCard icon={CalendarDays} label="Draft Scholarships" value={metrics ? metrics.drafts.toLocaleString() : 'â€”'} note="Not public" tone="red" />
          <MetricCard icon={TrendingUp} label="Published Scholarships" value={metrics ? metrics.published.toLocaleString() : 'â€”'} note="Public visibility rules apply" tone="blue" />
          <MetricCard icon={Archive} label="Archived Scholarships" value={metrics ? metrics.archived.toLocaleString() : 'â€”'} note="Hidden from public" tone="mint" />
        </div>

        {(error || countriesError || universitiesError) && (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-100 bg-red-50 px-4 py-3 text-sm text-red-800">
            <span>{error || countriesError || universitiesError}</span>
            {error && <button onClick={() => { setLoading(true); setRefreshKey((current) => current + 1) }} className="font-semibold underline">Retry</button>}
          </div>
        )}

        <div className="mb-4 rounded-2xl border border-slate-100 bg-white p-3 shadow-sm">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-[minmax(220px,1.5fr)_repeat(5,minmax(120px,1fr))]">
            <div className="relative">
              <Search size={17} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
              <input value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); setLoading(true) }} placeholder="Search scholarship..." className={inputClass + ' pl-9'} />
            </div>
            <select value={countryFilter} onChange={(event) => changeFilter(setCountryFilter, event.target.value)} className={inputClass} aria-label="Filter by country">
              <option value="">All Countries</option>
              {countries.map((country) => <option key={country.id} value={country.id}>{country.name}</option>)}
            </select>
            <select value={universityFilter} onChange={(event) => changeFilter(setUniversityFilter, event.target.value)} className={inputClass} aria-label="Filter by university" disabled={universitiesLoading}>
              <option value="">All Universities</option>
              {allUniversities.map((university) => (
                <option key={university.id} value={university.id}>
                  {university.name}{university.country?.name ? ' Â· ' + university.country.name : ''}
                </option>
              ))}
            </select>
            <input value={fundingTypeFilter} onChange={(event) => changeFilter(setFundingTypeFilter, event.target.value)} placeholder="Funding type" aria-label="Filter by funding type" className={inputClass} />
            <select value={sortBy} onChange={(event) => changeFilter(setSortBy, event.target.value)} className={inputClass} aria-label="Sort scholarships">
              <option value="deadline">Sort: Deadline</option>
              <option value="name">Sort: Name Aâ€“Z</option>
              <option value="fundingAmount">Sort: Funding amount</option>
              <option value="recent">Sort: Recently updated</option>
            </select>
            <button type="button" onClick={clearFilters} className={inputClass + ' px-3'}>Clear Filters</button>
          </div>
        </div>

        <div className="mb-4 flex flex-wrap items-center gap-2">
          {tabs.map((tab) => (
            <button
              key={tab.value}
              type="button"
              onClick={() => changeFilter(setStatusFilter, tab.value)}
              className={'rounded-full border px-4 py-2 text-sm font-medium transition ' + (statusFilter === tab.value ? 'border-emerald-950 bg-emerald-950 text-white' : 'border-slate-200 bg-white text-slate-700 hover:border-emerald-300')}
            >
              {tab.label}{tab.count == null ? '' : ' (' + Math.max(0, tab.count) + ')'}
            </button>
          ))}
        </div>

        {selectedIds.length > 0 && (
          <div className="mb-4 flex flex-wrap items-center gap-3 rounded-xl border border-emerald-100 bg-emerald-50 p-3">
            <span className="text-sm font-semibold text-emerald-950">{selectedIds.length} selected</span>
            <button type="button" disabled={bulkUpdating} onClick={() => updateSelectedStatus('PUBLISHED')} className="rounded-lg bg-white px-3 py-2 text-xs font-semibold text-emerald-800 disabled:opacity-50">Publish</button>
            <button type="button" disabled={bulkUpdating} onClick={() => updateSelectedStatus('DRAFT')} className="rounded-lg bg-white px-3 py-2 text-xs font-semibold text-slate-700 disabled:opacity-50">Move to Draft</button>
            <button type="button" onClick={() => setSelectedIds([])} className="ml-auto text-xs font-medium text-slate-600">Clear selection</button>
          </div>
        )}

        <div className="overflow-hidden rounded-2xl border border-slate-100 bg-white shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1050px] border-collapse text-left text-sm">
              <thead className="bg-[#eef3ff] text-[10px] uppercase tracking-wider text-slate-700">
                <tr>
                  <th className="w-11 px-4 py-4">
                    <input type="checkbox" aria-label="Select all visible scholarships" checked={scholarships.length > 0 && scholarships.every((item) => selectedIds.includes(item.id))} onChange={toggleAll} />
                  </th>
                  <th className="px-3 py-4 font-bold">Scholarship</th>
                  <th className="px-3 py-4 font-bold">Provider</th>
                  <th className="px-3 py-4 font-bold">Countries</th>
                  <th className="px-3 py-4 font-bold">Universities</th>
                  <th className="px-3 py-4 font-bold">Funding</th>
                  <th className="px-3 py-4 font-bold">Deadline</th>
                  <th className="px-3 py-4 font-bold">Status</th>
                  <th className="px-3 py-4 font-bold">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr><td colSpan={9} className="px-4 py-12 text-center text-sm text-slate-500">Loading scholarshipsâ€¦</td></tr>
                ) : scholarships.length === 0 ? (
                  <tr><td colSpan={9} className="px-4 py-12 text-center text-sm text-slate-500">No scholarships match your filters.</td></tr>
                ) : scholarships.map((item) => (
                  <tr key={item.id} className={'transition hover:bg-emerald-50/40 ' + (selectedIds.includes(item.id) ? 'bg-emerald-50' : '')}>
                    <td className="px-4 py-4">
                      <input type="checkbox" aria-label={'Select ' + item.name} checked={selectedIds.includes(item.id)} onChange={() => toggleSelected(item.id)} className="h-4 w-4 accent-emerald-800" />
                    </td>
                    <td className="px-3 py-4">
                      <div className="flex min-w-[190px] items-center gap-3">
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-900"><GraduationCap size={17} /></span>
                        <div>
                          <p className="text-sm font-semibold text-slate-900">{item.name}</p>
                          <p className="mt-1 text-xs text-slate-500">{item.fundingType || 'Funding type not specified'}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-3 py-4 text-sm text-slate-600">{item.provider || 'â€”'}</td>
                    <td className="max-w-[230px] px-3 py-4 text-xs text-slate-700">
                      <span className="inline-flex items-start gap-1.5">
                        {item.isGlobal && <Globe2 size={13} className="mt-0.5 shrink-0 text-emerald-800" />}
                        {getCountryNames(item)}
                      </span>
                    </td>
                    <td className="max-w-[220px] px-3 py-4 text-xs text-slate-700">
                      {getUniversityNames(item).length ? getUniversityNames(item).join(', ') : 'â€”'}
                    </td>
                    <td className="whitespace-nowrap px-3 py-4 text-sm font-semibold text-emerald-950">{formatFunding(item)}</td>
                    <td className="whitespace-nowrap px-3 py-4 text-xs text-slate-600">{formatDate(item.deadline)}</td>
                    <td className="px-3 py-4"><StatusBadge status={item.status} /></td>
                    <td className="whitespace-nowrap px-3 py-4">
                      <div className="flex items-center gap-1">
                        <button disabled={opening} onClick={() => openEdit(item)} className="rounded-lg p-2 text-emerald-800 hover:bg-emerald-50 disabled:opacity-40" aria-label={'Edit ' + item.name}>
                          <Pencil size={15} />
                        </button>
                        {item.status !== 'ARCHIVED' && (
                          <button disabled={archivingIds.includes(item.id)} onClick={() => archiveScholarship(item)} className="rounded-lg px-2 py-1 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50">{archivingIds.includes(item.id) ? 'Archivingâ€¦' : 'Archive'}</button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex flex-col gap-3 border-t border-slate-100 px-4 py-3 text-xs text-slate-500 sm:flex-row sm:items-center sm:justify-between">
            <span>Showing {rangeStart}â€“{rangeEnd} of {pagination.total.toLocaleString()} scholarships</span>
            <div className="flex items-center gap-2">
              <button disabled={page <= 1 || loading} onClick={() => { setPage((current) => current - 1); setLoading(true) }} className="rounded-lg border border-slate-200 px-3 py-2 disabled:opacity-40" aria-label="Previous page"><ChevronLeft size={14} /></button>
              <span className="rounded-lg bg-emerald-950 px-3 py-2 font-semibold text-white">{page} / {totalPages}</span>
              <button disabled={page >= totalPages || loading} onClick={() => { setPage((current) => current + 1); setLoading(true) }} className="rounded-lg border border-slate-200 px-3 py-2 disabled:opacity-40" aria-label="Next page"><ChevronRight size={14} /></button>
            </div>
          </div>
        </div>
      </div>

      {editing && (
        <div className="fixed inset-0 z-50 flex justify-end bg-slate-950/30">
          <button type="button" aria-label="Close scholarship editor" aria-hidden="true" tabIndex={-1} onClick={closeEditor} className="absolute inset-0" />
          <aside ref={editorDialogRef} role="dialog" aria-modal="true" aria-labelledby="scholarship-editor-title" tabIndex={-1} className="relative z-10 flex h-full w-full max-w-md flex-col overflow-y-auto bg-white shadow-2xl">
            <div className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-100 bg-[#f3f6ff] px-5 py-4">
              <div>
                <h2 id="scholarship-editor-title" className="font-bold text-slate-900">{isAdding ? 'Add Scholarship' : 'Edit Scholarship'}</h2>
                <p className="mt-1 text-xs text-slate-500">{isAdding ? 'New scholarships start as drafts.' : 'Update scholarship information.'}</p>
              </div>
              <button type="button" onClick={closeEditor} aria-label="Close panel" className="flex min-h-11 min-w-11 items-center justify-center rounded-lg p-2 hover:bg-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-800"><X size={18} /></button>
            </div>

            <div className="border-b border-slate-100 px-5 pt-3">
              <div className="flex gap-2 overflow-x-auto">
                {['Details', 'Eligibility', 'Application', 'Media'].map((tab) => (
                  <button key={tab} type="button" onClick={() => setActiveDetailTab(tab)} className={'whitespace-nowrap border-b-2 px-3 py-2 text-xs font-semibold ' + (activeDetailTab === tab ? 'border-emerald-900 text-emerald-950' : 'border-transparent text-slate-500')}>
                    {tab}
                  </button>
                ))}
              </div>
            </div>

            <form onSubmit={saveScholarship} className="flex min-h-0 flex-1 flex-col">
              <div className="flex-1 space-y-4 overflow-y-auto px-5 py-5">
                {activeDetailTab === 'Details' && (
                  <>
                    <label className="block">
                      <span className="mb-1.5 block text-xs font-semibold text-slate-700">Scholarship Name *</span>
                      <input required maxLength={240} value={editing.name} onChange={(event) => updateField('name', event.target.value)} className={inputClass} />
                    </label>
                    <label className="block">
                      <span className="mb-1.5 block text-xs font-semibold text-slate-700">Provider / Organization</span>
                      <input maxLength={240} value={editing.provider} onChange={(event) => updateField('provider', event.target.value)} className={inputClass} />
                    </label>
                    <label className="block">
                      <span className="mb-1.5 block text-xs font-semibold text-slate-700">Funding Type</span>
                      <input maxLength={100} value={editing.fundingType} onChange={(event) => updateField('fundingType', event.target.value)} className={inputClass} placeholder="Enter source-verified funding type" />
                    </label>
                    <div className="grid grid-cols-2 gap-3">
                      <label>
                        <span className="mb-1.5 block text-xs font-semibold text-slate-700">Funding Amount</span>
                        <input type="number" min="0" step="0.01" value={editing.fundingAmount} onChange={(event) => updateField('fundingAmount', event.target.value)} className={inputClass} />
                      </label>
                      <label>
                        <span className="mb-1.5 block text-xs font-semibold text-slate-700">Currency</span>
                        <input maxLength={3} value={editing.fundingCurrency} onChange={(event) => updateField('fundingCurrency', event.target.value.toUpperCase())} className={inputClass} placeholder="e.g. USD" />
                      </label>
                    </div>
                    <label className="block">
                      <span className="mb-1.5 block text-xs font-semibold text-slate-700">Application Deadline</span>
                      <input type="date" value={editing.deadline} onChange={(event) => updateField('deadline', event.target.value)} className={inputClass} />
                    </label>
                  </>
                )}

                {activeDetailTab === 'Eligibility' && (
                  <label className="block">
                    <span className="mb-1.5 block text-xs font-semibold text-slate-700">Eligibility Requirements</span>
                    <textarea rows={9} maxLength={20000} value={editing.eligibility} onChange={(event) => updateField('eligibility', event.target.value)} className={inputClass} placeholder="Enter only verified eligibility information." />
                  </label>
                )}

                {activeDetailTab === 'Application' && (
                  <>
                    <label className="block">
                      <span className="mb-1.5 block text-xs font-semibold text-slate-700">Application Information</span>
                      <textarea rows={5} maxLength={20000} value={editing.applicationInformation} onChange={(event) => updateField('applicationInformation', event.target.value)} className={inputClass} placeholder="Enter verified application instructions." />
                    </label>
                    <label className="block">
                      <span className="mb-1.5 block text-xs font-semibold text-slate-700">Application URL</span>
                      <input type="url" maxLength={2048} value={editing.applicationUrl} onChange={(event) => updateField('applicationUrl', event.target.value)} className={inputClass} placeholder="https://" />
                    </label>
                    <label className="flex items-start gap-3 rounded-xl bg-emerald-50 p-3">
                      <input type="checkbox" checked={editing.isGlobal} onChange={(event) => updateField('isGlobal', event.target.checked)} className="mt-1 accent-emerald-800" />
                      <span>
                        <span className="block text-sm font-semibold text-emerald-950">Worldwide scholarship</span>
                        <span className="mt-1 block text-xs leading-5 text-slate-600">A worldwide record does not require country or university associations.</span>
                      </span>
                    </label>
                    <section className="space-y-2 rounded-xl border border-slate-200 p-3">
                      <div>
                        <h3 className="text-xs font-bold text-slate-700">Countries</h3>
                        <p className="mt-1 text-[10px] text-slate-500">Select one or more active countries. Global records can also include specific links.</p>
                      </div>
                      {countriesLoading ? (
                        <p className="text-xs text-slate-500">Loading countriesâ€¦</p>
                      ) : countries.length === 0 ? (
                        <p className="text-xs text-slate-500">No countries are available.</p>
                      ) : (
                        <div className="max-h-40 space-y-1 overflow-y-auto">
                          {countries.map((country) => {
                            const checked = editing.countryIds.includes(country.id)
                            return (
                              <label key={country.id} className="flex items-center gap-2 text-xs text-slate-700">
                                <input type="checkbox" checked={checked} disabled={country.status !== 'ACTIVE' && !checked} onChange={() => toggleRelation('countryIds', country.id)} className="accent-emerald-800" />
                                <span>{country.name}</span>
                                {country.status !== 'ACTIVE' && <span className="ml-auto text-[10px] text-amber-700">{checked ? 'Inactive Â· selected' : 'Inactive'}</span>}
                              </label>
                            )
                          })}
                        </div>
                      )}
                    </section>
                    <section className="space-y-2 rounded-xl border border-slate-200 p-3">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <h3 className="text-xs font-bold text-slate-700">Universities</h3>
                          <p className="mt-1 text-[10px] text-slate-500">Optional. Select associated universities; duplicate IDs are removed.</p>
                        </div>
                        {universitiesLoading && <span className="text-[10px] text-slate-500">Loadingâ€¦</span>}
                      </div>
                      {universitiesError ? (
                        <p className="text-xs text-red-700">{universitiesError}</p>
                      ) : (
                        <>
                          <input value={universitySearch} onChange={(event) => setUniversitySearch(event.target.value)} className={inputClass} placeholder="Search universities" />
                          <div className="max-h-48 space-y-1 overflow-y-auto">
                            {filteredUniversityOptions.length === 0 ? (
                              <p className="text-xs text-slate-500">No universities match this search.</p>
                            ) : filteredUniversityOptions.map((university) => (
                              <label key={university.id} className="flex items-center gap-2 text-xs text-slate-700">
                                <input type="checkbox" checked={editing.universityIds.includes(university.id)} onChange={() => toggleRelation('universityIds', university.id)} className="accent-emerald-800" />
                                <span>{university.name}</span>
                                <span className="ml-auto text-[10px] text-slate-500">{university.country?.name || 'Country not set'} Â· {university.status}</span>
                              </label>
                            ))}
                          </div>
                        </>
                      )}
                    </section>
                  </>
                )}

                {activeDetailTab === 'Media' && (
                  <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-5 text-sm text-slate-600">
                    <CircleDollarSign size={24} className="mb-3 text-emerald-800" />
                    This API does not store scholarship media. Use the application URL to link applicants to the provider.
                  </div>
                )}

                {editing.id && (
                  <label className="block">
                    <span className="mb-1.5 block text-xs font-semibold text-slate-700">Publish Status</span>
                    <select disabled={editing.status === 'ARCHIVED'} value={editing.status} onChange={(event) => updateField('status', event.target.value)} className={inputClass}>
                      <option value="DRAFT">DRAFT</option>
                      <option value="PUBLISHED">PUBLISHED</option>
                    </select>
                  </label>
                )}
                {isAdding && <p className="rounded-lg bg-blue-50 p-3 text-xs text-blue-900">This scholarship will be saved as DRAFT. Verify funding, eligibility, and deadline information before publishing.</p>}
              </div>

              <div className="flex gap-2 border-t border-slate-100 bg-white p-4">
                <button type="button" disabled={saving} onClick={closeEditor} className="flex-1 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50">
                  Discard
                </button>
                {editing.status !== 'ARCHIVED' && (
                  <button type="submit" disabled={saving} className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-950 px-4 py-3 text-sm font-semibold text-white hover:bg-emerald-900 disabled:opacity-50">
                    <Check size={16} />{saving ? 'Savingâ€¦' : isAdding ? 'Create Draft' : 'Save Changes'}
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
