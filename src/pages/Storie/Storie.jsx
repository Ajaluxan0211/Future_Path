import { useEffect, useMemo, useState } from 'react'
import {
  Search,
  PlusCircle,
  Camera,
  ArrowLeft,
  ArrowRight,
  X,
} from 'lucide-react'
import API_BASE_URL from '../../config/api'
import useDialogFocus from '../../hooks/useDialogFocus'

const API_URL = `${API_BASE_URL}/api`
const STORIES_URL = `${API_URL}/stories`
const AUTH_URL = `${API_URL}/auth/me`

const CATEGORIES = [
  'All Stories',
  'Student Visa',
  'Work Visa',
  'Visit Visa',
]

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
  if (!date) return ''

  return new Date(date).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })
}

async function readResponse(response) {
  const text = await response.text()

  try {
    return text ? JSON.parse(text) : {}
  } catch {
    throw new Error('The server returned an invalid response.')
  }
}

export default function Stories() {
  const [stories, setStories] = useState([])
  const [user, setUser] = useState(null)
  const [authLoading, setAuthLoading] = useState(true)

  const [category, setCategory] = useState('All Stories')
  const [search, setSearch] = useState('')
  const [showForm, setShowForm] = useState(false)
  const [page, setPage] = useState(1)

  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [submitted, setSubmitted] = useState(false)

  const [error, setError] = useState('')
  const [form, setForm] = useState({
    name: '',
    country: '',
    category: 'Student Visa',
    story: '',
  })

  // Check the authenticated user using the HTTP-only cookie.
  async function fetchCurrentUser() {
    try {
      const response = await fetch(AUTH_URL, {
        method: 'GET',
        credentials: 'include',
        cache: 'no-store',
        headers: {
          Accept: 'application/json',
        },
      })

      const data = await readResponse(response)

      if (!response.ok || !data.success || !data.user) {
        setUser(null)
        return null
      }

      setUser(data.user)

      setForm((previous) => ({
        ...previous,
        name: data.user.name || '',
      }))

      return data.user
    } catch (err) {
      console.error('Authentication check failed:', err)
      setUser(null)
      return null
    } finally {
      setAuthLoading(false)
    }
  }

  // Load publicly approved stories.
  async function fetchStories() {
    try {
      const response = await fetch(STORIES_URL, {
        method: 'GET',
        headers: {
          Accept: 'application/json',
        },
      })

      const data = await readResponse(response)

      if (!response.ok || !data.success) {
        throw new Error(data.message || 'Failed to load stories.')
      }

      setStories(data.stories || [])
      setError('')
    } catch (err) {
      console.error('Fetch stories error:', err)
      setError(err.message || 'Unable to connect to the server.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    const controller = new AbortController()
    let active = true

    fetch(AUTH_URL, {
      method: 'GET',
      credentials: 'include',
      cache: 'no-store',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    })
      .then(async (response) => ({ response, data: await readResponse(response) }))
      .then(({ response, data }) => {
        if (!active) return
        if (!response.ok || !data.success || !data.user) {
          setUser(null)
          return
        }
        setUser(data.user)
        setForm((previous) => ({ ...previous, name: data.user.name || '' }))
      })
      .catch((err) => {
        if (active && err.name !== 'AbortError') {
          console.error('Authentication check failed:', err)
          setUser(null)
        }
      })
      .finally(() => {
        if (active) setAuthLoading(false)
      })

    fetch(STORIES_URL, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    })
      .then(async (response) => ({ response, data: await readResponse(response) }))
      .then(({ response, data }) => {
        if (!response.ok || !data.success) {
          throw new Error(data.message || 'Failed to load stories.')
        }
        if (!active) return
        setStories(data.stories || [])
        setError('')
      })
      .catch((err) => {
        if (active && err.name !== 'AbortError') {
          console.error('Fetch stories error:', err)
          setError(err.message || 'Unable to connect to the server.')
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

  const filteredStories = useMemo(() => {
    const term = search.trim().toLowerCase()

    return stories.filter((story) => {
      const matchesCategory =
        category === 'All Stories' ||
        story.journeyType === category

      const searchableText = [
        story.authorName,
        story.destination,
        story.journeyType,
        story.content,
      ]
        .join(' ')
        .toLowerCase()

      return matchesCategory && (!term || searchableText.includes(term))
    })
  }, [stories, category, search])

  const pageSize = 6

  const totalPages = Math.max(
    1,
    Math.ceil(filteredStories.length / pageSize)
  )

  const currentPage = Math.min(page, totalPages)

  const visibleStories = filteredStories.slice(
    (currentPage - 1) * pageSize,
    currentPage * pageSize
  )

  function changeCategory(value) {
    setCategory(value)
    setPage(1)
  }

  function changeSearch(value) {
    setSearch(value)
    setPage(1)
  }

  async function openForm() {
    setError('')
    setSubmitted(false)

    // Refresh the login session before opening the submission form.
    setAuthLoading(true)
    const currentUser = await fetchCurrentUser()

    if (!currentUser) {
      setError('Please log in before submitting your story.')
    } else if (currentUser.role !== 'USER') {
      setError('Only student accounts can submit community stories.')
    }

    setShowForm(true)
  }

  function closeForm() {
    setShowForm(false)
    setSubmitted(false)
    setError('')

    setForm({
      name: user?.name || '',
      country: '',
      category: 'Student Visa',
      story: '',
    })
  }

  const storyFormDialogRef = useDialogFocus(showForm, closeForm)

  async function handleSubmit(event) {
    event.preventDefault()
    setError('')

    if (authLoading || submitting) return

    if (!form.country.trim() || !form.story.trim()) {
      setError('Please complete all story fields.')
      return
    }

    if (form.story.trim().length < 20) {
      setError('Your story must contain at least 20 characters.')
      return
    }

    if (form.story.trim().length > 5000) {
      setError('Your story cannot exceed 5000 characters.')
      return
    }

    setSubmitting(true)

    try {
      // Verify the current session again before submitting.
      const currentUserResponse = await fetch(AUTH_URL, {
        method: 'GET',
        credentials: 'include',
        cache: 'no-store',
        headers: {
          Accept: 'application/json',
        },
      })

      const currentUserData = await readResponse(currentUserResponse)

      if (
        !currentUserResponse.ok ||
        !currentUserData.success ||
        !currentUserData.user
      ) {
        setUser(null)
        throw new Error('Your session has expired. Please log in again.')
      }

      const currentUser = currentUserData.user

      if (currentUser.role !== 'USER') {
        throw new Error('Only student accounts can submit stories.')
      }

      setUser(currentUser)

      // Submit using the HTTP-only authentication cookie.
      // Do not use localStorage or an Authorization header.
      const response = await fetch(STORIES_URL, {
        method: 'POST',
        credentials: 'include',
        cache: 'no-store',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          authorName: currentUser.name,
          destination: form.country.trim(),
          journeyType: form.category,
          content: form.story.trim(),
        }),
      })

      const data = await readResponse(response)

      if (!response.ok || !data.success) {
        throw new Error(data.message || 'Story submission failed.')
      }

      setSubmitted(true)

      setForm({
        name: currentUser.name || '',
        country: '',
        category: 'Student Visa',
        story: '',
      })
    } catch (err) {
      console.error('Story submission error:', err)
      setError(err.message || 'Unable to submit your story.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="min-h-screen bg-[#F3FAF4] text-[#17211B]">
      {/* Hero section */}
      <section className="mx-auto grid max-w-5xl grid-cols-1 items-center gap-8 px-5 py-8 sm:px-6 md:grid-cols-2 md:gap-10 md:py-10">
        <div>
          <p className="mb-3 text-xs font-semibold uppercase tracking-[0.12em] text-[#087653]">
            Community stories
          </p>

          <h1 className="max-w-md text-3xl font-bold leading-tight tracking-tight sm:text-4xl">
            Journeys shared by the community.
          </h1>

          <p className="mt-4 max-w-lg text-sm leading-6 text-[#526057] sm:text-base">
            Read experiences submitted by community members. Stories are
            approved for public display, but their outcomes are not independently
            verified by FuturePath.
          </p>

          <div className="mt-6 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={openForm}
              className="inline-flex items-center gap-2 rounded-lg bg-[#087A58] px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#066547]"
            >
              <PlusCircle size={16} />
              Share your story
            </button>

            <button
              type="button"
              onClick={() =>
                document
                  .getElementById('story-list')
                  ?.scrollIntoView({ behavior: 'smooth' })
              }
              className="rounded-lg border border-[#CAD6CD] bg-transparent px-5 py-2.5 text-sm font-medium text-[#26372D] transition hover:bg-white"
            >
              Browse all
            </button>
          </div>
        </div>

        <div className="overflow-hidden rounded-xl shadow-sm">
          <img
            src="https://images.unsplash.com/photo-1521737711867-e3b97375f902?auto=format&fit=crop&w=1000&q=85"
            alt="People sharing experiences"
            className="h-56 w-full object-cover sm:h-72 md:h-80"
          />
        </div>
      </section>

      {/* Story filters */}
      <section
        id="story-list"
        className="mx-auto max-w-5xl px-5 pb-16 sm:px-6"
      >
        <div className="flex flex-col gap-4 border-b border-[#D4DED6] pb-4 md:flex-row md:items-center md:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            {CATEGORIES.map((item) => (
              <button
                key={item}
                type="button"
                onClick={() => changeCategory(item)}
                className={`rounded-full border px-3.5 py-1.5 text-xs font-medium transition ${
                  category === item
                    ? 'border-[#087653] bg-[#087653] text-white'
                    : 'border-[#CAD6CD] bg-transparent text-[#405047] hover:bg-white'
                }`}
              >
                {item}
              </button>
            ))}
          </div>

          <div className="relative w-full md:max-w-[270px]">
            <Search
              size={15}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-[#718077]"
            />

            <input
              type="search"
              value={search}
              onChange={(event) => changeSearch(event.target.value)}
              placeholder="Search destinations or stories"
              aria-label="Search stories"
              className="w-full rounded-lg border border-transparent bg-[#E9F0E9] py-2 pl-9 pr-3 text-sm outline-none focus:border-[#087653] focus:bg-white focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-1"
            />
          </div>
        </div>

        <p className="mt-4 text-xs text-[#718077]">
          Showing {filteredStories.length}{' '}
          {filteredStories.length === 1 ? 'story' : 'stories'}
        </p>

        {loading ? (
          <div className="py-16 text-center text-sm text-[#718077]">
            Loading approved stories...
          </div>
        ) : error && !showForm ? (
          <div className="mt-6 rounded-xl border border-red-200 bg-white p-6 text-center text-sm text-red-700">
            {error}
            <button
              type="button"
              onClick={refreshStories}
              className="ml-2 font-semibold underline"
            >
              Try again
            </button>
          </div>
        ) : visibleStories.length > 0 ? (
          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {visibleStories.map((story) => (
              <article
                key={story.id}
                className="overflow-hidden rounded-xl border border-[#E3EBE4] bg-white shadow-sm transition hover:-translate-y-0.5 hover:shadow-md"
              >
                <div className="flex h-36 items-center justify-center bg-gradient-to-br from-[#D9EEE1] to-[#EFF7EF] sm:h-40">
                  <Camera size={38} className="text-[#087653]" />
                </div>

                <div className="p-4">
                  <div className="flex items-center gap-3">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#B4E6D2] bg-[#E8F7EF] text-xs font-bold text-[#087653]">
                      {getInitials(story.authorName)}
                    </div>

                    <div className="min-w-0">
                      <h2 className="truncate text-sm font-semibold text-[#17211B]">
                        {story.authorName}
                      </h2>

                      <p className="text-xs text-[#718077]">
                        {formatDate(story.createdAt)}
                      </p>
                    </div>
                  </div>

                  <p className="mt-3 min-h-[72px] text-[13px] leading-5 text-[#536057]">
                    “{story.content}”
                  </p>

                  <div className="mt-3 flex flex-wrap gap-1.5 border-t border-[#EEF2EE] pt-3">
                    {[story.destination, story.journeyType].map((tag) => (
                      <span
                        key={tag}
                        className="rounded bg-[#B8EBDD] px-2 py-1 text-[9px] font-semibold uppercase tracking-wide text-[#075C43]"
                      >
                        {tag}
                      </span>
                    ))}

                    {story.featured && (
                      <span className="rounded bg-blue-100 px-2 py-1 text-[9px] font-semibold uppercase text-blue-800">
                        Featured
                      </span>
                    )}
                  </div>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <div className="mt-6 rounded-xl border border-[#E0E9E1] bg-white px-5 py-14 text-center">
            <Search size={28} className="mx-auto text-[#8A9A8F]" />

            <h2 className="mt-3 text-base font-semibold">
              No approved stories found
            </h2>

            <p className="mt-1 text-sm text-[#718077]">
              Try another search term or select a different category.
            </p>

            <button
              type="button"
              onClick={() => {
                changeCategory('All Stories')
                changeSearch('')
              }}
              className="mt-4 text-sm font-semibold text-[#087653] hover:underline"
            >
              Clear filters
            </button>
          </div>
        )}

        {/* Share story card */}
        {page === 1 && category === 'All Stories' && !search.trim() && (
          <button
            type="button"
            onClick={openForm}
            className="mt-5 flex min-h-[180px] w-full flex-col items-center justify-center rounded-xl border-2 border-dashed border-[#D4E1D6] bg-[#EEF6EF] p-6 text-center transition hover:border-[#087653] hover:bg-[#E7F3E9] sm:w-1/2 lg:w-1/3"
          >
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[#D9EAE0] text-[#087653]">
              <Camera size={22} />
            </div>

            <h2 className="mt-4 text-base font-semibold">
              Share Your Journey
            </h2>

            <p className="mt-2 max-w-[220px] text-xs leading-5 text-[#5E6B61]">
              Your experience could guide someone else's future.
            </p>

            <span className="mt-4 rounded-lg bg-[#087653] px-4 py-2 text-xs font-semibold text-white">
              Post My Story
            </span>
          </button>
        )}

        {/* Pagination */}
        {filteredStories.length > pageSize && (
          <div className="mt-8 flex items-center justify-center gap-2">
            <button
              type="button"
              aria-label="Previous page"
              disabled={currentPage === 1}
              onClick={() => setPage((value) => Math.max(1, value - 1))}
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#CAD6CD] bg-white disabled:opacity-40"
            >
              <ArrowLeft size={15} />
            </button>

            {Array.from({ length: totalPages }, (_, index) => index + 1).map(
              (number) => (
                <button
                  key={number}
                  type="button"
                  onClick={() => setPage(number)}
                  className={`h-9 min-w-9 rounded-lg border px-3 text-sm ${
                    currentPage === number
                      ? 'border-[#087653] bg-[#087653] font-semibold text-white'
                      : 'border-[#CAD6CD] bg-white text-[#34463A]'
                  }`}
                >
                  {number}
                </button>
              )
            )}

            <button
              type="button"
              aria-label="Next page"
              disabled={currentPage === totalPages}
              onClick={() =>
                setPage((value) => Math.min(totalPages, value + 1))
              }
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#CAD6CD] bg-white disabled:opacity-40"
            >
              <ArrowRight size={15} />
            </button>
          </div>
        )}
      </section>

      {/* Share story modal */}
      {showForm && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/40 p-4"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) closeForm()
          }}
        >
          <div
            ref={storyFormDialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="share-story-title"
            tabIndex={-1}
            className="my-auto w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-[#087653]">
                  Community stories
                </p>

                <h2 id="share-story-title" className="mt-1 text-xl font-bold">
                  Share your journey
                </h2>

                <p className="mt-2 text-sm leading-5 text-[#647168]">
                  Tell others about your experience. Avoid sharing passport
                  numbers or other sensitive personal information.
                </p>
              </div>

              <button
                type="button"
                aria-label="Close form"
                onClick={closeForm}
                className="rounded-lg p-2 text-[#647168] hover:bg-[#EEF4EF] focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-800"
              >
                <X size={18} />
              </button>
            </div>

            {submitted ? (
              <div className="mt-6 rounded-xl border border-[#B8E3CD] bg-[#EDF8F1] p-5">
                <h3 className="font-semibold text-[#075C43]">
                  Story submitted successfully!
                </h3>

                <p className="mt-2 text-sm leading-5 text-[#456252]">
                  Your story has been saved and sent to the admin for review.
                  It will appear publicly after approval.
                </p>

                <button
                  type="button"
                  onClick={closeForm}
                  className="mt-4 min-h-11 rounded-lg bg-[#087653] px-4 py-2 text-sm font-semibold text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800"
                >
                  Close
                </button>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="mt-5 space-y-4">
                <div>
                  <label
                    htmlFor="story-name"
                    className="mb-1.5 block text-xs font-semibold"
                  >
                    Your name
                  </label>

                  <input
                    id="story-name"
                    value={user?.name || form.name}
                    readOnly
                    className="w-full rounded-lg border border-[#CFDAD0] bg-[#F5F9F5] px-3 py-2.5 text-sm outline-none"
                  />
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="story-country"
                      className="mb-1.5 block text-xs font-semibold"
                    >
                      Destination
                    </label>

                    <input
                      id="story-country"
                      required
                      maxLength={100}
                      value={form.country}
                      onChange={(event) =>
                        setForm({ ...form, country: event.target.value })
                      }
                      placeholder="e.g. Australia"
                      className="w-full rounded-lg border border-[#CFDAD0] bg-[#F5F9F5] px-3 py-2.5 text-sm outline-none focus:border-[#087653] focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-1"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="story-category"
                      className="mb-1.5 block text-xs font-semibold"
                    >
                      Journey type
                    </label>

                    <select
                      id="story-category"
                      value={form.category}
                      onChange={(event) =>
                        setForm({ ...form, category: event.target.value })
                      }
                      className="w-full rounded-lg border border-[#CFDAD0] bg-[#F5F9F5] px-3 py-2.5 text-sm outline-none focus:border-[#087653] focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-1"
                    >
                      <option>Student Visa</option>
                      <option>Work Visa</option>
                      <option>Visit Visa</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="story-description"
                    className="mb-1.5 block text-xs font-semibold"
                  >
                    Your story
                  </label>

                  <textarea
                    id="story-description"
                    required
                    minLength={20}
                    maxLength={5000}
                    rows={5}
                    value={form.story}
                    onChange={(event) =>
                      setForm({ ...form, story: event.target.value })
                    }
                    placeholder="Share your experience and advice..."
                    className="w-full resize-y rounded-lg border border-[#CFDAD0] bg-[#F5F9F5] px-3 py-2.5 text-sm outline-none focus:border-[#087653] focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-1"
                  />
                </div>

                {error && (
                  <p
                    role="alert"
                    className="rounded-lg bg-red-50 p-3 text-sm text-red-700"
                  >
                    {error}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={submitting || authLoading || !user || user.role !== 'USER'}
                  className="w-full rounded-lg bg-[#087653] px-4 py-3 text-sm font-semibold text-white transition hover:bg-[#066547] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {submitting
                    ? 'Submitting...'
                    : authLoading
                      ? 'Checking login...'
                      : 'Submit story for review'}
                </button>

                <p className="text-xs leading-5 text-[#718077]">
                  Your story will be reviewed by an administrator before it
                  becomes visible to the public.
                </p>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
