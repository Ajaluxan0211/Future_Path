
import { useEffect, useMemo, useState } from 'react'
import {
  MessageSquare,
  ClipboardCheck,
  Star,
  ThumbsUp,
  Search,
  Download,
  Check,
  X,
  Eye,
  MoreVertical,
  ChevronLeft,
  ChevronRight,
  Globe,
  Clock,
  ShieldCheck,
  Filter,
  CalendarCheck,
  Trash2,
  RefreshCw,
} from 'lucide-react'
import API_BASE_URL from '../../config/api'
import useDialogFocus from '../../hooks/useDialogFocus'

const API_URL = `${API_BASE_URL}/api/stories`

const tabs = [
  'All Stories',
  'Pending Review',
  'Approved',
  'Featured Spotlight',
]

const badgeStyles = {
  'Pending Review': 'bg-red-100 text-red-800',
  Approved: 'bg-emerald-100 text-emerald-800',
  Rejected: 'bg-slate-200 text-slate-700',
}

function getStatus(status) {
  if (status === 'PENDING') return 'Pending Review'
  if (status === 'APPROVED') return 'Approved'
  if (status === 'REJECTED') return 'Rejected'
  return status
}

function getInitials(name = '') {
  return name
    .trim()
    .split(/\s+/)
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase()
}

function formatDate(date) {
  if (!date) return 'Recently'
  return new Date(date).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })
}

function StatusBadge({ status }) {
  const label = getStatus(status)

  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wide ${
        badgeStyles[label] || 'bg-slate-100 text-slate-700'
      }`}
    >
      <span className="h-1.5 w-1.5 rounded-full bg-current" />
      {label}
    </span>
  )
}

function StatCard({ icon: Icon, label, value, note, iconClass }) {
  return (
    <div className="rounded-xl border border-slate-100 bg-white p-4 shadow-sm">
      <div className="flex items-center justify-between gap-2">
        <span className={`rounded-lg p-2 ${iconClass}`}>
          <Icon size={19} />
        </span>
        <span className="rounded-full bg-emerald-50 px-2 py-1 text-[10px] font-medium text-emerald-800">
          {note}
        </span>
      </div>
      <p className="mt-3 text-2xl font-bold text-emerald-950">{value}</p>
      <p className="mt-1 text-sm font-medium text-slate-700">{label}</p>
    </div>
  )
}

export default function SuccessStories() {
  const [stories, setStories] = useState([])
  const [activeTab, setActiveTab] = useState('All Stories')
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('All Categories')
  const [destination, setDestination] = useState('All Destinations')
  const [sort, setSort] = useState('Most Recent')
  const [selected, setSelected] = useState([])
  const [page, setPage] = useState(1)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [actionLoading, setActionLoading] = useState(false)
  const [menuId, setMenuId] = useState(null)
  const [viewStory, setViewStory] = useState(null)
  const closeViewStory = () => setViewStory(null)
  const storyDialogRef = useDialogFocus(Boolean(viewStory), closeViewStory)

  async function fetchStories() {
    try {
      const response = await fetch(`${API_URL}/admin/all`, {
        method: 'GET',
        credentials: 'include',
        cache: 'no-store',
      })

      const data = await response.json()

      if (!response.ok) {
        throw new Error(data.message || 'Failed to load stories.')
      }

      setStories(data.stories || [])
      setSelected([])
      setError('')
    } catch (err) {
      setError(err.message || 'Unable to connect to the backend.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    const controller = new AbortController()
    let active = true

    fetch(`${API_URL}/admin/all`, {
      method: 'GET',
      credentials: 'include',
      cache: 'no-store',
      signal: controller.signal,
    })
      .then(async (response) => {
        const data = await response.json()
        if (!response.ok) {
          throw new Error(data.message || 'Failed to load stories.')
        }
        return data
      })
      .then((data) => {
        if (!active) return
        setStories(data.stories || [])
        setSelected([])
        setError('')
      })
      .catch((err) => {
        if (active && err.name !== 'AbortError') {
          setError(err.message || 'Unable to connect to the backend.')
        }
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => {
      active = false
      controller.abort()
    }
  }, [])

  function refreshStories() {
    setLoading(true)
    setError('')
    fetchStories()
  }

  const pendingCount = stories.filter(
    (story) => story.status === 'PENDING',
  ).length

  const approvedCount = stories.filter(
    (story) => story.status === 'APPROVED',
  ).length

  const featuredCount = stories.filter(
    (story) => story.featured,
  ).length

  const filteredStories = useMemo(() => {
    let result = [...stories]

    if (activeTab === 'Pending Review') {
      result = result.filter((story) => story.status === 'PENDING')
    } else if (activeTab === 'Approved') {
      result = result.filter((story) => story.status === 'APPROVED')
    } else if (activeTab === 'Featured Spotlight') {
      result = result.filter(
        (story) => story.featured && story.status === 'APPROVED',
      )
    }

    if (category !== 'All Categories') {
      result = result.filter(
        (story) => story.journeyType === category,
      )
    }

    if (destination !== 'All Destinations') {
      result = result.filter((story) =>
        story.destination
          ?.toLowerCase()
          .includes(destination.toLowerCase()),
      )
    }

    if (search.trim()) {
      const term = search.toLowerCase()

      result = result.filter((story) =>
        [
          story.authorName,
          story.destination,
          story.journeyType,
          story.content,
          story.user?.email,
        ]
          .join(' ')
          .toLowerCase()
          .includes(term),
      )
    }

    if (sort === 'Oldest First') {
      result.sort(
        (a, b) => new Date(a.createdAt) - new Date(b.createdAt),
      )
    } else {
      result.sort(
        (a, b) => new Date(b.createdAt) - new Date(a.createdAt),
      )
    }

    return result
  }, [stories, activeTab, category, destination, search, sort])

  const pageSize = 6
  const totalPages = Math.max(
    1,
    Math.ceil(filteredStories.length / pageSize),
  )
  const currentPage = Math.min(page, totalPages)

  const pageStories = filteredStories.slice(
    (currentPage - 1) * pageSize,
    currentPage * pageSize,
  )

  async function updateStory(id, updates, message) {
    setActionLoading(true)
    setError('')

    try {
      const response = await fetch(`${API_URL}/admin/${id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
        },
        credentials: 'include',
        cache: 'no-store',
        body: JSON.stringify(updates),
      })

      const data = await response.json()

      if (!response.ok) {
        throw new Error(data.message || 'Failed to update story.')
      }

      setLoading(true)
      await fetchStories()
      setNotice(message)
      setMenuId(null)
    } catch (err) {
      setError(err.message || 'Unable to update story.')
    } finally {
      setActionLoading(false)
    }
  }

  async function deleteStory(story) {
    const confirmed = window.confirm(
      `Are you sure you want to permanently delete ${story.authorName}'s story?`,
    )

    if (!confirmed) return

    setActionLoading(true)
    setError('')

    try {
      const response = await fetch(`${API_URL}/admin/${story.id}`, {
        method: 'DELETE',
        credentials: 'include',
        cache: 'no-store',
      })

      const data = await response.json()

      if (!response.ok) {
        throw new Error(data.message || 'Failed to delete story.')
      }

      setLoading(true)
      await fetchStories()
      setNotice('Story deleted successfully.')
      setMenuId(null)
    } catch (err) {
      setError(err.message || 'Unable to delete story.')
    } finally {
      setActionLoading(false)
    }
  }

  function toggleSelected(id) {
    setSelected((current) =>
      current.includes(id)
        ? current.filter((item) => item !== id)
        : [...current, id],
    )
  }

  async function approveSelected() {
    if (!selected.length) {
      setNotice('Select at least one story first.')
      return
    }

    setActionLoading(true)
    setError('')

    try {
      const results = await Promise.all(
        selected.map((id) =>
          fetch(`${API_URL}/admin/${id}`, {
            method: 'PATCH',
            headers: {
              'Content-Type': 'application/json',
            },
            credentials: 'include',
            cache: 'no-store',
            body: JSON.stringify({ status: 'APPROVED' }),
          }),
        ),
      )

      const failed = results.find((response) => !response.ok)

      if (failed) {
        const data = await failed.json()
        throw new Error(data.message || 'Some stories could not be approved.')
      }

      setLoading(true)
      await fetchStories()
      setNotice('Selected stories approved successfully.')
    } catch (err) {
      setError(err.message || 'Bulk approval failed.')
    } finally {
      setActionLoading(false)
    }
  }

  function exportStories() {
    const rows = [
      ['Name', 'Destination', 'Journey Type', 'Story', 'Status', 'Featured', 'Date'],
      ...filteredStories.map((story) => [
        story.authorName,
        story.destination,
        story.journeyType,
        story.content,
        getStatus(story.status),
        story.featured ? 'Yes' : 'No',
        formatDate(story.createdAt),
      ]),
    ]

    const csv = rows
      .map((row) =>
        row
          .map((value) => `"${String(value ?? '').replace(/"/g, '""')}"`)
          .join(','),
      )
      .join('\n')

    const blob = new Blob([csv], {
      type: 'text/csv;charset=utf-8;',
    })

    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = 'futurepath-success-stories.csv'
    link.click()
    URL.revokeObjectURL(url)

    setNotice('Stories exported to CSV.')
  }

  return (
    <div className="min-h-full bg-[#f3f6ff] px-4 py-5 text-slate-900 sm:px-6 lg:px-7">
      <div className="mx-auto max-w-[1600px]">
        {/* Page heading */}
        <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <div className="rounded-xl bg-emerald-100 p-3 text-emerald-900">
              <MessageSquare size={22} />
            </div>

            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-2xl font-bold tracking-tight">
                  Success Stories
                </h1>
                <span className="rounded-full bg-emerald-100 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-emerald-900">
                  Moderation Mode
                </span>
              </div>

              <p className="mt-1 text-sm text-slate-600">
                Review, approve, reject, and feature submitted student journeys.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              onClick={refreshStories}
              disabled={loading || actionLoading}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 shadow-sm hover:bg-slate-50 disabled:opacity-50"
            >
              <RefreshCw size={16} />
              Refresh
            </button>

            <button
              onClick={exportStories}
              disabled={!filteredStories.length}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 shadow-sm hover:bg-slate-50 disabled:opacity-50"
            >
              <Download size={16} />
              Export CSV
            </button>
          </div>
        </div>

        {/* Errors */}
        {error && (
          <div className="mb-4 flex items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">
            <span>{error}</span>
            <button onClick={() => setError('')} aria-label="Dismiss error">
              <X size={17} />
            </button>
          </div>
        )}

        {/* Statistics */}
        <div className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard
            icon={MessageSquare}
            label="Total Stories"
            value={stories.length}
            note="Database records"
            iconClass="bg-emerald-100 text-emerald-800"
          />

          <StatCard
            icon={ClipboardCheck}
            label="Pending Approval"
            value={pendingCount}
            note={`${pendingCount} need review`}
            iconClass="bg-red-100 text-red-700"
          />

          <StatCard
            icon={Star}
            label="Featured Stories"
            value={featuredCount}
            note="Approved spotlight"
            iconClass="bg-blue-100 text-blue-800"
          />

          <StatCard
            icon={ThumbsUp}
            label="Approved Stories"
            value={approvedCount}
            note="Publicly visible"
            iconClass="bg-emerald-100 text-emerald-800"
          />
        </div>

        {/* Search and filters */}
        <div className="mb-4 rounded-xl border border-slate-100 bg-white p-3 shadow-sm">
          <div className="mb-3 flex flex-wrap gap-2">
            {tabs.map((tab) => {
              const count =
                tab === 'All Stories'
                  ? stories.length
                  : tab === 'Pending Review'
                    ? pendingCount
                    : tab === 'Approved'
                      ? approvedCount
                      : featuredCount

              return (
                <button
                  key={tab}
                  onClick={() => {
                    setActiveTab(tab)
                    setPage(1)
                  }}
                  className={`rounded-full px-4 py-2 text-xs font-semibold transition ${
                    activeTab === tab
                      ? 'bg-[#004b32] text-white'
                      : 'bg-[#eef3ff] text-slate-700 hover:bg-emerald-50'
                  }`}
                >
                  {tab}
                  <span className="ml-2 opacity-80">{count}</span>
                </button>
              )
            })}

            <span className="ml-auto hidden items-center gap-1 self-center text-xs text-slate-500 xl:flex">
              <CalendarCheck size={13} />
              Connected to PostgreSQL
            </span>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-[minmax(220px,1fr)_160px_160px_160px_auto]">
            <label className="flex items-center gap-2 rounded-lg border border-slate-200 bg-[#f0f4ff] px-3 py-2">
              <Search size={16} className="shrink-0 text-slate-500" />
              <input
                value={search}
                onChange={(event) => {
                  setSearch(event.target.value)
                  setPage(1)
                }}
                placeholder="Search author, destination or story..."
                className="w-full min-w-0 bg-transparent text-sm outline-none"
              />
            </label>

            <select
              value={category}
              onChange={(event) => {
                setCategory(event.target.value)
                setPage(1)
              }}
              className="rounded-lg border border-slate-200 bg-[#f0f4ff] px-3 py-2 text-sm outline-none"
            >
              <option>All Categories</option>
              <option>Student Visa</option>
              <option>Work Visa</option>
              <option>Visit Visa</option>
            </select>

            <select
              value={destination}
              onChange={(event) => {
                setDestination(event.target.value)
                setPage(1)
              }}
              className="rounded-lg border border-slate-200 bg-[#f0f4ff] px-3 py-2 text-sm outline-none"
            >
              <option>All Destinations</option>
              <option>Australia</option>
              <option>Canada</option>
              <option>United Kingdom</option>
              <option>Germany</option>
              <option>New Zealand</option>
            </select>

            <select
              value={sort}
              onChange={(event) => setSort(event.target.value)}
              className="rounded-lg border border-slate-200 bg-[#f0f4ff] px-3 py-2 text-sm outline-none"
            >
              <option>Most Recent</option>
              <option>Oldest First</option>
            </select>

            <button
              onClick={() => {
                setSearch('')
                setCategory('All Categories')
                setDestination('All Destinations')
                setSort('Most Recent')
                setActiveTab('All Stories')
                setPage(1)
              }}
              title="Reset filters"
              className="inline-flex items-center justify-center rounded-lg border border-slate-200 bg-[#f0f4ff] px-3 py-2 text-slate-700 hover:bg-emerald-50"
            >
              <Filter size={16} />
            </button>
          </div>
        </div>

        {/* Bulk actions */}
        {selected.length > 0 && (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-3">
            <span className="text-sm font-medium text-emerald-950">
              {selected.length} story/stories selected
            </span>

            <div className="flex gap-2">
              <button
                onClick={approveSelected}
                disabled={actionLoading}
                className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-3 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                <Check size={15} />
                Approve Selected
              </button>

              <button
                onClick={() => setSelected([])}
                className="rounded-lg border border-emerald-200 bg-white px-3 py-2 text-sm text-slate-700"
              >
                Clear
              </button>
            </div>
          </div>
        )}

        {/* Story cards */}
        {loading ? (
          <div className="rounded-xl border border-slate-100 bg-white px-6 py-16 text-center text-sm text-slate-500">
            Loading stories from database...
          </div>
        ) : (
          <div className="space-y-3">
            {pageStories.map((story) => (
              <article
                key={story.id}
                className={`rounded-xl border border-slate-100 bg-white p-4 shadow-sm ${
                  story.featured ? 'border-l-4 border-l-[#005b3b]' : ''
                }`}
              >
                <div className="flex flex-col gap-4">
                  <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                    <div className="flex min-w-0 items-start gap-3">
                      <input
                        type="checkbox"
                        checked={selected.includes(story.id)}
                        onChange={() => toggleSelected(story.id)}
                        aria-label={`Select ${story.authorName}`}
                        className="mt-3 h-4 w-4 accent-[#005b3b]"
                      />

                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-sm font-bold text-emerald-900">
                        {getInitials(story.authorName)}
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h2 className="text-base font-bold text-slate-900">
                            {story.authorName}
                          </h2>

                          {story.featured && (
                            <span className="rounded-full bg-blue-100 px-2 py-1 text-[10px] font-semibold text-blue-900">
                              â˜… Featured
                            </span>
                          )}
                        </div>

                        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600">
                          <span className="inline-flex items-center gap-1">
                            <CalendarCheck size={12} />
                            {story.journeyType}
                          </span>
                          <span>â€¢</span>
                          <span className="inline-flex items-center gap-1">
                            <Globe size={12} />
                            {story.destination}
                          </span>
                        </div>

                        <p className="mt-1 text-xs text-slate-500">
                          Submitted by: {story.user?.name || story.authorName}
                          {story.user?.email ? ` (${story.user.email})` : ''}
                        </p>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-2 self-start">
                      <span className="text-xs text-slate-500">
                        {formatDate(story.createdAt)}
                      </span>
                      <StatusBadge status={story.status} />
                    </div>
                  </div>

                  <p className="text-sm leading-6 text-slate-700 lg:ml-[68px]">
                    â€œ{story.content}â€
                  </p>

                  {story.adminNote && (
                    <p className="rounded-lg bg-amber-50 p-3 text-xs text-amber-800 lg:ml-[68px]">
                      Admin note: {story.adminNote}
                    </p>
                  )}

                  <div className="flex flex-col gap-3 border-t border-slate-100 pt-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500">
                      <span className="inline-flex items-center gap-1">
                        <Clock size={13} />
                        Submitted {formatDate(story.createdAt)}
                      </span>
                      {story.agency?.name && (
                        <span className="inline-flex items-center gap-1">
                          <ShieldCheck size={13} />
                          {story.agency.name}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {story.status !== 'APPROVED' && (
                        <button
                          disabled={actionLoading}
                          onClick={() =>
                            updateStory(
                              story.id,
                              { status: 'APPROVED' },
                              `${story.authorName}'s story was approved.`,
                            )
                          }
                          className="inline-flex items-center gap-1 rounded-lg bg-emerald-200 px-3 py-2 text-xs font-semibold text-emerald-950 hover:bg-emerald-300 disabled:opacity-50"
                        >
                          <Check size={13} />
                          Approve
                        </button>
                      )}

                      {story.status !== 'REJECTED' && (
                        <button
                          disabled={actionLoading}
                          onClick={() =>
                            updateStory(
                              story.id,
                              { status: 'REJECTED', featured: false },
                              `${story.authorName}'s story was rejected.`,
                            )
                          }
                          className="inline-flex items-center gap-1 rounded-lg bg-red-100 px-3 py-2 text-xs font-semibold text-red-800 hover:bg-red-200 disabled:opacity-50"
                        >
                          <X size={13} />
                          Reject
                        </button>
                      )}

                      {story.status === 'APPROVED' && (
                        <button
                          disabled={actionLoading}
                          onClick={() =>
                            updateStory(
                              story.id,
                              { featured: !story.featured },
                              story.featured
                                ? 'Story removed from featured spotlight.'
                                : 'Story added to featured spotlight.',
                            )
                          }
                          className="inline-flex items-center gap-1 rounded-lg bg-blue-100 px-3 py-2 text-xs font-semibold text-blue-900 hover:bg-blue-200 disabled:opacity-50"
                        >
                          <Star size={13} />
                          {story.featured ? 'Unfeature' : 'Feature'}
                        </button>
                      )}

                      <button
                        onClick={() => setViewStory(story)}
                        className="rounded-lg bg-slate-100 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-200"
                      >
                        <span className="inline-flex items-center gap-1">
                          <Eye size={13} />
                          View
                        </span>
                      </button>

                      <div className="relative">
                        <button
                          onClick={() =>
                            setMenuId(menuId === story.id ? null : story.id)
                          }
                          aria-label={`More actions for ${story.authorName}`}
                          className="rounded-lg bg-[#eef3ff] p-2 text-slate-700 hover:bg-slate-200"
                        >
                          <MoreVertical size={15} />
                        </button>

                        {menuId === story.id && (
                          <div className="absolute right-0 z-20 mt-1 w-44 rounded-lg border border-slate-200 bg-white p-1 shadow-lg">
                            <button
                              onClick={() =>
                                updateStory(
                                  story.id,
                                  { status: 'PENDING', featured: false },
                                  'Story returned to pending review.',
                                )
                              }
                              className="w-full rounded-md px-3 py-2 text-left text-xs hover:bg-slate-100"
                            >
                              Return to review
                            </button>

                            <button
                              onClick={() => deleteStory(story)}
                              className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-xs text-red-700 hover:bg-red-50"
                            >
                              <Trash2 size={13} />
                              Delete story
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              </article>
            ))}

            {pageStories.length === 0 && (
              <div className="rounded-xl border border-slate-100 bg-white px-6 py-12 text-center shadow-sm">
                <MessageSquare
                  className="mx-auto mb-3 text-slate-400"
                  size={32}
                />
                <h3 className="font-semibold text-slate-900">
                  No stories found
                </h3>
                <p className="mt-1 text-sm text-slate-500">
                  Try changing your search or filter options.
                </p>
              </div>
            )}
          </div>
        )}

        {/* Pagination */}
        <div className="mt-4 flex flex-col gap-3 rounded-xl border border-slate-100 bg-white p-3 text-sm shadow-sm sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs text-slate-600">
            Showing{' '}
            {filteredStories.length === 0
              ? 0
              : (currentPage - 1) * pageSize + 1}
            â€“{Math.min(currentPage * pageSize, filteredStories.length)} of{' '}
            {filteredStories.length} stories
          </p>

          <div className="flex items-center gap-1">
            <button
              disabled={currentPage === 1}
              onClick={() => setPage((value) => Math.max(1, value - 1))}
              className="rounded-lg bg-[#eef3ff] p-2 disabled:opacity-40"
              aria-label="Previous page"
            >
              <ChevronLeft size={15} />
            </button>

            {Array.from({ length: totalPages }, (_, index) => index + 1).map(
              (pageNumber) => (
                <button
                  key={pageNumber}
                  onClick={() => setPage(pageNumber)}
                  className={`min-w-8 rounded-lg px-3 py-2 text-xs font-semibold ${
                    currentPage === pageNumber
                      ? 'bg-[#004b32] text-white'
                      : 'bg-[#eef3ff] text-slate-700 hover:bg-emerald-50'
                  }`}
                >
                  {pageNumber}
                </button>
              ),
            )}

            <button
              disabled={currentPage === totalPages}
              onClick={() =>
                setPage((value) => Math.min(totalPages, value + 1))
              }
              className="rounded-lg bg-[#eef3ff] p-2 disabled:opacity-40"
              aria-label="Next page"
            >
              <ChevronRight size={15} />
            </button>
          </div>
        </div>

        {/* View story modal */}
        {viewStory && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
            <div ref={storyDialogRef} role="dialog" aria-modal="true" aria-labelledby="admin-story-dialog-title" tabIndex={-1} className="w-full max-w-xl rounded-2xl bg-white p-6 shadow-xl">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 id="admin-story-dialog-title" className="text-xl font-bold">
                    {viewStory.authorName}'s Story
                  </h2>
                  <p className="mt-1 text-sm text-slate-500">
                    {viewStory.destination} Â· {viewStory.journeyType}
                  </p>
                </div>

                <button
                  onClick={closeViewStory}
                  aria-label="Close story"
                  className="flex min-h-11 min-w-11 items-center justify-center rounded-lg p-2 hover:bg-slate-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-800"
                >
                  <X size={18} />
                </button>
              </div>

              <p className="mt-5 whitespace-pre-wrap text-sm leading-7 text-slate-700">
                {viewStory.content}
              </p>

              <div className="mt-5 border-t pt-4 text-xs text-slate-500">
                Submitted: {formatDate(viewStory.createdAt)}
                <br />
                Account: {viewStory.user?.email || 'Not available'}
              </div>

              <button
                onClick={closeViewStory}
                className="mt-5 min-h-11 rounded-lg bg-[#004b32] px-5 py-2.5 text-sm font-semibold text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800"
              >
                Close
              </button>
            </div>
          </div>
        )}

        {/* Notification */}
        {notice && (
          <div className="fixed bottom-5 right-5 z-50 flex max-w-md items-start gap-3 rounded-xl border border-emerald-200 bg-white p-4 shadow-xl">
            <div className="rounded-full bg-emerald-100 p-1.5 text-emerald-800">
              <Check size={16} />
            </div>
            <p className="flex-1 text-sm text-slate-800">{notice}</p>
            <button
              onClick={() => setNotice('')}
              aria-label="Dismiss notification"
              className="text-slate-500 hover:text-slate-900"
            >
              <X size={16} />
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
