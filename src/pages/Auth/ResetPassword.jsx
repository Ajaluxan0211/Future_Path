import { useLayoutEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, Eye, EyeOff, KeyRound, LoaderCircle } from 'lucide-react'
import API_BASE_URL from '../../config/api'
import useAuth from '../../auth/useAuth'

const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/

export default function ResetPassword() {
  const { invalidateSession } = useAuth()
  const [token, setToken] = useState(() => new URLSearchParams(window.location.hash.slice(1)).get('token') || '')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [showConfirmPassword, setShowConfirmPassword] = useState(false)
  const [loading, setLoading] = useState(false)
  const [success, setSuccess] = useState(false)
  const [error, setError] = useState('')
  const submitLock = useRef(false)

  useLayoutEffect(() => {
    window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`)
  }, [])

  async function handleSubmit(event) {
    event.preventDefault()
    if (submitLock.current || loading) return
    setError('')

    if (!TOKEN_PATTERN.test(token)) {
      setError('This password reset link is invalid or expired. Request a new link and try again.')
      return
    }
    if (password !== confirmPassword) {
      setError('The passwords do not match.')
      return
    }
    if (password.length < 8 || new TextEncoder().encode(password).length > 72) {
      setError('Use a password of at least 8 characters and no more than 72 UTF-8 bytes.')
      return
    }

    submitLock.current = true
    setLoading(true)
    try {
      const response = await fetch(`${API_BASE_URL}/api/auth/reset-password`, {
        method: 'POST',
        credentials: 'include',
        cache: 'no-store',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, newPassword: password }),
      })
      const result = await response.json().catch(() => ({}))
      if (response.status === 429) {
        throw new Error(result.message || 'Too many reset attempts. Please wait and try again.')
      }
      if (!response.ok || result.success !== true) {
        throw new Error(result.message || 'Password reset could not be completed. Request a new link and try again.')
      }

      setSuccess(true)
      setToken('')
      setPassword('')
      setConfirmPassword('')
      invalidateSession()
    } catch (requestError) {
      setError(requestError.message || 'Password reset could not be completed. Please try again.')
    } finally {
      submitLock.current = false
      setLoading(false)
    }
  }

  const validToken = TOKEN_PATTERN.test(token)

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#F0F7F4] px-4 py-10">
      <section className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-7 shadow-sm sm:p-10">
        <Link to="/login" className="inline-flex min-h-11 items-center gap-2 text-sm text-[#075C36] hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-emerald-800">
          <ArrowLeft size={16} />
          Back to login
        </Link>
        <div className="mt-8 flex h-12 w-12 items-center justify-center rounded-xl bg-emerald-50 text-[#075C36]" aria-hidden="true">
          <KeyRound size={23} />
        </div>
        <h1 className="mt-5 text-2xl font-bold text-slate-900">Reset your password</h1>

        {success ? (
          <div className="mt-4 space-y-4" role="status">
            <p className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm leading-6 text-emerald-900">
              Your password has been reset. Other sessions for this account have been invalidated. Sign in again with your new password.
            </p>
            <Link to="/login" className="inline-flex min-h-11 w-full items-center justify-center rounded-xl bg-[#075C36] px-5 py-3 text-sm font-semibold text-white hover:bg-emerald-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800">
              Return to login
            </Link>
          </div>
        ) : !validToken ? (
          <div className="mt-4 space-y-4">
            <p className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm leading-6 text-amber-900" role="alert">
              This password reset link is missing or invalid. Request a new link to continue.
            </p>
            <Link to="/forgot-password" className="inline-flex min-h-11 w-full items-center justify-center rounded-xl border border-emerald-800 px-5 py-3 text-sm font-semibold text-emerald-900 hover:bg-emerald-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800">
              Request a new reset link
            </Link>
          </div>
        ) : (
          <>
            <p className="mt-2 text-sm leading-6 text-slate-600">Choose a new password. Reset links expire after 15 minutes and can be used once.</p>
            <form onSubmit={handleSubmit} className="mt-6 space-y-4">
              <PasswordField
                id="reset-password"
                label="New password"
                value={password}
                onChange={setPassword}
                visible={showPassword}
                onToggle={() => setShowPassword((value) => !value)}
                disabled={loading}
                autoComplete="new-password"
              />
              <PasswordField
                id="reset-confirm-password"
                label="Confirm new password"
                value={confirmPassword}
                onChange={setConfirmPassword}
                visible={showConfirmPassword}
                onToggle={() => setShowConfirmPassword((value) => !value)}
                disabled={loading}
                autoComplete="new-password"
              />
              <p className="text-xs leading-5 text-slate-500">Use at least 8 characters. Passwords are limited to 72 UTF-8 bytes.</p>
              {error && <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700" role="alert">{error}</p>}
              <button
                type="submit"
                disabled={loading}
                className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#075C36] px-5 py-3 text-sm font-semibold text-white hover:bg-emerald-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800 disabled:cursor-wait disabled:opacity-60"
              >
                {loading && <LoaderCircle size={18} className="animate-spin" aria-hidden="true" />}
                {loading ? 'Saving password…' : 'Reset password'}
              </button>
            </form>
          </>
        )}
      </section>
    </main>
  )
}

function PasswordField({ id, label, value, onChange, visible, onToggle, disabled, autoComplete }) {
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-semibold text-slate-800">{label}</label>
      <div className="relative">
        <input
          id={id}
          name={id}
          type={visible ? 'text' : 'password'}
          autoComplete={autoComplete}
          required
          minLength={8}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          disabled={disabled}
          className="min-h-11 w-full rounded-xl border border-slate-300 py-3 pl-4 pr-12 text-slate-900 outline-none focus:border-emerald-700 focus:ring-4 focus:ring-emerald-50 disabled:bg-slate-100"
        />
        <button
          type="button"
          onClick={onToggle}
          disabled={disabled}
          aria-label={visible ? `Hide ${label.toLowerCase()}` : `Show ${label.toLowerCase()}`}
          className="absolute right-1 top-1 flex min-h-9 min-w-10 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-800 disabled:opacity-60"
        >
          {visible ? <EyeOff size={18} /> : <Eye size={18} />}
        </button>
      </div>
    </div>
  )
}
