import { useState } from 'react'
import { CircleCheck, LoaderCircle, UserRound } from 'lucide-react'
import API_BASE_URL from '../../config/api'
import useAuth from '../../auth/useAuth'

const MAX_NAME_LENGTH = 120

function containsControlCharacters(value) {
  for (const character of value) {
    const codePoint = character.codePointAt(0)
    if (codePoint <= 0x1f || codePoint === 0x7f) return true
  }
  return false
}

export default function StudentProfile() {
  const { status, user, setAuthenticatedUser, refreshSession } = useAuth()
  const [name, setName] = useState(user?.name || '')
  const [saving, setSaving] = useState(false)
  const [validationError, setValidationError] = useState('')
  const [apiError, setApiError] = useState('')
  const [successMessage, setSuccessMessage] = useState('')

  function clearFeedback() {
    setValidationError('')
    setApiError('')
    setSuccessMessage('')
  }

  function resetChanges() {
    setName(user?.name || '')
    clearFeedback()
  }

  async function handleSubmit(event) {
    event.preventDefault()
    clearFeedback()

    if (typeof name !== 'string' || !name.trim()) {
      setValidationError('Enter your name before saving.')
      return
    }
    if ([...name.trim()].length > MAX_NAME_LENGTH) {
      setValidationError(`Name must be ${MAX_NAME_LENGTH} characters or fewer.`)
      return
    }
    if (containsControlCharacters(name.trim())) {
      setValidationError('Name contains invalid characters.')
      return
    }

    setSaving(true)
    try {
      const response = await fetch(`${API_BASE_URL}/api/auth/me`, {
        method: 'PATCH',
        credentials: 'include',
        cache: 'no-store',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ name: name.trim() }),
      })
      const payload = await response.json().catch(() => ({}))

      if (response.status === 401) {
        setApiError('Your session has expired. Sign in again to update your profile.')
        await refreshSession()
        return
      }

      if (!response.ok || payload.success !== true || !payload.user) {
        setApiError(
          response.status < 500 && typeof payload.message === 'string'
            ? payload.message
            : 'Your profile could not be saved. Please try again.'
        )
        return
      }

      if (
        payload.user.role !== 'USER' ||
        payload.user.id !== user?.id ||
        payload.user.email !== user?.email ||
        typeof payload.user.name !== 'string'
      ) {
        setApiError('The server returned an unexpected profile response. Please try again.')
        return
      }

      setAuthenticatedUser(payload.user)
      setName(payload.user.name)
      setSuccessMessage('Your profile name has been updated.')
    } catch {
      setApiError('Could not connect to FuturePath. Check your connection and try again.')
    } finally {
      setSaving(false)
    }
  }

  if (status === 'loading') {
    return (
      <main className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm" role="status" aria-live="polite">
        <div className="h-6 w-40 animate-pulse rounded bg-slate-100" />
        <div className="mt-5 h-12 animate-pulse rounded-lg bg-slate-100" />
        <p className="mt-4 text-sm text-slate-500">Loading your profileâ€¦</p>
      </main>
    )
  }

  return (
    <main className="mx-auto max-w-3xl space-y-5" aria-labelledby="student-profile-title">
      <header>
        <p className="text-sm font-semibold text-[#075C36]">Student account</p>
        <h1 id="student-profile-title" className="mt-1 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
          Profile
        </h1>
        <p className="mt-2 text-sm leading-6 text-slate-500">Review your account details and update your name.</p>
      </header>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
        <div className="mb-6 flex items-center gap-3 border-b border-slate-100 pb-5">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-[#075C36]">
            <UserRound size={21} />
          </span>
          <div>
            <h2 className="font-bold text-slate-900">Account details</h2>
            <p className="mt-0.5 text-sm text-slate-500">Your registered email and account type are read-only.</p>
          </div>
        </div>

        <form onSubmit={handleSubmit} noValidate className="space-y-5">
          <div>
            <label htmlFor="student-profile-name" className="mb-2 block text-sm font-semibold text-slate-700">
              Name
            </label>
            <input
              id="student-profile-name"
              type="text"
              autoComplete="name"
              required
              maxLength={MAX_NAME_LENGTH}
              value={name}
              onChange={(event) => {
                setName(event.target.value)
                clearFeedback()
              }}
              aria-invalid={Boolean(validationError)}
              aria-describedby={validationError ? 'student-profile-name-error' : 'student-profile-name-help'}
              className="h-12 w-full rounded-xl border border-slate-200 bg-white px-4 text-sm text-slate-900 outline-none transition focus:border-[#075C36] focus:ring-2 focus:ring-[#075C36]/10"
            />
            <p id="student-profile-name-help" className="mt-2 text-xs text-slate-500">
              Your name can contain up to {MAX_NAME_LENGTH} characters.
            </p>
            {validationError && <p id="student-profile-name-error" className="mt-2 text-sm text-red-700" role="alert">{validationError}</p>}
          </div>

          <div>
            <label htmlFor="student-profile-email" className="mb-2 block text-sm font-semibold text-slate-700">
              Registered email
            </label>
            <input
              id="student-profile-email"
              type="email"
              value={user?.email || ''}
              readOnly
              aria-readonly="true"
              className="h-12 w-full rounded-xl border border-slate-200 bg-slate-50 px-4 text-sm text-slate-600 outline-none"
            />
          </div>

          <div>
            <label htmlFor="student-profile-account-type" className="mb-2 block text-sm font-semibold text-slate-700">
              Account type
            </label>
            <input
              id="student-profile-account-type"
              type="text"
              value="Student"
              readOnly
              aria-readonly="true"
              className="h-12 w-full rounded-xl border border-slate-200 bg-slate-50 px-4 text-sm text-slate-600 outline-none"
            />
          </div>

          {apiError && <p className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800" role="alert">{apiError}</p>}
          {successMessage && (
            <p className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800" role="status">
              <CircleCheck size={17} className="shrink-0" />
              {successMessage}
            </p>
          )}

          <div className="flex flex-col-reverse gap-3 border-t border-slate-100 pt-5 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={resetChanges}
              disabled={saving}
              className="rounded-lg border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
            >
              Cancel changes
            </button>
            <button
              type="submit"
              disabled={saving || name.trim() === (user?.name || '')}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#0B603A] px-5 py-2.5 text-sm font-bold text-white hover:bg-[#084B2D] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {saving && <LoaderCircle size={16} className="animate-spin" />}
              {saving ? 'Savingâ€¦' : 'Save changes'}
            </button>
          </div>
        </form>
      </section>
    </main>
  )
}
