import { useState } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { Eye, EyeOff, ShieldCheck } from 'lucide-react'
import API_BASE_URL from '../../config/api'
import useAuth from '../../auth/useAuth'

function getSafeAdminDestination(from) {
  const candidate = typeof from === 'string'
    ? from
    : from?.pathname
      ? `${from.pathname}${from.search || ''}${from.hash || ''}`
      : ''

  if (!candidate.startsWith('/') || candidate.startsWith('//')) return '/admin'

  try {
    const destination = new URL(candidate, window.location.origin)
    const pathname = destination.pathname.toLowerCase()
    if (
      destination.origin !== window.location.origin ||
      !(pathname === '/admin' || pathname.startsWith('/admin/')) ||
      pathname === '/admin/login'
    ) {
      return '/admin'
    }
    return `${destination.pathname}${destination.search}${destination.hash}`
  } catch {
    return '/admin'
  }
}

export default function AdminLogin() {
  const navigate = useNavigate()
  const location = useLocation()
  const { status, user, setAuthenticatedUser } = useAuth()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  if (status === 'authenticated' && user?.role === 'ADMIN') {
    return <Navigate to="/admin" replace />
  }

  async function handleSubmit(event) {
    event.preventDefault()
    setError('')

    const normalizedEmail = email.trim().toLowerCase()
    if (!normalizedEmail || !password) {
      setError('Enter your administrator email address and password.')
      return
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      setError('Enter a valid email address.')
      return
    }

    setLoading(true)
    try {
      const response = await fetch(`${API_BASE_URL}/api/auth/login`, {
        method: 'POST',
        credentials: 'include',
        cache: 'no-store',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ email: normalizedEmail, password, role: 'admin' }),
      })
      const payload = await response.json().catch(() => ({}))

      if (!response.ok || payload.success !== true) {
        throw new Error(payload.message || 'Administrator sign-in failed.')
      }
      if (!payload.user || payload.user.role !== 'ADMIN') {
        throw new Error('An administrator account is required for this sign-in page.')
      }

      setAuthenticatedUser(payload.user)
      navigate(getSafeAdminDestination(location.state?.from), { replace: true })
    } catch (requestError) {
      setError(requestError.message === 'Failed to fetch'
        ? 'Could not connect to FuturePath. Please try again when the service is available.'
        : requestError.message || 'Administrator sign-in failed. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#F0F7F4] px-4 py-10">
      <section className="w-full max-w-md rounded-2xl border border-[#E0E5E9] bg-white px-6 py-8 shadow-sm sm:px-10 sm:py-10">
        <Link to="/" className="block text-center text-xl font-bold text-[#075C36]">FuturePath</Link>
        <div className="mt-7 text-center">
          <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-50 text-emerald-800" aria-hidden="true">
            <ShieldCheck size={24} />
          </span>
          <h1 className="mt-4 text-2xl font-extrabold tracking-tight text-slate-900">Administrator sign in</h1>
          <p className="mt-2 text-sm leading-6 text-slate-500">Authorized FuturePath administrators only.</p>
        </div>

        <form onSubmit={handleSubmit} className="mt-7 space-y-5">
          <div>
            <label htmlFor="admin-login-email" className="mb-2 block text-xs font-bold uppercase tracking-wide text-slate-500">Email address</label>
            <input
              id="admin-login-email"
              type="email"
              autoComplete="username"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              className="h-12 w-full rounded-xl border border-slate-200 bg-white px-4 text-sm text-slate-900 outline-none focus:border-emerald-800 focus-visible:ring-2 focus-visible:ring-emerald-800/15"
              required
            />
          </div>

          <div>
            <label htmlFor="admin-login-password" className="mb-2 block text-xs font-bold uppercase tracking-wide text-slate-500">Password</label>
            <div className="relative">
              <input
                id="admin-login-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                className="h-12 w-full rounded-xl border border-slate-200 bg-white px-4 pr-12 text-sm text-slate-900 outline-none focus:border-emerald-800 focus-visible:ring-2 focus-visible:ring-emerald-800/15"
                required
              />
              <button
                type="button"
                onClick={() => setShowPassword((visible) => !visible)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute inset-y-0 right-3 flex items-center text-slate-500 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800"
              >
                {showPassword ? <EyeOff size={19} /> : <Eye size={19} />}
              </button>
            </div>
          </div>

          {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-3 text-sm text-red-700">{error}</p>}

          <button
            type="submit"
            disabled={loading}
            className="flex h-12 w-full items-center justify-center rounded-xl bg-[#0B603A] text-sm font-bold text-white transition hover:bg-[#084A2D] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800 disabled:cursor-wait disabled:opacity-60"
          >
            {loading ? 'Signing in…' : 'Sign in to Admin'}
          </button>
        </form>

        <div className="mt-5 text-center">
          <Link to="/forgot-password" className="text-sm font-semibold text-[#075C36] hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800">Forgot password?</Link>
        </div>
      </section>
    </main>
  )
}
