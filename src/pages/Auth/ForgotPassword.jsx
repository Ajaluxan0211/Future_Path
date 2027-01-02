import { useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, Mail, LoaderCircle } from 'lucide-react'
import API_BASE_URL from '../../config/api'

export default function ForgotPassword() {
  const [email, setEmail] = useState('')
  const [loading, setLoading] = useState(false)
  const [submitted, setSubmitted] = useState(false)
  const [error, setError] = useState('')
  const submitLock = useRef(false)

  async function handleSubmit(event) {
    event.preventDefault()
    if (submitLock.current) return

    const normalizedEmail = email.trim().toLowerCase()
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail) || normalizedEmail.length > 254) {
      setError('Enter a valid email address.')
      return
    }

    submitLock.current = true
    setLoading(true)
    setError('')
    try {
      const response = await fetch(`${API_BASE_URL}/api/auth/forgot-password`, {
        method: 'POST',
        credentials: 'include',
        cache: 'no-store',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: normalizedEmail }),
      })
      const result = await response.json().catch(() => ({}))
      if (response.status === 429) {
        throw new Error(result.message || 'Too many requests. Please wait before trying again.')
      }
      if (response.status !== 202 || result.success !== true) {
        throw new Error(result.message || 'The request could not be completed. Please try again.')
      }
      setSubmitted(true)
      setEmail('')
    } catch (requestError) {
      setError(requestError.message || 'The request could not be completed. Please try again.')
    } finally {
      submitLock.current = false
      setLoading(false)
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#F0F7F4] px-4 py-10">
      <section className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-7 shadow-sm sm:p-10">
        <Link to="/login" className="inline-flex min-h-11 items-center gap-2 text-sm text-[#075C36] hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-emerald-800">
          <ArrowLeft size={16} />
          Back to login
        </Link>

        <div className="mt-8 flex h-12 w-12 items-center justify-center rounded-xl bg-emerald-50 text-[#075C36]" aria-hidden="true">
          <Mail size={23} />
        </div>

        <h1 className="mt-5 text-2xl font-bold text-slate-900">Forgot password?</h1>
        {submitted ? (
          <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm leading-6 text-emerald-900" role="status">
            If an account exists for that email address, password reset instructions will be sent. Check your inbox and spam folder.
          </div>
        ) : (
          <>
            <p className="mt-2 text-sm leading-6 text-slate-600">
              Enter the email address used for your FuturePath account. If it is registered, we will send a time-limited reset link.
            </p>
            <form onSubmit={handleSubmit} className="mt-6 space-y-4">
              <div>
                <label htmlFor="recovery-email" className="mb-1.5 block text-sm font-semibold text-slate-800">Email address</label>
                <input
                  id="recovery-email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  maxLength={254}
                  required
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  disabled={loading}
                  aria-invalid={Boolean(error)}
                  aria-describedby={error ? 'recovery-error' : undefined}
                  className="min-h-11 w-full rounded-xl border border-slate-300 px-4 py-3 text-slate-900 outline-none focus:border-emerald-700 focus:ring-4 focus:ring-emerald-50 disabled:bg-slate-100"
                />
              </div>
              {error && <p id="recovery-error" className="rounded-lg bg-red-50 p-3 text-sm text-red-700" role="alert">{error}</p>}
              <button
                type="submit"
                disabled={loading}
                className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#075C36] px-5 py-3 text-sm font-semibold text-white hover:bg-emerald-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800 disabled:cursor-wait disabled:opacity-60"
              >
                {loading && <LoaderCircle size={18} className="animate-spin" aria-hidden="true" />}
                {loading ? 'Sending request…' : 'Send reset instructions'}
              </button>
            </form>
          </>
        )}
      </section>
    </main>
  )
}
